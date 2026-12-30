import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';
import type {Tag} from '../shared/tags.ts';
import {fits} from '../client/src/narrow.ts';
import {countTags} from '../client/src/pages/library-items.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
const start = async () => { seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`), ALLOW_DEMO_SIGN_IN: '1'}); };
beforeEach(async () => { db = openDb(':memory:'); await start(); });
afterEach(async () => { await app.close(); db.close(); });
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload: object = {}) => {
  const r = await app.inject({method, url, headers: {cookie}, ...(method === 'GET' ? {} : {payload})}); return {...r.json(), code: r.statusCode}; };
const cards = [{name: 'Water', description: 'H2O', images: []}];
const deck = async (u: string, name = 'Words') => (await call(u, 'POST', '/api/decks', {name, cards})).id as string;
const quiz = async (u: string) => (await call(u, 'POST', '/api/tests', {name: 'Sums', questions: [testQuestion({id: 'q', text: 'Two and two?', answers: [testAnswer({text: 'Four', ok: true}), testAnswer({text: 'Five'})]})]})).id as string;
const decks = (u = '') => call(u, 'GET', '/api/decks'), tests = (u = '') => call(u, 'GET', '/api/tests');
type Item = {id: string; tags: string[]};
const tagsOn = (list: Item[], id: string) => list.find((x) => x.id === id)?.tags;

describe('tags', () => {
  it('a deck, a folder and a quiz are shown with tags, and the author sees them on the page', async () => {
    const a = await signIn('A'), d = await deck(a), t = await quiz(a), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: d})).id as string;
    for (const url of [`/api/decks/${d}`, `/api/tests/${t}`, `/api/folders/${f}`]) {
      expect((await call(a, 'GET', url)).tags).toEqual([]);
      expect((await call(a, 'PUT', `${url}/public`, {public: true, tags: ['biology', 'chemistry']})).code).toBe(200);
      expect(await call(a, 'GET', url)).toMatchObject({public: true, tags: ['chemistry', 'biology']});
    }
    const list = await decks();
    expect([tagsOn(list.explore, d), tagsOn(list.exploreFolders, f), tagsOn((await tests()).explore, t)]).toEqual([['chemistry', 'biology'], ['chemistry', 'biology'], ['chemistry', 'biology']]);
  });
  it('from one to three different tags of the list', async () => {
    const a = await signIn('A'), d = await deck(a), url = `/api/decks/${d}/public`;
    for (const tags of [[], ['chemistry', 'physics', 'biology', 'maths'], ['chemistry', 'chemistry'], ['cooking']]) expect((await call(a, 'PUT', url, {public: true, tags})).code, JSON.stringify(tags)).toBe(400);
    expect(await call(a, 'GET', `/api/decks/${d}`)).toMatchObject({public: false, tags: []});
  });
  it('tags are changed without a new place in New and wait while the deck is out of Explore', async () => {
    const a = await signIn('A'), d = await deck(a), url = `/api/decks/${d}/public`, at = () => (db.prepare("SELECT shown_at FROM catalog WHERE kind = 'deck' AND id = ?").get(d) as {shown_at: number}).shown_at;
    await call(a, 'PUT', url, {public: true, tags: ['physics']});
    db.prepare("UPDATE catalog SET shown_at = 5 WHERE id = ?").run(d);
    await call(a, 'PUT', url, {public: true, tags: ['maths']});
    expect([tagsOn((await decks()).explore, d), at()]).toEqual([['maths'], 5]);
    await call(a, 'PUT', url, {public: false});
    expect(await call(a, 'GET', `/api/decks/${d}`)).toMatchObject({public: false, tags: ['maths']});
  });
  it('a page opened before the update still shows a deck: it is under Other until the author picks', async () => {
    const a = await signIn('A'), d = await deck(a);
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: true});
    expect([tagsOn((await decks()).explore, d), (await call(a, 'GET', `/api/decks/${d}`)).tags]).toEqual([['other'], ['other']]);
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: true, tags: ['art']}); await call(a, 'PUT', `/api/decks/${d}/public`, {public: true});
    expect(tagsOn((await decks()).explore, d)).toEqual(['art']);
  });
  it('only those who can show a material pick its tags', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], d = await deck(a), t = await quiz(a);
    for (const url of [`/api/decks/${d}/public`, `/api/tests/${t}/public`]) { expect((await call(b, 'PUT', url, {public: true, tags: ['art']})).code).not.toBe(200); expect((await call('', 'PUT', url, {public: true, tags: ['art']})).code).toBe(401); }
    expect(db.prepare('SELECT COUNT(*) n FROM catalog WHERE tags IS NOT NULL').get()).toEqual({n: 0});
  });
  it('a deck keeps its tags after Undo and in a group', async () => {
    const a = await signIn('A'), d = await deck(a), g = (await call(a, 'POST', '/api/groups', {name: 'G', kind: 'group'})).id;
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: true, tags: ['history']});
    await call(a, 'DELETE', `/api/decks/${d}`); await call(a, 'POST', `/api/decks/${d}/restore`);
    expect(tagsOn((await decks()).explore, d)).toEqual(['history']);
    await call(a, 'POST', `/api/groups/${g}/add`, {kind: 'deck', item: d, give: true});
    expect(tagsOn((await decks()).explore, d)).toEqual(['history']);
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: true, tags: ['society']});
    expect(await call(a, 'GET', `/api/decks/${d}`)).toMatchObject({owned: true, tags: ['society']});
  });
  it('ready materials have their subjects', async () => {
    const d = await decks(), t = await tests();
    expect([tagsOn(d.exploreFolders, 'lab-glassware'), tagsOn(d.explore, 'ghs'), tagsOn(d.explore, 'flasks'), tagsOn(d.explore, 'irregular-verbs'), tagsOn(d.explore, 'world-capitals')])
      .toEqual([['chemistry'], ['chemistry'], ['chemistry'], ['languages'], ['geography']]);
    expect([...t.explore, ...t.folders].every((x: Item) => x.tags.join() === 'chemistry')).toBe(true);
    const tagsIn = (...lists: {tags: Tag[]}[][]) => countTags(lists.flat().map((x) => x.tags)).map(([tag]) => tag);
    expect([tagsIn(d.exploreFolders, d.explore), tagsIn(t.folders, t.explore)]).toEqual([['chemistry', 'geography', 'languages'], ['chemistry']]);
  });
  it('the filter: at least one of the tags, together with From OdanQuiz', async () => {
    const a = await signIn('A'), one = await deck(a, 'One'), two = await deck(a, 'Two'), inner = await deck(a, 'Inner'), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: inner})).id as string;
    await call(a, 'PUT', `/api/decks/${one}/public`, {public: true, tags: ['physics', 'maths']}); await call(a, 'PUT', `/api/decks/${two}/public`, {public: true, tags: ['art']});
    await call(a, 'PUT', `/api/folders/${f}/public`, {public: true, tags: ['physics']});
    const all = await decks(), found = (tags: Tag[], ours = false) => [...all.exploreFolders, ...all.explore].filter(fits({tags, ours})).map((x: Item) => x.id).sort();
    expect(found(['maths'])).toEqual([one]);
    expect(found(['maths', 'art'])).toEqual([one, two].sort());
    // A deck that is seen only in its folder has the tags of the folder: nobody picked its own.
    expect(found(['physics'])).toEqual([one, f, inner].sort());
    expect(found(['languages', 'art'], true)).toEqual(['irregular-verbs']);
    expect(found([], true)).not.toContain(one);
    expect(found([])).toHaveLength(all.exploreFolders.length + all.explore.length);
  });
  it('a database of the site before tags opens, and what was in Explore stays there', async ({onTestFinished}) => {
    const dir = mkdtempSync(`${tmpdir()}/cq-old-`), old = openDb(`${dir}/x.db`);
    onTestFinished(() => rmSync(dir, {recursive: true, force: true}));
    old.exec("ALTER TABLE catalog DROP COLUMN tags; INSERT INTO users (id, sub, name, created_at) VALUES (1, 'a', 'A', 1); INSERT INTO decks (id, owner_id, author, name, public, created_at, updated_at) VALUES ('old', 1, 'A', 'Old', 1, 1, 1)");
    old.close(); await app.close(); db.close();
    db = openDb(`${dir}/x.db`); await start();
    expect(tagsOn((await decks()).explore, 'old')).toEqual(['other']);

  });
});
