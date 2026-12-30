// Groups and classes: people, roles, materials, and the progress of a class.
import {randomBytes, randomInt} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import {MAX_TEST_QUESTIONS, finished, isReady} from '../shared/test.ts';
import type {TestQuestion} from '../shared/test.ts';
import {byName} from '../shared/quiz.ts';
import type {Access, Group, Role} from './access.ts';
import type {DB} from './db.ts';
import {beginHistory} from './deckSync.ts';
import type {Brief, folderStore} from './folders.ts';
import {LEARNED_DAYS} from './srs.ts';
import type {User} from './study.ts';

interface Done {deck: string; n: number; working: number}
type Item = 'deck' | 'quiz' | 'folder';
const TABLE = {deck: 'decks', quiz: 'tests', folder: 'folders'} as const;
/** Without letters and digits that look alike. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({length: 6}, () => LETTERS[randomInt(LETTERS.length)]).join('');
const newId = () => randomBytes(8).toString('base64url');
/** A person may look at this many codes a minute: enough for typing mistakes, too few for guessing. */
const TRIES = 20;

type ForGroup = (group: string, id: string, u: User, ru: boolean) => string | null;
export function groupRoutes(app: FastifyInstance, db: DB, groups: Access, {need, folders, brief, gone, deckForGroup, quizForGroup}: {
  need: (req: FastifyRequest, reply: FastifyReply) => User | null; folders: ReturnType<typeof folderStore>;
  brief: (id: string, ru: boolean) => Brief; gone: (userId: number) => void;
  /** Make a copy for the group of what the person has saved in Library; null if it is not there. */
  deckForGroup: ForGroup; quizForGroup: ForGroup;
}) {
  const row = db.prepare('SELECT * FROM groups WHERE id = ?');
  const people = db.prepare(`SELECT u.id, u.name, u.avatar, m.role FROM group_members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ?
    ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, by_name(u.name), u.id`);
  type Person = {id: number; name: string; avatar: number; role: Role};
  /** In a class only students are counted, in a group everybody. */
  const size = (g: Group) => (db.prepare(`SELECT COUNT(*) n FROM group_members WHERE group_id = ? AND (? = 'group' OR role = 'member')`).get(g.id, g.kind) as {n: number}).n;
  const params = (req: FastifyRequest) => req.params as Record<string, string>;
  const body = (properties: Record<string, object>, required = Object.keys(properties)) => ({schema: {body: {type: 'object', additionalProperties: false, required, properties}}});
  const name = {type: 'string', minLength: 1, maxLength: 80}, str = {type: 'string', maxLength: 60};
  /** The person in the group with at least this role. Others do not learn that the group exists. */
  const inside = (req: FastifyRequest, reply: FastifyReply, least: Role = 'member') => {
    const u = need(req, reply); if (!u) return null;
    const g = row.get(params(req).id) as Group | undefined, role = g ? groups.role(g.id, u.id) : null;
    if (!g || !role) { reply.code(404).send({error: 'Group not found'}); return null; }
    if ((least === 'owner' && role !== 'owner') || (least === 'editor' && role === 'member')) { reply.code(403).send({error: least === 'owner' ? 'Only the owner can do this' : 'Only editors can do this'}); return null; }
    return {u, g, role};
  };
  const withCode = <T>(f: (code: string) => T): T => {
    for (let i = 0; ; i++) try { return f(newCode()); } catch (e) { if (i > 5 || !String((e as {code?: string}).code).startsWith('SQLITE_CONSTRAINT')) throw e; }
  };

  const DECKS = `SELECT id FROM decks WHERE group_id = @g AND deleted = 0 UNION SELECT d.id FROM group_shares s JOIN decks d ON d.id = s.item_id WHERE s.group_id = @g AND s.kind = 'deck' AND s.removed_at IS NULL AND d.deleted = 0`;
  const QUIZZES = `SELECT id FROM tests WHERE group_id = @g AND deleted = 0 UNION SELECT t.id FROM group_shares s JOIN tests t ON t.id = s.item_id WHERE s.group_id = @g AND s.kind = 'quiz' AND s.removed_at IS NULL AND t.deleted = 0`;
  /** Learned cards, and those a person has begun and does not know yet: it takes weeks to learn a card, and the teacher sees the work before that. */
  const learned = db.prepare(`SELECT c.deck_id deck, SUM(p.interval >= ${LEARNED_DAYS}) n, SUM(p.interval < ${LEARNED_DAYS}) working FROM progress p JOIN cards c ON c.id = p.card_id WHERE p.user_id = @u AND c.deleted_at IS NULL AND c.deck_id IN (${DECKS}) GROUP BY c.deck_id`);

  app.get('/api/groups', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const list = db.prepare('SELECT g.*, m.role FROM groups g JOIN group_members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY m.at DESC, g.rowid DESC').all(u.id) as (Group & {role: Role})[];
    reply.send({groups: list.map((g) => ({id: g.id, name: g.name, kind: g.kind, role: g.role, people: size(g)}))});
  });
  app.post('/api/groups', body({name, kind: {enum: ['group', 'class']}}), (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {name: string; kind: 'group' | 'class'}, id = newId(), now = Date.now();
    if (!b.name.trim()) return reply.code(400).send({error: b.kind === 'class' ? 'Enter a class name' : 'Enter a group name'});
    withCode((code) => db.transaction(() => {
      db.prepare('INSERT INTO groups (id, code, name, kind, join_role, created_at) VALUES (?,?,?,?,?,?)').run(id, code, b.name.trim(), b.kind, b.kind === 'class' ? 'member' : 'editor', now);
      db.prepare("INSERT INTO group_members VALUES (?,?,'owner',?)").run(id, u.id, now);
    })());
    reply.code(201).send({id});
  });

  // ---- joining
  const tries = new Map<number | string, {n: number; until: number}>();
  const byCode = (who: number, raw: string, reply: FastifyReply) => {
    const now = Date.now(), t = tries.get(who);
    if (tries.size > 5000) tries.clear();
    if (!t || t.until < now) tries.set(who, {n: 1, until: now + 60_000});
    else if (++t.n > TRIES) { reply.code(429).send({error: 'Too many tries. Wait a minute'}); return null; }
    const g = db.prepare('SELECT * FROM groups WHERE code = ?').get(raw.trim().toUpperCase()) as Group | undefined;
    if (!g) reply.code(404).send({error: 'No group with this code'});
    return g ?? null;
  };
  app.get('/api/invites/:code', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const g = byCode(u.id, params(req).code, reply); if (!g) return;
    const owner = (people.all(g.id) as Person[]).find((p) => p.role === 'owner');
    reply.send({id: g.id, name: g.name, kind: g.kind, owner: owner?.name ?? '', people: size(g), joined: !!groups.role(g.id, u.id)});
  });
  // Before the sign-in: which class it is, and nothing about its people.
  app.get('/api/invites/:code/name', (req, reply) => {
    // A whole class opens the link from one address at once, so only wrong codes count here.
    const now = Date.now(), old = tries.get(`ip ${req.ip}`), t = old && old.until > now ? old : {n: 0, until: now + 60_000};
    if (t.n >= 5 * TRIES) return reply.code(429).send({error: 'Too many tries. Wait a minute'});
    const g = db.prepare('SELECT name, kind FROM groups WHERE code = ?').get(params(req).code.trim().toUpperCase()) as Pick<Group, 'name' | 'kind'> | undefined;
    if (g) return reply.send(g);
    if (tries.size > 5000) tries.clear();
    tries.set(`ip ${req.ip}`, {...t, n: t.n + 1}); return reply.code(404).send({error: 'No group with this code'});
  });
  app.post('/api/invites/:code', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const g = byCode(u.id, params(req).code, reply); if (!g) return;
    db.prepare('INSERT OR IGNORE INTO group_members VALUES (?,?,?,?)').run(g.id, u.id, g.kind === 'class' ? 'member' : g.join_role, Date.now());
    reply.send({id: g.id});
  });

  /** How many students have begun each deck and played each quiz. In a very big class this takes long, so then the answer serves for a minute. */
  const slow = new Map<string, {until: number; begun: Map<string, number>; played: Map<string, number>}>();
  const counts = (g: string) => {
    const start = Date.now(), old = slow.get(g); if (old && old.until > start) return old;
    const count = (sql: string) => new Map((db.prepare(sql).all({g}) as {id: string; n: number}[]).map((r) => [r.id, r.n]));
    const begun = count(`SELECT c.deck_id id, COUNT(DISTINCT p.user_id) n FROM cards c JOIN progress p ON p.card_id = c.id JOIN group_members m ON m.user_id = p.user_id AND m.group_id = @g AND m.role = 'member' WHERE c.deleted_at IS NULL AND c.deck_id IN (${DECKS}) GROUP BY c.deck_id`);
    const played = count(`SELECT r.test_id id, COUNT(*) n FROM quiz_results r JOIN group_members m ON m.user_id = r.user_id AND m.group_id = @g AND m.role = 'member' WHERE r.test_id IN (${QUIZZES}) GROUP BY r.test_id`);
    slow.delete(g); if (Date.now() - start > 150) { if (slow.size > 500) slow.clear(); slow.set(g, {until: Date.now() + 60_000, begun, played}); }
    return {begun, played};
  };

  // ---- the group itself
  app.get('/api/groups/:id', (req, reply) => {
    const a = inside(req, reply); if (!a) return;
    const {u, g, role} = a, edit = role !== 'member', ru = req.headers['x-lang'] === 'ru';
    const authors = new Map((db.prepare(`SELECT d.id, w.name FROM group_shares s JOIN decks d ON d.id = s.item_id JOIN users w ON w.id = d.owner_id WHERE s.group_id = ? AND s.kind = 'deck' AND d.owner_id != ?`).all(g.id, u.id) as {id: string; name: string}[]).map((r) => [r.id, r.name]));
    // What this person has done with the materials: the teacher sees the same in Progress.
    const mine = new Map((learned.all({u: u.id, g: g.id}) as Done[]).map((r) => [r.deck, r]));
    const best = db.prepare('SELECT correct AS "right", total FROM quiz_results WHERE user_id = ? AND test_id = ?');
    // For a teacher: how many students have begun a deck and played a quiz.
    const teaches = g.kind === 'class' && edit, {begun, played} = teaches ? counts(g.id) : {begun: new Map<string, number>(), played: new Map<string, number>()};
    const decks = (db.prepare(`SELECT id FROM (SELECT id, name FROM decks WHERE group_id = @g AND deleted = 0 UNION SELECT d.id, d.name FROM group_shares s JOIN decks d ON d.id = s.item_id
      WHERE s.group_id = @g AND s.kind = 'deck' AND s.removed_at IS NULL AND d.deleted = 0) ORDER BY by_name(name), id`).all({g: g.id}) as {id: string}[]).map(({id}) => ({...brief(id, ru), by: authors.get(id), ...(teaches && {students: begun.get(id) ?? 0}), known: mine.get(id)?.n ?? 0, working: mine.get(id)?.working ?? 0}));
    const list = (db.prepare('SELECT * FROM folders WHERE group_id = ? AND deleted = 0 ORDER BY by_name(name), id').all(g.id) as Parameters<typeof folders.decks>[0][]).map((f) => ({id: f.id, name: f.name, icon: f.icon, decks: folders.decks(f, u)}));
    const quizzes = (db.prepare(`SELECT t.id, t.name, t.total, t.good, t.ready, t.group_id, t.owner_id, w.name who FROM tests t LEFT JOIN users w ON w.id = t.owner_id WHERE t.deleted = 0 AND (t.group_id = @g
      OR t.id IN (SELECT item_id FROM group_shares WHERE group_id = @g AND kind = 'quiz' AND removed_at IS NULL)) ORDER BY by_name(t.name), t.id`).all({g: g.id}) as {id: string; name: string; total: number; good: number; ready: number; group_id: string | null; owner_id: number | null; who: string | null}[])
      .map((t) => ({id: t.id, name: t.name, total: (t.group_id ? edit : t.owner_id === u.id) ? t.total : t.good, ready: !!t.ready, by: t.group_id || t.owner_id === u.id ? undefined : t.who, ...(teaches && {students: played.get(t.id) ?? 0}), ...(g.kind === 'class' && role === 'member' && {best: best.get(u.id, t.id) as {right: number; total: number} | undefined})}));
    reply.send({id: g.id, name: g.name, kind: g.kind, role, people: size(g), ...(edit && {invite: g.code, joinRole: g.join_role}), folders: list, decks, quizzes,
      members: (people.all(g.id) as Person[]).map((p) => ({...p, you: p.id === u.id}))});
  });
  app.patch('/api/groups/:id', body({name, joinRole: {enum: ['editor', 'member']}}, []), (req, reply) => {
    const b = req.body as {name?: string; joinRole?: 'editor' | 'member'};
    const a = inside(req, reply, b.name === undefined ? 'editor' : 'owner'); if (!a) return;
    if (b.name !== undefined && !b.name.trim()) return reply.code(400).send({error: a.g.kind === 'class' ? 'Enter a class name' : 'Enter a group name'});
    if (b.joinRole && a.g.kind === 'class') return reply.code(400).send({error: 'Something went wrong'});
    db.prepare('UPDATE groups SET name = ?, join_role = ? WHERE id = ?').run(b.name?.trim() ?? a.g.name, b.joinRole ?? a.g.join_role, a.g.id);
    reply.send({ok: true});
  });
  /** Things shown by this person leave the group with them. */
  const takeBack = (group: string, userId: number) => {
    for (const [kind, table] of [['deck', 'decks'], ['quiz', 'tests']] as const) {
      const list = (db.prepare(`SELECT s.item_id id FROM group_shares s JOIN ${table} t ON t.id = s.item_id WHERE s.group_id = ? AND s.kind = ? AND t.owner_id = ?`).all(group, kind, userId) as {id: string}[]);
      for (const {id} of list) { if (kind === 'deck') outOfFolders(group, id); db.prepare('DELETE FROM group_shares WHERE group_id = ? AND kind = ? AND item_id = ?').run(group, kind, id); }
    }
  };
  const outOfFolders = (group: string, deck: string) => db.prepare('DELETE FROM folder_decks WHERE deck_id = ? AND folder_id IN (SELECT id FROM folders WHERE group_id = ?)').run(deck, group);
  const putInto = (group: string, folder: string, deck: string) => {
    outOfFolders(group, deck);
    db.prepare('INSERT INTO folder_decks (folder_id, deck_id, position) VALUES (?,?,(SELECT COALESCE(MAX(position), -1) + 1 FROM folder_decks WHERE folder_id = ?))').run(folder, deck, folder);
  };
  app.delete('/api/groups/:id', (req, reply) => {
    const a = inside(req, reply, 'owner'); if (!a) return;
    const {u, g} = a;
    db.transaction(() => {
      // Decks of other people stay with them, not in the folders that go to the owner.
      db.prepare(`DELETE FROM folder_decks WHERE folder_id IN (SELECT id FROM folders WHERE group_id = @g) AND deck_id NOT IN (SELECT id FROM decks WHERE group_id = @g OR owner_id = @u)`).run({g: g.id, u: u.id});
      // The owner's own deck may be in their folder already.
      db.prepare(`DELETE FROM folder_decks WHERE folder_id IN (SELECT id FROM folders WHERE group_id = @g) AND deck_id IN (SELECT x.deck_id FROM folder_decks x JOIN folders f ON f.id = x.folder_id WHERE f.owner_id = @u)`).run({g: g.id, u: u.id});
      for (const table of Object.values(TABLE)) {
        db.prepare(`DELETE FROM ${table} WHERE group_id = ? AND deleted = 1`).run(g.id);
        db.prepare(`UPDATE ${table} SET owner_id = ?, group_id = NULL WHERE group_id = ?`).run(u.id, g.id);
      }
      db.prepare('DELETE FROM groups WHERE id = ?').run(g.id);
    })();
    reply.send({ok: true});
  });

  // ---- people
  app.post('/api/groups/:id/leave', (req, reply) => {
    const a = inside(req, reply); if (!a) return;
    if (a.role === 'owner') return reply.code(400).send({error: 'Choose a new owner first'});
    db.transaction(() => { takeBack(a.g.id, a.u.id); db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(a.g.id, a.u.id); })();
    gone(a.u.id);
    reply.send({ok: true});
  });
  const other = (req: FastifyRequest, reply: FastifyReply) => {
    const a = inside(req, reply, 'owner'); if (!a) return null;
    const id = Number(params(req).person);
    if (id === a.u.id || !groups.role(a.g.id, id)) { reply.code(404).send({error: 'Person not found'}); return null; }
    return {...a, id};
  };
  app.put('/api/groups/:id/people/:person', body({role: {enum: ['owner', 'editor', 'member']}}), (req, reply) => {
    const a = other(req, reply); if (!a) return;
    const {role} = req.body as {role: Role}, set = db.prepare('UPDATE group_members SET role = ? WHERE group_id = ? AND user_id = ?');
    db.transaction(() => { if (role === 'owner') set.run('editor', a.g.id, a.u.id); set.run(role, a.g.id, a.id); })();
    if (role === 'member') gone(a.id);
    reply.send({ok: true});
  });
  /** The old code would let the person come back, so the group gets a new one. */
  app.delete('/api/groups/:id/people/:person', (req, reply) => {
    const a = other(req, reply); if (!a) return;
    withCode((code) => db.transaction(() => {
      takeBack(a.g.id, a.id);
      db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(a.g.id, a.id);
      db.prepare('UPDATE groups SET code = ? WHERE id = ?').run(code, a.g.id);
    })());
    gone(a.id);
    reply.send({ok: true});
  });

  // ---- materials
  const kind = {enum: ['deck', 'quiz', 'folder']};
  const folderHere = (g: Group, id: string | undefined, reply: FastifyReply) => {
    if (!id || db.prepare('SELECT 1 FROM folders WHERE id = ? AND group_id = ? AND deleted = 0').get(id, g.id)) return true;
    reply.code(404).send({error: 'Folder not found'}); return false;
  };
  app.post('/api/groups/:id/new', body({kind, name, folder: str}, ['kind', 'name']), (req, reply) => {
    const a = inside(req, reply, 'editor'); if (!a) return;
    const {u, g} = a, b = req.body as {kind: Item; name: string; folder?: string}, id = newId(), now = Date.now(), n = b.name.trim();
    if (!n) return reply.code(400).send({error: b.kind === 'deck' ? 'Enter a deck name' : 'Enter a quiz name'});
    if (!folderHere(g, b.folder, reply)) return;
    db.transaction(() => {
      if (b.kind === 'folder') db.prepare('INSERT INTO folders (id, group_id, author, name, created_at) VALUES (?,?,?,?,?)').run(id, g.id, u.name, n, now);
      else if (b.kind === 'quiz') db.prepare("INSERT INTO tests (id, group_id, author, name, questions, created_at, updated_at, edited_by) VALUES (?,?,?,?,'[]',?,?,?)").run(id, g.id, u.name, n, now, now, u.id);
      else {
        db.prepare('INSERT INTO decks (id, group_id, author, name, icon, created_at, updated_at, edited_by) VALUES (?,?,?,?,?,?,?,?)').run(id, g.id, u.name, n, randomInt(8), now, now, u.id);
        if (b.folder) putInto(g.id, b.folder, id);
      }
    })();
    reply.code(201).send({id});
  });
  interface OwnItem {id: string; name: string; public: number; updated_at: number; questions?: string}
  /** The person's own deck or quiz comes to the group: shown or given for good. */
  const putOwn = (g: Group, role: Role, kind: 'deck' | 'quiz', x: OwnItem, give: boolean, u: User, now: number, folder?: string) => {
    const share = db.prepare('SELECT 1 FROM group_shares WHERE group_id = ? AND kind = ? AND item_id = ? AND removed_at IS NULL').get(g.id, kind, x.id);
    if (!give) db.prepare('INSERT INTO group_shares (group_id, kind, item_id, at) VALUES (?,?,?,?) ON CONFLICT (group_id, kind, item_id) DO UPDATE SET at = excluded.at, removed_at = NULL, folder_id = NULL').run(g.id, kind, x.id, now);
    else {
      // Only the owner of a group shows its things in Explore.
      db.prepare(`UPDATE ${TABLE[kind]} SET owner_id = NULL, group_id = ?, public = ?, edited_by = ? WHERE id = ?`).run(g.id, role === 'owner' ? x.public : 0, u.id, x.id);
      // It is the group's deck now, not somebody's saved copy.
      if (kind === 'deck') db.prepare('UPDATE decks SET source_id = NULL WHERE id = ?').run(x.id);
      if (kind === 'deck') {
        folders.takeOut(u.id, x.id); beginHistory(db, x.id, u, x.updated_at);
        db.prepare('DELETE FROM folder_decks WHERE deck_id = ? AND folder_id IN (SELECT f.id FROM folders f JOIN group_shares s ON s.group_id = f.group_id WHERE s.kind = ? AND s.item_id = ? AND s.group_id != ?)').run(x.id, 'deck', x.id, g.id);
      } else {
        folders.takeQuizOut(x.id);
        const questions = (JSON.parse(x.questions!) as TestQuestion[]).slice(0, MAX_TEST_QUESTIONS).map((q) => ({...q, v: 1, by: u.id}));
        db.prepare('UPDATE tests SET questions = ?, good = ?, ready = ?, linked = 0 WHERE id = ?').run(JSON.stringify(questions), finished(questions).length, isReady(x.name, questions) ? 1 : 0, x.id);
      }
      // It is no longer the author's, so other groups that were shown it do not see it.
      db.prepare('DELETE FROM group_shares WHERE kind = ? AND item_id = ?').run(kind, x.id);
    }
    if (kind === 'deck' && folder) putInto(g.id, folder, x.id);
    else if (kind === 'deck' && !share) outOfFolders(g.id, x.id);
  };
  /** An own deck or quiz comes to the group: shown (its author goes on editing it) or given for good. Ids stay, and so does everybody's progress.
   *  What is in Explore or saved from it, one by one or in a folder, comes as a copy that belongs to the group. A folder comes whole: the person's own decks in it are shown or given, the others are copied. */
  app.post('/api/groups/:id/add', body({kind, item: str, give: {type: 'boolean'}, folder: str}, ['kind', 'item', 'give']), (req, reply) => {
    const a = inside(req, reply, 'editor'); if (!a) return;
    const {u, g, role} = a, b = req.body as {kind: Item; item: string; give: boolean; folder?: string}, now = Date.now(), ru = req.headers['x-lang'] === 'ru';
    if (b.kind === 'folder') {
      const f = b.folder ? undefined : folders.visible(b.item, u);
      const own = f?.owner_id === u.id;
      if (!f || !(own || folders.saved(u, f.id) || f.public)) return reply.code(404).send({error: 'Folder not found'});
      const {name, icon} = folders.details(f, u, ru), id = newId();
      db.transaction(() => {
        db.prepare('INSERT INTO folders (id, group_id, author, name, icon, created_at) VALUES (?,?,?,?,?,?)').run(id, g.id, u.name, name, icon, now);
        for (const d of folders.decks(f, u)) {
          const x = own && db.prepare('SELECT * FROM decks WHERE id = ? AND owner_id = ? AND deleted = 0').get(d, u.id) as OwnItem | undefined;
          if (x) { putOwn(g, role, 'deck', x, b.give, u, now, id); continue; }
          const copy = deckForGroup(g.id, d, u, ru); if (copy) putInto(g.id, id, copy);
        }
        // Folders of a group hold decks only, so the quizzes come to the list of its quizzes. One without a name stays with the person.
        for (const q of folders.quizzes(f, u)) {
          const x = own && db.prepare('SELECT * FROM tests WHERE id = ? AND owner_id = ? AND source_id IS NULL AND deleted = 0').get(q, u.id) as OwnItem | undefined;
          if (!x) quizForGroup(g.id, q, u, ru); else if (!b.give || x.name.trim()) putOwn(g, role, 'quiz', x, b.give, u, now);
        }
        // All that was in it is the group's now.
        if (own && b.give && !folders.decks(f, u).length && !folders.quizzes(f, u).length) db.prepare('UPDATE folders SET deleted = 1 WHERE id = ?').run(f.id);
      })();
      return reply.send({ok: true});
    }
    const x = db.prepare(`SELECT * FROM ${TABLE[b.kind]} WHERE id = ? AND owner_id = ? AND deleted = 0 ${b.kind === 'quiz' ? 'AND source_id IS NULL' : ''}`).get(b.item, u.id) as OwnItem | undefined;
    if (!folderHere(g, b.folder, reply)) return;
    if (!x) {
      const copy = db.transaction(() => { const id = (b.kind === 'deck' ? deckForGroup : quizForGroup)(g.id, b.item, u, ru); if (id && b.kind === 'deck' && b.folder) putInto(g.id, b.folder, id); return id; })();
      return copy ? reply.send({ok: true}) : reply.code(404).send({error: b.kind === 'deck' ? 'Deck not found' : 'Quiz not found'});
    }
    if (b.kind === 'quiz' && b.give && !x.name.trim()) return reply.code(400).send({error: 'Enter a quiz name'});
    db.transaction(() => putOwn(g, role, b.kind as 'deck' | 'quiz', x, b.give, u, now, b.folder))();
    reply.send({ok: true});
  });
  const here = (g: Group, k: Item, id: string, deleted: 0 | 1 = 0) => db.prepare(`SELECT * FROM ${TABLE[k]} WHERE id = ? AND group_id = ? AND deleted = ?`).get(id, g.id, deleted) as {id: string} | undefined;
  const kinds = (req: FastifyRequest, reply: FastifyReply): Item | null => { const k = params(req).kind as Item; if (Object.hasOwn(TABLE, k)) return k; reply.code(404).send({error: 'Not found'}); return null; };
  /** Takes a shown thing away, or deletes what belongs to the group. It can be brought back for a while. */
  app.delete('/api/groups/:id/items/:kind/:item', (req, reply) => {
    const a = inside(req, reply); if (!a) return;
    const k = kinds(req, reply); if (!k) return;
    const {u, g, role} = a, id = params(req).item, now = Date.now();
    if (here(g, k, id)) {
      if (role === 'member') return reply.code(403).send({error: 'Only editors can do this'});
      db.prepare(`UPDATE ${TABLE[k]} SET deleted = 1, trashed_at = ? WHERE id = ?`).run(now, id);
      return reply.send({ok: true});
    }
    const s = k === 'folder' ? undefined : db.prepare(`SELECT t.owner_id FROM group_shares s JOIN ${TABLE[k]} t ON t.id = s.item_id WHERE s.group_id = ? AND s.kind = ? AND s.item_id = ? AND s.removed_at IS NULL`).get(g.id, k, id) as {owner_id: number} | undefined;
    if (!s) return reply.code(404).send({error: 'Not found'});
    if (role === 'member' && s.owner_id !== u.id) return reply.code(403).send({error: 'Only editors can do this'});
    db.transaction(() => {
      const f = db.prepare('SELECT x.folder_id id FROM folder_decks x JOIN folders f ON f.id = x.folder_id WHERE x.deck_id = ? AND f.group_id = ? AND f.deleted = 0').get(id, g.id) as {id: string} | undefined;
      db.prepare('UPDATE group_shares SET removed_at = ?, folder_id = ? WHERE group_id = ? AND kind = ? AND item_id = ?').run(now, f?.id ?? null, g.id, k, id);
      if (k === 'deck') outOfFolders(g.id, id);
    })();
    reply.send({ok: true});
  });
  app.post('/api/groups/:id/items/:kind/:item/restore', (req, reply) => {
    const a = inside(req, reply); if (!a) return;
    const k = kinds(req, reply); if (!k) return;
    const {u, g, role} = a, id = params(req).item;
    if (here(g, k, id, 1)) {
      if (role === 'member') return reply.code(403).send({error: 'Only editors can do this'});
      db.prepare(`UPDATE ${TABLE[k]} SET deleted = 0, trashed_at = NULL WHERE id = ?`).run(id);
      return reply.send({ok: true});
    }
    // Something shown by another person comes back only right after it was taken away: later it is for its author to show it.
    const s = k === 'folder' ? undefined : db.prepare(`SELECT s.folder_id, t.owner_id FROM group_shares s JOIN ${TABLE[k]} t ON t.id = s.item_id WHERE s.group_id = ? AND s.kind = ? AND s.item_id = ? AND s.removed_at > ? AND t.deleted = 0`).get(g.id, k, id, Date.now() - 60_000) as {folder_id: string | null; owner_id: number} | undefined;
    if (!s || (role === 'member' && s.owner_id !== u.id)) return reply.code(404).send({error: 'Not found'});
    db.transaction(() => {
      db.prepare('UPDATE group_shares SET removed_at = NULL, folder_id = NULL WHERE group_id = ? AND kind = ? AND item_id = ?').run(g.id, k, id);
      if (s.folder_id && here(g, 'folder', s.folder_id)) putInto(g.id, s.folder_id, id);
    })();
    reply.send({ok: true});
  });
  app.put('/api/groups/:id/decks/:deck/folder', body({folder: {type: ['string', 'null'], maxLength: 60}}), (req, reply) => {
    const a = inside(req, reply, 'editor'); if (!a) return;
    const id = params(req).deck, to = (req.body as {folder: string | null}).folder;
    if (!here(a.g, 'deck', id) && !db.prepare(`SELECT 1 FROM group_shares WHERE group_id = ? AND kind = 'deck' AND item_id = ? AND removed_at IS NULL`).get(a.g.id, id)) return reply.code(404).send({error: 'Deck not found'});
    if (to !== null && !folderHere(a.g, to, reply)) return;
    db.transaction(() => { if (to === null) outOfFolders(a.g.id, id); else putInto(a.g.id, to, id); })();
    reply.send({ok: true});
  });

  // ---- the progress of a class: only for those who teach it, and only about its own materials
  const teacher = (req: FastifyRequest, reply: FastifyReply) => {
    const a = inside(req, reply, 'editor'); if (!a) return null;
    if (a.g.kind !== 'class') { reply.code(404).send({error: 'Not found'}); return null; }
    return a;
  };
  const active = db.prepare(`SELECT MAX(at) at FROM (SELECT MAX(r.at) at FROM reviews r JOIN cards c ON c.id = r.card_id WHERE r.user_id = @u AND c.deck_id IN (${DECKS})
    UNION ALL SELECT MAX(last_at) FROM quiz_results WHERE user_id = @u AND test_id IN (${QUIZZES}))`);
  const total = db.prepare(`SELECT COUNT(*) n FROM cards WHERE deleted_at IS NULL AND deck_id IN (${DECKS})`);
  const quizCount = db.prepare(`SELECT COUNT(*) n FROM (${QUIZZES})`), passed = db.prepare(`SELECT COUNT(*) n FROM quiz_results WHERE user_id = @u AND test_id IN (${QUIZZES})`);
  app.get('/api/groups/:id/progress', (req, reply) => {
    const a = teacher(req, reply); if (!a) return;
    const students = (people.all(a.g.id) as Person[]).filter((p) => p.role === 'member');
    reply.send({cards: (total.get({g: a.g.id}) as {n: number}).n, quizzes: (quizCount.get({g: a.g.id}) as {n: number}).n, students: students.map(({id, name, avatar}) => ({id, name, avatar,
      ...(learned.all({u: id, g: a.g.id}) as Done[]).reduce((x, r) => ({learned: x.learned + r.n, working: x.working + r.working}), {learned: 0, working: 0}), passed: (passed.get({u: id, g: a.g.id}) as {n: number}).n, last: (active.get({u: id, g: a.g.id}) as {at: number | null}).at}))});
  });
  /** One student, or all of them for a table. */
  app.get('/api/groups/:id/progress/:person', (req, reply) => {
    const a = teacher(req, reply); if (!a) return;
    const {person} = params(req), ru = req.headers['x-lang'] === 'ru', all = person === 'all';
    const found = (people.all(a.g.id) as Person[]).filter((x) => x.role === 'member' && (all || x.id === Number(person)));
    if (!found.length && !all) return reply.code(404).send({error: 'Person not found'});
    const list = (db.prepare(DECKS).all({g: a.g.id}) as {id: string}[]).map(({id}) => { const b = brief(id, ru); return {id, name: b.name, icon: b.icon, total: b.total}; }).sort((x, y) => (byName(x.name) < byName(y.name) ? -1 : 1));
    const results = db.prepare(`SELECT t.id, t.name, r.correct AS "right", r.total, COALESCE(k.n, 1) tries FROM tests t LEFT JOIN quiz_results r ON r.test_id = t.id AND r.user_id = @u LEFT JOIN quiz_tries k ON k.test_id = t.id AND k.user_id = @u WHERE t.id IN (${QUIZZES}) ORDER BY by_name(t.name)`);
    const one = ({id, name}: Person) => {
      const by = new Map((learned.all({u: id, g: a.g.id}) as Done[]).map((r) => [r.deck, r]));
      return {id, name, decks: list.map((d) => ({...d, learned: by.get(d.id)?.n ?? 0, working: by.get(d.id)?.working ?? 0})),
        quizzes: (results.all({u: id, g: a.g.id}) as {id: string; name: string; right: number | null; total: number | null; tries: number}[]).map((t) => ({id: t.id, name: t.name, best: t.right === null ? null : {right: t.right, total: t.total, tries: t.tries}}))};
    };
    reply.send(all ? found.map(one) : one(found[0]));
  });
}
