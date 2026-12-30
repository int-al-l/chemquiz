// How many people have saved what is in Explore, when it was first shown there, and which of it is made by the OdanQuiz team.
// The number is always counted from the records of saves, so it cannot differ from them.
import type {DB} from './db.ts';
import {MAX_TAGS, TAGS, tagsByDefault, tagsOf} from '../shared/tags.ts';
import type {Tag} from '../shared/tags.ts';

/** `quizzes` is a ready folder of quizzes: it lives in the code, as its quizzes do. */
export type SaveKind = 'deck' | 'folder' | 'quiz' | 'quizzes';
export interface Marks {saves: number; ours: boolean; shownAt: number; tags: Tag[]}

/** The body of the requests that show a material in Explore. A page opened before the site had subjects sends no tags: the material keeps those it has. */
export const showing = {schema: {body: {type: 'object', required: ['public'], properties: {public: {type: 'boolean'},
  tags: {type: 'array', minItems: 1, maxItems: MAX_TAGS, uniqueItems: true, items: {type: 'string', enum: TAGS}}}}}};
export interface Showing {public: boolean; tags?: Tag[]}

/** One person counts once, and the author does not count. */
const COUNT: Record<SaveKind, string> = {
  deck: `SELECT COUNT(*) n FROM (SELECT user_id FROM saved WHERE deck_id = @id UNION SELECT owner_id FROM decks WHERE source_id = @id AND deleted = 0 AND counted = 1)
    WHERE user_id IS NOT (SELECT owner_id FROM decks WHERE id = @id)`,
  folder: 'SELECT COUNT(*) n FROM saved_folders WHERE folder_id = @id AND user_id IS NOT (SELECT owner_id FROM folders WHERE id = @id)',
  quiz: 'SELECT COUNT(*) n FROM tests WHERE source_id = @id AND deleted = 0 AND counted = 1 AND owner_id IS NOT (SELECT owner_id FROM tests WHERE id = @id)',
  quizzes: 'SELECT COUNT(*) n FROM saved_quiz_folders WHERE folder_id = @id',
};
export function saveStore(db: DB) {
  const count = Object.fromEntries(Object.entries(COUNT).map(([k, sql]) => [k, db.prepare(sql)])) as Record<SaveKind, ReturnType<DB['prepare']>>;
  const row = db.prepare('SELECT shown_at, ours, tags FROM catalog WHERE kind = ? AND id = ?');
  const saves = (kind: SaveKind, id: string) => (count[kind].get({id}) as {n: number}).n;
  /** Ready materials are the team's without a record; for the rest the team decides with `server/badge.ts`. An editable copy is never the team's. */
  const marks = (kind: SaveKind, x: {id: string; owner_id: number | null; group_id: string | null; source_id?: string | null}): Marks => {
    const r = row.get(kind, x.id) as {shown_at: number | null; ours: number | null; tags: string | null} | undefined, ready = x.owner_id === null && x.group_id === null;
    return {saves: saves(kind, x.id), ours: !x.source_id && (r?.ours == null ? ready : !!r.ours), shownAt: r?.shown_at ?? 0, tags: picked(r?.tags) ?? tagsByDefault(x.id, ready)};
  };
  const picked = (json?: string | null) => (json ? tagsOf(JSON.parse(json) as string[]) : null);
  /** For the window where the author picks them: a material that is not in Explore and has none starts with none. */
  const tags = (kind: SaveKind, x: {id: string; public: number}) => picked((row.get(kind, x.id) as {tags: string | null} | undefined)?.tags) ?? (x.public ? tagsByDefault(x.id, false) : []);
  const setTags = (kind: SaveKind, id: string, list?: Tag[]) => { if (list) db.prepare('INSERT INTO catalog (kind, id, tags) VALUES (?,?,?) ON CONFLICT (kind, id) DO UPDATE SET tags = excluded.tags').run(kind, id, JSON.stringify(tagsOf(list))); };
  /** The subjects a material has now, for the lists of a person: one that nobody has shown and nobody has marked has none. */
  const subjects = (kind: SaveKind, x: {id: string; owner_id: number | null; group_id: string | null; public: number}) => (x.public ? marks(kind, x).tags : tags(kind, x));
  /** Quizzes in the code have no rows of their own. Those of the first run come last in New, later ones have the day they appeared. */
  const appeared = (kind: 'quiz' | 'quizzes', ids: string[]) => {
    const first = !db.prepare('SELECT 1 FROM catalog WHERE kind = ? AND shown_at = 0').get(kind), at = first ? 0 : Date.now();
    const add = db.prepare(`INSERT INTO catalog (kind, id, shown_at) VALUES (?,?,?) ON CONFLICT (kind, id) DO UPDATE SET shown_at = COALESCE(shown_at, excluded.shown_at)`);
    db.transaction(() => { for (const id of ids) add.run(kind, id, at); })();
  };
  return {saves, marks, appeared, tags, subjects, setTags};
}
export type SaveStore = ReturnType<typeof saveStore>;
