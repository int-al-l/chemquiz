import type {Participant, SavedQuestion} from '../shared/history.ts';
import {isRight} from '../shared/test.ts';
import type {Choice} from '../shared/test.ts';
import {ACHIEVEMENTS, MIN_PLAYERS} from '../shared/achievements.ts';
import type {AchievementKey} from '../shared/achievements.ts';
import {FREE_AVATARS, LEVEL_AVATARS, levelOf} from '../shared/level.ts';
import type {DB} from './db.ts';
import {LEARNED_DAYS, dayOf} from './srs.ts';
import {xpOf} from './study.ts';
import type {User} from './study.ts';

/** One finished game, as the server of the game reports it. */
export interface Finished {
  title: string; hostUser: number | null; total: number; /** See Settings.from in live.ts. */ from?: string;
  questions?: SavedQuestion[];
  roster?: Participant[];
  players: {userId: number | null; place: number; score: number; choices?: (Choice | null)[]}[];
}

export function achievements(db: DB) {
  const count = (sql: string) => { const q = db.prepare(sql); return (u: User, ...p: number[]) => (q.get(u.id, ...p) as {n: number | null}).n ?? 0; };
  const games = count('SELECT COUNT(*) n FROM games WHERE user_id = ? AND hosted = 0');
  const hosted = count('SELECT COUNT(*) n FROM games WHERE user_id = ? AND hosted = 1 AND players >= ?');
  const wins = count('SELECT COUNT(*) n FROM games WHERE user_id = ? AND hosted = 0 AND place = 1 AND score > 0 AND players >= ?');
  const biggest = count('SELECT MAX(c) n FROM (SELECT COUNT(*) c FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.owner_id = ? AND d.deleted = 0 AND c.deleted_at IS NULL GROUP BY d.id)');
  const learned = count('SELECT COUNT(*) n FROM progress WHERE user_id = ? AND interval >= ?');
  /** Days of Study in a row: the longest run ever and the one that still goes on. */
  const runs = (u: User) => {
    const days = (db.prepare('SELECT DISTINCT day FROM reviews WHERE user_id = ? ORDER BY day').all(u.id) as {day: number}[]).map((r) => r.day);
    let run = 0, best = 0;
    days.forEach((d, i) => { run = i && days[i - 1] === d - 1 ? run + 1 : 1; best = Math.max(best, run); });
    return {best, now: days.length && days[days.length - 1] >= dayOf(Date.now(), u.tz) - 1 ? run : 0};
  };
  const have: Record<AchievementKey, (u: User) => number> = {
    welcome: () => 1, game: games, win: (u) => wins(u, MIN_PLAYERS), host: (u) => hosted(u, MIN_PLAYERS), perfect: () => 0,
    author: biggest, week: (u) => runs(u).best, cards: (u) => learned(u, LEARNED_DAYS), champion: (u) => wins(u, MIN_PLAYERS),
  };
  const got = (u: User) => new Map((db.prepare('SELECT key, seen FROM achievements WHERE user_id = ?').all(u.id) as {key: string; seen: number}[]).map((r) => [r.key, !!r.seen]));
  // The sign-in itself shows no window: nothing is asked before the first use.
  const give = (u: User, key: AchievementKey) => { db.prepare('INSERT OR IGNORE INTO achievements (user_id, key, at, seen) VALUES (?,?,?,?)').run(u.id, key, Date.now(), key === 'welcome' ? 1 : 0); };
  /** Gives what has been reached since the last look. What is given stays for good. */
  const check = (u: User) => { const g = got(u); for (const a of ACHIEVEMENTS) if (!g.has(a.key) && have[a.key](u) >= a.need) give(u, a.key); };
  return {
    give,
    /** Reached, but not shown to the person yet. */
    fresh: (u: User) => { check(u); const g = got(u); return ACHIEVEMENTS.filter((a) => g.get(a.key) === false).map((a) => a.key); },
    seen: (u: User) => { db.prepare('UPDATE achievements SET seen = 1 WHERE user_id = ?').run(u.id); },
    list: (u: User) => { check(u); const g = got(u); return ACHIEVEMENTS.map((a) => ({key: a.key, done: g.has(a.key), have: g.has(a.key) ? a.need : Math.min(a.need, a.key === 'week' ? runs(u).now : have[a.key](u))})); },
    mayUse: (u: User, avatar: number) => { 
      if (u.avatar === avatar || FREE_AVATARS.includes(avatar)) return true;
      const l = LEVEL_AVATARS.find((x) => x.avatar === avatar); if (l) return levelOf(xpOf(db, u.id)).level >= l.level;
      const a = ACHIEVEMENTS.find((x) => x.avatar === avatar); if (!a) return false;
      check(u); return got(u).has(a.key);
    },
    /** For Profile: how many games, wins and hosted games, and the last three games. */
    history: (u: User) => ({games: games(u), wins: wins(u, MIN_PLAYERS), hosted: hosted(u, 1),
      last: db.prepare('SELECT title, place, players, at FROM games WHERE user_id = ? AND hosted = 0 ORDER BY at DESC, id DESC LIMIT 3').all(u.id) as {title: string; place: number | null; players: number; at: number}[]}),
    finished: (g: Finished) => {
      const ins = db.prepare('INSERT INTO games (user_id, hosted, players, place, at, title, score) SELECT id, ?, ?, ?, ?, ?, ? FROM users WHERE id = ?'), t = Date.now();
      db.transaction(() => {
        const questions = g.questions;
        let setId: number | bigint | undefined;
        const save = db.prepare('INSERT INTO game_answers (game_id, set_id, choices, total, correct) VALUES (?, ?, ?, ?, ?)');
        // Each game row belongs to one user and role. Only the host row contains the roster.
        const archive = (gameId: number | bigint, answers: Participant[] | (Choice | null)[], right: number) => {
          if (!questions) return;
          setId ??= db.prepare('INSERT INTO game_sets (questions) VALUES (?)').run(JSON.stringify(questions)).lastInsertRowid;
          save.run(gameId, setId, JSON.stringify(answers), questions.length, right);
        };
        const correct = (choices: (Choice | null)[]) => questions?.filter((q, i) => isRight(q.correct, choices[i])).length ?? 0;
        if (g.hostUser) {
          const row = ins.run(1, g.total, null, t, g.title, 0, g.hostUser);
          if (g.from) db.prepare('UPDATE games SET source = ? WHERE id = ?').run(g.from.slice(0, 4000), row.lastInsertRowid);
          if (row.changes && g.roster?.length) {
            archive(row.lastInsertRowid, g.roster, g.roster.reduce((sum, p) => sum + correct(p.choices), 0));
          }
        }
        for (const p of g.players) {
          if (!p.userId) continue;
          const row = ins.run(0, g.total, p.place, t, g.title, p.score, p.userId);
          if (row.changes && p.choices) archive(row.lastInsertRowid, p.choices, correct(p.choices));
        }
      })();
    },
  };
}
