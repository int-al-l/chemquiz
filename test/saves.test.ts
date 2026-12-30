import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {readLink, setBadge} from '../server/badge.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';
import {labels} from '../client/src/language.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
const start = async () => { seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`), ALLOW_DEMO_SIGN_IN: '1'}); };
beforeEach(async () => { db = openDb(':memory:'); await start(); });
afterEach(async () => { await app.close(); db.close(); });
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload: object = {}) => {
  const r = await app.inject({method, url, headers: {cookie}, ...(method === 'GET' ? {} : {payload})}); return {...r.json(), code: r.statusCode}; };
type Item = {id: string; saves: number; ours: boolean; saved: boolean; shownAt: number};
const words = (n: number) => Array.from({length: n}, (_, i) => ({name: `Word ${i}`, description: `Meaning ${i}`, images: []}));
const deck = async (u: string, name = 'Words') => { const {id} = await call(u, 'POST', '/api/decks', {name, cards: words(3)}); await call(u, 'PUT', `/api/decks/${id}/public`, {public: true}); return id as string; };
const quiz = async (u: string) => {
  const q = testQuestion({id: 'q', text: 'Two and two?', answers: [testAnswer({text: 'Four', ok: true}), testAnswer({text: 'Five'})]});
  const {id} = await call(u, 'POST', '/api/tests', {name: 'Sums', questions: [q]}); await call(u, 'PUT', `/api/tests/${id}/public`, {public: true}); return id as string; };
const inDecks = async (u: string, id: string): Promise<Item> => (await call(u, 'GET', '/api/decks')).explore.find((d: Item) => d.id === id);
const inFolders = async (u: string, id: string): Promise<Item> => (await call(u, 'GET', '/api/decks')).exploreFolders.find((d: Item) => d.id === id);
const inQuizzes = async (u: string, id: string): Promise<Item> => (await call(u, 'GET', '/api/tests')).explore.find((d: Item) => d.id === id);
const answer = (cardId: string) => ({answers: [{id: crypto.randomUUID(), cardId, rating: 3, at: Date.now()}]});

describe('saves', () => {
  it('two people save and take back a deck; repeated and simultaneous requests change nothing', async () => {
    const [a, b, c] = [await signIn('A'), await signIn('B'), await signIn('C')], id = await deck(a), url = `/api/decks/${id}/saved`;
    await Promise.all([call(b, 'PUT', url), call(b, 'PUT', url), call(b, 'PUT', url)]);
    expect(await inDecks(b, id)).toMatchObject({saves: 1, saved: true});
    await call(c, 'PUT', url);
    expect(await inDecks('', id)).toMatchObject({saves: 2, saved: false});
    expect(await call(a, 'GET', `/api/decks/${id}`)).toMatchObject({saves: 2});
    await Promise.all([call(b, 'DELETE', url), call(b, 'DELETE', url)]);
    expect(await inDecks(b, id)).toMatchObject({saves: 1, saved: false});
    expect((await call(b, 'GET', '/api/decks')).mine).toEqual([]);
    // The number in the request means nothing.
    await call(b, 'PUT', url, {saves: 100});
    expect((await inDecks('', id)).saves).toBe(2);
  });
  it('the author adds nothing, neither do guests, a look or a group', async () => {
    const a = await signIn('A'), d = await deck(a), t = await quiz(a), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: d})).id;
    await call(a, 'PUT', `/api/folders/${f}/public`, {public: true});
    for (const url of [`/api/decks/${d}/saved`, `/api/tests/${t}/saved`, `/api/folders/${f}/saved`]) { await call(a, 'PUT', url); expect((await call('', 'PUT', url)).code).toBe(401); }
    const g = (await call(a, 'POST', '/api/groups', {name: 'G', kind: 'group'})).id;
    await call(a, 'POST', `/api/groups/${g}/add`, {kind: 'deck', item: d, give: false});
    // Not even with a record made around the site.
    db.prepare('INSERT INTO saved SELECT owner_id, id, 1 FROM decks WHERE id = ?').run(d);
    expect([(await inDecks('', d)).saves, (await inQuizzes('', t)).saves, (await inFolders('', f)).saves]).toEqual([0, 0, 0]);
  });
  it('a folder and a deck inside it are counted apart', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], d = await deck(a), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: d})).id;
    await call(a, 'PUT', `/api/folders/${f}/public`, {public: true});
    await call(b, 'PUT', `/api/folders/${f}/saved`);
    expect([(await inFolders(b, f)).saves, (await inDecks(b, d)).saves]).toEqual([1, 0]);
    await call(b, 'PUT', `/api/decks/${d}/saved`);
    expect([(await inFolders(b, f)).saves, (await inDecks(b, d)).saves]).toEqual([1, 1]);
    await call(b, 'DELETE', `/api/folders/${f}/saved`);
    expect([(await inFolders(b, f)).saves, (await inDecks(b, d)).saves]).toEqual([0, 1]);
  });
  it('the copy of a deck comes back with its progress and changes', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], id = await deck(a), url = `/api/decks/${id}/saved`;
    const copy = (await call(b, 'PUT', url)).id, path = `/api/decks/${copy}`, full = await call(b, 'GET', path);
    expect(full).toMatchObject({own: true, saved: true, source: id, saves: 1, ours: false});
    await call(b, 'PUT', path, {name: 'My words', cards: full.cards});
    await call(b, 'PUT', `${path}/pace`, {n: 5});
    await call(b, 'POST', '/api/study/answers', answer(full.cards[0].id));
    const before = (await call(b, 'GET', path)).stats;
    expect(before.learning).toBe(1);
    // From the page of the copy.
    expect((await call(b, 'DELETE', `${path}/saved`)).code).toBe(200);
    expect((await call(b, 'GET', path)).code).toBe(404);
    expect((await call(b, 'GET', '/api/study')).groups).toEqual([]);
    expect((await call(b, 'PUT', url)).id).toBe(copy);
    expect(await call(b, 'GET', path)).toMatchObject({name: 'My words', stats: {learning: before.learning, total: 3, pace: 0}, pace: {n: 0}});
    // Another person cannot take it away.
    await call(a, 'DELETE', `${path}/saved`);
    expect((await call(b, 'GET', path)).code).toBe(200);
  });
  it('a deck edited inside a saved folder is not a save of the deck; it leaves and comes back with the folder', async () => {
    const b = await signIn('B'), folder = '/api/folders/lab-glassware', list = async () => (await call(b, 'GET', '/api/decks')).mine.map((d: Item) => d.id);
    await call(b, 'PUT', `${folder}/saved`);
    const full = await call(b, 'GET', '/api/decks/flasks');
    await call(b, 'POST', '/api/study/answers', answer(full.cards[0].id));
    const {id} = await call(b, 'PUT', '/api/decks/flasks', {name: 'My flasks', cards: full.cards});
    expect([(await inDecks('', 'flasks')).saves, (await inFolders('', 'lab-glassware')).saves]).toEqual([0, 1]);
    expect(await call(b, 'GET', `/api/decks/${id}`)).toMatchObject({own: true, saved: false, source: null, ours: false});
    expect(await call(b, 'GET', '/api/decks/flasks')).toMatchObject({saved: false, inFolder: true, libraryId: id, ours: true});
    await call(b, 'DELETE', `${folder}/saved`);
    expect(await list()).toEqual([]);
    expect((await inFolders('', 'lab-glassware')).saves).toBe(0);
    await call(b, 'PUT', `${folder}/saved`);
    const back = await call(b, 'GET', folder);
    expect(back).toMatchObject({changes: null, saves: 1});
    expect(back.decks[0]).toMatchObject({id, name: 'My flasks', stats: {learning: 1}});
    // The deck itself is saved as well, then the save is taken back: in the folder it stays.
    expect((await call(b, 'PUT', '/api/decks/flasks/saved')).id).toBe(id);
    expect((await inDecks('', 'flasks')).saves).toBe(1);
    await call(b, 'DELETE', `/api/decks/${id}/saved`);
    expect((await inDecks('', 'flasks')).saves).toBe(0);
    expect((await call(b, 'GET', folder)).decks[0].id).toBe(id);
    // Saved on its own, the deck outlives the folder.
    await call(b, 'PUT', '/api/decks/flasks/saved');
    await call(b, 'DELETE', `${folder}/saved`);
    expect(await list()).toEqual([id]);
    await call(b, 'PUT', `${folder}/saved`);
    expect((await call(b, 'GET', folder)).decks[0].id).toBe(id);
    expect((await inDecks('', 'flasks')).saves).toBe(1);
  });
  it('a deck saved before there were copies counts, and its progress is not lost', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], id = await deck(a);
    db.prepare("INSERT INTO saved SELECT id, ?, 1 FROM users WHERE name = 'B'").run(id);
    const full = await call(b, 'GET', `/api/decks/${id}`);
    expect(full).toMatchObject({saved: true, libraryId: null, saves: 1});
    await call(b, 'POST', '/api/study/answers', answer(full.cards[0].id));
    await call(b, 'DELETE', `/api/decks/${id}/saved`);
    expect(await call(b, 'GET', `/api/decks/${id}`)).toMatchObject({saved: false, saves: 0});
    const again = (await call(b, 'PUT', `/api/decks/${id}/saved`)).id;
    expect((await call(b, 'GET', `/api/decks/${again}`)).stats.learning).toBe(1);
  });
  it('a deck of a saved folder is changed from Study: the copy takes the progress and tells where its cards are', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], id = await deck(a), folder = (await call(a, 'POST', '/api/folders', {name: 'Folder', deck: id})).id;
    await call(a, 'PUT', `/api/folders/${folder}/public`, {public: true}); await call(b, 'PUT', `/api/folders/${folder}/saved`); await call(b, 'PUT', `/api/folders/${folder}/pace`, {n: 10});
    const [g] = (await call(b, 'GET', '/api/study')).groups;
    expect(g).toMatchObject({deckId: id, edit: true, copies: true});
    await call(b, 'POST', '/api/study/answers', answer(g.cards[0].id));
    const full = await call(b, 'GET', `/api/decks/${id}`), cards = full.cards.map(({id, name, description, images}: {id: string; name: string; description: string; images: string[]}) => ({id, name, description, images}));
    const r = await call(b, 'PUT', `/api/decks/${id}`, {name: full.name, cards: cards.map((c: {id: string}) => (c.id === g.cards[1].id ? {...c, description: 'My words'} : c))});
    expect(r.id).not.toBe(id); expect(Object.keys(r.cards).sort()).toEqual(cards.map((c: {id: string}) => c.id).sort());
    const copy = await call(b, 'GET', `/api/decks/${r.id}`);
    expect(copy).toMatchObject({own: true, edit: true, stats: {learning: 1}}); expect(copy.cards.find((c: {id: string}) => c.id === r.cards[g.cards[1].id]).description).toBe('My words');
    // The page of Study still has the old address and the old folder: both lead to the copy, and an answer goes to its card.
    for (const url of [`/api/study?decks=${id}`, `/api/study?folder=${folder}`]) expect((await call(b, 'GET', url)).groups[0]).toMatchObject({deckId: r.id, edit: true});
    expect((await call(b, 'GET', `/api/study?decks=${id}`)).groups[0].copies).toBeUndefined();
    await call(b, 'POST', '/api/study/answers', answer(r.cards[g.cards[1].id]));
    expect((await call(b, 'GET', `/api/decks/${r.id}`)).stats.learning).toBe(2);
    expect((await call(a, 'GET', `/api/decks/${id}`)).cards.map((c: {description: string}) => c.description)).toEqual(['Meaning 0', 'Meaning 1', 'Meaning 2']);
  });
  it('a quiz: the copy knows its quiz, deleting it takes the save back, edits and Explore do not matter', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], id = await quiz(a), url = `/api/tests/${id}/saved`;
    const [x, y] = await Promise.all([call(b, 'PUT', url), call(b, 'PUT', url)]);
    expect(x.id).toBe(y.id);
    expect(await call(b, 'GET', `/api/tests/${x.id}`)).toMatchObject({saved: x.id, source: id, saves: 1});
    const full = await call(a, 'GET', `/api/tests/${id}`);
    await call(a, 'PUT', `/api/tests/${id}`, {name: 'Sums 2', questions: full.questions});
    const shownAt = (await inQuizzes(b, id)).shownAt;
    await call(a, 'PUT', `/api/tests/${id}/public`, {public: false});
    expect(await inQuizzes(b, id)).toBeUndefined();
    await call(a, 'PUT', `/api/tests/${id}/public`, {public: true});
    expect(await inQuizzes(b, id)).toMatchObject({saves: 1, saved: true, shownAt});
    await call(b, 'DELETE', `/api/tests/${x.id}`);
    expect(await inQuizzes(b, id)).toMatchObject({saves: 0, saved: false});
    const again = (await call(b, 'PUT', url)).id;
    await call(b, 'DELETE', url);
    expect((await call(b, 'GET', `/api/tests/${again}`)).code).toBe(404);
    expect((await call(b, 'GET', '/api/tests')).mine).toEqual([]);
  });
  it('a ready folder of quizzes is saved as a whole, apart from its quizzes', async () => {
    const b = await signIn('B'), url = '/api/quiz-folders/lab-safety/saved', folder = async () => (await call(b, 'GET', '/api/tests')).folders[0];
    expect(await folder()).toMatchObject({id: 'lab-safety', name: 'Lab safety', ours: true, saves: 0, saved: false});
    await Promise.all([call(b, 'PUT', url), call(b, 'PUT', url)]);
    expect(await folder()).toMatchObject({saves: 1, saved: true});
    expect((await inQuizzes(b, 'tb-lab'))).toMatchObject({saves: 0, saved: false, ours: true});
    await call(b, 'PUT', '/api/tests/tb-lab/saved');
    await call(b, 'DELETE', url);
    expect(await folder()).toMatchObject({saves: 0, saved: false});
    expect((await inQuizzes(b, 'tb-lab')).saves).toBe(1);
    expect((await call('', 'PUT', url)).code).toBe(401);
    expect((await call(b, 'PUT', '/api/quiz-folders/x/saved')).code).toBe(404);
  });
  it('a changed copy of a quiz is hidden by Saved and comes back with the changes; an unchanged one is made anew', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], id = await quiz(a), url = `/api/tests/${id}/saved`;
    const full = await call(a, 'GET', `/api/tests/${id}`), copy = (await call(b, 'PUT', url)).id;
    await call(b, 'PUT', `/api/tests/${copy}`, {name: 'My sums', questions: full.questions});
    expect((await call(a, 'GET', `/api/tests/${id}`)).name).toBe('Sums');
    await call(b, 'DELETE', url);
    expect((await call(b, 'GET', '/api/tests')).mine).toEqual([]);
    expect(await inQuizzes(b, id)).toMatchObject({saves: 0, saved: false});
    expect((await call(b, 'GET', `/api/tests/${copy}`)).code).toBe(404);
    expect((await call(b, 'PUT', url)).id).toBe(copy);
    expect(await call(b, 'GET', `/api/tests/${copy}`)).toMatchObject({name: 'My sums', saves: 1});
  });
  it('quizzes of a saved folder are saved with it and can be changed: the folder gets the copy, the number of saves stays', async () => {
    const b = await signIn('B'), folder = '/api/quiz-folders/lab-safety/saved', get = (id: string, more = '') => call(b, 'GET', `/api/tests/${id}${more}`);
    expect(await get('tb-lab')).toMatchObject({inFolder: false, edit: false});
    expect((await call(b, 'PUT', '/api/tests/tb-lab', {name: 'X', questions: []})).code).toBe(404);
    await call(b, 'PUT', folder);
    const before = await get('tb-lab');
    expect(before).toMatchObject({inFolder: true, edit: true, saved: null});
    expect(before.questions[0].answers).toBeUndefined();
    const {questions} = await get('tb-lab', '?edit=1');
    expect(questions[0].answers.length).toBeGreaterThan(1);
    const [x, y] = await Promise.all([call(b, 'PUT', '/api/tests/tb-lab', {name: 'My rules', questions}), call(b, 'PUT', '/api/tests/tb-lab', {name: 'My rules', questions})]);
    expect(x.id).toBe(y.id); expect(x.id).not.toBe('tb-lab');
    expect(await get(x.id)).toMatchObject({name: 'My rules', saved: x.id, inFolder: true});
    expect((await call(b, 'GET', '/api/tests')).mine).toMatchObject([{id: x.id, source: 'tb-lab'}]);
    expect(await inQuizzes(b, 'tb-lab')).toMatchObject({saves: 0, saved: false});
    // It leaves with the folder and comes back with it.
    await call(b, 'DELETE', folder);
    expect((await call(b, 'GET', '/api/tests')).mine).toEqual([]);
    await call(b, 'PUT', folder);
    expect((await call(b, 'GET', '/api/tests')).mine).toMatchObject([{id: x.id, name: 'My rules'}]);
    // Saved on its own it stays without the folder, and is counted.
    await call(b, 'PUT', '/api/tests/tb-lab/saved');
    expect((await inQuizzes(b, 'tb-lab')).saves).toBe(1);
    await call(b, 'DELETE', folder);
    expect((await call(b, 'GET', '/api/tests')).mine).toMatchObject([{id: x.id}]);
  });
  it('quizzes lie in folders of the person; an untouched new quiz is not in the list', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], [x, y] = [await quiz(a), await quiz(a)], other = await quiz(b);
    const f = (await call(a, 'POST', '/api/folders', {name: 'Old', quizzes: [x, other]})).id, theirs = (await call(b, 'POST', '/api/folders', {name: 'Old', quizzes: [other]})).id;
    await call(a, 'PUT', `/api/tests/${y}/folder`, {folder: f});
    expect([(await call(a, 'PUT', `/api/tests/${other}/folder`, {folder: f})).code, (await call(a, 'PUT', `/api/tests/${x}/folder`, {folder: theirs})).code, (await call('', 'PUT', `/api/tests/${x}/folder`, {folder: null})).code]).toEqual([404, 404, 401]);
    const names = async (u: string) => (await call(u, 'GET', '/api/tests')).mine.map((t: {folder?: string}) => t.folder);
    await call(a, 'PUT', `/api/folders/${f}`, {name: ' New '});
    expect([await names(a), await names(b)]).toEqual([['New', 'New'], ['Old']]);
    await call(a, 'DELETE', `/api/folders/${f}`);
    expect(await names(a)).toEqual([undefined, undefined]);
    await call(a, 'POST', `/api/folders/${f}/restore`, {});
    expect(await names(a)).toEqual(['New', 'New']);
    const blank = (await call(a, 'POST', '/api/tests', {name: '', questions: [testQuestion({id: 'n', answers: [testAnswer(), testAnswer()]})]})).id;
    expect((await call(a, 'GET', '/api/tests')).mine).toHaveLength(2);
    await call(a, 'PUT', `/api/tests/${blank}`, {name: 'Started', questions: []});
    expect((await call(a, 'GET', '/api/tests')).mine).toHaveLength(3);
  });
  it('materials of a group outside Explore stay hidden, with their numbers', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], d = await deck(a);
    const g = (await call(a, 'POST', '/api/groups', {name: 'G', kind: 'group'})).id;
    await call(b, 'PUT', `/api/decks/${d}/saved`);
    await call(a, 'POST', `/api/groups/${g}/add`, {kind: 'deck', item: d, give: true});
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: false});
    expect((await call(b, 'GET', `/api/decks/${d}`)).code).toBe(404);
    expect(await inDecks(b, d)).toBeUndefined();
    // The copy is the person's own and says nothing about the deck of the group.
    const copy = (await call(b, 'GET', '/api/decks')).mine[0].id;
    expect(await call(b, 'GET', `/api/decks/${copy}`)).toMatchObject({source: null, saved: false, saves: 0});
  });
});

describe('the OdanQuiz label', () => {
  it('ready materials have it, copies and people’s materials do not', async () => {
    const [a, b] = [await signIn('A'), await signIn('B')], d = await deck(a);
    expect([(await inDecks('', 'flasks')).ours, (await inFolders('', 'lab-glassware')).ours, (await inQuizzes('', 'element-names')).ours, (await inDecks('', d)).ours]).toEqual([true, true, true, false]);
    const copy = (await call(b, 'PUT', '/api/decks/flasks/saved')).id;
    await call(b, 'PUT', `/api/decks/${copy}/public`, {public: true});
    expect((await inDecks('', copy)).ours).toBe(false);
    expect((await call(b, 'GET', `/api/decks/${copy}`)).ours).toBe(false);
    expect(() => setBadge(db, `/d/${copy}`, true)).toThrow('копия');
  });
  it('ordinary requests cannot set it', async () => {
    const a = await signIn('A'), d = await deck(a), t = await quiz(a), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: d, ours: true})).id;
    const body = {ours: true, badge: true, author: 'OdanQuiz'};
    await call(a, 'PUT', `/api/folders/${f}/public`, {public: true, ...body});
    await call(a, 'PUT', `/api/folders/${f}`, {name: 'F', ...body});
    await call(a, 'PUT', `/api/decks/${d}`, {name: 'D', cards: words(1), ...body});
    await call(a, 'PUT', `/api/decks/${d}/public`, {public: true, ...body});
    await call(a, 'PUT', `/api/tests/${t}/public`, {public: true, ...body});
    expect([(await inDecks('', d)).ours, (await inFolders('', f)).ours, (await inQuizzes('', t)).ours]).toEqual([false, false, false]);
  });
  it('the command sets it for one material and takes it off, also from a ready one, and a restart changes nothing', async () => {
    const a = await signIn('A'), d = await deck(a), f = (await call(a, 'POST', '/api/folders', {name: 'F', deck: d})).id;
    await call(a, 'PUT', `/api/folders/${f}/public`, {public: true});
    expect(setBadge(db, `https://quiz.odanchem.org/f/${f}?x=1`, true)).toBe('F');
    expect([(await inFolders('', f)).ours, (await inDecks('', d)).ours]).toEqual([true, false]);
    setBadge(db, '/d/flasks', false); setBadge(db, '/q/tb-lab', false); setBadge(db, '/quizzes/f/lab-safety', false);
    await app.close(); await start();
    expect([(await inFolders('', f)).ours, (await inDecks('', 'flasks')).ours, (await inQuizzes('', 'tb-lab')).ours, (await inQuizzes('', 'element-names')).ours]).toEqual([true, false, false, true]);
    expect((await call('', 'GET', '/api/tests')).folders[0].ours).toBe(false);
    expect(() => setBadge(db, '/d/none', true)).toThrow('не найден');
    expect(readLink('/profile')).toBeNull();
  });
});

it('New goes by the first showing, not by the last one or the day it was made', async () => {
  const a = await signIn('A'), first = await deck(a, 'First'), second = await deck(a, 'Second');
  db.prepare('UPDATE catalog SET shown_at = shown_at - 5000 WHERE id = ?').run(first);
  const at = (await inDecks('', first)).shownAt;
  await call(a, 'PUT', `/api/decks/${first}/public`, {public: false}); await call(a, 'PUT', `/api/decks/${first}/public`, {public: true});
  expect((await inDecks('', first)).shownAt).toBe(at);
  expect((await inDecks('', second)).shownAt).toBeGreaterThan(at);
  expect((await inQuizzes('', 'tb-lab')).shownAt).toBe(0);
});
it('a database from before the counter: old saves count, shown materials get a date, ready ones come last in New', async () => {
  const [a, b] = [await signIn('A'), await signIn('B')], d = await deck(a), t = await quiz(a);
  await call(b, 'PUT', `/api/decks/${d}/saved`); await call(b, 'PUT', `/api/tests/${t}/saved`); await call(b, 'PUT', '/api/folders/lab-glassware/saved');
  for (const x of ['decks', 'folders', 'tests']) db.exec(`DROP TRIGGER ${x}_shown_insert; DROP TRIGGER ${x}_shown_update`);
  db.exec('DROP TABLE catalog; DROP TABLE saved_quiz_folders; DROP TABLE folder_copies; ALTER TABLE decks DROP COLUMN unsaved_at; ALTER TABLE decks DROP COLUMN counted');
  const file = `${mkdtempSync(`${tmpdir()}/cq-`)}/old.db`;
  await db.backup(file); await app.close(); db.close();
  for (let run = 0; run < 2; run++) {
    if (run) { await app.close(); db.close(); }
    db = openDb(file); await start();
    const made = (db.prepare('SELECT created_at n FROM decks WHERE id = ?').get(d) as {n: number}).n;
    expect(await inDecks('', d)).toMatchObject({saves: 1, shownAt: made});
    expect((await inQuizzes('', t)).saves).toBe(1);
    expect(await inFolders('', 'lab-glassware')).toMatchObject({saves: 1, shownAt: 0, ours: true});
    expect((await inDecks('', 'flasks')).shownAt).toBe(0);
  }
});
it('the number is read out in the right form', () => {
  const saves = (l: 'ru' | 'en') => (n: number) => labels(l).saves(n).replace(/\u00a0(?=\D)/, ' ');
  expect([1, 2, 5, 11, 21, 1200].map(saves('ru'))).toEqual(['1 сохранение', '2 сохранения', '5 сохранений', '11 сохранений', '21 сохранение', '1\u00a0200 сохранений']);
  expect([1, 2].map(saves('en'))).toEqual(['1 save', '2 saves']);
});
