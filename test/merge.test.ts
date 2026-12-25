// The same deck or quiz open on two devices.
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {merge, since} from '../shared/merge.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';
import type {TestQuestion} from '../shared/test.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>, me: string;
beforeEach(async () => {
  db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`)});
  me = `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'Anna', to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
});
afterEach(async () => { await app.close(); db.close(); });
const call = async (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) => { const r = await app.inject({method, url, headers: {cookie: me}, payload}); return {...r.json(), code: r.statusCode}; };

interface Item {id: string; t: string}
const it_ = (s: string): Item => ({id: s[0], t: s}), key = (x: Item) => x.t;
const run = (was: string, theirs: string, mine: string) => {
  const list = (s: string) => s.split(' ').filter(Boolean).map(it_), r = merge(list(theirs), list(mine), since(list(was), list(mine), key, true), key);
  return [r.list.map(key).join(' '), r.more];
};

describe('two devices', () => {
  it('keeps what both have done', () => {
    expect(run('a b c', 'a b c', 'a b2 c d')).toEqual(['a b2 c d', false]);
    expect(run('a b c', 'a b c x y', 'a b2 c')).toEqual(['a b2 c x y', true]);
    expect(run('a b c', 'x a b c', 'a b c d')).toEqual(['x a b c d', true]);
    expect(run('a b c', 'a x b c', 'c b a')).toEqual(['c b a x', true]);
    expect(run('a b c', 'a b3 c', 'a b2 c')).toEqual(['a b2 c', false]); // both changed the same one: the last word wins
    expect(run('a b c', 'a b3 c', 'a b c2')).toEqual(['a b3 c2', true]);
    expect(run('a b c', 'a c', 'a b c d')).toEqual(['a c d', true]); // deleted there
    expect(run('a b c', 'a c', 'a b2 c')).toEqual(['a b2 c', false]); // deleted there, changed here
    expect(run('a b c', 'a b c x', 'c')).toEqual(['c x', true]); // deleted here
    expect(run('a b', 'x', 'a b')).toEqual(['x', true]);
  });

  const cards = (s: string) => s.split(' ').map((t) => ({id: `00000000-0000-${t[0]}`, name: t, description: `about ${t}`, images: []}));
  const about = (x: {id: string; name: string; description: string}) => x.name + x.description;
  it('a deck saved on a laptop keeps the cards added on a phone, with their progress', async () => {
    const {id} = await call('POST', '/api/decks', {name: 'Glass', cards: cards('a b')}), was = (await call('GET', `/api/decks/${id}`)).cards;
    expect(was.map((c: {id: string}) => c.id)).toEqual(cards('a b').map((c) => c.id));
    await call('PUT', `/api/decks/${id}`, {name: 'Glassware', cards: [...was, ...cards('x')], since: since(was, [...was, ...cards('x')], about, false)});
    const x = (await call('GET', `/api/decks/${id}`)).cards[2].id;
    await call('POST', '/api/study/answers', {answers: [{id: 'n1', cardId: x, rating: 3, at: Date.now()}]});
    const mine: ReturnType<typeof cards> = [was[0], ...cards('d')], r = await call('PUT', `/api/decks/${id}`, {name: 'Glass', icon: 3, cards: mine, since: since(was, mine, about, true)});
    expect(r).toMatchObject({code: 200, more: true});
    const now = await call('GET', `/api/decks/${id}`);
    expect(now.name).toBe('Glassware');
    expect(now.cards.map((c: {name: string}) => c.name)).toEqual(['a', 'x', 'd']);
    expect(db.prepare('SELECT count(*) n FROM progress WHERE card_id = ?').get(x)).toEqual({n: 1});
    // Without `since` the list is taken as it is.
    await call('PUT', `/api/decks/${id}`, {name: 'Glass', cards: [was[0]]});
    expect((await call('GET', `/api/decks/${id}`)).cards).toHaveLength(1);
  });
  it('the same request sent again does not double the cards or the deck', async () => {
    const one = await call('POST', '/api/decks', {name: 'Glass', cards: cards('a b')}), two = await call('POST', '/api/decks', {name: 'Glass', cards: cards('a b c')});
    expect(two.id).toBe(one.id);
    const was = (await call('GET', `/api/decks/${one.id}`)).cards, body = {name: 'Glass', cards: [...was, ...cards('d')], since: since(was, was, about, true)};
    for (let i = 0; i < 2; i++) expect((await call('PUT', `/api/decks/${one.id}`, body)).more).toBe(false);
    expect((await call('GET', `/api/decks/${one.id}`)).cards.map((c: {name: string}) => c.name)).toEqual(['a', 'b', 'c', 'd']);
    // An id of another deck never moves its card here.
    const other = await call('POST', '/api/decks', {name: 'Other', cards: cards('a')});
    expect(other.id).not.toBe(one.id);
    expect((await call('GET', `/api/decks/${one.id}`)).cards).toHaveLength(4);
  });
  it('a quiz sends back the questions written on the other device', async () => {
    const q = (id: string, text = id): TestQuestion => testQuestion({id, text, answers: [testAnswer({text: 'yes', ok: true}), testAnswer({text: 'no'})]});
    const k = (x: TestQuestion) => x.text, was = [q('a'), q('b')], {id} = await call('POST', '/api/tests', {name: 'Quiz', questions: was});
    const phone = [...was, q('x')], laptop = [q('a', 'a2'), q('b')];
    expect((await call('PUT', `/api/tests/${id}`, {name: 'Quiz 2', questions: phone, since: since(was, phone, k, false)})).questions).toBeUndefined();
    const r = await call('PUT', `/api/tests/${id}`, {name: 'Quiz', questions: laptop, since: since(was, laptop, k, true)});
    expect(r).toMatchObject({name: 'Quiz 2', ready: true}); expect(r.questions.map(k)).toEqual(['a2', 'b', 'x']);
    const last = r.questions as TestQuestion[];
    expect((await call('PUT', `/api/tests/${id}`, {name: 'Quiz 2', questions: last, since: since(laptop, last, k, false)})).questions).toBeUndefined();
  });
});
