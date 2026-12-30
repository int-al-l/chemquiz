// Folders: one level, a deck is in one own folder or in none. Those who save someone's folder keep the list
// of decks they have accepted; when the author changes it, they are offered the update.
import type {undoStore} from './undo.ts';
import {localFolder} from './catalog.ts';
import {randomBytes} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import type {DB} from './db.ts';
import {FOR_ALL, IN_FOLDER, OPEN_DECK, OPEN_FOLDER} from './access.ts';
import type {Access, Place} from './access.ts';
import {showing} from './saves.ts';
import type {SaveStore, Showing} from './saves.ts';
import {dropFolderDecks, setDeckPace, setFolderPace} from './pace.ts';
import {deckStats, planOf} from './study.ts';
import type {User} from './study.ts';

import {iconSchema} from './icon.ts';
export interface Folder {icon: string | number; id: string; owner_id: number | null; author: string; name: string; public: number; deleted: number; created_at: number; group_id: string | null}
export interface Brief {id: string; name: string; icon: number | string; total: number}
interface Tools {
  need: (req: FastifyRequest, reply: FastifyReply) => User | null;
  /** The person, if there is one: pages of folders open for guests too. */
  who: (req: FastifyRequest, reply: FastifyReply) => User | null;
  brief: (id: string, ru: boolean) => Brief | undefined;
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** `quizzesOf`: the quizzes of a folder that this person can open. */
export function folderStore(db: DB, groups: Access, saves: SaveStore, quizzesOf: (f: Folder, u: User | null) => string[]) {
  const ids = (sql: string) => { const q = db.prepare(sql); return (...p: unknown[]) => (q.all(...p) as {id: string}[]).map((r) => r.id); };
  const row = (id: string) => db.prepare('SELECT * FROM folders WHERE id = ?').get(id) as Folder | undefined;
  const saved = (u: User | null, id: string) => !!u && !!db.prepare('SELECT 1 FROM saved_folders WHERE user_id = ? AND folder_id = ?').get(u.id, id);
  /** Decks in the folder now. A deleted deck is there only for those who have it. */
  const now = ids(`SELECT x.deck_id id FROM folder_decks x JOIN decks d ON d.id = x.deck_id JOIN folders f ON f.id = x.folder_id WHERE x.folder_id = @folder AND (d.deleted = 0
    OR EXISTS (SELECT 1 FROM saved s WHERE s.user_id = @u AND s.deck_id = d.id) OR EXISTS (SELECT 1 FROM saved_folder_decks s WHERE s.user_id = @u AND s.deck_id = d.id))
    AND ${OPEN_DECK} AND ${IN_FOLDER} ORDER BY x.position, x.rowid`);
  const current = (id: string, u: User | null) => now({folder: id, u: u?.id ?? 0});
  const kept = ids(`SELECT d.id FROM saved_folder_decks x JOIN decks d ON d.id = x.deck_id WHERE x.user_id = @u AND x.folder_id = @folder AND ${OPEN_DECK} ORDER BY x.position, x.rowid`);
  const accepted = (userId: number, folder: string) => kept({u: userId, folder});
  const entries = (u: User, id: string) => db.prepare(`SELECT x.deck_id id, COALESCE(x.original_id, x.deck_id) original
    FROM saved_folder_decks x JOIN decks d ON d.id = x.deck_id WHERE x.user_id = @u AND x.folder_id = @folder AND ${OPEN_DECK}`)
    .all({u: u.id, folder: id}) as {id: string; original: string}[];
  const details = (f: Folder, u: User | null, ru: boolean) => {
    const original = localFolder({id: f.id, name: f.name, icon: f.icon}, ru);
    const personal = u && db.prepare('SELECT name, icon FROM saved_folders WHERE user_id = ? AND folder_id = ?').get(u.id, f.id) as {name: string | null; icon: number | string | null} | null | undefined;
    return personal?.name ? {id: f.id, name: personal.name, icon: personal.icon ?? f.icon} : original;
  };
  /** The folder belongs to a group of this person. They see it as it is now and do not save it. */
  const member = (f: Folder, u: User | null) => !!groups.role(f.group_id, u?.id);
  /** What this person has in the folder. */
  const decks = (f: Folder, u: User | null) => (u && !member(f, u) && saved(u, f.id) ? accepted(u.id, f.id) : current(f.id, u));
  const update = (f: Folder, u: User) => !f.deleted && !same(entries(u, f.id).map((d) => d.original), current(f.id, u));
  /** Hides a copy of a deck with its progress until the person saves it again. */
  const hide = (userId: number, deck: string) => {
    db.prepare('UPDATE decks SET deleted = 1, unsaved_at = ? WHERE id = ? AND owner_id = ?').run(Date.now(), deck, userId);
    setDeckPace(db, userId, deck, 0);
  };
  /** Takes a saved folder out. Decks the person has edited in it go with it and are remembered. */
  const forget = (userId: number, id: string) => {
    const edited = db.prepare(`SELECT d.id, d.counted, x.original_id FROM saved_folder_decks x JOIN decks d ON d.id = x.deck_id WHERE x.user_id = ? AND x.folder_id = ? AND x.original_id IS NOT NULL AND d.owner_id = x.user_id AND d.deleted = 0`)
      .all(userId, id) as {id: string; counted: number; original_id: string}[];
    db.prepare('DELETE FROM saved_folder_decks WHERE user_id = ? AND folder_id = ?').run(userId, id);
    for (const d of edited) {
      db.prepare('INSERT OR REPLACE INTO folder_copies (user_id, folder_id, original_id, deck_id) VALUES (?,?,?,?)').run(userId, id, d.original_id, d.id);
      if (!d.counted && !db.prepare('SELECT 1 FROM saved_folder_decks WHERE user_id = ? AND deck_id = ?').get(userId, d.id)) hide(userId, d.id);
    }
  };
  /** The folder is saved again: the decks edited in it come back to their places. */
  const recall = (userId: number, id: string) => {
    const list = db.prepare(`SELECT c.original_id, d.id, d.deleted FROM folder_copies c JOIN decks d ON d.id = c.deck_id JOIN saved_folder_decks x ON x.user_id = c.user_id AND x.folder_id = c.folder_id AND x.deck_id = c.original_id
      WHERE c.user_id = ? AND c.folder_id = ? AND d.owner_id = c.user_id AND (d.deleted = 0 OR d.unsaved_at IS NOT NULL)`).all(userId, id) as {original_id: string; id: string; deleted: number}[];
    for (const d of list) {
      if (d.deleted) {
        // If the deck was saved on its own meanwhile, there is already a copy that keeps its link to the original.
        const other = db.prepare('SELECT 1 FROM decks a JOIN decks b ON b.owner_id = a.owner_id AND b.source_id = a.source_id AND b.deleted = 0 WHERE a.id = ?').get(d.id);
        db.prepare('UPDATE decks SET deleted = 0, unsaved_at = NULL, counted = 0, source_id = CASE WHEN ? THEN NULL ELSE source_id END WHERE id = ?').run(other ? 1 : 0, d.id);
      }
      db.prepare('UPDATE saved_folder_decks SET deck_id = ?, original_id = ? WHERE user_id = ? AND folder_id = ? AND deck_id = ?').run(d.id, d.original_id, userId, id, d.original_id);
    }
    db.prepare('DELETE FROM folder_copies WHERE user_id = ? AND folder_id = ?').run(userId, id);
  };
  const accept = (userId: number, id: string, list: string[]) => {
    const edited = new Map((db.prepare('SELECT original_id, deck_id FROM saved_folder_decks WHERE user_id = ? AND folder_id = ? AND original_id IS NOT NULL')
      .all(userId, id) as {original_id: string; deck_id: string}[]).map((d) => [d.original_id, d.deck_id]));
    db.prepare('DELETE FROM saved_folder_decks WHERE user_id = ? AND folder_id = ?').run(userId, id);
    const ins = db.prepare('INSERT INTO saved_folder_decks (user_id, folder_id, deck_id, position, original_id) VALUES (?,?,?,?,?)');
    list.forEach((d, i) => { const personal = edited.get(d); ins.run(userId, id, personal ?? d, i, personal ? d : null); });
  };
  const mine = (u: User, ru: boolean) => (db.prepare(`SELECT * FROM folders f WHERE ((owner_id = @u AND deleted = 0) OR id IN (SELECT folder_id FROM saved_folders WHERE user_id = @u)
    OR (deleted = 0 AND group_id IN (SELECT group_id FROM group_members WHERE user_id = @u)))
    AND ${OPEN_FOLDER} ORDER BY by_name(name), id`).all({u: u.id}) as Folder[]).map((f) => {
    const own = f.owner_id === u.id;
    return {...details(f, member(f, u) ? null : u, ru), author: f.author, own, group: groups.places('folder', f, u.id)[0]?.name, tags: saves.subjects('folder', f), quizzes: quizzesOf(f, u), at: f.created_at, update: !own && !member(f, u) && update(f, u), decks: decks(f, u)};
  });
  /** Folders of Explore, the most saved first; empty ones are not shown. Those the person has saved stay there too. */
  const explore = (u: User | null) => (db.prepare(`SELECT f.*, (SELECT COUNT(*) FROM saved_folders s WHERE s.folder_id = f.id) n FROM folders f
    WHERE f.public = 1 AND f.deleted = 0 ORDER BY n DESC, f.created_at`).all() as Folder[]).filter((f) => !u || (f.owner_id !== u.id && !member(f, u)))
    .map((f) => ({id: f.id, icon: f.icon, name: f.name, author: f.author, own: false, update: false, decks: current(f.id, u), quizzes: quizzesOf(f, u), ...saves.marks('folder', f), saved: saved(u, f.id)})).filter((f) => f.decks.length + f.quizzes.length);
  /** Is the deck shown to everybody inside a folder of Explore? */
  const inPublic = (deck: string) => !!db.prepare('SELECT 1 FROM folder_decks x JOIN folders f ON f.id = x.folder_id JOIN decks d ON d.id = x.deck_id WHERE x.deck_id = ? AND f.public = 1 AND f.deleted = 0 AND ' + FOR_ALL).get(deck);
  /** Only own decks and decks saved one by one can be put into own folders. */
  const movable = (u: User, deck: string) => !!db.prepare('SELECT 1 FROM decks WHERE id = @d AND owner_id = @u AND deleted = 0 UNION SELECT 1 FROM saved s JOIN decks d ON d.id = s.deck_id WHERE s.user_id = @u AND s.deck_id = @d AND (d.group_id IS NULL OR (d.public = 1 AND d.group_id NOT IN (SELECT group_id FROM group_members WHERE user_id = @u)))').get({d: deck, u: u.id});
  const takeOut = (userId: number, deck: string) => db.prepare('DELETE FROM folder_decks WHERE deck_id = ? AND folder_id IN (SELECT id FROM folders WHERE owner_id = ?)').run(deck, userId);
  const put = (u: User, folder: string, deck: string) => {
    if (db.prepare('SELECT 1 FROM folder_decks WHERE folder_id = ? AND deck_id = ?').get(folder, deck)) return;
    takeOut(u.id, deck);
    db.prepare('INSERT INTO folder_decks (folder_id, deck_id, position) VALUES (?,?,(SELECT COALESCE(MAX(position), -1) + 1 FROM folder_decks WHERE folder_id = ?))').run(folder, deck, folder);
  };
  /** The same for quizzes: own ones and saved copies. A quiz is in one folder, as a deck is. */
  const ownQuiz = (u: User, quiz: string) => !!db.prepare('SELECT 1 FROM tests WHERE id = ? AND owner_id = ? AND deleted = 0').get(quiz, u.id);
  const takeQuizOut = (quiz: string) => db.prepare('DELETE FROM folder_tests WHERE test_id = ?').run(quiz);
  const putQuiz = (folder: string, quiz: string) => {
    if (db.prepare('SELECT 1 FROM folder_tests WHERE folder_id = ? AND test_id = ?').get(folder, quiz)) return;
    takeQuizOut(quiz);
    db.prepare('INSERT INTO folder_tests VALUES (?,?,(SELECT COALESCE(MAX(position), -1) + 1 FROM folder_tests WHERE folder_id = ?))').run(folder, quiz, folder);
  };
  /** The folder to go back to from a deck: an own one, a saved one or one of Explore. */
  const holding = (deck: string, u: User | null) => {
    const r = db.prepare(`SELECT f.id, 0 k FROM folder_decks x JOIN folders f ON f.id = x.folder_id WHERE x.deck_id = @d AND f.owner_id = @u AND f.deleted = 0
      UNION SELECT f.id, 1 FROM folder_decks x JOIN folders f ON f.id = x.folder_id JOIN group_members m ON m.group_id = f.group_id AND m.user_id = @u WHERE x.deck_id = @d AND f.deleted = 0
      UNION SELECT f.id, 2 FROM saved_folder_decks x JOIN folders f ON f.id = x.folder_id WHERE x.deck_id = @d AND x.user_id = @u AND ${OPEN_FOLDER}
      UNION SELECT f.id, 3 FROM folder_decks x JOIN folders f ON f.id = x.folder_id JOIN decks d ON d.id = x.deck_id WHERE x.deck_id = @d AND f.public = 1 AND f.deleted = 0 AND ${FOR_ALL} ORDER BY k LIMIT 1`).get({d: deck, u: u?.id ?? 0}) as {id: string; k: number} | undefined;
    return r ? {id: r.id, own: r.k === 0, group: r.k === 1} : null;
  };
  const visible = (id: string, u: User | null) => { const f = row(id); return f && (f.group_id ? !f.deleted && (!!f.public || member(f, u)) : !f.deleted || saved(u, id)) ? f : undefined; };
  return {quizzes: quizzesOf, row, member, saved, current, accepted, decks, accept, hide, forget, recall, entries, details, mine, explore, inPublic, movable, takeOut, put, ownQuiz, takeQuizOut, putQuiz, visible, holding};
}

export function folderRoutes(app: FastifyInstance, db: DB, f: ReturnType<typeof folderStore>, {need, who, brief, quizzes, groups, saves, undo}: Tools & {quizzes: (f: Folder, u: User | null, ru: boolean) => object[]; groups: Access; saves: SaveStore; undo: ReturnType<typeof undoStore>}) {
  const idOf = (req: FastifyRequest) => (req.params as {id: string}).id;
  const body = (properties: Record<string, object>, required = Object.keys(properties)) => ({schema: {body: {type: 'object', required, properties}}});
  const name = {type: 'string', minLength: 1, maxLength: 80}, list = {type: 'array', maxItems: 500, items: {type: 'string'}};
  const own = (req: FastifyRequest, reply: FastifyReply) => {
    const u = need(req, reply); if (!u) return null;
    const x = f.row(idOf(req));
    if (!x || x.deleted) { reply.code(404).send({error: 'Folder not found'}); return null; }
    if (x.group_id ? !groups.canEdit(x.group_id, u.id) : x.owner_id !== u.id) { reply.code(f.visible(x.id, u) ? 403 : 404).send({error: f.visible(x.id, u) ? 'Not your folder' : 'Folder not found'}); return null; }
    return {u, x};
  };
  app.get('/api/folders/:id', (req, reply) => {
    const u = who(req, reply);
    const x = f.visible(idOf(req), u);
    if (!x) return reply.code(404).send({error: 'Folder not found'});
    const isOwn = !!u && x.owner_id === u.id, member = f.member(x, u), saved = !member && f.saved(u, x.id);
    const group: Place | null = groups.places('folder', x, u?.id)[0] ?? null;
    const ru = req.headers['x-lang'] === 'ru', marks = saves.marks('folder', x);
    const mine = u && (isOwn || member || saved), plan = mine ? planOf(db, u) : null;
    const full = (id: string) => ({...brief(id, ru)!, stats: mine ? deckStats(db, u, id, undefined, plan!) : null});
    const has = f.decks(x, u), cur = f.current(x.id, u);
    const entries = saved ? f.entries(u!, x.id) : [];
    const changes = saved && !x.deleted && !same(entries.map((d) => d.original), cur)
      ? {added: cur.filter((d) => !entries.some((e) => e.original === d)).map((d) => brief(d, ru)), removed: entries.filter((d) => !cur.includes(d.original)).map((d) => d.id), decks: cur} : null;
    // What its decks bring a day by themselves; those ruled by another folder bring nothing here.
    const sum = () => has.reduce((n, d) => n + ((plan!.ruler.get(d)?.id ?? x.id) === x.id ? plan!.own.get(d) ?? 0 : 0), 0);
    const pace = mine ? {n: [...plan!.ruler.values()].find((r) => r.id === x.id)?.n ?? 0, sum: sum(), perDay: plan!.perDay} : null;
    const first = has.length ? db.prepare('SELECT id, name, description, images FROM cards WHERE deck_id = ? ORDER BY position LIMIT 1').get(has[0]) as {images: string} | undefined : undefined;
    reply.send({...f.details(x, saved ? u : null, ru), author: x.author, own: isOwn, group, saved, public: !!x.public, ours: marks.ours, saves: x.public ? marks.saves : 0, tags: saves.tags('folder', x), decks: has.map(full), quizzes: quizzes(x, u, ru), changes, pace, sample: first ? {...first, images: JSON.parse(first.images)} : null});
  });
  app.post('/api/folders', body({name, icon: iconSchema, deck: {type: 'string'}, decks: list, quizzes: list}, ['name']), (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {name: string; icon?: number | string; deck?: string; decks?: string[]; quizzes?: string[]};
    if (!b.name.trim()) return reply.code(400).send({error: 'Enter a folder name'});
    const id = randomBytes(8).toString('base64url'), t = Date.now();
    db.transaction(() => {
      db.prepare('INSERT INTO folders (id, owner_id, author, name, icon, created_at) VALUES (?,?,?,?,?,?)').run(id, u.id, u.name, b.name.trim(), b.icon ?? 29, t);
      for (const d of b.decks ?? (b.deck ? [b.deck] : [])) if (f.movable(u, d)) f.put(u, id, d);
      for (const q of b.quizzes ?? []) if (f.ownQuiz(u, q)) f.putQuiz(id, q);
    })();
    reply.code(201).send({id});
  });
  app.put('/api/folders/:id', body({name, icon: iconSchema}, ['name']), (req, reply) => {
    const {name, icon} = req.body as {name: string; icon?: number | string};
    const n = name.trim();
    const u = need(req, reply); if (!u) return;
    const x = f.visible(idOf(req), u);
    if (x && !f.member(x, u) && f.saved(u, x.id)) {
      if (!n) return reply.code(400).send({error: 'Enter a folder name'});
      db.prepare('UPDATE saved_folders SET name = ?, icon = COALESCE(?, icon) WHERE user_id = ? AND folder_id = ?').run(n, icon ?? null, u.id, x.id);
      return reply.send({ok: true});
    }
    const o = own(req, reply); if (!o) return;
    if (!n) return reply.code(400).send({error: 'Enter a folder name'});
    db.prepare('UPDATE folders SET name = ?, icon = ? WHERE id = ?').run(n, icon ?? o.x.icon, o.x.id);
    reply.send({ok: true});
  });
  /** The whole list at once: the window shows all decks and quizzes with ticks. */
  app.put('/api/folders/:id/decks', body({decks: list, quizzes: list}, ['decks']), (req, reply) => {
    const o = own(req, reply); if (!o) return;
    // In a group two people may do this at once, so there decks are put and taken one by one.
    if (o.x.group_id) return reply.code(400).send({error: 'Something went wrong'});
    const b = req.body as {decks: string[]; quizzes?: string[]}, want = [...new Set(b.decks)].filter((d) => f.movable(o.u, d)), asked = b.quizzes && [...new Set(b.quizzes)].filter((q) => f.ownQuiz(o.u, q));
    db.transaction(() => {
      for (const d of f.current(o.x.id, o.u)) if (!want.includes(d)) f.takeOut(o.u.id, d);
      for (const d of want) f.put(o.u, o.x.id, d);
      if (!asked) return;
      for (const {id} of db.prepare('SELECT test_id id FROM folder_tests WHERE folder_id = ?').all(o.x.id) as {id: string}[]) if (!asked.includes(id)) f.takeQuizOut(id);
      for (const q of asked) f.putQuiz(o.x.id, q);
    })();
    reply.send({ok: true});
  });
  app.delete('/api/folders/:id', (req, reply) => {
    const o = own(req, reply); if (!o) return;
    // The list of decks waits with the folder in case the person takes it back; the decks stay in the group.
    if (o.x.group_id) { db.prepare('UPDATE folders SET deleted = 1, trashed_at = ? WHERE id = ?').run(Date.now(), o.x.id); return reply.send({ok: true}); }
    const kept = db.prepare('SELECT 1 FROM saved_folders WHERE folder_id = ?').get(o.x.id);
    undo.keep('folder', o.x.id, o.u.id);
    if (kept) db.transaction(() => { db.prepare('UPDATE folders SET deleted = 1, public = 0 WHERE id = ?').run(o.x.id); db.prepare('DELETE FROM folder_decks WHERE folder_id = ?').run(o.x.id); db.prepare('DELETE FROM folder_tests WHERE folder_id = ?').run(o.x.id); setFolderPace(db, o.u.id, o.x.id, 0); })();
    else db.prepare('DELETE FROM folders WHERE id = ?').run(o.x.id);
    reply.send({ok: true});
  });
  app.post('/api/folders/:id/restore', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    if (!undo.back('folder', (req.params as {id: string}).id, u.id)) return reply.code(404).send({error: 'Folder not found'});
    reply.send({ok: true});
  });
  app.put('/api/folders/:id/public', showing, (req, reply) => {
    const o = own(req, reply); if (!o) return;
    if (o.x.group_id && groups.role(o.x.group_id, o.u.id) !== 'owner') return reply.code(403).send({error: 'Only the owner can do this'});
    const b = req.body as Showing;
    db.transaction(() => { saves.setTags('folder', o.x.id, b.tags); db.prepare('UPDATE folders SET public = ? WHERE id = ?').run(b.public ? 1 : 0, o.x.id); })();
    reply.send({ok: true});
  });
  app.put('/api/folders/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const x = f.visible(idOf(req), u);
    if (!x) return reply.code(404).send({error: 'Folder not found'});
    if (x.owner_id !== u.id && !f.member(x, u) && !f.saved(u, x.id)) db.transaction(() => {
      const cur = f.current(x.id, u);
      db.prepare('INSERT INTO saved_folders (user_id, folder_id, at) VALUES (?,?,?)').run(u.id, x.id, Date.now());
      f.accept(u.id, x.id, cur);
      f.recall(u.id, x.id);
    })();
    reply.send({ok: true});
  });
  /** One number for the folder, or numbers of its decks. 0 for an own folder leaves the numbers of decks, 0 for a saved one takes it out of Study. */
  app.put('/api/folders/:id/pace', {schema: {body: {type: 'object', properties: {n: {type: 'integer', minimum: 0, maximum: 999},
    decks: {type: 'array', maxItems: 500, items: {type: 'object', required: ['id', 'n'], properties: {id: {type: 'string'}, n: {type: 'integer', minimum: 0, maximum: 999}}}}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const x = f.visible(idOf(req), u), own = !!x && (x.owner_id === u.id || f.member(x, u));
    if (!x || (!own && !f.saved(u, x.id))) return reply.code(404).send({error: 'Folder not found'});
    const b = req.body as {n?: number; decks?: {id: string; n: number}[]}, has = f.decks(x, u);
    db.transaction(() => {
      setFolderPace(db, u.id, x.id, b.n ?? 0);
      if (b.decks) for (const d of b.decks) { if (has.includes(d.id)) setDeckPace(db, u.id, d.id, d.n); }
      else if (!own) dropFolderDecks(db, u.id, x.id);
    })();
    reply.send({ok: true});
  });
  app.delete('/api/folders/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    db.transaction(() => { dropFolderDecks(db, u.id, idOf(req)); setFolderPace(db, u.id, idOf(req), 0); f.forget(u.id, idOf(req)); db.prepare('DELETE FROM saved_folders WHERE user_id = ? AND folder_id = ?').run(u.id, idOf(req)); })();
    reply.send({ok: true});
  });
  /** The person agrees to the list they have seen. If the author has changed it since, they look again. */
  app.post('/api/folders/:id/update', body({decks: list}), (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const x = f.visible(idOf(req), u);
    if (!x || x.deleted || !f.saved(u, x.id)) return reply.code(404).send({error: 'Folder not found'});
    const cur = f.current(x.id, u);
    if (!same(cur, (req.body as {decks: string[]}).decks)) return reply.code(409).send({error: 'The folder has changed again'});
    db.transaction(() => f.accept(u.id, x.id, cur))();
    reply.send({ok: true});
  });
  app.put('/api/decks/:id/folder', body({folder: {type: ['string', 'null']}}), (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const deck = idOf(req), to = (req.body as {folder: string | null}).folder;
    if (!f.movable(u, deck)) return reply.code(404).send({error: 'Deck not found'});
    if (to !== null) { const x = f.row(to); if (!x || x.deleted || x.owner_id !== u.id) return reply.code(404).send({error: 'Folder not found'}); }
    db.transaction(() => (to === null ? void f.takeOut(u.id, deck) : f.put(u, to, deck)))();
    reply.send({ok: true});
  });
  app.put('/api/tests/:id/folder', body({folder: {type: ['string', 'null']}}), (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const quiz = idOf(req), to = (req.body as {folder: string | null}).folder;
    if (!f.ownQuiz(u, quiz)) return reply.code(404).send({error: 'Quiz not found'});
    if (to !== null) { const x = f.row(to); if (!x || x.deleted || x.owner_id !== u.id) return reply.code(404).send({error: 'Folder not found'}); }
    db.transaction(() => (to === null ? void f.takeQuizOut(quiz) : f.putQuiz(to, quiz)))();
    reply.send({ok: true});
  });
}
