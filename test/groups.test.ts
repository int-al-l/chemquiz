import Database from 'better-sqlite3';
import {classRows} from '../client/src/export.ts';
import type {StudentProgress} from '../client/src/api.ts';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {KEEP_MS, purge} from '../server/deckSync.ts';
import {seed} from '../server/seed.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
let ann: string, max: string, sam: string, out: string;
beforeEach(async () => {
  db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`)});
  [ann, max, sam, out] = [await signIn('Ann'), await signIn('Max'), await signIn('Sam'), await signIn('Out')];
});
afterEach(async () => { await app.close(); db.close(); });
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => { const r = await app.inject({method, url, headers: {cookie, 'x-tz': 'UTC'}, payload}); return {...r.json(), code: r.statusCode}; };
const idOf = (name: string) => (db.prepare('SELECT id FROM users WHERE name = ?').get(name) as {id: number}).id;
/** Ann is the owner, Max an editor, Sam a member. */
const team = async (kind: 'group' | 'class' = 'group') => {
  const id = (await call(ann, 'POST', '/api/groups', {name: 'Lab', kind})).id as string;
  const {invite: code} = await call(ann, 'GET', `/api/groups/${id}`);
  for (const p of [max, sam]) await call(p, 'POST', `/api/invites/${code}`, {});
  await call(ann, 'PUT', `/api/groups/${id}/people/${idOf('Max')}`, {role: 'editor'});
  await call(ann, 'PUT', `/api/groups/${id}/people/${idOf('Sam')}`, {role: 'member'});
  return id;
};
const words = (n: number) => Array.from({length: n}, (_, i) => ({name: `w${i}`, description: `d${i}`}));
const own = async (who: string, n = 3) => (await call(who, 'POST', '/api/decks', {name: 'Own', cards: words(n)})).id as string;
const add = (who: string, g: string, kind: 'deck' | 'quiz', item: string, give: boolean, folder?: string) => call(who, 'POST', `/api/groups/${g}/add`, {kind, item, give, ...(folder && {folder})});
const make = async (g: string, kind: string, name = 'New', folder?: string) => (await call(ann, 'POST', `/api/groups/${g}/new`, {kind, name, ...(folder && {folder})})).id as string;
const cid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const card = (n: number, v = 0, description = `d${n}`) => ({id: cid(n), v, name: `c${n}`, description});
const sync = (who: string, deck: string, payload: object) => call(who, 'POST', `/api/decks/${deck}/sync`, payload);
const q = (n: number, ok = true) => { const {v: _, ...x} = testQuestion({id: `q${n}`, text: `Question ${n}`, explanation: `SECRET-${n}`, answers: [testAnswer({text: `yes${n}`, ok}), testAnswer({text: `no${n}`})]}); return x; };

describe('order of cards', () => {
  it('is kept for everybody; cards the person has not seen stay after their neighbours', async () => {
    const g = await team(), d = await make(g, 'deck'), names = async () => (await call(sam, 'GET', `/api/decks/${d}`)).cards.map((c: {name: string}) => c.name);
    await sync(ann, d, {set: [card(1), card(2), card(3)]});
    const first = await sync(max, d, {set: [card(4)]});
    // Ann moves the third card to the top and does not know about the fourth yet.
    const r = await sync(ann, d, {order: [cid(3), cid(1), cid(2)]});
    expect(r.at).toBeGreaterThan(first.at);
    expect(await names()).toEqual(['c3', 'c4', 'c1', 'c2']);
    expect((await sync(ann, d, {order: [cid(3), cid(4), cid(1), cid(2), cid(99)]})).at).toBe(r.at);
    await sync(max, d, {set: [card(5)], order: [cid(5), cid(3), cid(4), cid(1), cid(2)]});
    expect(await names()).toEqual(['c5', 'c3', 'c4', 'c1', 'c2']);
    expect((await sync(sam, d, {order: [cid(1)]})).code).toBe(403);
  });
});

describe('people', () => {
  it('joins by a code; a class makes students, a group what the owner has chosen', async () => {
    const g = (await call(ann, 'POST', '/api/groups', {name: ' Lab ', kind: 'group'})).id, c = (await call(ann, 'POST', '/api/groups', {name: 'Class', kind: 'class'})).id;
    const a = await call(ann, 'GET', `/api/groups/${g}`), b = await call(ann, 'GET', `/api/groups/${c}`);
    expect(a).toMatchObject({name: 'Lab', kind: 'group', role: 'owner', people: 1, joinRole: 'editor'});
    expect(a.invite).toMatch(/^[A-Z2-9]{6}$/);
    expect(await call(out, 'GET', `/api/invites/${a.invite.toLowerCase()}`)).toEqual({code: 200, id: g, name: 'Lab', kind: 'group', owner: 'Ann', people: 1, joined: false});
    expect((await app.inject(`/api/invites/${a.invite}`)).statusCode).toBe(401);
    // Before the sign-in only the name and the kind. A class opens the link from one address at once: right codes are not counted, wrong ones are.
    for (let i = 0; i < 150; i++) expect((await app.inject(`/api/invites/${a.invite.toLowerCase()}/name`)).json()).toEqual({name: 'Lab', kind: 'group'});
    let miss = 0; for (let i = 0; i < 101; i++) miss = (await app.inject('/api/invites/ZZZZZZ/name')).statusCode; expect(miss).toBe(429);
    await call(max, 'POST', `/api/invites/${a.invite}`, {}); await call(max, 'POST', `/api/invites/${b.invite}`, {});
    expect((await call(max, 'GET', `/api/groups/${g}`)).role).toBe('editor');
    expect(await call(max, 'GET', `/api/groups/${c}`)).toMatchObject({role: 'member', people: 1});
    await call(ann, 'PATCH', `/api/groups/${g}`, {joinRole: 'member'});
    expect((await call(ann, 'PATCH', `/api/groups/${c}`, {joinRole: 'editor'})).code).toBe(400);
    await call(sam, 'POST', `/api/invites/${a.invite}`, {});
    const s = await call(sam, 'GET', `/api/groups/${g}`);
    expect(s.role).toBe('member'); expect(s.code).toBe(200); expect(JSON.stringify(s)).not.toContain(a.invite);
  });
  it('keeps one owner; the old one becomes an editor and only then can leave', async () => {
    const g = await team();
    expect((await call(ann, 'POST', `/api/groups/${g}/leave`, {})).code).toBe(400);
    for (const who of [max, sam]) {
      expect((await call(who, 'PUT', `/api/groups/${g}/people/${idOf('Sam')}`, {role: 'editor'})).code).toBe(403);
      expect((await call(who, 'DELETE', `/api/groups/${g}/people/${idOf('Ann')}`)).code).toBe(403);
      expect((await call(who, 'PATCH', `/api/groups/${g}`, {name: 'X'})).code).toBe(403);
      expect((await call(who, 'DELETE', `/api/groups/${g}`)).code).toBe(403);
    }
    await call(ann, 'PUT', `/api/groups/${g}/people/${idOf('Max')}`, {role: 'owner'});
    expect((await call(max, 'GET', `/api/groups/${g}`)).members.map((m: {name: string; role: string}) => `${m.name} ${m.role}`)).toEqual(['Max owner', 'Ann editor', 'Sam member']);
    expect((await call(ann, 'POST', `/api/groups/${g}/leave`, {})).code).toBe(200);
    expect((await call(ann, 'GET', `/api/groups/${g}`)).code).toBe(404);
  });
  it('gets a new code when somebody is removed', async () => {
    const g = await team(), {invite: code} = await call(ann, 'GET', `/api/groups/${g}`);
    await call(ann, 'DELETE', `/api/groups/${g}/people/${idOf('Sam')}`);
    expect((await call(sam, 'POST', `/api/invites/${code}`, {})).code).toBe(404);
    expect((await call(ann, 'GET', `/api/groups/${g}`)).invite).toMatch(/^[A-Z2-9]{6}$/);
    expect((db.prepare('SELECT code FROM groups WHERE id = ?').get(g) as {code: string}).code).not.toBe(code);
  });
  it('does not let codes be guessed', async () => {
    let last = 0;
    for (let i = 0; i < 21; i++) last = (await call(out, 'GET', '/api/invites/AAAAAA')).code;
    expect(last).toBe(429);
  });
});

describe('access', () => {
  it('opens materials of a group only to its people, whatever is asked', async () => {
    const g = await team(), f = await make(g, 'folder'), d = await make(g, 'deck', 'Deck', f), t = await make(g, 'quiz', 'Quiz');
    await sync(ann, d, {set: [card(1), card(2)]});
    await call(ann, 'POST', `/api/tests/${t}/sync`, {set: [{q: q(1), v: 0}]});
    const guest = '';
    for (const who of [out, guest]) for (const url of [`/api/decks/${d}`, `/api/folders/${f}`, `/api/tests/${t}`]) expect((await call(who, 'GET', url)).code, url).toBe(404);
    for (const [method, url, body] of [
      ['GET', `/api/groups/${g}`], ['GET', `/api/groups/${g}/progress`], ['POST', `/api/groups/${g}/new`, {kind: 'deck', name: 'x'}], ['DELETE', `/api/groups/${g}/items/deck/${d}`],
      ['PUT', `/api/groups/${g}/decks/${d}/folder`, {folder: null}], ['POST', `/api/decks/${d}/sync`, {name: 'x'}], ['GET', `/api/decks/${d}/deleted`], ['GET', `/api/cards/${cid(1)}/history`], ['POST', `/api/cards/${cid(1)}/restore`, {}],
      ['PUT', `/api/decks/${d}`, {name: 'x', cards: words(1)}], ['DELETE', `/api/decks/${d}`], ['PUT', `/api/decks/${d}/public`, {public: true}], ['PUT', `/api/decks/${d}/saved`, {}], ['PUT', `/api/decks/${d}/pace`, {n: 5}],
      ['PUT', `/api/folders/${f}`, {name: 'x'}], ['DELETE', `/api/folders/${f}`], ['PUT', `/api/folders/${f}/public`, {public: true}], ['PUT', `/api/folders/${f}/saved`, {}], ['PUT', `/api/folders/${f}/pace`, {n: 5}],
      ['POST', `/api/tests/${t}/sync`, {name: 'x'}], ['PUT', `/api/tests/${t}`, {name: 'x', questions: []}], ['DELETE', `/api/tests/${t}`], ['PUT', `/api/tests/${t}/public`, {public: true}], ['PUT', `/api/tests/${t}/saved`, {}], ['POST', `/api/tests/${t}/play`, {}],
      ['POST', '/api/presence', {kind: 'deck', id: d, page: 'p'}], ['POST', '/api/live', {test: t}],
    ] as ['GET', string, object?][]) expect((await call(out, method, url, body)).code, `${method} ${url}`).toBe(404);
    expect((await call(out, 'POST', '/api/live', {decks: [d]})).code).toBe(400);
    expect((await call(out, 'GET', `/api/study?decks=${d}&extra=1`)).code).toBe(404);
    // Publishing makes the deck available for personal copies. Group members still use the shared deck.
    await call(ann, 'PUT', `/api/decks/${d}/public`, {public: true});
    expect(await call(sam, 'PUT', `/api/decks/${d}/saved`, {})).toMatchObject({code: 200, id: d});
    const copy = await call(out, 'PUT', `/api/decks/${d}/saved`, {});
    expect(copy.code).toBe(200);
    expect(copy.id).not.toBe(d);
    const list = await call(out, 'GET', '/api/decks');
    expect(list.mine).toMatchObject([{id: copy.id, own: true}]);
    expect(list.explore).toEqual(expect.arrayContaining([expect.objectContaining({id: d})]));
    await call(ann, 'PUT', `/api/decks/${d}/public`, {public: false});
    expect((await call(out, 'GET', '/api/decks')).mine).toMatchObject([{id: copy.id, own: true}]);
    expect((await call(out, 'GET', `/api/decks/${d}`)).code).toBe(404);
  });
  it('lets a member study and play, but not edit or see the answers', async () => {
    const g = await team(), f = await make(g, 'folder'), d = await make(g, 'deck', 'Deck', f), t = await make(g, 'quiz', 'Quiz');
    await sync(ann, d, {set: [card(1), card(2)]});
    await call(ann, 'POST', `/api/tests/${t}/sync`, {set: [{q: q(1), v: 0}, {q: q(2, false), v: 0}]});
    const deck = await call(sam, 'GET', `/api/decks/${d}`);
    expect(deck).toMatchObject({own: false, edit: false, total: 2, pace: {n: 0}}); expect(deck.cards[0].v).toBeUndefined();
    expect((await call(sam, 'GET', '/api/study')).inStudy).toBe(false);
    await call(sam, 'PUT', `/api/decks/${d}/pace`, {n: 5});
    expect((await call(sam, 'GET', '/api/study')).groups[0].cards).toHaveLength(2);
    expect((await call(max, 'GET', '/api/study')).inStudy).toBe(false);
    const quiz = await call(sam, 'GET', `/api/tests/${t}`);
    expect(quiz).toMatchObject({edit: false, ready: true, total: 1}); expect(JSON.stringify(quiz)).not.toMatch(/SECRET|yes1|no1|"ok"/);
    expect((await call(max, 'GET', `/api/tests/${t}`))).toMatchObject({edit: true, total: 2, questions: [{explanation: 'SECRET-1', v: 1}, {}]});
    expect((await call(sam, 'POST', `/api/tests/${t}/play`, {})).questions).toHaveLength(1);
    expect((await call(sam, 'POST', `/api/tests/${t}/play`, {preview: true})).code).toBe(403);
    expect((await call(sam, 'POST', '/api/live', {test: t})).code).toBe(201);
    expect((await call(sam, 'POST', '/api/live', {decks: [d]})).code).toBe(201);
    for (const [method, url, body] of [
      ['POST', `/api/groups/${g}/new`, {kind: 'deck', name: 'x'}], ['DELETE', `/api/groups/${g}/items/deck/${d}`], ['DELETE', `/api/groups/${g}/items/folder/${f}`], ['PUT', `/api/groups/${g}/decks/${d}/folder`, {folder: null}],
      ['POST', `/api/decks/${d}/sync`, {name: 'x'}], ['GET', `/api/decks/${d}/deleted`], ['GET', `/api/cards/${cid(1)}/history`], ['PUT', `/api/decks/${d}`, {name: 'x', cards: words(1)}], ['DELETE', `/api/decks/${d}`], ['PUT', `/api/decks/${d}/public`, {public: true}],
      ['PUT', `/api/folders/${f}`, {name: 'x'}], ['DELETE', `/api/folders/${f}`], ['POST', `/api/tests/${t}/sync`, {name: 'x'}], ['PUT', `/api/tests/${t}`, {name: 'x', questions: []}], ['DELETE', `/api/tests/${t}`], ['PUT', `/api/tests/${t}/public`, {public: true}],
      ['PATCH', `/api/groups/${g}`, {joinRole: 'editor'}], ['GET', `/api/groups/${g}/progress`],
    ] as ['GET', string, object?][]) expect((await call(sam, method, url, body)).code, `${method} ${url}`).toBe(403);
    expect((await add(sam, g, 'deck', await own(sam), false)).code).toBe(403);
    // An editor edits, but Explore is for the owner.
    expect((await call(max, 'PUT', `/api/decks/${d}/public`, {public: true})).code).toBe(403);
    expect((await call(max, 'PUT', `/api/tests/${t}/public`, {public: true})).code).toBe(403);
    // A question with a mistake is not a hindrance: outside the group it is not seen either.
    expect((await call(ann, 'PUT', `/api/tests/${t}/public`, {public: true})).code).toBe(200);
    expect((await call('', 'GET', `/api/tests/${t}`))).toMatchObject({ready: true, total: 1});
  });
});

describe('materials', () => {
  it('stand in the order of the alphabet, Russian too, and by numbers', async () => {
    const g = await team();
    for (const name of ['Тема 10', 'ягоды', 'Тема 2', 'Ёлка', 'Жук', 'апельсин']) { await make(g, 'deck', name); await make(g, 'quiz', name); await make(g, 'folder', name); }
    const x = await call(sam, 'GET', `/api/groups/${g}`), names = (l: {name: string}[]) => l.map((d) => d.name);
    for (const list of [x.decks, x.quizzes, x.folders]) expect(names(list)).toEqual(['апельсин', 'Ёлка', 'Жук', 'Тема 2', 'Тема 10', 'ягоды']);
  });
  it('shows a deck without a copy: the author edits it, others see it at once, and it leaves with the author', async () => {
    const g = await team(), d = await own(max);
    await add(max, g, 'deck', d, false);
    expect((await call(sam, 'GET', `/api/groups/${g}`)).decks).toMatchObject([{id: d, by: 'Max'}]);
    expect((await call(ann, 'PUT', `/api/decks/${d}`, {name: 'x', cards: words(1)})).code).toBe(403);
    expect((await sync(ann, d, {name: 'x'})).code).not.toBe(200);
    await call(max, 'PUT', `/api/decks/${d}`, {name: 'Own 2', cards: words(4)});
    expect((await call(sam, 'GET', '/api/decks')).mine).toMatchObject([{id: d, name: 'Own 2', total: 4, group: 'Lab', own: false}]);
    expect((await call(max, 'GET', '/api/decks')).mine).toMatchObject([{id: d, group: 'Lab', own: true}]);
    // Another editor takes it out; the author still has it.
    await call(ann, 'DELETE', `/api/groups/${g}/items/deck/${d}`);
    expect((await call(sam, 'GET', '/api/decks')).mine).toEqual([]);
    expect((await call(max, 'GET', '/api/decks')).mine).toMatchObject([{id: d}]);
    await call(ann, 'POST', `/api/groups/${g}/items/deck/${d}/restore`, {});
    expect((await call(sam, 'GET', '/api/decks')).mine).toHaveLength(1);
    await call(max, 'POST', `/api/groups/${g}/leave`, {});
    expect((await call(ann, 'GET', `/api/groups/${g}`)).decks).toEqual([]);
    expect((await call(max, 'GET', `/api/decks/${d}`)).own).toBe(true);
  });
  it('gives a deck: ids and progress stay, it leaves the personal folder and stays when the author goes', async () => {
    const g = await team(), d = await own(max), id = (await call(max, 'GET', `/api/decks/${d}`)).cards[0].id;
    const mine = (await call(max, 'POST', '/api/folders', {name: 'Mine', deck: d})).id;
    await call(max, 'PUT', `/api/decks/${d}/pace`, {n: 5});
    await call(max, 'POST', '/api/study/answers', {answers: [{id: 'a', cardId: id, rating: 3, at: Date.now()}]});
    await call(out, 'PUT', `/api/decks/${d}/saved`, {});
    await add(max, g, 'deck', d, true);
    expect((await call(max, 'GET', `/api/folders/${mine}`)).decks).toEqual([]);
    expect((await call(max, 'GET', `/api/decks/${d}`))).toMatchObject({own: false, edit: true, owned: true, stats: {learning: 1}, pace: {n: 5}});
    expect((await call(max, 'GET', `/api/decks/${d}`)).cards[0].id).toBe(id);
    expect((await call(out, 'GET', '/api/decks')).mine).toEqual([]);
    expect((await call(max, 'PUT', `/api/decks/${d}`, {name: 'x', cards: words(1)})).code).toBe(403);
    await call(max, 'POST', `/api/groups/${g}/leave`, {});
    expect((await call(max, 'GET', '/api/decks')).mine).toEqual([]);
    expect((await call(max, 'GET', '/api/study')).hasDecks).toBe(false);
    expect((await call(sam, 'GET', `/api/groups/${g}`)).decks).toMatchObject([{id: d, total: 3}]);
    expect(db.prepare('SELECT COUNT(*) n FROM progress WHERE user_id = ?').get(idOf('Max'))).toEqual({n: 1});
    // Back in the group, the person goes on from the same place.
    await call(max, 'POST', `/api/invites/${(db.prepare('SELECT code FROM groups WHERE id = ?').get(g) as {code: string}).code}`, {});
    expect((await call(max, 'GET', `/api/decks/${d}`)).stats.learning).toBe(1);
  });
  it('two people put decks into one folder, and both stay; the folder can go without them', async () => {
    const g = await team(), f = await make(g, 'folder', 'Week 1'), a = await make(g, 'deck', 'A'), b = await make(g, 'deck', 'B');
    await Promise.all([call(ann, 'PUT', `/api/groups/${g}/decks/${a}/folder`, {folder: f}), call(max, 'PUT', `/api/groups/${g}/decks/${b}/folder`, {folder: f})]);
    expect((await call(sam, 'GET', `/api/folders/${f}`)).decks.map((d: {name: string}) => d.name).sort()).toEqual(['A', 'B']);
    expect((await call(ann, 'PUT', `/api/folders/${f}/decks`, {decks: []})).code).toBe(400);
    await call(sam, 'PUT', `/api/folders/${f}/pace`, {n: 7});
    expect((await call(sam, 'GET', '/api/decks')).perDay).toBe(7);
    await call(max, 'DELETE', `/api/groups/${g}/items/folder/${f}`);
    expect((await call(sam, 'GET', `/api/folders/${f}`)).code).toBe(404);
    expect((await call(sam, 'GET', `/api/groups/${g}`)).decks).toHaveLength(2);
    expect((await call(sam, 'GET', '/api/decks')).perDay).toBe(0);
    await call(max, 'POST', `/api/groups/${g}/items/folder/${f}/restore`, {});
    expect((await call(sam, 'GET', `/api/folders/${f}`)).decks).toHaveLength(2);
  });
  it('gives the materials to the owner when the group is deleted, and shown ones stay with their authors', async () => {
    const g = await team(), f = await make(g, 'folder'), d = await make(g, 'deck', 'Common', f), t = await make(g, 'quiz', 'Quiz'), shown = await own(max);
    await sync(max, d, {set: [card(1)]}); await add(max, g, 'deck', shown, false, f);
    const dead = await make(g, 'deck', 'Dead'); await call(ann, 'DELETE', `/api/groups/${g}/items/deck/${dead}`);
    await call(sam, 'POST', '/api/study/answers', {answers: [{id: 'a', cardId: cid(1), rating: 3, at: Date.now()}]});
    expect((await call(ann, 'DELETE', `/api/groups/${g}`)).code).toBe(200);
    const mine = await call(ann, 'GET', '/api/decks');
    expect(mine.mine).toMatchObject([{id: d, own: true}]); expect(mine.folders).toMatchObject([{id: f, own: true, decks: [d]}]);
    expect((await call(ann, 'GET', '/api/tests')).mine).toMatchObject([{id: t, own: true}]);
    expect((await call(max, 'GET', '/api/decks')).mine).toMatchObject([{id: shown, own: true}]);
    expect((await call(sam, 'GET', '/api/decks')).mine).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) n FROM progress').get()).toEqual({n: 1});
    expect((await call(ann, 'PUT', `/api/decks/${d}`, {name: 'Mine now', cards: words(2)})).code).toBe(200);
  });
  it('a deck shown to the group does not go to Explore with a folder of the group', async () => {
    const g = await team(), f = await make(g, 'folder', 'Open'), d = await make(g, 'deck', 'Common', f), shown = await own(max);
    await sync(ann, d, {set: [card(1)]}); await add(max, g, 'deck', shown, false, f);
    await call(ann, 'PUT', `/api/folders/${f}/public`, {public: true});
    expect((await call(out, 'GET', `/api/folders/${f}`)).decks).toMatchObject([{id: d}]);
    expect((await call(sam, 'GET', `/api/folders/${f}`)).decks).toHaveLength(2);
    expect((await call(out, 'GET', `/api/decks/${d}`)).total).toBe(1);
  });
});

describe('cards edited together', () => {
  it('does not mix up changes of different cards, new ones and deleted ones', async () => {
    const g = await team(), d = await make(g, 'deck');
    await sync(ann, d, {set: [card(1), card(2), card(3)]});
    await Promise.all([sync(ann, d, {set: [card(1, 1, 'ann')]}), sync(max, d, {set: [card(2, 1, 'max'), card(4)]}), sync(ann, d, {drop: [cid(3)]})]);
    expect((await call(sam, 'GET', `/api/decks/${d}`)).cards.map((c: {name: string; description: string}) => `${c.name} ${c.description}`)).toEqual(['c1 ann', 'c2 max', 'c4 d4']);
  });
  it('asks which version to keep, and the other one goes to the history', async () => {
    const g = await team(), d = await make(g, 'deck');
    await sync(ann, d, {set: [card(1)]});
    await sync(max, d, {set: [card(1, 1, 'by Max')]});
    const r = await sync(ann, d, {set: [card(1, 1, 'by Ann')]});
    expect(r.conflicts).toEqual([{id: cid(1), v: 2, theirs: {name: 'c1', description: 'by Max', images: []}, by: 'Max'}]);
    expect((await call(sam, 'GET', `/api/decks/${d}`)).cards[0].description).toBe('by Max');
    const texts = async () => (await call(max, 'GET', `/api/cards/${cid(1)}/history`)).list.map((h: {who: string; description: string; now: boolean}) => `${h.who}: ${h.description}${h.now ? ' *' : ''}`);
    await sync(ann, d, {lost: [card(1, 1, 'by Ann')]});
    expect(await texts()).toEqual(['Ann: by Ann', 'Max: by Max *', 'Ann: d1']);
    await sync(ann, d, {set: [card(1, 2, 'by Ann')]});
    expect((await texts())[0]).toBe('Ann: by Ann *'); expect(await texts()).toContain('Max: by Max');
    const old = (await call(max, 'GET', `/api/cards/${cid(1)}/history`)).list.at(-1);
    await call(max, 'POST', `/api/cards/${cid(1)}/history/${old.id}`, {});
    expect((await texts())[0]).toBe('Max: d1 *');
    expect((await call(max, 'GET', `/api/decks/${d}`)).cards[0]).toMatchObject({description: 'd1', v: 4});
  });
  it('sent twice after a lost connection, a card is not doubled and is not a conflict', async () => {
    const g = await team(), d = await make(g, 'deck');
    await sync(ann, d, {set: [card(1)]});
    expect((await sync(ann, d, {set: [card(1)]})).conflicts).toEqual([]);
    expect((await sync(ann, d, {set: [card(1, 0, 'more')]})).conflicts).toEqual([]);
    expect((await call(ann, 'GET', `/api/decks/${d}`)).cards).toMatchObject([{description: 'more', v: 2}]);
  });
  it('keeps deleted cards for 30 days with their progress; an edit does not touch the progress', async () => {
    const g = await team(), d = await make(g, 'deck');
    await sync(ann, d, {set: [card(1), card(2)]});
    await call(sam, 'POST', '/api/study/answers', {answers: [{id: 'a', cardId: cid(1), rating: 3, at: Date.now()}]});
    await sync(max, d, {set: [card(1, 1, 'edited')]});
    expect((await call(sam, 'GET', `/api/decks/${d}`)).stats.learning).toBe(1);
    await sync(max, d, {drop: [cid(1)]});
    expect((await call(sam, 'GET', `/api/decks/${d}`))).toMatchObject({total: 1, stats: {total: 1, learning: 0}});
    expect((await call(ann, 'GET', `/api/decks/${d}/deleted`)).cards).toMatchObject([{id: cid(1), by: 'Max', you: false}]);
    // Ann was editing it: she sees that it is gone, and may bring it back with her text.
    const r = await sync(ann, d, {set: [card(1, 1, 'ann')]});
    expect(r.conflicts).toMatchObject([{id: cid(1), theirs: null, by: 'Max'}]);
    await call(ann, 'POST', `/api/cards/${cid(1)}/restore`, {});
    expect((await call(sam, 'GET', `/api/decks/${d}`))).toMatchObject({total: 2, cards: [{description: 'edited'}, {}], stats: {learning: 1}});
    await sync(max, d, {drop: [cid(1)]});
    purge(db); expect((await call(ann, 'GET', `/api/decks/${d}/deleted`)).cards).toHaveLength(1);
    purge(db, Date.now() + KEEP_MS + 1000); expect((await call(ann, 'GET', `/api/decks/${d}/deleted`)).cards).toEqual([]);
  });
  it('shows who is editing, until the page is silent', async () => {
    const g = await team(), d = await make(g, 'deck');
    await sync(ann, d, {set: [card(1)]});
    await call(max, 'POST', '/api/presence', {kind: 'deck', id: d, page: 'p1', item: cid(1)});
    expect((await call(ann, 'POST', '/api/presence', {kind: 'deck', id: d, page: 'p2'})).editing).toMatchObject([{item: cid(1), name: 'Max'}]);
    expect((await call(sam, 'POST', '/api/presence', {kind: 'deck', id: d, page: 'p3', item: cid(1)})).editing).toEqual([]);
    expect((await call(ann, 'POST', '/api/presence', {kind: 'deck', id: d, page: 'p2'})).editing).toHaveLength(1);
    await call(ann, 'DELETE', `/api/groups/${g}/people/${idOf('Max')}`);
    expect((await call(ann, 'POST', '/api/presence', {kind: 'deck', id: d, page: 'p2'})).editing).toEqual([]);
  });
});

describe('questions edited together', () => {
  const send = (who: string, t: string, payload: object) => call(who, 'POST', `/api/tests/${t}/sync`, payload);
  it('saves questions one by one and asks about the same one', async () => {
    const g = await team(), t = await make(g, 'quiz', 'Quiz');
    await send(ann, t, {set: [1, 2, 3].map((n) => ({q: q(n), v: 0}))});
    await Promise.all([send(ann, t, {set: [{q: {...q(1), text: 'ann'}, v: 1}], order: ['q2', 'q1', 'q3']}), send(max, t, {set: [{q: q(4), v: 0}, {q: {...q(3), text: 'max'}, v: 1}], order: ['q1', 'q2', 'q3', 'q4']})]);
    const now = (await call(ann, 'GET', `/api/tests/${t}`)).questions;
    expect(now.map((x: {text: string}) => x.text).sort()).toEqual(['Question 2', 'Question 4', 'ann', 'max']);
    const r = await send(max, t, {set: [{q: {...q(1), text: 'max too'}, v: 1}]});
    expect(r.conflicts).toMatchObject([{id: 'q1', theirs: {text: 'ann', v: 2}, by: 'Ann'}]);
    expect((await send(max, t, {set: [{q: {...q(1), text: 'max too'}, v: 2}]})).conflicts).toEqual([]);
    await send(ann, t, {drop: ['q2']});
    expect((await send(max, t, {set: [{q: {...q(2), text: 'late'}, v: 1}]})).conflicts).toEqual([{id: 'q2', theirs: null, by: null}]);
    expect((await call(sam, 'GET', `/api/tests/${t}`)).total).toBe(3);
  });
  it('does not start without a question to ask', async () => {
    const g = await team(), t = await make(g, 'quiz', 'Quiz');
    expect((await call(sam, 'POST', `/api/tests/${t}/play`, {})).code).toBe(400);
    await send(ann, t, {set: [{q: q(1, false), v: 0}]});
    expect((await call(sam, 'POST', `/api/tests/${t}/play`, {})).code).toBe(400);
    expect((await call(sam, 'POST', '/api/live', {test: t})).code).toBe(400);
  });
});

describe('a class', () => {
  it('shows its progress to those who teach, about its own materials only', async () => {
    const g = await team('class'), d = await make(g, 'deck', 'Deck'), t = await make(g, 'quiz', 'Quiz'), other = await own(sam);
    await sync(ann, d, {set: [card(1), card(2)]});
    await call(ann, 'POST', `/api/tests/${t}/sync`, {set: [{q: q(1), v: 0}, {q: q(2), v: 0}]});
    const mine = (await call(sam, 'GET', `/api/decks/${other}`)).cards[0].id;
    const learn = db.prepare("INSERT INTO progress VALUES (?,?,'{}',99999,?,NULL,1,1)");
    learn.run(idOf('Sam'), cid(1), 21); learn.run(idOf('Sam'), cid(2), 20); learn.run(idOf('Sam'), mine, 30);
    const play = async (right: number) => {
      const p = await call(sam, 'POST', `/api/tests/${t}/play`, {});
      for (const [i, x] of p.questions.entries()) await call(sam, 'POST', `/api/test-plays/${p.id}`, {i, choice: [x.options.findIndex((o: {text: string}) => o.text.startsWith(i < right ? 'yes' : 'no'))]});
    };
    await play(1); await play(2); await play(0);
    const unfinished = await call(sam, 'POST', `/api/tests/${t}/play`, {}); expect(unfinished.code).toBe(201);
    // The student sees the same about themselves, and nobody sees it about others.
    expect(await call(sam, 'GET', `/api/tests/${t}`)).toMatchObject({best: {right: 2, total: 2}}); expect((await call(max, 'GET', `/api/tests/${t}`)).best).toBeUndefined();
    const hers = await call(sam, 'GET', `/api/groups/${g}`);
    expect(hers.decks).toMatchObject([{id: d, known: 1, working: 1}]); expect(hers.quizzes).toMatchObject([{id: t, best: {right: 2, total: 2}}]);
    expect((await call(max, 'GET', `/api/groups/${g}`)).quizzes[0].best).toBeUndefined();
    // A teacher sees next to every deck and quiz how many students have begun it. The author's own name is not told to the author.
    for (const who of [ann, max]) { const x = await call(who, 'GET', `/api/groups/${g}`); expect([x.decks[0].students, x.quizzes[0].students], who).toEqual([1, 1]); }
    expect(hers.decks[0]).not.toHaveProperty('students'); expect(hers.quizzes[0]).not.toHaveProperty('students');
    const [by] = (await call(ann, 'GET', `/api/groups/${g}`)).decks; expect(by.by).toBeUndefined();
    for (const who of [ann, max]) {
      const r = await call(who, 'GET', `/api/groups/${g}/progress`);
      expect(r).toMatchObject({cards: 2, quizzes: 1, students: [{name: 'Sam', learned: 1, working: 1, passed: 1}]}); expect(r.students[0].last).toBeGreaterThan(0);
      expect(await call(who, 'GET', `/api/groups/${g}/progress/${idOf('Sam')}`)).toMatchObject({decks: [{id: d, learned: 1, working: 1, total: 2}], quizzes: [{id: t, best: {right: 2, total: 2, tries: 3}}]});
    }
    expect((await call(ann, 'GET', `/api/groups/${g}/progress/${idOf('Max')}`)).code).toBe(404);
    const all = Object.values(await call(ann, 'GET', `/api/groups/${g}/progress/all`)).filter((x): x is StudentProgress => !!(x as StudentProgress)?.decks);
    expect(all.find((x) => x.name === 'Sam')).toMatchObject({decks: [{id: d, learned: 1}], quizzes: [{id: t, best: {right: 2, total: 2}}]});
    expect(classRows(all, true)[0][0]).toBe('Ученик'); expect(classRows(all, true).find((r) => r[0] === 'Sam')).toEqual(['Sam', 1, 1, 100, 3]);
    expect(classRows(all, true)[0].slice(-2)).toEqual(['Quiz: лучший результат, %', 'Quiz: попыток']);
    // A result of the time when attempts were not counted was at least one.
    db.prepare('DELETE FROM quiz_tries').run(); const tries = async () => (await call(ann, 'GET', `/api/groups/${g}/progress/${idOf('Sam')}`)).quizzes[0].best.tries; expect(await tries()).toBe(1); await play(1); expect(await tries()).toBe(2);
    for (const url of [`/api/groups/${g}/progress`, `/api/groups/${g}/progress/all`, `/api/groups/${g}/progress/${idOf('Sam')}`]) { expect((await call(sam, 'GET', url)).code).toBe(403); expect((await call(out, 'GET', url)).code).toBe(404); }
    expect(JSON.stringify(await call(sam, 'GET', `/api/groups/${g}`))).not.toContain('learned');
  });
  it('what belongs to one group goes to another as a copy, by those who edit it; a quiz with an open link too', async () => {
    const g = await team('class'), other = (await call(ann, 'POST', '/api/groups', {name: '9B', kind: 'class'})).id, quiz = async (name: string) => (await call(ann, 'POST', '/api/tests', {name, questions: [q(1)]})).id as string;
    const d = await own(ann), t = await quiz('Test'); expect((await add(ann, g, 'deck', d, true)).code).toBe(200); expect((await add(ann, g, 'quiz', t, true)).code).toBe(200);
    expect((await add(ann, other, 'deck', d, false)).code).toBe(200); expect((await add(ann, other, 'quiz', t, false)).code).toBe(200);
    const b = await call(ann, 'GET', `/api/groups/${other}`); expect(b.decks).toMatchObject([{name: 'Own', total: 3}]); expect(b.quizzes).toMatchObject([{name: 'Test'}]); expect(b.decks[0].id).not.toBe(d); expect(b.quizzes[0].id).not.toBe(t);
    // A student cannot take the materials of the class away to a group of their own.
    const mine = (await call(sam, 'POST', '/api/groups', {name: 'Mine', kind: 'group'})).id; expect((await add(sam, mine, 'deck', d, false)).code).toBe(404); expect((await add(sam, mine, 'quiz', t, false)).code).toBe(404);
    const open = await quiz('Open'); expect((await add(sam, mine, 'quiz', open, false)).code).toBe(404);
    await call(ann, 'PUT', `/api/tests/${open}/link`, {linked: true}); expect((await add(sam, mine, 'quiz', open, false)).code).toBe(200);
  });
  it('a group has no progress for anybody', async () => {
    const g = await team();
    for (const who of [ann, max]) expect((await call(who, 'GET', `/api/groups/${g}/progress`)).code).toBe(404);
  });
});

it('opens a database made before groups and loses nothing', async () => {
  const file = `${mkdtempSync(`${tmpdir()}/cq-`)}/old.sqlite`, old = openDb(file);
  old.prepare("INSERT INTO users (id, sub, name, created_at) VALUES (1, 's', 'Old', 1)").run();
  old.close();
  // The table of quizzes as it was: a person had to own it.
  const raw = new Database(file);
  raw.pragma('foreign_keys = OFF');
  raw.exec(`DROP TABLE tests; CREATE TABLE tests (
    id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, author TEXT NOT NULL, name TEXT NOT NULL,
    source_id TEXT, public INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
    questions TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (owner_id, source_id)); CREATE INDEX tests_public ON tests(public, ready);
    INSERT INTO tests VALUES ('t1', 1, 'Old', 'Quiz', NULL, 1, 1, 1, '[]', 1, 2), ('t2', 1, 'X', 'Copy', 'gone', 0, 1, 1, '[]', 1, 2);`);
  raw.close();
  for (let i = 0; i < 2; i++) {
    const now = openDb(file);
    expect(now.prepare('SELECT id, owner_id, source_id, public, group_id, deleted FROM tests ORDER BY id').all()).toEqual([
      {id: 't1', owner_id: 1, source_id: null, public: 1, group_id: null, deleted: 0}, {id: 't2', owner_id: 1, source_id: 'gone', public: 0, group_id: null, deleted: 0}]);
    expect(now.pragma('foreign_key_check')).toEqual([]);
    expect(now.pragma('foreign_keys', {simple: true})).toBe(1);
    now.close();
  }
});

describe('things saved in Library', () => {
  it('a saved folder, a deck of it and a saved quiz come to the group as copies', async () => {
    const f = ((await call(ann, 'GET', '/api/decks')).exploreFolders as {id: string; name: string; decks: string[]}[])[0], g = await team('class');
    await call(ann, 'PUT', `/api/folders/${f.id}/saved`, {});
    expect((await call(ann, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f.id, give: true})).code).toBe(200);
    const v = await call(sam, 'GET', `/api/groups/${g}`), before = await call(ann, 'GET', `/api/decks/${f.decks[0]}`);
    expect(v.folders).toMatchObject([{name: f.name}]); expect(v.folders[0].decks).toHaveLength(f.decks.length); expect(v.decks).toHaveLength(f.decks.length);
    expect(v.folders[0].decks.some((d: string) => f.decks.includes(d))).toBe(false);
    // One deck, into the folder of the group; the editors can change it and the person's Library stays as it was.
    const deep = await make(g, 'folder', 'Mine');
    expect((await add(ann, g, 'deck', f.decks[0], true, deep)).code).toBe(200);
    const id = (await call(max, 'GET', `/api/groups/${g}`)).folders.find((x: {id: string}) => x.id === deep).decks[0], d = await call(max, 'GET', `/api/decks/${id}`);
    expect(d).toMatchObject({name: before.name, author: before.author, edit: true, owned: true}); expect(d.cards).toHaveLength(before.cards.length);
    expect((await sync(max, id, {set: [{id: d.cards[0].id, v: d.cards[0].v, name: 'Changed', description: 'x'}]})).code).toBe(200);
    expect((await call(ann, 'GET', `/api/decks/${f.decks[0]}`)).cards).toEqual(before.cards);
    expect((await call(ann, 'GET', `/api/folders/${f.id}`)).decks.map((x: {id: string}) => x.id)).toEqual(f.decks);
    // Quizzes: one saved by itself and one of a ready folder.
    const all = await call(ann, 'GET', '/api/tests'), ready = all.folders[0];
    await call(ann, 'PUT', `/api/quiz-folders/${ready.id}/saved`, {});
    expect((await add(ann, g, 'quiz', ready.quizzes[0], true)).code).toBe(200);
    const copy = (await call(ann, 'PUT', '/api/tests/element-names/saved', {})).id;
    expect((await add(ann, g, 'quiz', copy, true)).code).toBe(200);
    const quizzes = (await call(max, 'GET', `/api/groups/${g}`)).quizzes as {id: string; ready: boolean}[];
    expect(quizzes).toHaveLength(2); expect(quizzes.every((t) => t.ready && t.id !== copy)).toBe(true);
    expect((await call(max, 'GET', `/api/tests/${quizzes[0].id}`)).edit).toBe(true);
    expect((await call(sam, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f.id, give: true})).code).toBe(403);
  });
});

describe('results from before the class', () => {
  const quiz = async () => { const t = (await call(ann, 'POST', '/api/tests', {name: 'Quiz', questions: [q(1), q(2)]})).id as string; await call(ann, 'PUT', `/api/tests/${t}/public`, {public: true}); return t; };
  /** Sam answers everything wrong. */
  const fail = async (t: string) => { const p = await call(sam, 'POST', `/api/tests/${t}/play`, {}); for (const [i, x] of p.questions.entries()) await call(sam, 'POST', `/api/test-plays/${p.id}`, {i, choice: [x.options.findIndex((o: {text: string}) => o.text.startsWith('no'))]}); };
  const passed = async (g: string) => (await call(ann, 'GET', `/api/groups/${g}/progress`)).students[0].passed;
  it('a quiz passed with nothing right is seen, whenever it came to the class', async () => {
    const t = await quiz(), g = await team('class');
    await fail(t); expect(await passed(g)).toBe(0);
    await add(ann, g, 'quiz', t, false); expect(await passed(g)).toBe(1);
    expect((await call(ann, 'GET', `/api/groups/${g}/progress/${idOf('Sam')}`)).quizzes).toMatchObject([{best: {right: 0, total: 2, tries: 1}}]);
  });
  it('a saved copy counts until the person changes it', async () => {
    const t = await quiz(), u = await quiz(), g = await team('class');
    const [a, b] = [(await call(sam, 'PUT', `/api/tests/${t}/saved`, {})).id, (await call(sam, 'PUT', `/api/tests/${u}/saved`, {})).id];
    await call(sam, 'PUT', `/api/tests/${b}`, {name: 'Quiz', questions: [q(1)]});
    for (const x of [t, u]) await add(ann, g, 'quiz', x, false);
    await fail(a); await fail(b); expect(await passed(g)).toBe(1);
  });
});

describe('things of Explore', () => {
  it('a public deck, a folder of decks and a public quiz come to a group as copies; hidden ones do not', async () => {
    const g = await team(), d = await own(out), hidden = await own(out);
    const f = (await call(out, 'POST', '/api/folders', {name: 'Set', deck: await own(out)})).id as string;
    const t = (await call(out, 'POST', '/api/tests', {name: 'Quiz', questions: [q(1)]})).id as string, secret = (await call(out, 'POST', '/api/tests', {name: 'Secret', questions: [q(2)]})).id as string;
    await call(out, 'PUT', `/api/decks/${d}/public`, {public: true}); await call(out, 'PUT', `/api/folders/${f}/public`, {public: true}); await call(out, 'PUT', `/api/tests/${t}/public`, {public: true});
    expect((await add(max, g, 'deck', d, false)).code).toBe(200);
    expect((await call(max, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f, give: false})).code).toBe(200);
    expect((await add(max, g, 'quiz', t, false)).code).toBe(200);
    expect((await add(max, g, 'quiz', secret, false)).code).toBe(404);
    expect((await add(max, g, 'deck', hidden, false)).code).toBe(404);
    const here = await call(sam, 'GET', `/api/groups/${g}`);
    expect(here.quizzes.map((x: {name: string}) => x.name)).toEqual(['Quiz']);
    expect(here.folders.map((x: {name: string}) => x.name)).toEqual(['Set']);
    expect(here.decks.some((x: {id: string}) => x.id === d)).toBe(false);
    // Nothing appears in the Library of the person who added them.
    expect((await call(max, 'GET', '/api/decks')).mine.filter((x: {group?: unknown}) => !x.group)).toEqual([]);
  });
});

describe('a deck made from a quiz', () => {
  it('goes to the Library of the person; that of a quiz of a group stays in the group; a student gets none', async () => {
    const t = (await call(ann, 'POST', '/api/tests', {name: 'Acids', questions: [q(1), q(2)]})).id as string, c = await team('class');
    const mine = await call(ann, 'POST', `/api/tests/${t}/deck`, {});
    expect(mine).toMatchObject({code: 201, cards: 2, group: null});
    const made = await call(ann, 'GET', `/api/decks/${mine.id}`);
    expect(made).toMatchObject({name: 'Acids', own: true});
    expect(made.cards[0]).toMatchObject({name: 'Question 1', description: 'yes1\n\nSECRET-1'});
    expect((await call(max, 'POST', `/api/tests/${t}/deck`, {})).code).toBe(404);
    await add(ann, c, 'quiz', t, true);
    const inClass = (await call(max, 'GET', `/api/groups/${c}`)).quizzes[0].id;
    expect(await call(max, 'POST', `/api/tests/${inClass}/deck`, {})).toMatchObject({code: 201, group: c});
    expect((await call(sam, 'POST', `/api/tests/${inClass}/deck`, {})).code).toBe(403);
    expect((await call(sam, 'GET', `/api/groups/${c}`)).decks).toHaveLength(1);
  });
  it('a quiz with nothing finished makes no deck', async () => {
    const t = (await call(ann, 'POST', '/api/tests', {name: 'Empty', questions: [q(1, false)]})).id as string;
    expect((await call(ann, 'POST', `/api/tests/${t}/deck`, {})).code).toBe(400);
  });
});

describe('an own folder', () => {
  const setup = async () => {
    const a = await own(ann), b = await own(ann), f = (await call(ann, 'POST', '/api/folders', {name: 'Mine', deck: a})).id as string;
    const all = await call(ann, 'GET', '/api/decks'), ready = all.explore[0].id as string;
    await call(ann, 'PUT', `/api/decks/${ready}/saved`, {});
    await call(ann, 'PUT', `/api/folders/${f}/decks`, {decks: [a, b, ready]});
    return {a, b, f, ready, inside: (await call(ann, 'GET', `/api/folders/${f}`)).decks.map((x: {id: string}) => x.id) as string[]};
  };
  it('is shown to the group: own decks stay with their author, saved ones come as copies', async () => {
    const {a, f, ready, inside} = await setup(), g = await team();
    expect(inside).toContain(a);
    expect((await call(ann, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f, give: false})).code).toBe(200);
    const v = await call(sam, 'GET', `/api/groups/${g}`);
    expect(v.folders).toMatchObject([{name: 'Mine'}]); expect(v.folders[0].decks).toHaveLength(inside.length); expect(v.folders[0].decks).toContain(a); expect(v.folders[0].decks).not.toContain(ready);
    expect((await call(ann, 'GET', `/api/decks/${a}`)).own).toBe(true); expect((await call(ann, 'GET', `/api/folders/${f}`)).code).toBe(200);
    expect((await call(max, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f, give: false})).code).toBe(404);
  });
  it('is given to the group for good', async () => {
    const {a, f} = await setup(), g = await team();
    expect((await call(ann, 'POST', `/api/groups/${g}/add`, {kind: 'folder', item: f, give: true})).code).toBe(200);
    expect(await call(max, 'GET', `/api/decks/${a}`)).toMatchObject({edit: true});
    expect((await call(ann, 'GET', `/api/groups/${g}`)).folders[0].decks).toContain(a);
  });
});

it('a deck is started over: its cards are new again for this person only, the experience stays', async () => {
  const g = await team('class'), d = await own(ann); await add(ann, g, 'deck', d, true);
  const {cards} = await call(sam, 'GET', `/api/decks/${d}`);
  for (const who of [sam, max]) {
    await call(who, 'PUT', `/api/decks/${d}/pace`, {n: 10});
    await call(who, 'POST', '/api/study/answers', {answers: [{id: `a-${who.slice(-8)}`, cardId: cards[0].id, rating: 3, at: Date.now()}]});
  }
  const learning = async (who: string) => (await call(who, 'GET', `/api/decks/${d}`)).stats.learning;
  expect([await learning(sam), await learning(max)]).toEqual([1, 1]);
  const xp = (await call(sam, 'GET', '/api/me')).user.xp;
  expect((await call(sam, 'DELETE', `/api/decks/${d}/progress`, {})).code).toBe(200);
  expect([await learning(sam), await learning(max)]).toEqual([0, 1]);
  expect((await call(sam, 'GET', '/api/me')).user.xp).toBe(xp);
  expect((await call(out, 'DELETE', `/api/decks/${d}/progress`, {})).code).toBe(404);
});

it('the catalogue of cards holds the ready cards and those of the own decks, and nothing of other groups', async () => {
  const cards = async (who: string, but = '') => (await call(who, 'GET', `/api/library?but=${but}`)).cards as {id: string; name: string; topic: string; mine?: boolean}[];
  const ready = (await cards(out)).length, g = await team(), d = await own(ann);
  await add(ann, g, 'deck', 'flasks', false);
  const copy = (await call(ann, 'GET', `/api/groups/${g}`)).decks[0].id, first = (await call(ann, 'GET', `/api/decks/${copy}`)).cards[0];
  await sync(ann, copy, {set: [{id: first.id, v: first.v, name: 'Secret flask', description: 'x'}]});
  const theirs = await cards(out); expect(theirs).toHaveLength(ready); expect(theirs.some((c) => c.name === 'Secret flask')).toBe(false);
  const mine = (await cards(ann)).filter((c) => c.mine);
  expect(new Set(mine.map((c) => c.topic))).toEqual(new Set(['Own', first.topic && (await call(ann, 'GET', `/api/decks/${copy}`)).name]));
  expect((await cards(ann, d)).some((c) => c.topic === 'Own')).toBe(false);
  expect((await cards(sam)).some((c) => c.name === 'Secret flask')).toBe(true);
});
it('questions are taken only from quizzes the person can change', async () => {
  const a = (await call(ann, 'POST', '/api/tests', {name: 'A', questions: [q(1), q(2, false)]})).id as string, b = (await call(ann, 'POST', '/api/tests', {name: 'B', questions: [q(3)]})).id as string, g = await team();
  await call(ann, 'PUT', `/api/tests/${a}/public`, {public: true}); await add(ann, g, 'quiz', b, true);
  const list = async (who: string, but = '') => ((await call(who, 'GET', `/api/questions?but=${but}`)).questions as {quiz: string; text: string}[]).map((x) => `${x.quiz}: ${x.text}`).sort();
  expect(await list(ann)).toEqual(['A: Question 1', 'B: Question 3']); expect(await list(ann, a)).toEqual(['B: Question 3']);
  expect(await list(max)).toEqual(['B: Question 3']); expect(await list(sam)).toEqual([]); expect(await list(out)).toEqual([]);
});
