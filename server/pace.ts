// New cards per day. Every deck has its own number; a folder can have one number for all its decks together.
import {OPEN_FOLDER} from './access.ts';
import type {DB} from './db.ts';
import type {User} from './study.ts';

/** A folder whose number counts for its decks. */
export interface Ruler {id: string; name: string; n: number}
export interface Plan {
  opened: Map<string, Set<string>>;
  /** The folder that rules the deck, if there is one. */ ruler: Map<string, Ruler>;
  /** Numbers set in decks. */ own: Map<string, number>;
  /** Decks in Study. */ active: Set<string>;
  /** New cards a day from all decks together. */ perDay: number;
  /** How many more new cards the deck may show today. */ room: (deck: string) => number;
  /** Takes n new cards of the deck out of what is left for today. */ take: (deck: string, n: number) => void;
  /** Today's new cards over the numbers. */ over: number;
}

export function makePlan(db: DB, u: User, day: number, mine: string[]): Plan {
  const ruler = new Map<string, Ruler>();
  // An own folder comes first, then one of a group, then a saved one, if the deck is in several.
  for (const r of db.prepare(`SELECT x.deck_id deck, f.id, f.name, p.n, 0 k FROM folder_pace p JOIN folders f ON f.id = p.folder_id JOIN folder_decks x ON x.folder_id = f.id
      WHERE p.user_id = @u AND f.owner_id = @u AND f.deleted = 0
    UNION ALL SELECT x.deck_id, f.id, f.name, p.n, 1 FROM folder_pace p JOIN folders f ON f.id = p.folder_id JOIN folder_decks x ON x.folder_id = f.id
      JOIN group_members m ON m.group_id = f.group_id AND m.user_id = @u WHERE p.user_id = @u AND f.deleted = 0
    UNION ALL SELECT x.deck_id, f.id, COALESCE(s.name, f.name), p.n, 2 FROM folder_pace p JOIN folders f ON f.id = p.folder_id JOIN saved_folder_decks x ON x.folder_id = f.id AND x.user_id = @u
      JOIN saved_folders s ON s.user_id = x.user_id AND s.folder_id = x.folder_id
      WHERE p.user_id = @u AND ${OPEN_FOLDER} ORDER BY 5, 2`).all({u: u.id}) as (Ruler & {deck: string})[]) if (!ruler.has(r.deck)) ruler.set(r.deck, {id: r.id, name: r.name, n: r.n});
  const own = new Map((db.prepare('SELECT deck_id, n FROM deck_pace WHERE user_id = ?').all(u.id) as {deck_id: string; n: number}[]).map((r) => [r.deck_id, r.n]));
  const key = (deck: string) => (ruler.has(deck) ? `f:${ruler.get(deck)!.id}` : `d:${deck}`);
  const active = new Set(mine.filter((d) => ruler.has(d) || own.has(d)));
  const opened = new Map<string, Set<string>>();
  const courses = db.prepare(`SELECT path,seen,live FROM course_reading JOIN courses USING(path)
    WHERE user_id=? AND guided=1 AND live IS NOT NULL`).all(u.id) as {path:string;seen:string;live:string}[];
  for (const course of courses) {
    const folder = course.path.startsWith('/f/');
    const id = course.path.slice(3);
    const ids = folder ? (db.prepare(`SELECT deck_id FROM folder_decks JOIN folders ON folders.id=folder_id
      WHERE folder_id=? AND owner_id=? AND deleted=0 UNION SELECT deck_id FROM saved_folder_decks WHERE folder_id=? AND user_id=?`)
      .all(id,u.id,id,u.id) as {deck_id:string}[]).map(r=>r.deck_id) : [id];
    const seen = new Set<string>(JSON.parse(course.seen));
    const blocks: {cards:string[]}[] = JSON.parse(course.live).blocks;
    for (const deck of ids) {
      if (!mine.includes(deck)) continue;
      active.add(deck);
      const allowed = opened.get(deck) ?? new Set<string>();
      for (const b of blocks) for (const card of b.cards) if (seen.has(card)) allowed.add(card);
      opened.set(deck,allowed);
    }
  }
  const size = new Map([...active].map((d) => [key(d), ruler.get(d)?.n ?? own.get(d) ?? 0]));
  const used = new Map<string, number>();
  for (const r of db.prepare('SELECT c.deck_id deck, COUNT(*) c FROM progress p JOIN cards c ON c.id = p.card_id WHERE p.user_id = ? AND p.intro_day = ? GROUP BY c.deck_id').all(u.id, day) as {deck: string; c: number}[])
    if (active.has(r.deck)) used.set(key(r.deck), (used.get(key(r.deck)) ?? 0) + r.c);
  const left = new Map<string, number>();
  let over = 0, perDay = 0;
  for (const [k, n] of size) { const c = used.get(k) ?? 0; perDay += n; left.set(k, Math.max(0, n - c)); over += Math.max(0, c - n); }
  let extra = u.extra_day === day ? Math.max(0, u.extra_new - over) : 0;
  return {opened, ruler, own, active, perDay, over,
    room: (d) => opened.has(d) ? Infinity : (active.has(d) ? left.get(key(d))! + extra : 0),
    take: (d, n) => { if (opened.has(d)) return; const k = key(d), a = Math.min(n, left.get(k) ?? 0); left.set(k, (left.get(k) ?? 0) - a); extra -= n - a; },
  };
}

export const setDeckPace = (db: DB, userId: number, deck: string, n: number) => {
  if (n) db.prepare('INSERT INTO deck_pace VALUES (?,?,?) ON CONFLICT (user_id, deck_id) DO UPDATE SET n = excluded.n').run(userId, deck, n);
  else db.prepare('DELETE FROM deck_pace WHERE user_id = ? AND deck_id = ?').run(userId, deck);
};
export const setFolderPace = (db: DB, userId: number, folder: string, n: number) => {
  if (n) db.prepare('INSERT INTO folder_pace VALUES (?,?,?) ON CONFLICT (user_id, folder_id) DO UPDATE SET n = excluded.n').run(userId, folder, n);
  else db.prepare('DELETE FROM folder_pace WHERE user_id = ? AND folder_id = ?').run(userId, folder);
};
/** Numbers of decks that came only with this saved folder go away with it. */
export const dropFolderDecks = (db: DB, userId: number, folder: string) => {
  db.prepare(`DELETE FROM deck_pace WHERE user_id = @u AND deck_id IN (SELECT deck_id FROM saved_folder_decks WHERE user_id = @u AND folder_id = @f)
    AND NOT EXISTS (SELECT 1 FROM saved s WHERE s.user_id = @u AND s.deck_id = deck_pace.deck_id) AND NOT EXISTS (SELECT 1 FROM decks d WHERE d.id = deck_pace.deck_id AND d.owner_id = @u)
    AND NOT EXISTS (SELECT 1 FROM saved_folder_decks x WHERE x.user_id = @u AND x.deck_id = deck_pace.deck_id AND x.folder_id != @f)`).run({u: userId, f: folder});
};
