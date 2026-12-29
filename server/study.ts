import type {DB} from './db.ts';
import {GROUP_DECKS, OPEN_DECK} from './access.ts';
import type {Card} from '../shared/quiz.ts';
import {makePlan} from './pace.ts';
import type {Plan} from './pace.ts';
import {XP_FIRST, XP_LEARNED} from '../shared/level.ts';
import {LEARNED_DAYS, dayOf, grade, preview, recall} from './srs.ts';

export interface User {
  id: number; name: string; email: string; avatar: number; sound: number; avatar_animations: number; tz: string;
  study_guide_done: number; import_guide_done: number; level_seen: number | null; extra_new: number; extra_day: number | null;
}
export interface Answer {id: string; cardId: string; rating: number; at: number; showMs?: number; extra?: boolean}

interface Row {
  id: string; deck_id: string; name: string; description: string; images: string; topic: string; lesson: string | null; position: number;
  state: string | null; due_day: number | null; interval: number | null; again_day: number | null; intro_day: number | null;
}
/** Where a card stands today: forgotten, new but not remembered yet, to review, new. The order is that of the buttons. */
export type Kind = 'forgot' | 'learn' | 'review' | 'new';
const kindOf = (r: Row, day: number): Kind => (!r.state ? 'new' : r.again_day !== day ? 'review' : r.intro_day === day ? 'learn' : 'forgot');

export const myDeckIds = (db: DB, userId: number) =>
  (db.prepare(`SELECT id FROM decks WHERE owner_id = @u AND deleted = 0
    UNION SELECT d.id FROM saved s JOIN decks d ON d.id = s.deck_id WHERE s.user_id = @u AND ${OPEN_DECK}
    UNION SELECT d.id FROM saved_folder_decks s JOIN decks d ON d.id = s.deck_id WHERE s.user_id = @u AND ${OPEN_DECK}
    UNION ${GROUP_DECKS}`).all({u: userId}) as {id: string}[]).map((r) => r.id);

export const planOf = (db: DB, u: User, day = dayOf(Date.now(), u.tz)) => makePlan(db, u, day, myDeckIds(db, u.id));
/** Exactly n more new cards today, however many of the daily numbers have been used. */
export function addNew(db: DB, u: User, n: number) {
  const day = dayOf(Date.now(), u.tz);
  db.prepare('UPDATE users SET extra_new = ?, extra_day = ? WHERE id = ?').run(planOf(db, u, day).over + n, day, u.id);
}

const rowsOf = (db: DB, userId: number, deckId: string) => db.prepare(`SELECT c.*, p.state, p.due_day, p.interval, p.again_day, p.intro_day
  FROM cards c LEFT JOIN progress p ON p.card_id = c.id AND p.user_id = ? WHERE c.deck_id = ? AND c.deleted_at IS NULL ORDER BY c.position, c.rowid`).all(userId, deckId) as Row[];

/** Cards of one deck for today: the most urgent reviews, then new cards spread evenly between them. */
function pick(rows: Row[], day: number, left: number, allowed?: Set<string>) {
  const again = rows.filter((r) => r.state && r.again_day === day);
  const due = rows.filter((r) => r.state && r.again_day !== day && r.due_day! <= day)
    .map((r) => ({r, k: recall(r.state!, day)})).sort((a, b) => a.k - b.k).map((x) => x.r);
  const fresh = rows.filter((r) => !r.state && (!allowed || allowed.has(r.id))).slice(0, left);
  const out = [...due];
  fresh.forEach((r, i) => out.splice(Math.min(out.length, Math.round(((i + 1) * (due.length + fresh.length)) / (fresh.length + 1))), 0, r));
  return {list: [...out, ...again], usedNew: fresh.length};
}

/** Cards left for today in all decks of Study. New cards over the daily numbers are offered only at 0. */
function leftToday(db: DB, u: User, day: number) {
  const plan = planOf(db, u, day);
  let n = 0;
  for (const id of plan.active) { const p = pick(rowsOf(db, u.id, id), day, plan.room(id), plan.opened.get(id)); plan.take(id, p.usedNew); n += p.list.length; }
  return n;
}

/** How a card goes for this person. `hard`: forgotten three times or more and not learned yet. */
export type Stage = 'done' | 'work' | 'hard';
export function stages(db: DB, userId: number, deckId: string) {
  const list = db.prepare('SELECT p.card_id id, p.interval FROM progress p JOIN cards c ON c.id = p.card_id WHERE p.user_id = ? AND c.deck_id = ? AND c.deleted_at IS NULL').all(userId, deckId) as {id: string; interval: number}[];
  if (!list.length) return new Map<string, Stage>();
  const slips = new Map((db.prepare('SELECT r.card_id id, COUNT(*) n FROM reviews r JOIN cards c ON c.id = r.card_id WHERE r.user_id = ? AND r.rating = 1 AND c.deck_id = ? GROUP BY r.card_id').all(userId, deckId) as {id: string; n: number}[]).map((r) => [r.id, r.n]));
  return new Map(list.map((r) => [r.id, r.interval >= LEARNED_DAYS ? 'done' : (slips.get(r.id) ?? 0) >= 3 ? 'hard' : 'work'] as [string, Stage]));
}
export function deckStats(db: DB, u: User, deckId: string, day = dayOf(Date.now(), u.tz), plan: Plan = planOf(db, u, day)) {
  const rows = rowsOf(db, u.id, deckId);
  const learned = rows.filter((r) => r.state && r.interval! >= LEARNED_DAYS).length;
  const seen = rows.filter((r) => r.state).length;
  return {total: rows.length, learned, learning: seen - learned, due: plan.active.has(deckId) ? pick(rows, day, plan.room(deckId), plan.opened.get(deckId)).list.length : 0,
    pace: plan.own.get(deckId) ?? 0, ruled: plan.ruler.has(deckId)};
}

export function studyQueue(db: DB, u: User, deckIds: string[] | null, extra: boolean, only?: string[]) {
  const day = dayOf(Date.now(), u.tz);
  const all = myDeckIds(db, u.id), plan = makePlan(db, u, day, all);
  // The schedule is only for decks in Study; practice is for any.
  const ids = extra || only ? deckIds ?? all : (deckIds ?? all).filter((id) => plan.active.has(id));
  const decks = ids.map((id) => ({id, rows: rowsOf(db, u.id, id)})).filter((d) => d.rows.length)
    .map((d) => ({...d, due: pick(d.rows, day, plan.room(d.id), plan.opened.get(d.id)).list.length})).sort((a, b) => b.due - a.due);
  const groups = [];
  for (const d of decks) {
    let list: Row[];
    if (only) list = d.rows.filter((r) => only.includes(r.id));
    else if (extra) list = [...d.rows].sort((a, b) => (a.state ? recall(a.state, day) : 2) - (b.state ? recall(b.state, day) : 2)).slice(0, 20);
    else {
      const p = pick(d.rows, day, plan.room(d.id), plan.opened.get(d.id));
      list = p.list; plan.take(d.id, p.usedNew);
    }
    if (list.length) groups.push({deckId: d.id, cards: list.map((r) => ({id: r.id, name: r.name, description: r.description, images: JSON.parse(r.images),
      topic: r.topic, ...(r.lesson && {lesson: JSON.parse(r.lesson) as Card['lesson']}), intervals: preview(r.state, day), kind: kindOf(r, day)}))});
  }
  return {groups, fresh: decks.reduce((n, d) => n + d.rows.filter((r) => !r.state && (!plan.opened.has(d.id) || plan.opened.get(d.id)!.has(r.id))).length, 0), left: leftToday(db, u, day), hasDecks: all.length > 0, inStudy: plan.active.size > 0, next: nextDay(db, u, day)};
}

/** When there is something to study again, and how many cards. */
function nextDay(db: DB, u: User, day: number) {
  // Tomorrow's plan: nothing is used yet and nothing is added.
  const plan = planOf(db, u, day + 1), ids = [...plan.active];
  if (!ids.length) return null;
  let fresh = 0;
  const unseen = db.prepare('SELECT COUNT(*) c FROM cards c LEFT JOIN progress p ON p.card_id = c.id AND p.user_id = ? WHERE c.deck_id = ? AND c.deleted_at IS NULL AND p.card_id IS NULL');
  for (const id of ids) { if (plan.opened.has(id)) continue; const n = Math.min(plan.room(id), (unseen.get(u.id, id) as {c: number}).c); plan.take(id, n); fresh += n; }
  const due = db.prepare(`SELECT MAX(p.due_day, ?) d, COUNT(*) c FROM progress p JOIN cards c ON c.id = p.card_id
    WHERE p.user_id = ? AND c.deleted_at IS NULL AND c.deck_id IN (${ids.map(() => '?').join(',')}) GROUP BY d ORDER BY d LIMIT 1`).get(day + 1, u.id, ...ids) as {d: number; c: number} | undefined;
  if (fresh) return {inDays: 1, cards: fresh + (due?.d === day + 1 ? due.c : 0)};
  return due ? {inDays: due.d - day, cards: due.c} : null;
}

export function saveAnswers(db: DB, u: User, answers: Answer[]) {
  const card = db.prepare('SELECT 1 FROM cards WHERE id = ?');
  const prog = db.prepare('SELECT state, again_day FROM progress WHERE user_id = ? AND card_id = ?');
  const counted = db.prepare('SELECT 1 FROM reviews WHERE user_id = ? AND card_id = ? AND day = ? AND counted = 1');
  const log = db.prepare('INSERT OR IGNORE INTO reviews (user_id, card_id, rating, at, day, show_ms, counted, client_id) VALUES (?,?,?,?,?,?,?,?)');
  const put = db.prepare(`INSERT INTO progress (user_id, card_id, state, due_day, interval, again_day, intro_day, last_day) VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT (user_id, card_id) DO UPDATE SET state = excluded.state, due_day = excluded.due_day, interval = excluded.interval,
    again_day = excluded.again_day, last_day = excluded.last_day`);
  const xp = db.prepare('INSERT INTO xp VALUES (?,?,?) ON CONFLICT (user_id, card_id) DO UPDATE SET learned = MAX(learned, excluded.learned)');
  const clear = db.prepare('UPDATE progress SET again_day = NULL WHERE user_id = ? AND card_id = ?');
  db.transaction(() => {
    for (const a of [...answers].sort((x, y) => x.at - y.at)) {
      if (!card.get(a.cardId)) continue;
      const at = Math.min(a.at, Date.now());
      const day = dayOf(at, u.tz);
      const first = !a.extra && !counted.get(u.id, a.cardId, day);
      // client_id makes a repeated send (after a lost connection) harmless
      if (!log.run(u.id, a.cardId, a.rating, at, day, a.showMs ?? null, first ? 1 : 0, a.id).changes) continue;
      if (a.extra) continue;
      const p = prog.get(u.id, a.cardId) as {state: string; again_day: number | null} | undefined;
      if (first) {
        const g = grade(p?.state ?? null, a.rating, day);
        put.run(u.id, a.cardId, g.state, g.due, g.interval, a.rating === 1 ? day : null, day, day);
        xp.run(u.id, a.cardId, g.interval >= LEARNED_DAYS ? 1 : 0);
      } else if (a.rating > 1) clear.run(u.id, a.cardId);
    }
  })();
}

export const xpOf = (db: DB, userId: number) => {
  const r = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(learned), 0) l FROM xp WHERE user_id = ?').get(userId) as {n: number; l: number};
  return r.n * XP_FIRST + r.l * XP_LEARNED;
};

/** A mistake in Play brings the card back to Study the next day. */
export function playMistakes(db: DB, u: User, cardIds: string[]) {
  const tomorrow = dayOf(Date.now(), u.tz) + 1;
  const q = db.prepare('UPDATE progress SET due_day = MIN(due_day, ?) WHERE user_id = ? AND card_id = ?');
  db.transaction(() => cardIds.forEach((id) => q.run(tomorrow, u.id, id)))();
}

export function profile(db: DB, u: User) {
  const day = dayOf(Date.now(), u.tz);
  const monday = day - ((day + 3) % 7); // day 0 is a Thursday
  const days = new Set((db.prepare('SELECT DISTINCT day FROM reviews WHERE user_id = ? AND day >= ?').all(u.id, monday) as {day: number}[]).map((r) => r.day - monday));
  const plan = planOf(db, u, day);
  const t = myDeckIds(db, u.id).map((id) => deckStats(db, u, id, day, plan))
    .reduce((a, s) => ({total: a.total + s.total, learned: a.learned + s.learned, learning: a.learning + s.learning}), {total: 0, learned: 0, learning: 0});
  return {week: Array.from({length: 7}, (_, i) => days.has(i)), ...t};
}
