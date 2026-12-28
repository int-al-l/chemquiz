import books from '../data/tb-quizzes.json';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import type {AddressInfo} from 'node:net';
import WebSocket from 'ws';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import type {Rooms} from '../server/live.ts';
import {choiceOf, deal, isReady, isRight, problemOf, testAnswer, testQuestion} from '../shared/test.ts';
import type {TestQuestion} from '../shared/test.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
beforeEach(async () => { db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`)}); });
afterEach(async () => { await app.close(); db.close(); });
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => { const r = await app.inject({method, url, headers: {cookie}, payload}); return {...r.json(), code: r.statusCode, body: r.body}; };

const q = (n: number, right = 1): TestQuestion => testQuestion({id: `q${n}`, text: `Question ${n}`, explanation: `SECRET-why-${n}`,
  answers: Array.from({length: 4}, (_, i) => testAnswer({text: `${n}-${i < right ? 'yes' : 'no'}-${i}`, ok: i < right, description: i ? '' : `SECRET-about-${n}`}))});
const make = async (cookie: string, questions: TestQuestion[], name = 'Titration') => (await call(cookie, 'POST', '/api/tests', {name, questions})).id as string;
const publish = (cookie: string, id: string) => call(cookie, 'PUT', `/api/tests/${id}/public`, {public: true});
/** Indices of the right options, known here by their texts. */
const rightOf = (x: {options: {text?: string}[]}) => x.options.flatMap((o, i) => (o.text!.includes('yes') ? [i] : []));

describe('questions', () => {
  it('names the first thing to fix', () => {
    const x = q(1), a = (text: string, ok = false) => testAnswer({text, ok});
    expect(problemOf(x)).toBeNull();
    expect(problemOf({...x, text: ' '})).toBe('empty');
    expect(problemOf({...x, text: '', image: '/img/a.webp'})).toBeNull();
    expect(problemOf({...x, answers: [a('one', true)]})).toBe('few');
    expect(problemOf({...x, answers: [a('one', true), a(' ')]})).toBe('blank');
    expect(problemOf({...x, answers: [a('one', true), a('one ')]})).toBe('same');
    expect(problemOf({...x, answers: [a('Co', true), a('CO')]})).toBeNull();
    expect(problemOf({...x, answers: [a('one'), a('two')]})).toBe('none');
    expect(problemOf({...x, answers: [a('one', true), a('two', true)]})).toBe('all');
    expect(isReady('', [x])).toBe(false); expect(isReady('A', [])).toBe(false); expect(isReady('A', [x])).toBe(true);
  });
  it('counts only a complete answer', () => {
    expect(isRight([0, 2], [0, 2])).toBe(true); expect(isRight([0, 2], [2, 0])).toBe(true);
    for (const c of [[0], [0, 1, 2], [], null, 0]) expect(isRight([0, 2], c)).toBe(false);
    expect(isRight(1, 1)).toBe(true); expect(isRight(0, null)).toBe(false);
    for (const c of [[0, 0], [4], [-1], [0.5], 'x', 0, null]) expect(choiceOf(c, 4)).toBeNull();
  });
  it('shuffles answers together with their marks', () => {
    const orders = new Set<string>();
    for (let i = 0; i < 40; i++) { const d = deal(q(1, 2)); expect(d.correct).toEqual(rightOf(d)); expect(d.multi).toBe(true); orders.add(d.options.map((o) => o.text).join()); expect(d.descriptions[d.options.findIndex((o) => o.text === '1-yes-0')]).toBe('SECRET-about-1'); }
    expect(orders.size).toBeGreaterThan(5);
  });
});

describe('photo answers and drafts', () => {
  const pics = (n: number, o: Partial<TestQuestion> = {}) => testQuestion({id: 'p', text: 'Find: A', photos: true, answers: Array.from({length: n}, (_, i) => testAnswer({text: 'SECRET-text', image: `/img/p${i}.webp`, ok: !i, description: `SECRET-name-${i}`})), ...o});
  it('names what to fix', () => {
    expect(problemOf(pics(3))).toBeNull();
    expect(problemOf(pics(3, {missing: 'a.jpg'}))).toBe('missing');
    expect(problemOf(pics(2, {answers: [testAnswer({image: '/img/a.webp', ok: true}), testAnswer({text: 'words'})]}))).toBe('noPhoto');
    expect(problemOf(pics(2, {answers: [testAnswer({image: '/img/a.webp', ok: true}), testAnswer({image: '/img/a.webp'})]}))).toBe('same');
    expect(problemOf(q(1))).toBeNull(); expect(problemOf({...q(1), text: 'x'.repeat(201)})).toBe('long');
  });
  it('a player gets only the photos until the answer', async () => {
    const a = await signIn('Anna'), id = await make(a, [pics(4)]);
    const started = await call('', 'POST', `/api/tests/${id}/play`, {}); expect(started.code).toBe(404);
    const g = await call(a, 'POST', `/api/tests/${id}/play`, {});
    expect(g.body).not.toMatch(/SECRET|correct/); expect(g.questions[0].options).toHaveLength(4); expect(g.questions[0].options.every((o: object) => Object.keys(o).join() === 'image')).toBe(true);
    const right = g.questions[0].options.findIndex((o: {image: string}) => o.image === '/img/p0.webp');
    expect((await call(a, 'POST', `/api/test-plays/${g.id}`, {i: 0, choice: [right]})).correct).toEqual([right]);
  });
  it('a long text is kept in a draft and does not let it be published', async () => {
    const a = await signIn('Anna'), id = await make(a, [{...q(1), text: 'x'.repeat(900)}]);
    expect((await call(a, 'GET', `/api/tests/${id}`)).questions[0].text).toHaveLength(900);
    expect((await publish(a, id)).code).toBe(400);
  });
  it('quizzes saved before photo answers still open and play', async () => {
    const a = await signIn('Anna'), id = await make(a, [q(1)]);
    db.prepare('UPDATE tests SET questions = ? WHERE id = ?').run(JSON.stringify([{id: 'o', text: 'Old', image: '', explanation: '', answers: [{text: 'yes', ok: true, description: ''}, {text: 'no', ok: false, description: ''}]}]), id);
    expect((await call(a, 'GET', `/api/tests/${id}`)).questions[0]).toMatchObject({photos: false, missing: '', answers: [{image: ''}, {image: ''}]});
    expect((await call(a, 'POST', `/api/tests/${id}/play`, {})).questions[0].options.map((o: {text: string}) => o.text).sort()).toEqual(['no', 'yes']);
  });
  it('a game without questions gets no PIN', async () => {
    const a = await signIn('Anna');
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Photos', cards: [1, 2, 3].map((i) => ({name: '', description: '', images: [`/img/p${i}.webp`]}))});
    expect(await call(a, 'POST', '/api/live', {decks: [id], mode: 'mix', count: 10, seconds: 20})).toMatchObject({code: 400, error: 'No cards to play'});
    expect((await call(a, 'GET', '/api/decks')).mine[0].play).toEqual({mix: 0, name: 0, find: 0, noName: 3});
  });
});

describe('library', () => {
  it('a new quiz is only for its author; Explore shows it without answers', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const id = await make(a, [q(1), q(2, 2)]);
    expect((await call(b, 'GET', `/api/tests/${id}`)).code).toBe(404);
    expect((await call('', 'POST', `/api/tests/${id}/play`, {})).code).toBe(404);
    expect((await call(b, 'PUT', `/api/tests/${id}/public`, {public: true})).code).toBe(404);
    expect((await publish(a, id)).code).toBe(200);
    for (const who of [b, '']) {
      expect((await call(who, 'GET', '/api/tests')).explore.filter((x: {folder?: string}) => !x.folder)).toMatchObject([{id, total: 2, author: 'Anna', own: false}, {id: 'element-names'}]);
      const page = await call(who, 'GET', `/api/tests/${id}`);
      expect(page.questions).toEqual([{id: 'q1', text: 'Question 1', image: ''}, {id: 'q2', text: 'Question 2', image: ''}]);
      expect(page.body).not.toMatch(/SECRET|yes|correct|multi/);
    }
    expect((await call(a, 'GET', `/api/tests/${id}`)).questions).toEqual([q(1), q(2, 2)]);
    expect((await call(a, 'GET', '/api/tests')).explore.filter((x: {folder?: string}) => !x.folder)).toMatchObject([{id: 'element-names'}]);
    expect((await call(b, 'PUT', `/api/tests/${id}`, {name: 'Mine', questions: []})).code).toBe(403);
    expect((await call(b, 'DELETE', `/api/tests/${id}`)).code).toBe(403);
    expect((await call('', 'POST', '/api/tests', {name: 'x', questions: []})).code).toBe(401);
  });
  it('a deleted quiz comes back with its results, folder and class', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, [q(1), q(2)]), g = (await call(a, 'POST', '/api/groups', {name: '9A', kind: 'class'})).id;
    await call(a, 'POST', `/api/groups/${g}/add`, {kind: 'quiz', item: id, give: false}); await call(a, 'PUT', `/api/tests/${id}/link`, {linked: true}); await call(a, 'PUT', `/api/tests/${id}/folder`, {name: 'Acids'});
    const p = await call(b, 'POST', `/api/tests/${id}/play`, {}); for (const i of [0, 1]) await call(b, 'POST', `/api/test-plays/${p.id}`, {i, choice: rightOf(p.questions[i])});
    const before = [(await call(a, 'GET', '/api/tests')).mine, (await call(b, 'GET', `/api/tests/${id}`)).best, (await call(a, 'GET', `/api/groups/${g}`)).quizzes];
    expect((await call(a, 'DELETE', `/api/tests/${id}`)).code).toBe(200); expect((await call(a, 'GET', '/api/tests')).mine).toEqual([]); expect((await call(a, 'GET', `/api/tests/${id}`)).code).toBe(404);
    expect((await call(b, 'POST', `/api/tests/${id}/restore`, {})).code).toBe(404); expect((await call('', 'POST', `/api/tests/${id}/restore`, {})).code).toBe(401);
    expect((await call(a, 'POST', `/api/tests/${id}/restore`, {})).code).toBe(200);
    expect([(await call(a, 'GET', '/api/tests')).mine, (await call(b, 'GET', `/api/tests/${id}`)).best, (await call(a, 'GET', `/api/groups/${g}`)).quizzes]).toEqual(before); expect(before[1]).toEqual({right: 2, total: 2});
    expect((await call(a, 'POST', `/api/tests/${id}/restore`, {})).code).toBe(404);
  });
  it('a quiz may be opened by its link and stay out of Explore', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, [q(1), q(2)]), link = (who: string, linked: boolean, x = id) => call(who, 'PUT', `/api/tests/${x}/link`, {linked});
    expect((await call(a, 'GET', `/api/tests/${id}`)).linked).toBe(false); expect((await call(b, 'GET', `/api/tests/${id}`)).code).toBe(404); expect((await link(b, true)).code).toBe(404);
    expect((await link(a, true)).code).toBe(200); expect((await call(a, 'GET', `/api/tests/${id}`)).linked).toBe(true);
    for (const who of [b, '']) {
      const page = await call(who, 'GET', `/api/tests/${id}`); expect(page).toMatchObject({code: 200, linked: false, public: false, total: 2}); expect(page.body).not.toMatch(/SECRET|yes/);
      expect((await call(who, 'POST', `/api/tests/${id}/play`, {})).code).toBe(201);
      expect((await call(who, 'GET', '/api/tests')).explore.some((x: {id: string}) => x.id === id)).toBe(false); expect((await call(who, 'GET', '/api/find?q=Question')).quizzes.some((x: {id: string}) => x.id === id)).toBe(false);
    }
    const copy = (await call(b, 'PUT', `/api/tests/${id}/saved`, {})).id; expect(copy).toBeTruthy();
    expect((await link(a, false)).code).toBe(200); expect((await call('', 'GET', `/api/tests/${id}`)).code).toBe(404); expect((await call(b, 'GET', `/api/tests/${copy}`)).code).toBe(200);
    const draft = await make(a, []); expect((await link(a, true, draft)).code).toBe(400);
  });
  it('an unfinished question is skipped, and the quiz goes on without it', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), bad = {...q(2), text: 'UNFINISHED', answers: q(2).answers.map((x) => ({...x, ok: false}))};
    const id = await make(a, [q(1)]); await publish(a, id);
    expect((await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(1), bad]})).ready).toBe(true);
    // The author sees both, everybody else only what is finished: in Explore, on the page, in a game and in a saved copy.
    expect((await call(a, 'GET', '/api/tests')).mine).toMatchObject([{id, ready: true, total: 2, available: 1}]);
    expect((await call(a, 'GET', `/api/tests/${id}`)).questions).toHaveLength(2);
    expect((await call('', 'GET', '/api/tests')).explore.find((x: {id: string}) => x.id === id)).toMatchObject({ready: true, total: 1});
    const page = await call(b, 'GET', `/api/tests/${id}`); expect(page).toMatchObject({total: 1}); expect(page.questions).toHaveLength(1); expect(page.body).not.toContain('UNFINISHED');
    for (const who of [a, b, '']) expect((await call(who, 'POST', `/api/tests/${id}/play`, {})).questions).toHaveLength(1);
    expect((await call(a, 'POST', '/api/live', {test: id})).code).toBe(201);
    const copy = (await call(b, 'PUT', `/api/tests/${id}/saved`, {})).id, mine = await call(b, 'GET', `/api/tests/${copy}?edit=1`);
    expect(mine).toMatchObject({ready: true, total: 1}); expect(mine.body).not.toContain('UNFINISHED');
    // Without a name nobody can find it.
    expect((await call(a, 'PUT', `/api/tests/${id}`, {name: '', questions: [q(1)]})).ready).toBe(false); expect((await call('', 'GET', `/api/tests/${id}`)).code).toBe(404);
  });
  it('a draft of the time when one mistake stopped the whole quiz can be played after an update', async () => {
    const file = `${mkdtempSync(`${tmpdir()}/cq-`)}/old.sqlite`, old = openDb(file), bad = {...q(2), text: ''};
    old.prepare("INSERT INTO users (id, sub, name, created_at) VALUES (1, 's', 'Old', 1)").run();
    const add = old.prepare("INSERT INTO tests (id, owner_id, author, name, ready, good, total, questions, created_at, updated_at) VALUES (?, 1, 'Old', ?, ?, 0, ?, ?, 1, 1)");
    add.run('half', 'Half', 0, 2, JSON.stringify([q(1), bad])); add.run('done', 'Done', 1, 2, JSON.stringify([q(1), q(2)])); add.run('none', 'None', 0, 1, JSON.stringify([bad])); add.run('unnamed', '', 0, 1, JSON.stringify([q(1)]));
    old.close();
    const now = openDb(file);
    expect(now.prepare('SELECT id, ready, good FROM tests ORDER BY id').all()).toEqual([{id: 'done', ready: 1, good: 2}, {id: 'half', ready: 1, good: 1}, {id: 'none', ready: 0, good: 0}, {id: 'unnamed', ready: 0, good: 1}]);
    now.close();
  });
  it('a draft without a finished question is kept, but cannot be played, hosted or shown', async () => {
    const a = await signIn('Anna'), bad = {...q(2), answers: q(2).answers.map((x) => ({...x, ok: false}))};
    const id = await make(a, [bad]);
    expect((await call(a, 'GET', '/api/tests')).mine).toMatchObject([{id, ready: false, own: true}]);
    expect((await call(a, 'POST', `/api/tests/${id}/play`, {})).code).toBe(400);
    expect((await call(a, 'POST', '/api/live', {test: id})).code).toBe(400);
    expect((await publish(a, id)).code).toBe(400);
    // Preview shows the questions that are ready.
    expect((await call(a, 'POST', `/api/tests/${id}/play`, {preview: true})).code).toBe(400);
    expect((await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(1), q(2)]})).ready).toBe(true);
    await publish(a, id);
    // A mistake takes the quiz out of Explore, the correction brings it back.
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [bad]});
    expect((await call('', 'GET', '/api/tests')).explore.filter((x: {folder?: string}) => !x.folder)).toMatchObject([{id: 'element-names'}]); expect((await call('', 'GET', `/api/tests/${id}`)).code).toBe(404);
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(1)]});
    expect((await call('', 'GET', '/api/tests')).explore).toHaveLength(19);
  });
  it('a saved copy does not follow the author: not with edits, not when the quiz is deleted; its owner can change it', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const id = await make(a, [q(1)]); await publish(a, id);
    const copy = (await call(b, 'PUT', `/api/tests/${id}/saved`, {})).id;
    expect(copy).not.toBe(id);
    expect((await call(b, 'PUT', `/api/tests/${id}/saved`, {})).id).toBe(copy);
    expect((await call(b, 'GET', `/api/tests/${id}`)).saved).toBe(copy);
    const list = await call(b, 'GET', '/api/tests');
    expect(list.explore.filter((x: {folder?: string}) => !x.folder)).toMatchObject([{id, saved: true, saves: 1}, {id: 'element-names'}]); expect(list.mine).toMatchObject([{id: copy, own: false, author: 'Anna', name: 'Titration'}]);
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'Changed', questions: [q(8), q(9)]});
    const same = async () => { const c = await call(b, 'GET', `/api/tests/${copy}`); expect(c).toMatchObject({name: 'Titration', total: 1, saved: copy, own: false, questions: [{id: 'q1', text: 'Question 1', image: ''}]}); expect(c.body).not.toContain('SECRET'); };
    await same();
    expect((await call(a, 'DELETE', `/api/tests/${id}`)).code).toBe(200);
    await same();
    const p = await call(b, 'POST', `/api/tests/${copy}/play`, {});
    expect(p.questions).toHaveLength(1);
    // The page hides the answers, the editor of the copy shows them.
    expect((await call(b, 'GET', `/api/tests/${copy}?edit=1`)).questions).toEqual([q(1)]);
    expect((await call(a, 'GET', `/api/tests/${copy}?edit=1`)).code).toBe(404);
    expect(await call(b, 'PUT', `/api/tests/${copy}`, {name: 'Mine', questions: [q(1), q(2)]})).toMatchObject({code: 200, id: copy, ready: true});
    expect(await call(b, 'GET', `/api/tests/${copy}`)).toMatchObject({name: 'Mine', total: 2, own: false, edit: true});
    expect((await call(b, 'PUT', `/api/tests/${copy}/public`, {public: true})).code).toBe(403);
    expect((await call(a, 'GET', `/api/tests/${copy}`)).code).toBe(404);
    expect((await call(b, 'DELETE', `/api/tests/${copy}`)).code).toBe(200);
    expect((await call(b, 'GET', '/api/tests')).mine).toEqual([]);
  });
});

describe('play', () => {
  it('keeps the author’s order, checks on the server and answers once', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const id = await make(a, [q(1), q(2, 2), q(3)]);
    const p = await call(a, 'POST', `/api/tests/${id}/play`, {});
    expect(p.questions.map((x: {prompt: {text: string}}) => x.prompt.text)).toEqual(['Question 1', 'Question 2', 'Question 3']);
    expect(p.questions.map((x: {multi: boolean}) => x.multi)).toEqual([false, true, false]);
    expect(p.body).not.toMatch(/SECRET|correct|description|explanation/);
    // The game goes on with the questions it was started with.
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(7)]});
    const right = rightOf(p.questions[1]);
    const url = `/api/test-plays/${p.id}`;
    expect((await call(b, 'POST', url, {i: 1, choice: right})).code).toBe(404);
    expect((await call(a, 'POST', url, {i: 1, choice: [9]})).code).toBe(400);
    const first = await call(a, 'POST', url, {i: 1, choice: [right[0]]});
    expect(first).toMatchObject({choice: [right[0]], correct: right, explanation: 'SECRET-why-2'});
    expect((await call(a, 'POST', url, {i: 1, choice: right})).choice).toEqual([right[0]]);
  });
  it('repeats only the questions answered wrong, and that is not a result of the quiz', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, Array.from({length: 12}, (_, i) => q(i, 1 + i % 2)));
    const p = await call(a, 'POST', `/api/tests/${id}/play`, {});
    for (const [i, x] of p.questions.entries()) await call(a, 'POST', `/api/test-plays/${p.id}`, {i, choice: i > 1 ? [] : rightOf(x)});
    expect((await call(b, 'POST', `/api/tests/${id}/play`, {missed: p.id})).code).toBe(404);
    const again = await call(a, 'POST', `/api/tests/${id}/play`, {missed: p.id});
    expect(again.questions.map((x: {prompt: {text: string}}) => x.prompt.text)).toEqual(p.questions.slice(2).map((x: {prompt: {text: string}}) => x.prompt.text));
    expect(again.body).not.toMatch(/SECRET|correct/);
    for (const [i, x] of again.questions.entries()) expect((await call(a, 'POST', `/api/test-plays/${again.id}`, {i, choice: rightOf(x)})).correct).toEqual(rightOf(x));
    expect((await call(a, 'GET', '/api/me')).fresh).not.toContain('perfect');
  });
  it('tells only those who write the quiz where each question is in the editor', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, [q(1), {...q(2), answers: []}, q(3), q(4)]);
    await publish(a, id);
    const p = await call(a, 'POST', `/api/tests/${id}/play`, {});
    expect(p).toMatchObject({test: id, places: [1, 3, 4]});
    for (const i of [0, 1, 2]) await call(a, 'POST', `/api/test-plays/${p.id}`, {i, choice: i ? [] : rightOf(p.questions[0])});
    expect((await call(a, 'POST', `/api/tests/${id}/play`, {missed: p.id})).places).toEqual([3, 4]);
    for (const c of [b, '']) { const r = await call(c, 'POST', `/api/tests/${id}/play`, {}); expect(r.code).toBe(201); expect(r.places).toBeUndefined(); }
  });
  it('the host of a finished game finds each question in the editor, or its card', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, [q(1), q(2), q(3)]), uid = (c: string) => call(c, 'GET', '/api/me').then((r) => r.user.id as number);
    const {id: deck} = await call(a, 'POST', '/api/decks', {name: 'D', cards: [{name: 'Water', description: 'H2O', images: []}, {name: 'Salt', description: 'NaCl', images: []}]});
    const report = async (c: string, source: string, questions: object[]) => {
      const set = db.prepare('INSERT INTO game_sets (questions) VALUES (?)').run(JSON.stringify(questions)).lastInsertRowid;
      const g = db.prepare("INSERT INTO games (user_id, hosted, players, place, at, title, source) VALUES (?, 1, 1, NULL, 1, 'G', ?)").run(await uid(c), source).lastInsertRowid;
      db.prepare("INSERT INTO game_answers VALUES (?, ?, '[]', ?, 0)").run(g, set, questions.length);
      return (await call(c, 'GET', `/api/profile/games/${g}?host=1`)).fix;
    };
    const asked = [1, 2, 3].map((n) => ({kind: 'test', prompt: {text: `Question ${n}`}, options: [], correct: [0]}));
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(3), q(1)]});
    expect(await report(a, 'quiz:' + id, asked)).toEqual([`/q/${id}/edit?n=2`, null, `/q/${id}/edit?n=1`]);
    const word = {kind: 'find', prompt: {text: 'Salt'}, correct: 1, options: [{text: 'H2O', card: {name: 'Water', description: 'H2O', images: []}}, {text: 'NaCl', card: {name: 'Salt', description: 'NaCl', images: []}}]};
    expect(await report(a, 'decks:' + deck, [word])).toMatchObject([{deck, card: {name: 'Salt', description: 'NaCl'}}]);
    await publish(a, id);
    expect(await report(b, 'quiz:' + id, asked)).toBeUndefined();
    expect(await report(b, 'decks:' + deck, [word])).toBeUndefined();
  });
  it('gives Perfect quiz from ten questions without a mistake, and no experience', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const play = async (cookie: string, id: string, {preview = false, miss = false} = {}) => {
      const p = await call(cookie, 'POST', `/api/tests/${id}/play`, {preview});
      for (const [i, x] of p.questions.entries()) await call(cookie, 'POST', `/api/test-plays/${p.id}`, {i, choice: miss && !i ? [] : rightOf(x)});
      return (await call(cookie, 'GET', '/api/me')).fresh as string[];
    };
    const ten = await make(a, Array.from({length: 10}, (_, i) => q(i, 1 + i % 2))), nine = await make(a, Array.from({length: 9}, (_, i) => q(i)));
    expect(await play(a, nine)).toEqual([]);
    expect(await play(a, ten, {preview: true})).toEqual([]);
    expect(await play(a, ten, {miss: true})).toEqual([]);
    expect(await play(a, ten)).toEqual(['perfect']);
    await publish(a, ten);
    expect(await play(b, ten)).toEqual(['perfect']);
    expect((await call(a, 'GET', '/api/me')).user.xp).toBe(0);
    expect(db.prepare('SELECT COUNT(*) n FROM reviews').get()).toEqual({n: 0});
  });
});

describe('multiplayer', () => {
  type M = Record<string, any>;
  const line = async (hello: object, cookie = '') => {
    const port = app.server.listening ? (app.server.address() as AddressInfo).port : Number(new URL(await app.listen({port: 0})).port);
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {headers: {cookie}}), got: M[] = [];
    ws.on('message', (m) => got.push(JSON.parse(String(m))));
    await new Promise((r) => ws.once('open', r));
    ws.send(JSON.stringify(hello));
    return {ws, got, say: (m: object) => ws.send(JSON.stringify(m)), until: (f: (m: M) => boolean): Promise<M> => vi.waitFor(() => { const m = got.findLast(f); if (!m) throw new Error('waiting'); return m; }, {timeout: 9000, interval: 15})};
  };
  it.each(['tb-05', 'tb-17'])('finishes a guest game of %s with a random subset and fixed answer positions', async (id) => {
    const {pin, key} = await call('', 'POST', '/api/live', {test: id, count: 2});
    const board = await line({t: 'host', pin, key});
    const player = await line({t: 'join', pin, name: 'Anna'});
    await board.until(m => m.count === 1);
    board.say({t: 'start'});
    const seen = new Set<string>();
    for (let i = 0; i < 2; i++) {
      const x = await player.until(m => m.phase === 'question' && m.i === i);
      expect(x.n).toBe(2);
      const source = books.find(b => b.id === id)!.questions.find(q => q.en[0] === x.q.prompt.text)!;
      seen.add(source.id);
      expect(x.q.options).toEqual(source.en.slice(1,-1).map(text => ({text})));
      player.say({t: 'answer', i, choice: source.correct});
      const result = await board.until(m => m.phase === 'result' && m.i === i);
      expect(result.explanation).toBe(source.en.at(-1));
      board.say({t: 'next', i});
    }
    expect(seen.size).toBe(2);
    expect(await player.until(m => m.phase === 'final')).toMatchObject({n: 2, me: {right: 2}});
    board.ws.terminate(); player.ws.terminate();
  }, 30000);
  it('keeps the best result of every quiz a person has played: own, ready and saved ones', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), id = await make(a, [q(1), q(2)]); await publish(a, id);
    const play = async (who: string, t: string, rights: number) => { const g = await call(who, 'POST', `/api/tests/${t}/play`, {}); let r = 0;
      for (const [i, x] of g.questions.entries()) { const try0 = await call(who, 'POST', `/api/test-plays/${g.id}`, {i, choice: i < rights ? [x.options.findIndex((o: M) => o.text.includes('-yes-'))] : [x.options.findIndex((o: M) => !o.text.includes('-yes-'))]}); r += Number(JSON.stringify(try0.correct) === JSON.stringify(try0.choice)); } return r; };
    const bestOf = async (who: string, t: string) => (await call(who, 'GET', `/api/tests/${t}`)).best, all = async (who: string) => { const l = await call(who, 'GET', '/api/tests'); return new Map([...l.mine, ...l.groups, ...l.explore].map((x: M) => [x.id, x.best])); };
    expect(await bestOf(a, id)).toBeUndefined();
    expect(await play(a, id, 1)).toBe(1); expect(await bestOf(a, id)).toEqual({right: 1, total: 2}); await play(a, id, 2); await play(a, id, 0); expect(await bestOf(a, id)).toEqual({right: 2, total: 2}); expect((await all(a)).get(id)).toEqual({right: 2, total: 2});
    // Nobody else sees it; a guest has none.
    expect(await bestOf(b, id)).toBeUndefined(); expect(await bestOf('', id)).toBeUndefined(); expect((await all(b)).get(id)).toBeUndefined();
    // A ready quiz is not a row of the database.
    const r = await play(b, 'tb-01', 0); expect(await bestOf(b, 'tb-01')).toEqual({right: r, total: books.find((x) => x.id === 'tb-01')!.questions.length}); expect((await all(b)).get('tb-01')).toBeTruthy();
    // A saved copy shares the result with its quiz until the person changes it.
    const copy = (await call(b, 'PUT', `/api/tests/${id}/saved`, {})).id; await play(b, copy, 1); expect(await bestOf(b, copy)).toEqual({right: 1, total: 2}); expect(await bestOf(b, id)).toEqual({right: 1, total: 2});
    expect((await call(b, 'PUT', `/api/tests/${copy}`, {name: 'Mine', questions: [q(1), q(2), q(3)]})).code).toBe(200); expect(await bestOf(b, copy)).toBeUndefined(); await play(b, copy, 3); expect(await bestOf(b, copy)).toEqual({right: 3, total: 3});
  });
  it('a question may have its own time; questions and answers go in any order only when asked to', async () => {
    const h = await signIn('Host'), many = Array.from({length: 24}, (_, k) => q(k + 1));
    const id = await make(h, [{...q(1), time: 60}, {...q(2), time: 2}, q(3)]), long = await make(h, many);
    // Without a time of its own the question is kept as before; too short a time becomes the shortest one.
    expect((await call(h, 'GET', `/api/tests/${id}`)).questions.map((x: M) => x.time)).toEqual([60, 5, undefined]);
    expect((await call(h, 'GET', `/api/tests/${id}`)).questions[2]).toEqual(q(3));
    expect((await call(h, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [{...q(1), time: 9000}]})).code).toBe(400);
    expect((await call(h, 'POST', `/api/tests/${id}/play`, {})).questions.map((x: M) => x.time)).toEqual([60, 5, undefined]);
    const order = async (mixed?: boolean) => (await call(h, 'POST', `/api/tests/${long}/play`, {...(mixed !== undefined && {mixed})})).questions.map((x: M) => x.prompt.text), all = many.map((x) => x.text);
    expect(await order()).toEqual(all); const o = await order(true); expect(o).not.toEqual(all); expect([...o].sort()).toEqual([...all].sort());
    const mine = await call(h, 'POST', '/api/live', {test: id, seconds: 20}), board = await line({t: 'host', pin: mine.pin, key: mine.key}), player = await line({t: 'join', pin: mine.pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'});
    for (const [i, s] of [60, 5, 20].entries()) {
      const x = await player.until((m) => m.phase === 'question' && m.i === i); expect(x).toMatchObject({totalMs: s * 1000, seconds: s}); expect(x.leftMs).toBeLessThanOrEqual(s * 1000); expect(x.leftMs).toBeGreaterThan(s * 1000 - 3000);
      player.say({t: 'answer', i, choice: [0]}); await board.until((m) => m.phase === 'result' && m.i === i); board.say({t: 'next', i});
    }
    board.ws.terminate(); player.ws.terminate();
    const other = await call(h, 'POST', '/api/live', {test: long, mixed: true}), b2 = await line({t: 'host', pin: other.pin, key: other.key}), p2 = await line({t: 'join', pin: other.pin, name: 'Anna'});
    await b2.until((m) => m.count === 1); b2.say({t: 'start'}); const seen: string[] = [];
    for (let i = 0; i < 4; i++) { const x = await p2.until((m) => m.phase === 'question' && m.i === i); seen.push(x.q.prompt.text); p2.say({t: 'answer', i, choice: [0]}); await b2.until((m) => m.phase === 'result' && m.i === i); b2.say({t: 'next', i}); }
    expect(seen).not.toEqual(['Question 1', 'Question 2', 'Question 3', 'Question 4']);
    b2.ws.terminate(); p2.ws.terminate();
  }, 60000);
  it('a whole quiz: complete answers, host standings and counts, nothing before the end of the round, reconnections', async () => {
    const h = await signIn('Host'), a = await signIn('Anna');
    const id = await make(h, [q(1, 2), q(2)]);
    expect((await call(a, 'POST', '/api/live', {test: id})).code).toBe(404);
    const {pin, key} = await call(h, 'POST', '/api/live', {test: id, seconds: 20});
    expect(await call('', 'GET', `/api/live/${pin}`)).toMatchObject({title: 'Titration', icon: 30});
    await call(h, 'PUT', `/api/tests/${id}`, {name: 'T', questions: [q(7)]});
    let board = await line({t: 'host', pin, key}, h);
    const anna = await line({t: 'join', pin, name: 'Anna'}, a);
    let ben = await line({t: 'join', pin, name: 'Ben'});
    const {token} = await ben.until((m) => m.t === 'joined');
    await board.until((m) => m.count === 2); board.say({t: 'start'});
    const x = await anna.until((m) => m.phase === 'question');
    expect(x).toMatchObject({i: 0, n: 2, q: {kind: 'test', multi: true, prompt: {text: 'Question 1'}}});
    expect(x.q.options).toEqual(q(1, 2).answers.map(({text}) => ({text})));
    const right = rightOf(x.q), wrong = [0, 1, 2, 3].filter((i) => !right.includes(i));
    for (const bad of [right[0], [], [7], [right[0], right[0]]]) anna.say({t: 'answer', i: 0, choice: bad});
    anna.say({t: 'answer', i: 0, choice: right});
    expect((await anna.until((m) => m.answered === 1)).me.choice).toEqual(right);
    // Both sides lose the line in the middle of the question.
    ben.ws.terminate(); board.ws.terminate(); await anna.until((m) => m.paused);
    board = await line({t: 'host', pin, key}, h); ben = await line({t: 'join', pin, token});
    expect(await ben.until((m) => m.phase === 'question' && !m.paused)).toMatchObject({q: x.q, me: {choice: null}});
    for (const l of [anna, ben, board]) expect(JSON.stringify(l.got)).not.toMatch(/SECRET|"correct"|"about"|"counts"/);
    ben.say({t: 'answer', i: 0, choice: [right[0], wrong[0]]});
    const res = await board.until((m) => m.phase === 'result');
    expect(res.counts).toEqual([0, 1, 2, 3].map((i) => Number(right.includes(i)) + Number(i === right[0] || i === wrong[0])));
    expect(res).toMatchObject({correct: right, explanation: 'SECRET-why-1', players: [{name: 'Anna'}, {name: 'Ben'}]});
    expect(res.about.filter(Boolean)).toEqual([{name: '1-yes-0', description: 'SECRET-about-1'}]);
    expect(res.right).toBe(1);
    expect(res.standings).toMatchObject([{name: 'Anna', place: 1}, {name: 'Ben', place: 2, gained: 0}]);
    expect(JSON.stringify(res.standings)).not.toContain('choice');
    expect((await anna.until((m) => m.phase === 'result')).me).toMatchObject({ok: true, choice: right});
    expect((await ben.until((m) => m.phase === 'result')).me).toMatchObject({ok: false, gained: 0});
    // The result screen survives a new connection, and waits for Next.
    ben.ws.terminate(); board.ws.terminate();
    board = await line({t: 'host', pin, key}, h); ben = await line({t: 'join', pin, token});
    expect(await board.until((m) => m.phase === 'result')).toMatchObject({counts: res.counts, about: res.about, standings: res.standings});
    expect(await ben.until((m) => m.phase === 'result')).toMatchObject({correct: right, explanation: 'SECRET-why-1', me: {choice: [right[0], wrong[0]].sort()}});
    board.say({t: 'next', i: 0});
    const y = await anna.until((m) => m.phase === 'question' && m.i === 1);
    expect(y).toMatchObject({q: {multi: false}, me: {choice: null}}); expect(JSON.stringify(y)).not.toContain('SECRET');
    anna.say({t: 'answer', i: 1, choice: rightOf(y.q)}); ben.say({t: 'answer', i: 1, choice: rightOf(y.q)});
    await board.until((m) => m.phase === 'result' && m.i === 1); board.say({t: 'next', i: 1});
    const end = await anna.until((m) => m.phase === 'final' && m.revealed);
    expect(end).toMatchObject({me: {right: 2, place: 1}, wrong: [], n: 2});
    // The game is in the player's history with all right answers.
    const [game] = (await call(a, 'GET', '/api/profile/games')).items;
    expect(game).toMatchObject({title: 'Titration', total: 2, right: 2});
    expect(await call(a, 'GET', `/api/profile/games/${game.id}`)).toMatchObject({choices: [right, rightOf(y.q)], questions: [{kind: 'test', correct: right, explanation: 'SECRET-why-1'}, {}]});
  }, 40_000);
  it('a game with cards shows the counts and the card behind every option', async () => {
    const {pin, key} = await call('', 'POST', '/api/live', {decks: ['flasks'], mode: 'find', count: 1});
    const board = await line({t: 'host', pin, key}), p = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'});
    await p.until((m) => m.phase === 'question'); p.say({t: 'answer', i: 0, choice: 2});
    const r = await board.until((m) => m.phase === 'result');
    expect(r.counts).toEqual([0, 0, 1, 0]);
    expect(r.about).toHaveLength(4); expect(r.about[r.correct].name).toBe(r.q.prompt.text);
    expect(r.about.every((x: M) => x.name && x.description)).toBe(true);
  }, 15_000);
  it('the host removes a player from the lobby; the name is refused, another one is fine', async () => {
    const {pin, key} = await call('', 'POST', '/api/live', {test: 'tb-05', count: 1});
    const board = await line({t: 'host', pin, key}), rude = await line({t: 'join', pin, name: 'Rude'}), anna = await line({t: 'join', pin, name: 'Anna'});
    const two = await board.until((m) => m.count === 2), id = two.players.find((p: M) => p.name === 'Rude').id;
    anna.say({t: 'kick', id});
    board.say({t: 'kick', id: 999});
    board.say({t: 'kick', id});
    await rude.until((m) => m.t === 'kicked');
    expect((await board.until((m) => m.count === 1)).players.map((p: M) => p.name)).toEqual(['Anna']);
    expect(await (await line({t: 'join', pin, name: 'rude'})).until((m) => m.t === 'error')).toMatchObject({error: 'Choose another name'});
    await line({t: 'join', pin, name: 'Boris'});
    await board.until((m) => m.count === 2);
    board.say({t: 'start'});
    await board.until((m) => m.phase === 'question');
    board.say({t: 'kick', id: two.players.find((p: M) => p.name === 'Anna').id});
    anna.say({t: 'answer', i: 0, choice: [0]});
    await board.until((m) => m.answered === 1 && m.count === 2);
  });
  it('one game has either a quiz or decks', async () => {
    const h = await signIn('Host'), id = await make(h, [q(1)]);
    expect((await call(h, 'POST', '/api/live', {})).code).toBe(400);
    const {pin} = await call(h, 'POST', '/api/live', {test: id, decks: ['flasks']});
    expect((app as unknown as {rooms: Rooms}).rooms.get(pin)!.decks).toEqual([]);
  });
});

describe('built-in safety quizzes', () => {
  it('lists the same 17 quizzes after restarting and preserves saved copies and folders', async () => {
    const home = mkdtempSync(tmpdir() + '/quiz-restart-');
    const path = home + '/test.db';
    let cookie = '', copy = '', snapshot = '';
    for (let run = 0; run < 2; run++) {
      await app.close(); db.close();
      db = openDb(path); seed(db);
      app = await buildApp(db, {UPLOADS_DIR: home, ALLOW_DEMO_SIGN_IN: '1'});
      if (!run) cookie = await signIn('Ada');
      for (const lang of ['ru', 'en']) {
        const headers = {'x-lang': lang};
        const items = (await app.inject({url: '/api/tests', headers})).json().explore.filter((x: {folder?: string}) => x.folder);
        expect(items.map((t: {id: string}) => t.id)).toEqual(books.map(b => b.id));
        expect(items.map((t: {total: number}) => t.total)).toEqual([8,8,11,12,17,12,12,9,10,10,12,11,8,11,12,10,69]);
        expect(items[16]).toMatchObject({id: 'tb-17', name: lang === 'ru' ? 'Квиз по органической химии' : 'Organic Chemistry Quiz'});
        expect(items[4]).toMatchObject({name: lang === 'ru' ? 'ТБ 5 Первая помощь' : 'Lab safety 5 First aid'});
      }
      if (!run) {
        copy = (await call(cookie, 'PUT', '/api/tests/tb-03/saved', {})).id;
        expect((await call(cookie, 'PUT', '/api/tests/' + copy + '/folder', {name: 'Lab'})).code).toBe(200);
        snapshot = JSON.stringify(db.prepare('SELECT * FROM tests WHERE id=?').get(copy));
      }
      expect((await call(cookie, 'GET', '/api/tests')).mine).toMatchObject([{id: copy, folder: 'Lab'}]);
      expect(JSON.stringify(db.prepare('SELECT * FROM tests WHERE id=?').get(copy))).toBe(snapshot);
      expect(db.prepare("SELECT count(*) n FROM decks WHERE id LIKE 'tb-%'").get()).toEqual({n: 0});
    }
  });
  it('plays all questions as a guest in both languages and checks complete choices only', async () => {
    const multi: string[] = [];
    const ids = new Set<string>();
    for (const lang of ['ru','en'] as const) {
      for (const book of books) {
        const headers = {'x-lang': lang};
        const quiz = (await app.inject({url: '/api/tests/' + book.id, headers})).json();
        expect(quiz.questions.map((q: TestQuestion) => q.id)).toEqual(book.questions.map(q => q.id));
        const game = (await app.inject({method: 'POST', url: '/api/tests/' + book.id + '/play', headers, payload: {}})).json();
        expect(game.questions).toHaveLength(book.questions.length);
        for (const [i, source] of book.questions.entries()) {
          ids.add(source.id);
          const [text, ...fields] = source[lang], explanation = fields.pop();
          const item = game.questions[i];
          expect(item.prompt.text).toBe(text);
          if (book.id === 'tb-07') {
            if (!('image' in source) || typeof source.image !== 'string') throw Error(source.id);
            expect(item.prompt.image).toBe(source.image);
            expect(source.image).toMatch(/^\/img\/ghs[0-9a-z-]+\.webp$/);
            if (lang === 'ru') expect((await app.inject({url: source.image})).statusCode).toBe(200);
          }
          expect(item.options).toHaveLength(book.id === 'tb-17' ? fields.length : 4);
          expect(item.options.map((o: {text: string}) => o.text).sort()).toEqual([...fields].sort());
          expect(source[lang].join('')).not.toContain('*');
          if (book.id === 'tb-17') expect(explanation?.trim()).toBeTruthy();
          else expect(explanation).toContain(lang === 'ru' ? 'Источник:' : 'Source:');
          const choice = item.options.flatMap((o: {text: string}, j: number) => source.correct.includes(fields.indexOf(o.text)) ? [j] : []);
          expect(choice.length).toBe(source.correct.length);
          const r = await call('', 'POST', '/api/test-plays/' + game.id, {i, choice});
          expect(r).toMatchObject({correct: choice, explanation});
          expect(isRight(r.correct, choice)).toBe(true);
          if (choice.length > 1) {
            if (lang === 'ru') multi.push(source.id);
            expect(item.multi).toBe(true);
            for (const n of choice) expect(isRight(r.correct, [n])).toBe(false);
            for (const n of choice) expect(isRight(r.correct, choice.filter((v: number) => v !== n))).toBe(false);
            expect(isRight(r.correct, fields.map((_, n) => n))).toBe(false);
          }
        }
      }
    }
    expect(ids.size).toBe(242);
    expect(multi).toEqual(['tb-04-q06','tb-17-q06','tb-17-q12','tb-17-q19','tb-17-q27','tb-17-q38','tb-17-q67']);
  }, 30000);
  it('samples without replacement across the entire bank', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const game = await call('', 'POST', '/api/tests/tb-01/play', {count: 5});
      expect(game.questions.map((x: {prompt: {text: string}}) => x.prompt.text)).toEqual(books[0].questions.slice(1,6).map(q => q.en[0]));
    } finally { spy.mockRestore(); }
  });
});
