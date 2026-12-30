import {quizFolders, safetyQuizzes} from './safetyQuizzes.ts';
import type {undoStore} from './undo.ts';
import elements from '../data/element-names.json' with {type: 'json'};
// Quizzes with the author's own questions. They live in their own tables: decks, Study and experience do not know about them.
import {randomBytes} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, TEST_NAME, TIME, asked, choiceOf, chosenOnly, deal, redeal, sampleQuestions, finished, isReady, isRight, testAnswer, testQuestion} from '../shared/test.ts';
import type {TestDealt, TestQuestion} from '../shared/test.ts';
import {merge, sinceSchema} from '../shared/merge.ts';
import type {Since} from '../shared/merge.ts';
import {placeName} from './access.ts';
import type {Access, Place} from './access.ts';
import type {DB} from './db.ts';
import {showing} from './saves.ts';
import type {SaveStore, Showing} from './saves.ts';
import type {User} from './study.ts';

/** `source_id` is set in a saved copy: it belongs to the person who saved it, and only they can change it. */
interface Row {/** The person's folder. */ folder?: string; folderId?: string; id: string; owner_id: number | null; author: string; name: string; source_id: string | null; public: number; ready: number; total: number; questions: string; updated_at: number;
  group_id: string | null; deleted: number; edited_by: number | null; good: number; edited: number; counted: number; /** Opened by its link. */ linked?: number}
/** `by` is the person who wrote the question as it is now; it stays on the server. */
type Stored = TestQuestion & {by?: number};
const DAY = 86_400_000;
/** Drafts may hold longer texts than a finished quiz: nothing is cut, the editor shows what to shorten. */
const DRAFT_TEXT = 2000;
const newId = () => randomBytes(8).toString('base64url');
const isBlank = (q: TestQuestion) => !q.text && !q.image && !q.missing && !q.explanation && q.answers.every((a) => !a.text && !a.image && !a.ok && !a.description);

function elementQuiz(lang: 'ru' | 'en'): Row {
  const questions = elements.map(item => {
    const q = item[lang];
    // The source stores the correct answer separately. Keep its slot stable across languages and replays.
    const answers = q.wrong.map(text => testAnswer({text}));
    const slot = [...item.id].reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 0) % (answers.length + 1);
    answers.splice(slot, 0, testAnswer({text: q.description, ok: true}));
    return testQuestion({id: item.id, text: q.name, explanation: [q.note, item.ref, item.url].join('\n'),
      answers});
  });
  return {id: 'element-names', owner_id: null, author: 'OdanQuiz', source_id: null,
    name: lang === 'ru' ? 'Происхождение названий элементов' : 'How the elements got their names',
    public: 1, ready: 1, total: questions.length, questions: JSON.stringify(questions), updated_at: 0, group_id: null, deleted: 0, edited_by: null, good: questions.length, edited: 0, counted: 1};
}
const builtIn = {ru: elementQuiz('ru'), en: elementQuiz('en')};
const isBuiltIn = (id: string) => id === builtIn.en.id || safetyQuizzes.en.has(id);
const localized = (req: FastifyRequest) => builtIn[req.headers['x-lang'] === 'ru' ? 'ru' : 'en'];

export function testStore(db: DB, groups: Access, saves: SaveStore) {
  saves.appeared('quiz', [builtIn.en.id, ...safetyQuizzes.en.keys()]);
  saves.appeared('quizzes', quizFolders.map((f) => f.id));
  const row = (id: string) => db.prepare('SELECT * FROM tests WHERE id = ?').get(id) as Row | undefined;
  const mine = (t: Row, u: User | null) => !!u && t.owner_id === u.id;
  const places = (t: Row, u: User | null): Place[] => (t.source_id ? [] : groups.places('quiz', t, u?.id));
  /** The author, the owner of a saved copy, or for a quiz of a group its editors. */
  const canEdit = (t: Row, u: User | null) => (t.group_id ? groups.canEdit(t.group_id, u?.id) : mine(t, u));
  /** Saved together with a ready folder. */
  const inFolder = (id: string, u: User | null) => !!u && quizFolders.some((f) => f.quizzes.includes(id) && !!db.prepare('SELECT 1 FROM saved_quiz_folders WHERE user_id = ? AND folder_id = ?').get(u.id, f.id));
  /** Shown to everybody together with a folder of its author. A copy of somebody's quiz is never shown so: the folder leads to the original. */
  const inShownFolder = (t: Row) => !t.source_id && !!db.prepare('SELECT 1 FROM folder_tests x JOIN folders f ON f.id = x.folder_id WHERE x.test_id = ? AND f.public = 1 AND f.deleted = 0').get(t.id);
  /** A game leaves out questions with mistakes. */
  const playable = (t: Row) => !!t.name && t.good > 0;
  const store = {
    row, mine, places, canEdit, playable, inFolder,
    /** The author's own quiz, a saved copy, or a quiz in Explore. A quiz without a name or a finished question is not in Explore. */
    visible: (id: string, u: User | null, ru = false) => {
      if (id === builtIn.en.id) return builtIn[ru ? 'ru' : 'en'];
      const safety = safetyQuizzes[ru ? 'ru' : 'en'].get(id);
      if (safety) return safety;
      const t = row(id); return t && !t.deleted && (mine(t, u) || (t.ready && (t.public || t.linked || inShownFolder(t))) || places(t, u).length > 0) ? t : undefined; },
    copyOf: (id: string, u: User | null) => (u ? (db.prepare('SELECT id FROM tests WHERE owner_id = ? AND source_id = ? AND deleted = 0').get(u.id, id) as {id: string} | undefined)?.id ?? null : null),
    questions: (t: Row) => (JSON.parse(t.questions) as Stored[]).map((q) => testQuestion({...q, answers: q.answers.map(testAnswer)})),
    /** Every quiz the person sees in Library, with its questions: the search looks inside. A saved copy stands for its original. */
    all: (u: User | null, ru: boolean) => {
      const rows = db.prepare(`SELECT * FROM tests WHERE deleted = 0 AND ((ready = 1 AND (public = 1 OR (source_id IS NULL AND id IN (SELECT x.test_id FROM folder_tests x JOIN folders f ON f.id = x.folder_id WHERE f.public = 1 AND f.deleted = 0)))) ${u ? `OR owner_id = @u OR group_id IN (SELECT group_id FROM group_members WHERE user_id = @u)
        OR id IN (SELECT s.item_id FROM group_shares s JOIN group_members m ON m.group_id = s.group_id AND m.user_id = @u WHERE s.kind = 'quiz' AND s.removed_at IS NULL)` : ''}) ORDER BY updated_at DESC`).all(u ? {u: u.id} : {}) as Row[];
      const copied = new Set(rows.filter((t) => mine(t, u)).map((t) => t.source_id)), lang = ru ? 'ru' : 'en';
      return [...rows, builtIn[lang], ...safetyQuizzes[lang].values()].filter((t) => !copied.has(t.id)).sort((a, b) => Number(mine(b, u)) - Number(mine(a, u)));
    },
    /** The quizzes of a folder. Its owner sees all of them, others only the finished ones that are open to them. */
    ofFolder: (f: {id: string; owner_id: number | null}, u: User | null, ru: boolean): Row[] => {
      const rows = db.prepare('SELECT t.* FROM folder_tests x JOIN tests t ON t.id = x.test_id WHERE x.folder_id = ? AND t.deleted = 0 ORDER BY x.position, x.rowid').all(f.id) as Row[];
      return u && f.owner_id === u.id ? rows : rows.flatMap((t) => { const x = store.visible(t.source_id ?? t.id, null, ru); return x && playable(x) ? [x] : []; });
    },
    /** A saved quiz or one from Explore comes to a group as a copy; the person's own one stays in Library. */
    forGroup: (group: string, from: string, u: User, ru: boolean) => {
      const t = store.visible(from, u, ru);
      if (!t || !(mine(t, u) || inFolder(t.id, u) || t.public || store.canEdit(t, u) || 'linked' in t && t.linked || inShownFolder(t)) || !playable(t)) return null;
      const id = newId(), now = Date.now(), questions = finished(store.questions(t)).map((q) => ({...q, v: 1, by: u.id}));
      db.prepare('INSERT INTO tests (id, group_id, author, name, ready, good, total, questions, created_at, updated_at, edited_by) VALUES (?,?,?,?,1,?,?,?,?,?,?)').run(id, group, t.author, t.name, questions.length, questions.length, JSON.stringify(questions), now, now, u.id);
      return id;
    },
  };
  return store;
}
export type TestStore = ReturnType<typeof testStore>;

export function testRoutes(app: FastifyInstance, db: DB, tests: TestStore, {need, who, imagePattern, perfect, groups, saves, undo}: {undo: ReturnType<typeof undoStore>;
  groups: Access; saves: SaveStore;
  need: (req: FastifyRequest, reply: FastifyReply) => User | null; who: (req: FastifyRequest, reply: FastifyReply) => User | null;
  imagePattern: string; perfect: (u: User, total: number, right: number) => void;
}) {
  type Req = FastifyRequest<{Params: {id: string}}>;
  const missing = (reply: FastifyReply) => { reply.code(404).send({error: 'Quiz not found'}); return null; };
  const brief = (t: Omit<Row, 'questions'>, u: User | null = null) => {
    const edit = tests.canEdit(t as Row, u);
    // Those who do not edit the quiz see it without the questions that are skipped.
    return {folder: t.folder, folderId: t.folderId, available: t.good, id: t.id, name: t.name, total: edit ? t.total : t.good, author: t.author, own: !!u && t.owner_id === u.id && !t.source_id, source: t.source_id ?? undefined,
      ready: tests.playable(t as Row), group: placeName(tests.places(t as Row, u))};
  };
  /** Those of the quiz itself; a saved copy has those of the original. */
  const subjects = (t: Row, ru: boolean) => { const x = t.source_id ? tests.visible(t.source_id, null, ru) : t; return x ? saves.subjects('quiz', x) : []; };
  const COLUMNS = 'id, owner_id, author, name, source_id, public, ready, total, updated_at, group_id, good, deleted, counted, edited';
  /** The best results of a person. That of a saved copy is kept with its quiz until the copy is changed. */
  const bests = (u: User | null) => {
    const all = new Map((u ? db.prepare('SELECT test_id id, correct AS "right", total FROM quiz_results WHERE user_id = @u UNION ALL SELECT test_id, correct, total FROM ready_results WHERE user_id = @u').all({u: u.id}) as {id: string; right: number; total: number}[] : []).map(({id, ...r}) => [id, r]));
    return (t: Pick<Row, 'id' | 'source_id' | 'edited'>) => { const best = (t.source_id && !t.edited ? all.get(t.source_id) : undefined) ?? all.get(t.id); return best && {best}; };
  };

  app.get('/api/tests', (req, reply) => {
    const u = who(req, reply);
    // A new quiz that nobody has started to fill in is not a draft yet.
    const mine = (u ? db.prepare(`SELECT ${COLUMNS}, CASE WHEN name = '' AND total <= 1 THEN questions END blank FROM tests WHERE owner_id = ? AND deleted = 0 ORDER BY updated_at DESC, rowid DESC`).all(u.id) as (Row & {blank: string | null})[] : [])
      .filter((t) => !t.blank || !(JSON.parse(t.blank) as TestQuestion[]).every(isBlank));
    if (u) {
      const folders = new Map((db.prepare('SELECT x.test_id, f.id, f.name FROM folder_tests x JOIN folders f ON f.id = x.folder_id WHERE f.owner_id = ? AND f.deleted = 0').all(u.id) as {test_id: string; id: string; name: string}[]).map((f) => [f.test_id, f]));
      for (const t of mine) { t.folder = folders.get(t.id)?.name; t.folderId = folders.get(t.id)?.id; }
    }
    const ru = req.headers['x-lang'] === 'ru';
    // What the person has saved stays in Explore too; `saved` lets other pages show it once.
    const saved = new Set(mine.filter((t) => t.counted).map((t) => t.source_id));
    const explore = (db.prepare(`SELECT ${COLUMNS} FROM tests WHERE public = 1 AND ready = 1 AND deleted = 0 ORDER BY created_at DESC, rowid DESC`).all() as Row[])
      .filter((t) => t.owner_id !== u?.id && !tests.places(t, u).length);
    const shared = u ? (db.prepare(`SELECT ${COLUMNS} FROM tests WHERE deleted = 0 AND (owner_id IS NULL OR owner_id != @u) AND (group_id IN (SELECT group_id FROM group_members WHERE user_id = @u)
      OR id IN (SELECT s.item_id FROM group_shares s JOIN group_members m ON m.group_id = s.group_id AND m.user_id = @u WHERE s.kind = 'quiz' AND s.removed_at IS NULL))
      ORDER BY updated_at DESC, rowid DESC`).all({u: u.id}) as Row[]) : [];
    const quiz = localized(req);
    explore.push(quiz, ...safetyQuizzes[ru ? 'ru' : 'en'].values());
    const of = bests(u);
    reply.send({mine: mine.map((t) => ({...brief(t, u), ...of(t), tags: subjects(t, ru), at: t.updated_at})), groups: shared.map((t) => ({...brief(t, u), ...of(t)})), explore: explore.map((t) => ({...brief(t), ...of(t), own: false, ...saves.marks('quiz', t), saved: saved.has(t.id)})),
      folders: quizFolders.map((f) => folderBrief(f, u, ru))});
  });
  // ---- ready folders of quizzes: saved as a whole, nothing is copied and the quizzes inside keep their own numbers
  const folderBrief = (f: typeof quizFolders[number], u: User | null, ru: boolean) => ({id: f.id, name: f.name[ru ? 'ru' : 'en'], author: 'OdanQuiz', quizzes: f.quizzes, ...saves.marks('quizzes', {id: f.id, owner_id: null, group_id: null}),
    saved: !!u && !!db.prepare('SELECT 1 FROM saved_quiz_folders WHERE user_id = ? AND folder_id = ?').get(u.id, f.id)});
  const readyFolder = (req: FastifyRequest, reply: FastifyReply) => {
    const f = quizFolders.find((x) => x.id === (req.params as {id: string}).id);
    if (!f) reply.code(404).send({error: 'Folder not found'});
    return f;
  };
  app.put('/api/quiz-folders/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const f = readyFolder(req, reply); if (!f) return;
    db.prepare('INSERT OR IGNORE INTO saved_quiz_folders VALUES (?,?,?)').run(u.id, f.id, Date.now());
    // Quizzes changed inside the folder come back with it.
    for (const id of f.quizzes) db.prepare('UPDATE tests SET deleted = 0, counted = 0 WHERE owner_id = ? AND source_id = ? AND deleted = 1').run(u.id, id);
    reply.send({ok: true});
  });
  app.delete('/api/quiz-folders/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const f = readyFolder(req, reply); if (!f) return;
    db.prepare('DELETE FROM saved_quiz_folders WHERE user_id = ? AND folder_id = ?').run(u.id, f.id);
    for (const id of f.quizzes) db.prepare('UPDATE tests SET deleted = 1 WHERE owner_id = ? AND source_id = ? AND counted = 0').run(u.id, id);
    reply.send({ok: true});
  });
  /** Finished questions of the quizzes the person can change: another quiz takes them from here. */
  app.get<{Querystring: {but?: string}}>('/api/questions', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const rows = db.prepare(`SELECT * FROM tests WHERE deleted = 0 AND id != @but AND (owner_id = @u OR group_id IN (SELECT group_id FROM group_members WHERE user_id = @u AND role != 'member')) ORDER BY updated_at DESC`).all({u: u.id, but: req.query.but ?? ''}) as Row[];
    reply.send({questions: rows.flatMap((t) => finished(tests.questions(t)).map((q) => ({...q, id: `${t.id}:${q.id}`, quiz: t.name}))).slice(0, 5000)});
  });
  app.get<{Params: {id: string}; Querystring: {edit?: string}}>('/api/tests/:id', (req, reply) => {
    const u = who(req, reply);
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    const own = tests.mine(t, u) && !t.source_id, copy = tests.copyOf(t.id, u), places = tests.places(t, u);
    const folderId = tests.mine(t, u) ? (db.prepare('SELECT f.id FROM folder_tests x JOIN folders f ON f.id = x.folder_id WHERE x.test_id = ? AND f.deleted = 0').get(t.id) as {id: string} | undefined)?.id : undefined;
    // A quiz of a saved folder can be changed too: the first change makes a copy.
    const inFolder = !own && tests.inFolder(t.source_id ?? t.id, u), edit = tests.canEdit(t, u) || (inFolder && !copy);
    // In a saved quiz the answers are seen in the editor and not on its page.
    const open = edit && (!t.source_id && !inFolder || req.query.edit === '1');
    const questions = tests.questions(t);
    // A saved copy shows the number and the label of the quiz it was made from, while that quiz is in Explore.
    const original = t.source_id ? tests.visible(t.source_id, u, req.headers['x-lang'] === 'ru') : undefined, from = original ?? t, marks = saves.marks('quiz', from);
    const editor = edit && t.edited_by ? {name: (db.prepare('SELECT name FROM users WHERE id = ?').get(t.edited_by) as {name: string}).name, you: t.edited_by === u?.id} : undefined;
    const best = bests(u)(t)?.best;
    reply.send({...brief(t, u), folderId, own, edit, best, groups: places, owned: !!t.group_id, at: t.updated_at, editedBy: editor, public: !!t.public, linked: own && 'linked' in t && !!t.linked, inFolder, saved: t.source_id ? t.id : own ? null : copy, saves: from.public ? marks.saves : 0, ours: marks.ours, tags: own || t.group_id ? saves.tags('quiz', t) : [], source: original?.id ?? null,
      // Only those who write the quiz get the answers. Others see what is asked, and nothing that hints at the answer.
      questions: open ? questions.map(({by: _, ...q}: Stored) => q) : finished(questions).map(({id, text, image}) => ({id, text, image}))});
  });

  const text = {type: 'string', maxLength: DRAFT_TEXT, default: ''}, image = {type: 'string', default: '', pattern: `^$|${imagePattern}`}, yes = {type: 'boolean', default: false};
  const question = {type: 'object', additionalProperties: false, required: ['id', 'answers'], properties: {
      id: {type: 'string', minLength: 1, maxLength: 60}, text, explanation: text, missing: text, photos: yes, allowAll: {type: 'boolean'},
      image, time: {type: 'integer', minimum: 0, maximum: TIME.max},
      answers: {type: 'array', maxItems: MAX_ANSWERS, items: {type: 'object', additionalProperties: false, properties: {
        text, image, description: text, ok: yes}}}}};
  const body = {schema: {body: {type: 'object', required: ['name', 'questions'], properties: {
    name: {type: 'string', maxLength: TEST_NAME}, questions: {type: 'array', maxItems: MAX_TEST_QUESTIONS, items: question}, since: sinceSchema}}}};
  const clean = (q: TestQuestion): TestQuestion => ({id: q.id, text: q.text.trim(), image: q.image, photos: q.photos, ...(q.allowAll && {allowAll: true}), missing: q.missing, explanation: q.explanation.trim(), ...(q.time && {time: Math.max(TIME.min, q.time)}),
    answers: q.answers.map((a) => ({text: a.text.trim(), image: a.image, ok: a.ok, description: a.description.trim()}))});
  /** A draft is kept as it is, with mistakes too. */
  const read = (req: FastifyRequest, now?: Row) => {
    const b = req.body as {name: string; questions: TestQuestion[]; since?: Since};
    const {list: questions, more} = now && b.since ? merge(tests.questions(now).map(clean), b.questions.map(clean), b.since, (q) => JSON.stringify(q)) : {list: b.questions.map(clean), more: false};
    const name = now && b.since?.head ? now.name : b.name.trim();
    return {more: more || name !== b.name.trim(), name, total: questions.length, good: finished(questions).length, ready: isReady(name, questions) ? 1 : 0, questions: JSON.stringify(questions)};
  };
  const insert = db.prepare(`INSERT INTO tests (id, owner_id, author, name, source_id, ready, good, total, questions, created_at, updated_at, counted)
    VALUES (@id, @owner, @author, @name, @source, @ready, @good, @total, @questions, @now, @now, @counted) ON CONFLICT (owner_id, source_id) DO NOTHING`);
  /** The person's copy of a quiz. The one with their changes comes back if it was taken out before. */
  const copyFor = db.transaction((t: Row, u: User, counted: 0 | 1) => {
    db.prepare('UPDATE tests SET deleted = 0, counted = @counted WHERE owner_id = @u AND source_id = @id').run({counted, u: u.id, id: t.id});
    // What the author has not finished stays with the author.
    const questions = finished(tests.questions(t));
    insert.run({id: newId(), owner: u.id, author: t.author, name: t.name, source: t.id, ready: 1, good: questions.length, total: questions.length, questions: JSON.stringify(questions), now: Date.now(), counted});
    return tests.copyOf(t.id, u)!;
  });
  app.post('/api/tests', body, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const id = newId();
    insert.run({...read(req), id, owner: u.id, author: u.name, source: null, now: Date.now(), counted: 1});
    reply.code(201).send({id});
  });
  /** The person's quiz: the author's own one, or with `copy` also a saved one. */
  const own = (req: Req, reply: FastifyReply, copy = false) => {
    const u = need(req, reply); if (!u) return null;
    const t = tests.row(req.params.id);
    if (!t || !tests.visible(t.id, u)) return missing(reply);
    if (t.group_id || !tests.mine(t, u) || (t.source_id && !copy)) { reply.code(403).send({error: 'Not your quiz'}); return null; }
    return t;
  };
  app.put('/api/tests/:id', body, (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    // The first change of a quiz in a saved folder: the folder gets the person's copy in its place.
    const ready = !tests.row(req.params.id) && tests.inFolder(req.params.id, u) ? tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru') : undefined;
    const t = ready ? tests.row(tests.copyOf(ready.id, u) ?? copyFor.immediate(ready, u, 0))! : own(req, reply, true); if (!t) return;
    const b = read(req, t);
    db.prepare('UPDATE tests SET name = @name, ready = @ready, good = @good, total = @total, questions = @questions, updated_at = @now, edited = 1 WHERE id = @id').run({...b, id: t.id, now: Date.now()});
    // The editor shows what has come from the other device.
    reply.send({id: t.id, ready: !!b.ready, ...(b.more && {name: b.name, questions: JSON.parse(b.questions)})});
  });
  /** A quiz of a group is saved question by question, so two people do not write over each other.
   *  A question that has changed since `v` is not saved: the person chooses between two versions. */
  app.post('/api/tests/:id/sync', {schema: {body: {type: 'object', additionalProperties: false, properties: {
    name: {type: 'string', maxLength: TEST_NAME}, drop: {type: 'array', maxItems: MAX_TEST_QUESTIONS, items: {type: 'string'}}, order: {type: 'array', maxItems: 400, items: {type: 'string'}},
    set: {type: 'array', maxItems: MAX_TEST_QUESTIONS, items: {type: 'object', additionalProperties: false, required: ['q', 'v'], properties: {q: question, v: {type: 'integer', minimum: 0}}}}}}}}, (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const first = tests.row(req.params.id);
    if (!first || !tests.visible(first.id, u)) return missing(reply);
    if (!first.group_id || !tests.canEdit(first, u)) return reply.code(403).send({error: 'Not your quiz'});
    const b = req.body as {name?: string; drop?: string[]; order?: string[]; set?: {q: TestQuestion; v: number}[]};
    const out = db.transaction(() => {
      const t = tests.row(first.id)!;
      let list = tests.questions(t) as Stored[];
      const conflicts: {id: string; theirs: TestQuestion | null; by: string | null}[] = [], versions: Record<string, number> = {};
      let changed = false;
      for (const {q, v} of b.set ?? []) {
        const now = list.find((x) => x.id === q.id), next = clean(q);
        if (now && JSON.stringify(clean(now)) === JSON.stringify(next)) { versions[q.id] = now.v ?? 1; continue; }
        // One version ahead and written by the same person: the answer to their last request was lost.
        if (now ? (now.v ?? 1) !== v && !((now.v ?? 1) === v + 1 && now.by === u.id) : v > 0) {
          const by = now?.by ? (db.prepare('SELECT name FROM users WHERE id = ?').get(now.by) as {name: string} | undefined)?.name ?? null : null;
          conflicts.push({id: q.id, theirs: now ? {...clean(now), v: now.v ?? 1} : null, by});
          continue;
        }
        if (!now && list.length >= MAX_TEST_QUESTIONS) continue;
        const saved: Stored = {...next, v: (now?.v ?? 0) + 1, by: u.id};
        versions[q.id] = saved.v!; changed = true;
        list = now ? list.map((x) => (x.id === q.id ? saved : x)) : [...list, saved];
      }
      const drop = (b.drop ?? []).filter((id) => list.some((q) => q.id === id));
      if (drop.length) { list = list.filter((q) => !drop.includes(q.id)); changed = true; }
      if (b.order) {
        // Questions this person has not seen yet stay after the one they were after.
        const known = b.order.flatMap((id) => list.find((q) => q.id === id) ?? []), sorted = [...known];
        list.forEach((q, i) => { if (!known.includes(q)) sorted.splice(i ? sorted.indexOf(list[i - 1]) + 1 : 0, 0, q); });
        if (sorted.some((q, i) => q !== list[i])) { list = sorted; changed = true; }
      }
      const name = b.name?.trim() || t.name;
      if (name !== t.name) changed = true;
      const at = changed ? Math.max(Date.now(), t.updated_at + 1) : t.updated_at;
      if (changed) db.prepare('UPDATE tests SET name = ?, ready = ?, good = ?, total = ?, questions = ?, updated_at = ?, edited_by = ? WHERE id = ?')
        .run(name, isReady(name, list) ? 1 : 0, finished(list).length, list.length, JSON.stringify(list), at, u.id, t.id);
      return {conflicts, versions, prev: t.updated_at, at};
    })();
    reply.send(out);
  });
  app.put('/api/tests/:id/public', showing, (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const g = tests.row(req.params.id);
    if (g?.group_id && tests.visible(g.id, u) && groups.role(g.group_id, u.id) !== 'owner') return reply.code(403).send({error: 'Only the owner can do this'});
    const t = g?.group_id && tests.visible(g.id, u) ? g : own(req, reply); if (!t) return;
    const {public: on, tags: list} = req.body as Showing;
    if (on && !t.ready) return reply.code(400).send({error: 'Add a quiz name and finish at least one question'});
    db.transaction(() => { saves.setTags('quiz', t.id, list); db.prepare('UPDATE tests SET public = ? WHERE id = ?').run(on ? 1 : 0, t.id); })();
    reply.send({ok: true});
  });
  /** Not in Explore, but whoever has the link opens the quiz, as with decks. */
  app.put('/api/tests/:id/link', {schema: {body: {type: 'object', required: ['linked'], properties: {linked: {type: 'boolean'}}}}}, (req: Req, reply) => {
    const t = own(req, reply); if (!t) return;
    const on = (req.body as {linked: boolean}).linked;
    if (on && !t.ready) return reply.code(400).send({error: 'Add a quiz name and finish at least one question'});
    db.prepare('UPDATE tests SET linked = ? WHERE id = ?').run(on ? 1 : 0, t.id);
    reply.send({ok: true});
  });
  /** Copies stay when the author deletes the quiz: nothing links them but `source_id`. */
  app.delete('/api/tests/:id', (req: Req, reply) => {
    const t = own(req, reply, true); if (!t) return;
    db.transaction(() => { undo.keep('quiz', t.id, t.owner_id!); db.prepare("DELETE FROM group_shares WHERE kind = 'quiz' AND item_id = ?").run(t.id); db.prepare('DELETE FROM tests WHERE id = ?').run(t.id); })();
    reply.send({ok: true});
  });
  app.post('/api/tests/:id/restore', (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    if (!undo.back('quiz', req.params.id, u.id)) return missing(reply);
    reply.send({ok: true});
  });
  app.put('/api/tests/:id/saved', (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    if (tests.mine(t, u) || tests.places(t, u).length) return reply.send({id: t.id});
    reply.send({id: copyFor.immediate(t, u, 1)});
  });
  /** Takes the save back, by the id of the quiz or of its copy. A copy with the person's changes is hidden and waits for the next Save. */
  app.delete('/api/tests/:id/saved', (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const t = db.prepare('SELECT * FROM tests WHERE owner_id = @u AND source_id IS NOT NULL AND deleted = 0 AND (id = @id OR source_id = @id)').get({u: u.id, id: req.params.id}) as Row | undefined;
    if (t && !t.edited) db.prepare('DELETE FROM tests WHERE id = ?').run(t.id);
    // In a saved folder the changed copy stays: the folder is still saved.
    else if (t && tests.inFolder(t.source_id!, u)) db.prepare('UPDATE tests SET counted = 0 WHERE id = ?').run(t.id);
    else if (t) db.prepare('UPDATE tests SET deleted = 1 WHERE id = ?').run(t.id);
    reply.send({ok: true});
  });

  // ---- Play. The questions are dealt here and the answers are checked here.
  app.post('/api/tests/:id/play', {schema: {body: {type: 'object', properties: {count: {type: 'integer', minimum: 1, maximum: MAX_TEST_QUESTIONS}, preview: {type: 'boolean', default: false}, mixed: {type: 'boolean', default: false}, missed: {type: 'string', maxLength: 40}, only: {type: 'array', minItems: 1, maxItems: MAX_TEST_QUESTIONS, items: {type: 'string', maxLength: 60}}}}}}, (req: Req, reply) => {
    const u = who(req, reply);
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    const preview = (req.body as {preview: boolean}).preview;
    if (preview && !tests.canEdit(t, u)) return reply.code(403).send({error: 'Not your quiz'});
    if (!preview && !tests.playable(t)) return reply.code(400).send({error: 'Add a quiz name and finish at least one question'});
    const {missed: after, count, mixed, only} = req.body as {missed?: string; count?: number; mixed: boolean; only?: string[]}, valid = chosenOnly(finished(tests.questions(t)), only);
    // Practice after a game: only the questions answered wrong in it. Its result is not a result of the quiz.
    const before = after ? db.prepare('SELECT * FROM test_plays WHERE id = ? AND test_id = ?').get(after, t.id) as {user_id: number | null; questions: string; choices: string} | undefined : undefined;
    if (after && (!before || (before.user_id && before.user_id !== u?.id))) return reply.code(404).send({error: 'Game not found'});
    const choices = before && JSON.parse(before.choices) as (number[] | null)[];
    const questions = before ? (JSON.parse(before.questions) as TestDealt[]).filter((q, i) => !isRight(q.correct, choices![i])).map(redeal) : sampleQuestions(valid, preview ? undefined : count, mixed && !preview).map((q) => ({...deal(q), id: q.id}));
    if (!questions.length) return reply.code(400).send({error: only ? 'Choose at least one question' : 'Add a quiz name and finish at least one question'});
    const id = randomBytes(18).toString('base64url'), now = Date.now();
    db.prepare('DELETE FROM test_plays WHERE at < ?').run(now - DAY);
    db.prepare('INSERT INTO test_plays (id, user_id, preview, questions, choices, at, test_id) VALUES (?,?,?,?,?,?,?)').run(id, u?.id ?? null, preview || before ? 1 : 0, JSON.stringify(questions), JSON.stringify(questions.map(() => null)), now, t.id);
    // Those who write the quiz can open a question in the editor right from the game.
    const all = tests.canEdit(t, u) ? tests.questions(t).map((q) => q.id) : [];
    reply.code(201).send({id, name: t.name, questions: questions.map(asked), ...(all.length && {test: t.id, places: questions.map((q) => all.indexOf(q.id ?? '') + 1)})});
  });
  app.post('/api/test-plays/:id', {schema: {body: {type: 'object', required: ['i', 'choice'], properties: {
    i: {type: 'integer', minimum: 0}, choice: {type: 'array', maxItems: MAX_ANSWERS, items: {type: 'integer', minimum: 0}}}}}}, (req: Req, reply) => {
    const u = who(req, reply);
    const p = db.prepare('SELECT * FROM test_plays WHERE id = ?').get(req.params.id) as {user_id: number | null; preview: number; questions: string; choices: string; test_id: string | null} | undefined;
    if (!p || (p.user_id && p.user_id !== u?.id)) return reply.code(404).send({error: 'Game not found'});
    const {i, choice} = req.body as {i: number; choice: number[]};
    const questions = JSON.parse(p.questions) as TestDealt[], choices = JSON.parse(p.choices) as (number[] | null)[];
    const q = questions[i], picked = q && choiceOf(choice, q.options.length);
    if (!picked) return reply.code(400).send({error: 'Something went wrong'});
    // The first answer stands. The same request sent again after a lost connection gets the same result.
    if (!choices[i]) {
      choices[i] = picked;
      db.prepare('UPDATE test_plays SET choices = ? WHERE id = ?').run(JSON.stringify(choices), req.params.id);
      if (u && !p.preview && choices.every(Boolean)) {
        const right = questions.filter((x, n) => isRight(x.correct, choices[n])).length;
        perfect(u, questions.length, right);
        const own = p.test_id ? tests.row(p.test_id) : undefined;
        // A saved copy nobody has changed is the same quiz; a changed one is a quiz of its own.
        const source = own?.source_id && !own.edited ? own.source_id : undefined, ready = [source, p.test_id].find((x) => !!x && isBuiltIn(x)), t = ready ? undefined : (source ? tests.row(source) : undefined) ?? own;
        const keep = (table: 'quiz_results' | 'ready_results', id: string) => db.prepare(`INSERT INTO ${table} VALUES (?,?,?,?,?) ON CONFLICT (user_id, test_id) DO UPDATE SET
          correct = CASE WHEN excluded.correct * total > correct * excluded.total THEN excluded.correct ELSE correct END,
          total = CASE WHEN excluded.correct * total > correct * excluded.total THEN excluded.total ELSE total END, last_at = excluded.last_at`).run(u.id, id, right, questions.length, Date.now());
        if (ready) keep('ready_results', ready);
        // The teacher sees the best result of a student and the number of tries in the quizzes of the class. They are kept for every quiz:
        // it may come to a class, or the person may join one, after the game. With cards it is the same.
        if (t) {
          const before = db.prepare('SELECT 1 FROM quiz_results WHERE user_id = ? AND test_id = ?').get(u.id, t.id) ? 1 : 0;
          keep('quiz_results', t.id);
          // A result from before the counting is one more time.
          db.prepare('INSERT INTO quiz_tries VALUES (@u, @t, 1 + @before) ON CONFLICT (user_id, test_id) DO UPDATE SET n = n + 1').run({u: u.id, t: t.id, before});
        }
      }
    }
    reply.send({choice: choices[i], correct: q.correct, explanation: q.explanation});
  });
  /** For the page of a folder. closed: others do not see this quiz there until the folder or the quiz itself is open to them. */
  return (list: Row[], u: User | null) => { const of = bests(u); return list.map((t) => ({...brief(t, u), ...of(t), closed: !tests.visible(t.source_id ?? t.id, null)})); };
}
