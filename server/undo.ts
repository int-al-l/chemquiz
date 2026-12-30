// Undo of a deletion. A deck, a folder or a quiz goes away for good, with everything that hangs on it; its rows are kept for a day,
// so the person who deleted it by mistake gets it back with the progress, the folders and the groups.
import type {DB} from './db.ts';

export const UNDO_MS = 86_400_000;
type Kind = 'deck' | 'quiz' | 'folder';
const CARDS = 'card_id IN (SELECT id FROM cards WHERE deck_id = @id)';
/** In this order the rows can be put back: first what others refer to. */
const HANGS: Record<Kind, [table: string, where: string][]> = {
  deck: [['decks', 'id = @id'], ['cards', 'deck_id = @id'], ['progress', CARDS], ['card_history', CARDS], ...['saved', 'folder_decks', 'saved_folder_decks', 'deck_pace', 'opened', 'folder_copies'].map((t): [string, string] => [t, 'deck_id = @id']), ['group_shares', "kind = 'deck' AND item_id = @id"]],
  folder: [['folders', 'id = @id'], ['folder_decks', 'folder_id = @id'], ['folder_tests', 'folder_id = @id'], ['folder_pace', 'folder_id = @id']],
  quiz: [['tests', 'id = @id'], ...['quiz_results', 'quiz_tries', 'quiz_filing', 'folder_tests'].map((t): [string, string] => [t, 'test_id = @id']), ['group_shares', "kind = 'quiz' AND item_id = @id"]],
};
type Row = Record<string, unknown>;

export function undoStore(db: DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS undo (
    kind TEXT NOT NULL, id TEXT NOT NULL, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, at INTEGER NOT NULL, rows TEXT NOT NULL, PRIMARY KEY (kind, id))`);
  return {
    /** Before the deletion, in the same transaction. */
    keep(kind: Kind, id: string, user: number, now = Date.now()) {
      db.prepare('DELETE FROM undo WHERE at < ?').run(now - UNDO_MS);
      const rows = HANGS[kind].map(([table, where]) => [table, db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all({id})]);
      db.prepare('INSERT OR REPLACE INTO undo VALUES (?,?,?,?,?)').run(kind, id, user, now, JSON.stringify(rows));
    },
    /** False: there is nothing to put back, or it was deleted by somebody else. */
    back: (kind: Kind, id: string, user: number, now = Date.now()) => db.transaction(() => {
      const kept = db.prepare('SELECT rows FROM undo WHERE kind = ? AND id = ? AND user_id = ? AND at > ?').get(kind, id, user, now - UNDO_MS) as {rows: string} | undefined;
      if (!kept) return false;
      const [[root, [first]], ...rest] = JSON.parse(kept.rows) as [string, Row[]][];
      const put = (table: string, r: Row) => db.prepare(`INSERT OR IGNORE INTO ${table} (${Object.keys(r).join(', ')}) VALUES (${Object.keys(r).map(() => '?').join(', ')})`).run(...Object.values(r));
      // Somebody else has it in their library: then the row has only been hidden.
      if (db.prepare(`SELECT 1 FROM ${root} WHERE id = ?`).get(id)) db.prepare(`UPDATE ${root} SET deleted = 0, public = ? WHERE id = ?`).run(first.public, id);
      else put(root, first);
      // A folder, a group or a person may have gone in the meantime.
      for (const [table, list] of rest) for (const r of list) { try { put(table, r); } catch (e) { if (!String((e as {code?: string}).code).startsWith('SQLITE_CONSTRAINT')) throw e; } }
      db.prepare('DELETE FROM undo WHERE kind = ? AND id = ?').run(kind, id);
      return true;
    })(),
  };
}
