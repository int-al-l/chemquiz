// Who sees what. Personal decks and folders open by a link, as before; those of a group open only to its people,
// unless they are shown in Explore.
import type {DB} from './db.ts';

export type Role = 'owner' | 'editor' | 'member';
export type Kind = 'group' | 'class';
export interface Group {id: string; code: string; name: string; kind: Kind; join_role: 'editor' | 'member'}
export interface Place {id: string; name: string; kind: Kind; role: Role}
/** For lists: the first group, and how many more have it. */
export const placeName = (all: Place[]) => all[0]?.name.replace(/(\d) /g, '$1\u00a0').concat(all.length > 1 ? `\u00a0+${all.length - 1}` : '');

const inGroup = (group: string) => `EXISTS (SELECT 1 FROM group_members m WHERE m.group_id = ${group} AND m.user_id = @u)`;
/** A deck shown to a group by its author is not shown to everybody together with a folder of that group. */
const forAll = (f: string, d: string) => `(${f}.group_id IS NULL OR ${d}.group_id IS NOT NULL OR ${d}.public = 1)`;
/** SQL: the deck `d` is open to the person @u as far as groups are concerned. */
export const OPEN_DECK = `(d.group_id IS NULL OR (d.deleted = 0 AND (d.public = 1 OR ${inGroup('d.group_id')}
  OR EXISTS (SELECT 1 FROM folder_decks y JOIN folders z ON z.id = y.folder_id WHERE y.deck_id = d.id AND z.public = 1 AND z.deleted = 0))))`;
/** SQL: the folder `f` is open to @u. */
export const OPEN_FOLDER = `(f.group_id IS NULL OR (f.deleted = 0 AND (f.public = 1 OR ${inGroup('f.group_id')})))`;
/** SQL: a deck `d` inside the folder `f`, for @u. */
export const IN_FOLDER = `(${forAll('f', 'd')} OR ${inGroup('f.group_id')})`;
export const FOR_ALL = forAll('f', 'd');
/** SQL: decks @u has through groups. */
export const GROUP_DECKS = `SELECT d.id FROM decks d JOIN group_members m ON m.group_id = d.group_id AND m.user_id = @u WHERE d.deleted = 0
  UNION SELECT d.id FROM group_shares s JOIN group_members m ON m.group_id = s.group_id AND m.user_id = @u JOIN decks d ON d.id = s.item_id
    WHERE s.kind = 'deck' AND s.removed_at IS NULL AND d.deleted = 0`;

export function access(db: DB) {
  const roleOf = db.prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?');
  const role = (group: string | null, userId: number | undefined) => (group && userId ? (roleOf.get(group, userId) as {role: Role} | undefined)?.role ?? null : null);
  const canEdit = (group: string | null, userId: number | undefined) => { const r = role(group, userId); return r === 'owner' || r === 'editor'; };
  const place = db.prepare(`SELECT g.id, g.name, g.kind, m.role FROM groups g JOIN group_members m ON m.group_id = g.id AND m.user_id = ? WHERE g.id = ?`);
  const shares = db.prepare(`SELECT g.id, g.name, g.kind, m.role FROM group_shares s JOIN groups g ON g.id = s.group_id JOIN group_members m ON m.group_id = g.id AND m.user_id = ?
    WHERE s.kind = ? AND s.item_id = ? AND s.removed_at IS NULL ORDER BY s.at`);
  return {
    role, canEdit,
    /** Groups in which this person sees the item: its own group, or those it is shown to. */
    places: (kind: 'deck' | 'quiz' | 'folder', item: {id: string; group_id: string | null}, userId: number | undefined): Place[] => {
      if (!userId) return [];
      if (item.group_id) return [place.get(userId, item.group_id) as Place | undefined].filter((x) => !!x);
      return kind === 'folder' ? [] : shares.all(userId, kind, item.id) as Place[];
    },
  };
}
export type Access = ReturnType<typeof access>;
