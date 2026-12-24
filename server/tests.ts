import {quizFolders, safetyQuizzes} from './safetyQuizzes.ts';
import elements from '../data/element-names.json' with {type: 'json'};
// Quizzes with the author's own questions. They live in their own tables: decks, Study and experience do not know about them.
import {randomBytes} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, TEST_NAME, asked, choiceOf, deal, sampleQuestions, isReady, isRight, problemOf, testAnswer, testQuestion} from '../shared/test.ts';
import type {TestDealt, TestQuestion} from '../shared/test.ts';
import type {Access, Place} from './access.ts';
import type {DB} from './db.ts';
import type {SaveStore} from './saves.ts';
import type {User} from './study.ts';

/** `source_id` is set in a saved copy: it belongs to the person who saved it and never changes. */
interface Row {folder?: string; id: string; owner_id: number | null; author: string; name: string; source_id: string | null; public: number; ready: number; total: number; questions: string; updated_at: number;
  group_id: string | null; deleted: number; edited_by: number | null; good: number}
/** `by` is the person who wrote the question as it is now; it stays on the server. */
type Stored = TestQuestion & {by?: number};
const DAY = 86_400_000;
/** Drafts may hold longer texts than a finished quiz: nothing is cut, the editor shows what to shorten. */
const DRAFT_TEXT = 2000;
const newId = () => randomBytes(8).toString('base64url');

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
    public: 1, ready: 1, total: questions.length, questions: JSON.stringify(questions), updated_at: 0, group_id: null, deleted: 0, edited_by: null, good: questions.length};
}
const builtIn = {ru: elementQuiz('ru'), en: elementQuiz('en')};
const localized = (req: FastifyRequest) => builtIn[req.headers['x-lang'] === 'ru' ? 'ru' : 'en'];

export function testStore(db: DB, groups: Access, saves: SaveStore) {
  saves.appeared('quiz', [builtIn.en.id, ...safetyQuizzes.en.keys()]);
  saves.appeared('quizzes', quizFolders.map((f) => f.id));
  const row = (id: string) => db.prepare('SELECT * FROM tests WHERE id = ?').get(id) as Row | undefined;
  const mine = (t: Row, u: User | null) => !!u && t.owner_id === u.id;
  const places = (t: Row, u: User | null): Place[] => (t.source_id ? [] : groups.places('quiz', t, u?.id));
  /** The author, or for a quiz of a group its editors. */
  const canEdit = (t: Row, u: User | null) => (t.group_id ? groups.canEdit(t.group_id, u?.id) : mine(t, u) && !t.source_id);
  /** A quiz of a group leaves out questions with mistakes; a personal one must have none. */
  const playable = (t: Row) => (t.group_id ? !!t.name && t.good > 0 : !!t.ready);
  return {
    row, mine, places, canEdit, playable,
    /** The author's own quiz, a saved copy, or a quiz in Explore. A quiz with mistakes is not in Explore. */
    visible: (id: string, u: User | null, ru = false) => {
      if (id === builtIn.en.id) return builtIn[ru ? 'ru' : 'en'];
      const safety = safetyQuizzes[ru ? 'ru' : 'en'].get(id);
      if (safety) return safety;
      const t = row(id); return t && !t.deleted && (mine(t, u) || (t.public && t.ready) || places(t, u).length > 0) ? t : undefined; },
    copyOf: (id: string, u: User | null) => (u ? (db.prepare('SELECT id FROM tests WHERE owner_id = ? AND source_id = ?').get(u.id, id) as {id: string} | undefined)?.id ?? null : null),
    questions: (t: Row) => (JSON.parse(t.questions) as Stored[]).map((q) => testQuestion({...q, answers: q.answers.map(testAnswer)})),
  };
}
export type TestStore = ReturnType<typeof testStore>;

export function testRoutes(app: FastifyInstance, db: DB, tests: TestStore, {need, who, imagePattern, perfect, groups, saves}: {
  groups: Access; saves: SaveStore;
  need: (req: FastifyRequest, reply: FastifyReply) => User | null; who: (req: FastifyRequest, reply: FastifyReply) => User | null;
  imagePattern: string; perfect: (u: User, total: number, right: number) => void;
}) {
  type Req = FastifyRequest<{Params: {id: string}}>;
  const missing = (reply: FastifyReply) => { reply.code(404).send({error: 'Quiz not found'}); return null; };
  const brief = (t: Omit<Row, 'questions'>, u: User | null = null) => {
    const edit = tests.canEdit(t as Row, u);
    // Those who do not edit a quiz of a group see it without the questions that are skipped.
    return {folder: t.folder, available: t.group_id ? t.good : t.total, id: t.id, name: t.name, total: t.group_id && !edit ? t.good : t.total, author: t.author, own: !!u && t.owner_id === u.id && !t.source_id,
      ready: tests.playable(t as Row), group: tests.places(t as Row, u)[0]?.name};
  };
  const COLUMNS = 'id, owner_id, author, name, source_id, public, ready, total, updated_at, group_id, good, deleted';

  app.get('/api/tests', (req, reply) => {
    const u = who(req, reply);
    const mine = u ? db.prepare(`SELECT ${COLUMNS} FROM tests WHERE owner_id = ? AND deleted = 0 ORDER BY updated_at DESC, rowid DESC`).all(u.id) as Row[] : [];
    if (u) {
      const folders = db.prepare('SELECT test_id, folder FROM quiz_filing WHERE user_id = ?').all(u.id) as {test_id: string; folder: string}[];
      const names = new Map(folders.map(f => [f.test_id, f.folder]));
      for (const t of mine) t.folder = names.get(t.id);
    }
    const ru = req.headers['x-lang'] === 'ru';
    // What the person has saved stays in Explore too; `saved` lets other pages show it once.
    const saved = new Set(mine.map((t) => t.source_id));
    const explore = (db.prepare(`SELECT ${COLUMNS} FROM tests WHERE public = 1 AND ready = 1 AND deleted = 0 ORDER BY created_at DESC, rowid DESC`).all() as Row[])
      .filter((t) => t.owner_id !== u?.id && !tests.places(t, u).length);
    const shared = u ? (db.prepare(`SELECT ${COLUMNS} FROM tests WHERE deleted = 0 AND (owner_id IS NULL OR owner_id != @u) AND (group_id IN (SELECT group_id FROM group_members WHERE user_id = @u)
      OR id IN (SELECT s.item_id FROM group_shares s JOIN group_members m ON m.group_id = s.group_id AND m.user_id = @u WHERE s.kind = 'quiz' AND s.removed_at IS NULL))
      ORDER BY updated_at DESC, rowid DESC`).all({u: u.id}) as Row[]) : [];
    const quiz = localized(req);
    explore.push(quiz, ...safetyQuizzes[ru ? 'ru' : 'en'].values());
    reply.send({mine: mine.map((t) => brief(t, u)), groups: shared.map((t) => brief(t, u)), explore: explore.map((t) => ({...brief(t), own: false, ...saves.marks('quiz', t), saved: saved.has(t.id)})),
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
    reply.send({ok: true});
  });
  app.delete('/api/quiz-folders/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const f = readyFolder(req, reply); if (!f) return;
    db.prepare('DELETE FROM saved_quiz_folders WHERE user_id = ? AND folder_id = ?').run(u.id, f.id);
    reply.send({ok: true});
  });
  app.get('/api/tests/:id', (req: Req, reply) => {
    const u = who(req, reply);
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    const own = tests.mine(t, u) && !t.source_id, edit = tests.canEdit(t, u), places = tests.places(t, u);
    const questions = tests.questions(t);
    // A saved copy shows the number and the label of the quiz it was made from, while that quiz is in Explore.
    const original = t.source_id ? tests.visible(t.source_id, u, req.headers['x-lang'] === 'ru') : undefined, from = original ?? t, marks = saves.marks('quiz', from);
    const editor = edit && t.edited_by ? {name: (db.prepare('SELECT name FROM users WHERE id = ?').get(t.edited_by) as {name: string}).name, you: t.edited_by === u?.id} : undefined;
    reply.send({...brief(t, u), own, edit, groups: places, owned: !!t.group_id, at: t.updated_at, editedBy: editor, public: !!t.public, saved: t.source_id ? t.id : own ? null : tests.copyOf(t.id, u), saves: from.public ? marks.saves : 0, ours: marks.ours, source: original?.id ?? null,
      // Only those who write the quiz get the answers. Others see what is asked, and nothing that hints at the answer.
      questions: edit ? questions.map(({by: _, ...q}: Stored) => q) : (t.group_id ? questions.filter((q) => !problemOf(q)) : questions).map(({id, text, image}) => ({id, text, image}))});
  });

  const text = {type: 'string', maxLength: DRAFT_TEXT, default: ''}, image = {type: 'string', default: '', pattern: `^$|${imagePattern}`}, yes = {type: 'boolean', default: false};
  const question = {type: 'object', additionalProperties: false, required: ['id', 'answers'], properties: {
      id: {type: 'string', minLength: 1, maxLength: 60}, text, explanation: text, missing: text, photos: yes,
      image,
      answers: {type: 'array', maxItems: MAX_ANSWERS, items: {type: 'object', additionalProperties: false, properties: {
        text, image, description: text, ok: yes}}}}};
  const body = {schema: {body: {type: 'object', required: ['name', 'questions'], properties: {
    name: {type: 'string', maxLength: TEST_NAME}, questions: {type: 'array', maxItems: MAX_TEST_QUESTIONS, items: question}}}}};
  const clean = (q: TestQuestion): TestQuestion => ({id: q.id, text: q.text.trim(), image: q.image, photos: q.photos, missing: q.missing, explanation: q.explanation.trim(),
    answers: q.answers.map((a) => ({text: a.text.trim(), image: a.image, ok: a.ok, description: a.description.trim()}))});
  /** A draft is kept as it is, with mistakes too. */
  const read = (req: FastifyRequest) => {
    const b = req.body as {name: string; questions: TestQuestion[]};
    const questions = b.questions.map(clean);
    const name = b.name.trim();
    return {name, total: questions.length, ready: isReady(name, questions) ? 1 : 0, questions: JSON.stringify(questions)};
  };
  const insert = db.prepare(`INSERT INTO tests (id, owner_id, author, name, source_id, ready, total, questions, created_at, updated_at)
    VALUES (@id, @owner, @author, @name, @source, @ready, @total, @questions, @now, @now) ON CONFLICT (owner_id, source_id) DO NOTHING`);
  app.post('/api/tests', body, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const id = newId();
    insert.run({...read(req), id, owner: u.id, author: u.name, source: null, now: Date.now()});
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
    const t = own(req, reply); if (!t) return;
    const b = read(req);
    db.prepare('UPDATE tests SET name = @name, ready = @ready, total = @total, questions = @questions, updated_at = @now WHERE id = @id').run({...b, id: t.id, now: Date.now()});
    reply.send({ready: !!b.ready});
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
        .run(name, isReady(name, list) ? 1 : 0, list.filter((q) => !problemOf(q)).length, list.length, JSON.stringify(list), at, u.id, t.id);
      return {conflicts, versions, prev: t.updated_at, at};
    })();
    reply.send(out);
  });
  app.put('/api/tests/:id/public', {schema: {body: {type: 'object', required: ['public'], properties: {public: {type: 'boolean'}}}}}, (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const g = tests.row(req.params.id);
    if (g?.group_id && tests.visible(g.id, u) && groups.role(g.group_id, u.id) !== 'owner') return reply.code(403).send({error: 'Only the owner can do this'});
    const t = g?.group_id && tests.visible(g.id, u) ? g : own(req, reply); if (!t) return;
    const on = (req.body as {public: boolean}).public;
    if (on && !t.ready) return reply.code(400).send({error: 'Fix the questions first'});
    db.prepare('UPDATE tests SET public = ? WHERE id = ?').run(on ? 1 : 0, t.id);
    reply.send({ok: true});
  });
  /** Copies stay when the author deletes the quiz: nothing links them but `source_id`. */
  app.delete('/api/tests/:id', (req: Req, reply) => {
    const t = own(req, reply, true); if (!t) return;
    db.transaction(() => { db.prepare("DELETE FROM group_shares WHERE kind = 'quiz' AND item_id = ?").run(t.id); db.prepare('DELETE FROM tests WHERE id = ?').run(t.id); })();
    reply.send({ok: true});
  });
  app.put('/api/tests/:id/saved', (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    if (tests.mine(t, u) || tests.places(t, u).length) return reply.send({id: t.id});
    let id = tests.copyOf(t.id, u);
    if (!id) {
      insert.run({id: newId(), owner: u.id, author: t.author, name: t.name, source: t.id, ready: 1, total: t.total, questions: t.questions, now: Date.now()});
      id = tests.copyOf(t.id, u);
    }
    reply.send({id});
  });
  /** Takes the save back, by the id of the quiz or of its copy: the copy is removed. */
  app.delete('/api/tests/:id/saved', (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    db.prepare('DELETE FROM tests WHERE owner_id = @u AND source_id IS NOT NULL AND (id = @id OR source_id = @id)').run({u: u.id, id: req.params.id});
    reply.send({ok: true});
  });

  // A personal folder exists while it contains quizzes. Moving a copy never changes its source.
  app.put('/api/tests/:id/folder', {schema: {body: {type: 'object', required: ['name'], properties: {
    name: {type: 'string', maxLength: 80}}}}}, (req: Req, reply) => {
    const u = need(req, reply); if (!u) return;
    const t = tests.row(req.params.id);
    if (!t || t.deleted || !tests.mine(t, u)) return missing(reply);
    const name = (req.body as {name: string}).name.trim();
    if (name) db.prepare('INSERT INTO quiz_filing VALUES (?,?,?) ON CONFLICT(user_id,test_id) DO UPDATE SET folder=excluded.folder').run(u.id, t.id, name);
    else db.prepare('DELETE FROM quiz_filing WHERE user_id=? AND test_id=?').run(u.id, t.id);
    reply.send({ok: true});
  });

  // ---- Play. The questions are dealt here and the answers are checked here.
  app.post('/api/tests/:id/play', {schema: {body: {type: 'object', properties: {count: {type: 'integer', minimum: 1, maximum: MAX_TEST_QUESTIONS}, preview: {type: 'boolean', default: false}}}}}, (req: Req, reply) => {
    const u = who(req, reply);
    const t = tests.visible(req.params.id, u, req.headers['x-lang'] === 'ru');
    if (!t) return missing(reply);
    const preview = (req.body as {preview: boolean}).preview;
    if (preview && !tests.canEdit(t, u)) return reply.code(403).send({error: 'Not your quiz'});
    if (!preview && !tests.playable(t)) return reply.code(400).send({error: 'Fix the questions first'});
    const valid = tests.questions(t).filter((q) => !problemOf(q));
    const questions = sampleQuestions(valid, preview ? undefined : (req.body as {count?: number}).count).map(deal);
    if (!questions.length) return reply.code(400).send({error: 'Fix the questions first'});
    const id = randomBytes(18).toString('base64url'), now = Date.now();
    db.prepare('DELETE FROM test_plays WHERE at < ?').run(now - DAY);
    db.prepare('INSERT INTO test_plays (id, user_id, preview, questions, choices, at, test_id) VALUES (?,?,?,?,?,?,?)').run(id, u?.id ?? null, preview ? 1 : 0, JSON.stringify(questions), JSON.stringify(questions.map(() => null)), now, t.id);
    reply.code(201).send({id, name: t.name, questions: questions.map(asked)});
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
        const t = p.test_id ? tests.row(p.test_id) : undefined;
        // The teacher sees the best result of a student; nobody else's results are kept.
        if (t && tests.places(t, u).some((g) => g.kind === 'class' && g.role === 'member')) db.prepare(`INSERT INTO quiz_results VALUES (?,?,?,?,?) ON CONFLICT (user_id, test_id) DO UPDATE SET
          correct = CASE WHEN excluded.correct * total > correct * excluded.total THEN excluded.correct ELSE correct END,
          total = CASE WHEN excluded.correct * total > correct * excluded.total THEN excluded.total ELSE total END, last_at = excluded.last_at`).run(u.id, t.id, right, questions.length, Date.now());
      }
    }
    reply.send({choice: choices[i], correct: q.correct, explanation: q.explanation});
  });
}
