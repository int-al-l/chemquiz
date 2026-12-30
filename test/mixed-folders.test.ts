import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
const start = async () => { seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`), ALLOW_DEMO_SIGN_IN: '1'}); };
beforeEach(async () => { db = openDb(':memory:'); await start(); });
afterEach(async () => { await app.close(); db.close(); });
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload: object = {}) => {
  const r = await app.inject({method, url, headers: {cookie}, ...(method === 'GET' ? {} : {payload})}); return {...r.json(), code: r.statusCode}; };
const deck = async (u: string, name = 'Words') => (await call(u, 'POST', '/api/decks', {name, cards: [{name: 'a', description: 'b', images: []}, {name: 'c', description: 'd', images: []}]})).id as string;
const quiz = async (u: string, name = 'Sums') => (await call(u, 'POST', '/api/tests', {name, questions: [testQuestion({id: 'q', text: 'Two and two?', answers: [testAnswer({text: 'Four', ok: true}), testAnswer({text: 'Five'})]})]})).id as string;
const ids = (list: {id: string}[]) => list.map((x) => x.id);

describe('decks and quizzes in one folder', () => {
  it('a folder is made with both, and its list is changed at once', async () => {
    const a = await signIn('A'), [d, e] = [await deck(a), await deck(a, 'More')], [q, z] = [await quiz(a), await quiz(a, 'More')];
    const {id} = await call(a, 'POST', '/api/folders', {name: 'Exam', decks: [d], quizzes: [q, 'tb-lab', 'nothing']});
    const page = await call(a, 'GET', `/api/folders/${id}`);
    expect([ids(page.decks), ids(page.quizzes), page.quizzes[0].closed]).toEqual([[d], [q], true]);
    expect((await call(a, 'GET', '/api/decks')).folders).toMatchObject([{id, decks: [d], quizzes: [q]}]);
    expect((await call(a, 'GET', '/api/tests')).mine.find((t: {id: string}) => t.id === q)).toMatchObject({folder: 'Exam', folderId: id});
    await call(a, 'PUT', `/api/folders/${id}/decks`, {decks: [e], quizzes: [z]});
    expect((await call(a, 'GET', '/api/decks')).folders).toMatchObject([{decks: [e], quizzes: [z]}]);
    // A page opened before knows only of decks: the quizzes stay.
    await call(a, 'PUT', `/api/folders/${id}/decks`, {decks: []});
    expect((await call(a, 'GET', '/api/decks')).folders).toMatchObject([{decks: [], quizzes: [z]}]);
    // A quiz is in one folder at a time.
    const second = (await call(a, 'POST', '/api/folders', {name: 'Other', quizzes: [z]})).id;
    expect((await call(a, 'GET', `/api/folders/${id}`)).quizzes).toEqual([]);
    expect((await call(a, 'GET', `/api/tests/${z}`)).folderId).toBe(second);
  });
  it('others see a closed quiz only with the folder shown in Explore; a saved copy leads to the original', async () => {
    const a = await signIn('A'), b = await signIn('B'), q = await quiz(a), d = await deck(a), draft = (await call(a, 'POST', '/api/tests', {name: 'Draft', questions: []})).id;
    const copy = (await call(a, 'PUT', '/api/tests/tb-lab/saved')).id;
    const {id} = await call(a, 'POST', '/api/folders', {name: 'Set', decks: [d], quizzes: [q, draft, copy]});
    expect(ids((await call(b, 'GET', `/api/folders/${id}`)).quizzes)).toEqual(['tb-lab']);
    expect((await call(b, 'GET', `/api/tests/${q}`)).code).toBe(404);
    await call(a, 'PUT', `/api/folders/${id}/public`, {public: true, tags: ['chemistry']});
    expect(ids((await call(b, 'GET', `/api/folders/${id}`)).quizzes)).toEqual([q, 'tb-lab']);
    expect((await call(b, 'GET', '/api/decks')).exploreFolders.find((f: {id: string}) => f.id === id)).toMatchObject({decks: [d], quizzes: [q, 'tb-lab']});
    const seen = await call(b, 'GET', `/api/tests/${q}`);
    expect([seen.code, seen.questions[0].answers, seen.own]).toEqual([200, undefined, false]);
    expect((await call(b, 'POST', `/api/tests/${q}/play`, {})).code).toBe(201);
    expect((await call(b, 'GET', `/api/tests/${draft}`)).code).toBe(404);
    expect((await call(b, 'GET', `/api/tests/${copy}`)).code).toBe(404);
    expect((await call(b, 'GET', '/api/find?q=two and two')).quizzes.map((x: {id: string}) => x.id)).toEqual([q]);
    await call(b, 'PUT', `/api/folders/${id}/saved`);
    expect((await call(b, 'GET', '/api/decks')).folders).toMatchObject([{id, quizzes: [q, 'tb-lab'], tags: ['chemistry']}]);
    await call(a, 'PUT', `/api/folders/${id}/public`, {public: false});
    expect((await call(b, 'GET', `/api/tests/${q}`)).code).toBe(404);
  });
  it('a folder with quizzes only is in Explore; deleted by mistake, it comes back with them', async () => {
    const a = await signIn('A'), b = await signIn('B'), q = await quiz(a), {id} = await call(a, 'POST', '/api/folders', {name: 'Quizzes', quizzes: [q]});
    await call(a, 'PUT', `/api/folders/${id}/public`, {public: true, tags: ['physics']});
    expect(ids((await call(b, 'GET', '/api/decks')).exploreFolders)).toContain(id);
    for (const saved of [false, true]) {
      if (saved) await call(b, 'PUT', `/api/folders/${id}/saved`);
      await call(a, 'DELETE', `/api/folders/${id}`);
      expect((await call(a, 'GET', `/api/tests/${q}`)).folderId).toBeUndefined();
      await call(a, 'POST', `/api/folders/${id}/restore`);
      expect(ids((await call(a, 'GET', `/api/folders/${id}`)).quizzes)).toEqual([q]);
    }
  });
  it('a folder comes to a group with its quizzes', async () => {
    const a = await signIn('A'), q = await quiz(a), d = await deck(a), {id} = await call(a, 'POST', '/api/folders', {name: 'Set', decks: [d], quizzes: [q]});
    const show = (await call(a, 'POST', '/api/groups', {name: 'One', kind: 'group'})).id, give = (await call(a, 'POST', '/api/groups', {name: 'Two', kind: 'group'})).id;
    await call(a, 'POST', `/api/groups/${show}/add`, {kind: 'folder', item: id, give: false});
    expect(ids((await call(a, 'GET', `/api/groups/${show}`)).quizzes)).toEqual([q]);
    await call(a, 'POST', `/api/groups/${give}/add`, {kind: 'folder', item: id, give: true});
    expect(ids((await call(a, 'GET', `/api/groups/${give}`)).quizzes)).toEqual([q]);
    expect((await call(a, 'GET', '/api/decks')).folders.filter((f: {group?: string}) => !f.group)).toEqual([]);
  });
  it('tags of my materials: those of the catalog, and none where nobody has picked them', async () => {
    const a = await signIn('A'), d = await deck(a), q = await quiz(a);
    await call(a, 'PUT', `/api/tests/${q}/public`, {public: true, tags: ['physics', 'biology']});
    await call(a, 'PUT', '/api/tests/tb-lab/saved'); await call(a, 'PUT', '/api/decks/world-capitals/saved');
    const {mine} = await call(a, 'GET', '/api/decks'), tests = (await call(a, 'GET', '/api/tests')).mine;
    expect(mine.find((x: {id: string}) => x.id === d).tags).toEqual([]);
    expect(mine.find((x: {id: string}) => x.id !== d).tags.length).toBeGreaterThan(0);
    expect(tests.find((x: {id: string}) => x.id === q).tags.sort()).toEqual(['biology', 'physics']);
    expect(tests.find((x: {source?: string}) => x.source === 'tb-lab').tags).toEqual(['chemistry']);
  });
});

describe('folders of quizzes from before', () => {
  it('become common folders once; those that other people see do not take the quizzes', async () => {
    const file = join(mkdtempSync(`${tmpdir()}/cq-`), 'old.db');
    await app.close(); db.close(); db = openDb(file); await start();
    const a = await signIn('A'), b = await signIn('B'), [x, y, z, w] = [await quiz(a), await quiz(a), await quiz(a), await quiz(b)], d = await deck(a);
    const own = (await call(a, 'POST', '/api/folders', {name: 'Exam', decks: [d]})).id, open = (await call(a, 'POST', '/api/folders', {name: 'Open', decks: []})).id;
    await call(a, 'PUT', `/api/folders/${open}/public`, {public: true, tags: ['other']});
    const user = (id: string) => (db.prepare('SELECT owner_id n FROM tests WHERE id = ?').get(id) as {n: number}).n;
    db.exec('DROP TABLE folder_tests');
    for (const [id, name] of [[x, 'Exam'], [y, 'Exam'], [z, 'Open'], [w, 'Exam']]) db.prepare('INSERT INTO quiz_filing VALUES (?,?,?)').run(user(id), id, name);
    for (let i = 0; i < 2; i++) {
      await app.close(); db.close(); db = openDb(file); await start();
      const {folders} = await call(a, 'GET', '/api/decks'), of = (id: string) => folders.find((f: {id: string}) => f.id === id);
      expect(folders).toHaveLength(3);
      expect([of(own).decks, of(own).quizzes.slice().sort(), of(open).quizzes]).toEqual([[d], [x, y].sort(), []]);
      expect(folders.find((f: {id: string; name: string}) => f.name === 'Open' && f.id !== open).quizzes).toEqual([z]);
      expect((await call(b, 'GET', '/api/decks')).folders).toMatchObject([{name: 'Exam', author: 'B', quizzes: [w], decks: []}]);
    }
  });
});
