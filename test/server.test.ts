import elements from '../data/element-names.json';
import {createServer} from 'node:http';
import type {Server} from 'node:http';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import type {AddressInfo} from 'node:net';
import {SignJWT, exportJWK, generateKeyPair} from 'jose';
import WebSocket from 'ws';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {openDb} from '../server/db.ts';
import {FREE_AVATARS} from '../shared/level.ts';
import avatars from '../shared/avatars.json' with {type: 'json'};
import {makeQuestion} from '../shared/quiz.ts';
import type {Card} from '../shared/quiz.ts';
import {importFirstDay, publishFirstDay, updateFirstDay} from '../server/firstDay.ts';
import {seed} from '../server/seed.ts';
import {buildApp} from '../server/app.ts';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App, db: ReturnType<typeof openDb>;
const start = async (env = {}) => { db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`), ...env}); };
beforeEach(async () => { await start(); });
afterEach(async () => { vi.useRealTimers(); await app.close(); db.close(); });

const signIn = async (name: string) => { const r = await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}}); return `sid=${r.cookies.find((c) => c.name === 'sid')!.value}`; };
const call = async (cookie: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => { const r = await app.inject({method, url, headers: {cookie, 'x-tz': 'UTC'}, payload}); return {...r.json(), code: r.statusCode}; };
const words = (n: number) => Array.from({length: n}, (_, i) => ({name: `w${i}`, description: `d${i}`}));
const answer = (cardId: string, rating: number, id = Math.random().toString(), extra = false) => ({id, cardId, rating, at: Date.now(), extra});

it('draws a starter avatar for new accounts and keeps the saved one on later sign-ins', async () => {
  const avatar = async (name: string) => (await call(await signIn(name), 'GET', '/api/me')).user.avatar;
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  try {
    expect(await avatar('Anna')).toBe(FREE_AVATARS.at(-1));
    random.mockReturnValue(0);
    expect(await avatar('Ben')).toBe(0);
    expect(await avatar('Anna')).toBe(FREE_AVATARS.at(-1));
    await call(await signIn('Anna'), 'PATCH', '/api/me', {avatar: 15});
    random.mockReturnValue(0.5);
    expect(await avatar('Anna')).toBe(15);
    expect(await avatar('Ben')).toBe(0);
  } finally { random.mockRestore(); }
});

it('carries a free guest avatar through the demo form only for a new account', async () => {
  const form = await app.inject('/auth/login?lang=ru&to=/decks&avatar=0');
  expect(form.body).toContain('name="avatar" value="0"');
  const login = async (name: string, avatar: string) => {
    const r = await app.inject({method: 'POST', url: '/auth/demo', headers: {'content-type': 'application/x-www-form-urlencoded'},
      payload: new URLSearchParams({name, avatar}).toString()});
    const sid = r.cookies.find(c => c.name === 'sid')!.value;
    return (await call('sid=' + sid, 'GET', '/api/me')).user.avatar;
  };
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
  try {
    expect(await login('Anna', '0')).toBe(0);
    expect(await login('Anna', '23')).toBe(0);
    expect(await login('Ben', '22')).toBe(22);
    expect(await login('Chris', '34')).toBe(FREE_AVATARS.at(-1));
    expect(await login('Dana', '')).toBe(FREE_AVATARS.at(-1));
  } finally { random.mockRestore(); }
});

it('saves avatar animation per account, independently of sound', async () => {
  const a = await signIn('Anna');
  expect((await call(a, 'GET', '/api/me')).user).toMatchObject({avatarAnimations: true, sound: true});
  expect((await call(a, 'PATCH', '/api/me', {avatarAnimations: false})).user).toMatchObject({avatarAnimations: false, sound: true});
  await call(a, 'PATCH', '/api/me', {sound: false});
  expect((await call(await signIn('Anna'), 'GET', '/api/me')).user).toMatchObject({avatarAnimations: false, sound: false});
  expect((await call(await signIn('Ben'), 'GET', '/api/me')).user.avatarAnimations).toBe(true);
  expect((await call(a, 'PATCH', '/api/me', {avatarAnimations: true})).user).toMatchObject({avatarAnimations: true, sound: false});
});

it('every answer says whose it is, so an open page learns that the sign-in is over', async () => {
  const whose = async (cookie?: string, url = '/api/decks') => Number((await app.inject({method: 'GET', url, headers: cookie ? {cookie} : {}})).headers['x-user']);
  const a = await signIn('Anna'), id = (await call(a, 'GET', '/api/me')).user.id;
  expect([await whose(), await whose('sid=old'), await whose(a), await whose(a, '/api/none')]).toEqual([0, 0, id, id]);
  await app.inject({method: 'POST', url: '/auth/logout', headers: {cookie: a}});
  expect(await whose(a)).toBe(0);
});

describe('study', () => {
  let me: string, deck: string;
  beforeEach(async () => {
    vi.useFakeTimers({toFake: ['Date'], now: Date.parse('2026-12-16T10:00:00Z')});
    me = await signIn('Anna');
    deck = (await call(me, 'POST', '/api/decks', {name: 'Words', cards: words(12)})).id;
    await pace(deck, 5);
  });
  const pace = (id: string, n: number) => call(me, 'PUT', `/api/decks/${id}/pace`, {n});
  const today = async () => (await call(me, 'GET', '/api/study')).groups.flatMap((g: {cards: {id: string}[]}) => g.cards.map((c) => c.id)) as string[];
  it('gives the daily number of new cards and stops', async () => {
    const q = await today();
    expect(q).toHaveLength(5);
    await call(me, 'POST', '/api/study/answers', {answers: q.map((id) => answer(id, 3))});
    expect(await today()).toEqual([]);
    expect((await call(me, 'GET', '/api/study')).next).toEqual({inDays: 1, cards: 5});
    vi.setSystemTime(Date.parse('2026-12-17T10:00:00Z'));
    expect(await today()).toHaveLength(5);
  });
  it('more new cards: exactly as many as asked, only today, with their place in the schedule', async () => {
    const study = () => call(me, 'GET', '/api/study');
    const q = await today();
    await call(me, 'POST', '/api/study/answers', {answers: q.map((id) => answer(id, 3))});
    expect((await study()).fresh).toBe(7);
    await call(me, 'POST', '/api/study/more', {count: 3});
    const more = await today();
    expect(more).toHaveLength(3); expect(q).not.toContain(more[0]);
    await call(me, 'POST', '/api/study/answers', {answers: more.map((id) => answer(id, 3))});
    expect(await today()).toEqual([]);
    await call(me, 'POST', '/api/study/more', {count: 1});
    expect(await today()).toHaveLength(1);
    expect((await call(me, 'GET', '/api/me')).user.xp).toBe(8);
    vi.setSystemTime(Date.parse('2026-12-17T10:00:00Z'));
    expect((await study()).groups[0].cards.filter((c: {kind: string}) => c.kind === 'new')).toHaveLength(4);
    expect((await call(me, 'POST', '/api/study/more', {count: 0})).code).toBe(400);
  });
  it('says where every card stands', async () => {
    const kinds = async () => Object.fromEntries((await call(me, 'GET', '/api/study')).groups.flatMap((g: {cards: {id: string; kind: string}[]}) => g.cards.map((c) => [c.id, c.kind])));
    const [a, b] = await today();
    expect((await kinds())[a]).toBe('new');
    await call(me, 'POST', '/api/study/answers', {answers: [answer(a, 1), answer(b, 3)]});
    expect((await kinds())[a]).toBe('learn'); expect((await kinds())[b]).toBeUndefined();
    vi.setSystemTime(Date.parse('2026-12-20T10:00:00Z'));
    expect((await kinds())[b]).toBe('review');
    await call(me, 'POST', '/api/study/answers', {answers: [answer(b, 1)]});
    expect((await kinds())[b]).toBe('forgot');
  });
  it('says on the page of a deck which cards are new, in work and hard', async () => {
    const [a, b] = await today(), own = (await call(me, 'GET', '/api/decks')).mine[0].id;
    const at = async () => { const d = await call(me, 'GET', `/api/decks/${own}`); return [a, b].map((id) => d.cards.find((c: {id: string}) => c.id === id).stage); };
    expect(await at()).toEqual([undefined, undefined]);
    await call(me, 'POST', '/api/study/answers', {answers: [answer(a, 1), answer(b, 3)]});
    expect(await at()).toEqual(['work', 'work']);
    await call(me, 'POST', '/api/study/answers', {answers: [answer(a, 1), answer(a, 1)]});
    expect(await at()).toEqual(['hard', 'work']);
  });
  it('counts what is left today in all decks, whatever decks are chosen', async () => {
    const other = (await call(me, 'POST', '/api/decks', {name: 'Other', cards: words(2)})).id; await pace(other, 5);
    const q = (await call(me, 'GET', `/api/study?decks=${other}`));
    expect(q.left).toBe(7);
    await call(me, 'POST', '/api/study/answers', {answers: q.groups[0].cards.map((c: {id: string}) => answer(c.id, 3))});
    expect(await call(me, 'GET', `/api/study?decks=${other}`)).toMatchObject({groups: [], left: 5});
    const rest = (await today()) as string[];
    await call(me, 'POST', '/api/study/answers', {answers: rest.map((id, i) => answer(id, i ? 3 : 1))});
    expect((await call(me, 'GET', '/api/study')).left).toBe(1);
  });
  it('reviews have no limit', async () => {
    const big = (await call(me, 'POST', '/api/decks', {name: 'Big', cards: words(80)})).id, u = (db.prepare('SELECT id FROM users').get() as {id: number}).id;
    const state = (db.prepare('SELECT 1').get(), (await import('../server/srs.ts')).grade(null, 3, 20000).state);
    db.prepare('INSERT INTO progress SELECT ?, id, ?, 20003, 3, NULL, 20000, 20000 FROM cards WHERE deck_id = ?').run(u, state, big); await pace(big, 1);
    expect((await call(me, 'GET', `/api/study?decks=${big}`)).groups[0].cards).toHaveLength(80);
    // A deck that is gone is said to be gone, not «nothing to study»; next to one that is there it is just left out.
    expect((await app.inject({url: '/api/study?decks=gone', headers: {cookie: me}})).statusCode).toBe(404);
    expect((await call(me, 'GET', `/api/study?decks=gone,${big}`)).groups[0].cards).toHaveLength(80);
  });
  it('a phone with a wrong clock studies like any other', async () => {
    const [id] = await today(), day = 86_400_000;
    for (const wrong of [-400 * day, 3 * day]) {
      const now = Date.now() + wrong;
      await call(me, 'POST', '/api/study/answers', {now, answers: [{...answer(id, 3, `clock${wrong}`), at: now - 5000}]});
      expect(await today()).not.toContain(id);
      expect((db.prepare('SELECT MAX(at) at FROM reviews').get() as {at: number}).at).toBeGreaterThan(Date.now() - 60_000);
    }
  });
  it('a repeated send changes nothing', async () => {
    const [id] = await today();
    const a = answer(id, 3, 'same');
    for (let i = 0; i < 3; i++) await call(me, 'POST', '/api/study/answers', {answers: [a]});
    expect(db.prepare('SELECT COUNT(*) c FROM reviews').get()).toEqual({c: 1});
  });
  it('a card with Again stays today until another button', async () => {
    const [id] = await today();
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 1)]});
    expect(await today()).toContain(id);
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 3)]});
    expect(await today()).not.toContain(id);
  });
  it('only the first answer of the day moves the schedule; Study anyway never does', async () => {
    const [id] = await today();
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 3)]});
    const was = db.prepare('SELECT state, due_day FROM progress WHERE card_id = ?').get(id);
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 4), answer(id, 4, 'x', true)]});
    expect(db.prepare('SELECT state, due_day FROM progress WHERE card_id = ?').get(id)).toEqual(was);
  });
  it('a mistake in Play brings the card back tomorrow', async () => {
    const [id] = await today();
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 4)]});
    await call(me, 'POST', '/api/play/mistakes', {cards: [id]});
    vi.setSystemTime(Date.parse('2026-12-17T10:00:00Z'));
    expect(await today()).toContain(id);
  });
  it('a new number works at once; a deck out of Study keeps its progress', async () => {
    const [id] = await today();
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 3)]});
    await pace(deck, 2); expect(await today()).toHaveLength(1);
    await pace(deck, 0); expect(await today()).toEqual([]);
    expect(await call(me, 'GET', '/api/study')).toMatchObject({hasDecks: true, inStudy: false, next: null, left: 0});
    await pace(deck, 8); expect(await today()).toHaveLength(7);
    expect((await call(me, 'GET', `/api/decks/${deck}`)).stats.learning).toBe(1);
    expect((await pace(deck, 1000)).code).toBe(400);
    const b = await signIn('Boris'); expect((await call(b, 'PUT', `/api/decks/${deck}/pace`, {n: 5})).code).toBe(404);
  });
  it('every deck has its own number; a new deck is not in Study until it gets one', async () => {
    const other = (await call(me, 'POST', '/api/decks', {name: 'Other', cards: words(30)})).id;
    expect(await today()).toHaveLength(5);
    expect((await call(me, 'GET', `/api/decks/${other}`)).pace).toEqual({n: 0, folder: null, perDay: 5});
    await pace(other, 20); expect(await today()).toHaveLength(25);
    expect((await call(me, 'GET', '/api/decks')).perDay).toBe(25);
    expect((await call(me, 'GET', '/api/study')).next).toEqual({inDays: 1, cards: 25});
  });
  it('one number for an own folder replaces those of its decks, which come back with "As set in decks"', async () => {
    const other = (await call(me, 'POST', '/api/decks', {name: 'Other', cards: words(30)})).id; await pace(other, 10);
    const {id} = await call(me, 'POST', '/api/folders', {name: 'F'});
    await call(me, 'PUT', `/api/folders/${id}/decks`, {decks: [deck, other]});
    const f = () => call(me, 'GET', `/api/folders/${id}`);
    expect((await f()).pace).toEqual({n: 0, sum: 15, perDay: 15});
    await call(me, 'PUT', `/api/folders/${id}/pace`, {n: 6});
    expect((await f()).pace).toEqual({n: 6, sum: 15, perDay: 6});
    expect((await f()).decks[0].stats).toMatchObject({pace: 5, ruled: true});
    const q = await today(); expect(q).toHaveLength(6);
    // The number is common: what one deck takes, the other cannot.
    await call(me, 'POST', '/api/study/answers', {answers: q.slice(0, 4).map((x) => answer(x, 3))});
    expect((await call(me, 'GET', `/api/study?decks=${other}`)).groups[0].cards).toHaveLength(2);
    expect((await call(me, 'GET', `/api/decks/${deck}`)).pace.folder).toEqual({id, name: 'F', n: 6});
    await call(me, 'PUT', `/api/folders/${id}/pace`, {n: 0});
    expect((await f()).pace).toEqual({n: 0, sum: 15, perDay: 15}); expect(await today()).toHaveLength(11);
    await call(me, 'PUT', `/api/folders/${id}/pace`, {n: 6});
    await call(me, 'DELETE', `/api/folders/${id}`);
    expect((await call(me, 'GET', '/api/decks')).perDay).toBe(15);
  });
  it('a saved folder: one number or numbers of its decks, and nothing is left after it is removed', async () => {
    const b = await signIn('Boris'), ids: string[] = [];
    for (const n of ['A', 'B', 'C']) ids.push((await call(b, 'POST', '/api/decks', {name: n, cards: words(20)})).id);
    const {id} = await call(b, 'POST', '/api/folders', {name: 'Set'});
    await call(b, 'PUT', `/api/folders/${id}/decks`, {decks: ids});
    const set = (body: object) => call(me, 'PUT', `/api/folders/${id}/pace`, body), per = async () => (await call(me, 'GET', '/api/decks')).perDay;
    expect((await set({n: 5})).code).toBe(404);
    await call(me, 'PUT', `/api/folders/${id}/saved`);
    expect(await call(me, 'GET', `/api/folders/${id}`)).toMatchObject({pace: {n: 0, sum: 0, perDay: 5}, sample: {images: []}});
    await set({n: 10}); expect(await per()).toBe(15); expect(await today()).toHaveLength(15);
    await set({decks: [{id: ids[0], n: 3}, {id: ids[1], n: 0}, {id: ids[2], n: 4}, {id: deck, n: 50}]});
    expect((await call(me, 'GET', `/api/folders/${id}`)).pace).toEqual({n: 0, sum: 7, perDay: 12});
    await set({n: 10}); await set({n: 0}); expect(await per()).toBe(5);
    await set({decks: ids.map((x) => ({id: x, n: 2}))}); expect(await per()).toBe(11);
    await call(me, 'DELETE', `/api/folders/${id}/saved`); await call(me, 'PUT', `/api/folders/${id}/saved`);
    expect((await call(me, 'GET', `/api/folders/${id}`)).pace.sum).toBe(0); expect(await per()).toBe(5);
  });
  it('an edit keeps the schedule of the cards that stay', async () => {
    const [id] = await today();
    await call(me, 'POST', '/api/study/answers', {answers: [answer(id, 3)]});
    const d = await call(me, 'GET', `/api/decks/${deck}`);
    await call(me, 'PUT', `/api/decks/${deck}`, {name: 'Words', cards: [...d.cards.slice(0, 3).map((c: {name: string}) => ({...c, name: `${c.name}!`})), {name: 'new', description: 'x'}]});
    const after = await call(me, 'GET', `/api/decks/${deck}`);
    expect(after.stats).toMatchObject({total: 4, learning: 1});
  });
});
describe('localized responses', () => {
  const russian = async (url: string, cookie = '') =>
    (await app.inject({url, headers: {cookie, 'x-lang': 'ru'}})).json();

  it('refreshes the built-in author in both languages on restart', async () => {
    db.prepare("UPDATE decks SET author = 'Old name' WHERE id = 'flasks'").run();
    db.prepare("UPDATE folders SET author = 'Old name' WHERE id = 'lab-glassware'").run();
    seed(db);
    for (const url of ['/api/decks/flasks', '/api/folders/lab-glassware']) {
      expect((await russian(url)).author).toBe('OdanQuiz');
      expect((await call('', 'GET', url)).author).toBe('OdanQuiz');
    }
  });

  it('retires both decks and offers the localized elements quiz', async () => {
    for (const id of ['safety-ru', 'element-names']) {
      db.prepare("INSERT INTO decks (id,name,created_at,updated_at) VALUES (?, ?,0,0)").run(id,id);
      seed(db);
      expect((await call('', 'GET', '/api/decks/' + id)).code).toBe(404);
    }
    for (const lang of ['ru', 'en'] as const) {
      const headers = {'x-lang': lang};
      const quiz = (await app.inject({url: '/api/tests/element-names', headers})).json();
      expect(quiz.questions.map((q: {text:string}) => q.text)).toEqual(elements.map(e => e[lang].name));
      expect(quiz.questions[0]).not.toHaveProperty('answers');
      const play = await app.inject({method: 'POST', url: '/api/tests/element-names/play', headers, payload: {}});
      expect(play.json().questions).toHaveLength(74);
    }
  });
  it('asks about the hazard in both directions and serves all nine local pictograms', async () => {
    const url = '/api/decks/ghs';
    const ru: Card[] = (await russian(url)).cards;
    const en: Card[] = (await call('', 'GET', url)).cards;
    expect(ru).toHaveLength(9);
    expect(ru[2]).toMatchObject({name: 'Пламя над окружностью', lesson: {hazard: 'Окисляющие свойства'}});
    for (const [i, c] of ru.entries()) {
      expect(c.images).toEqual(['/img/ghs0' + (i + 1) + '.webp']);
      expect(c.images).toEqual(en[i].images);
      const image = await app.inject(c.images[0]);
      expect(image.headers['content-type']).toBe('image/webp');
      expect(image.rawPayload.toString('ascii', 8, 12)).toBe('WEBP');
    }
    for (const deck of [ru, en]) {
      expect(new Set(deck.map((c) => c.lesson?.hazard)).size).toBe(9);
      for (const c of deck) {
        expect(c.lesson?.ref).toContain(c.id.toUpperCase());
        const name = makeQuestion(c, deck, 'name'), find = makeQuestion(c, deck, 'find');
        expect(name.prompt.image).toBe(c.images[0]);
        expect(name.options[name.correct].text).toBe(c.lesson!.hazard);
        expect(find.prompt.text).toBe(c.lesson!.hazard);
        expect(find.options[find.correct].image).toBe(c.images[0]);
      }
    }
  });

  it('switches languages without changing saved decks, progress or the study queue', async () => {
    const cookie = await signIn('Анна');
    const folder = await russian('/api/folders/lab-glassware', cookie);
    expect(folder.name).toBe('Лабораторная посуда и оборудование');
    expect(folder.decks).toHaveLength(13);
    expect(folder.decks[0].name).toBe('Колбы и сосуды');
    const url = '/api/decks/flasks';
    db.prepare("INSERT INTO saved SELECT id, 'flasks', ? FROM users WHERE name = ?").run(Date.now(), 'Анна');
    const d = await russian(url, cookie);
    expect(d.cards[0].name).toBe('Круглодонная колба');
    expect((await russian('/api/decks', cookie)).mine[0].name).toBe(d.name);
    expect((await call(cookie, 'PUT', url + '/pace', {n: 10})).code).toBe(200);
    const group = (await russian('/api/study', cookie)).groups[0];
    expect(group.name).toBe(d.name);
    expect(group.cards[0].name).toBe(d.cards[0].name);
    await call(cookie, 'POST', '/api/study/answers', {answers: [answer(group.cards[0].id, 3)]});
    const en = await call(cookie, 'GET', url);
    expect(en.cards[0].name).toBe('Round-bottom flask');
    expect(en.stats).toMatchObject({learning: 1});
    expect((await russian(url, cookie)).stats).toEqual(en.stats);
    expect((await call(cookie, 'GET', '/api/study')).groups[0].cards[0].id).toBe(group.cards[1].id);

    const xp = (await call(cookie, 'GET', '/api/me')).user.xp;
    const {id} = (await app.inject({method: 'PUT', url: url + '/saved', headers: {cookie, 'x-lang': 'ru'}})).json();
    const copy = await russian(`/api/decks/${id}`, cookie);
    expect(copy).toMatchObject({name: d.name, own: true, stats: en.stats, pace: {n: 10}});
    expect((await call(cookie, 'GET', '/api/me')).user.xp).toBe(xp);
    const library = await russian('/api/decks', cookie);
    expect(library.mine.map((deck: {id: string}) => deck.id)).toEqual([id]);
    expect(library.explore.map((deck: {id: string}) => deck.id)).toContain('flasks');
    expect((await russian('/api/study', cookie)).groups[0]).toMatchObject({deckId: id, cards: expect.arrayContaining([expect.objectContaining({id: copy.cards[1].id})])});
  });

  it('saves an editable catalog copy in the chosen language and keeps the original in Explore', async () => {
    const cookie = await signIn('Анна'), other = await signIn('Борис');
    const url = '/api/decks/ghs', original = await russian(url, cookie);
    const save = () => app.inject({method: 'PUT', url: url + '/saved', headers: {cookie, 'x-lang': 'ru'}});
    const [saved, retried] = await Promise.all([save(), save()]);
    const {id} = saved.json();
    expect(id).not.toBe('ghs');
    expect(retried.json().id).toBe(id);
    const path = `/api/decks/${id}`;
    const copy = await call(cookie, 'GET', path);
    expect(copy).toMatchObject({name: original.name, icon: original.icon, own: true, public: false});
    expect(copy.cards.map(({id: _id, ...c}: Card) => c)).toEqual(original.cards.map(({id: _id, ...c}: Card) => c));
    expect(copy.cards[0].id).not.toEqual(original.cards[0].id);
    const library = await call(cookie, 'GET', '/api/decks');
    expect(library.mine).toMatchObject([{id, own: true}]);
    expect(library.explore).toEqual(expect.arrayContaining([expect.objectContaining({id: 'ghs'})]));
    expect((await russian(url, cookie)).libraryId).toBe(id);
    expect((await russian(url, other)).libraryId).toBeNull();
    const body = {name: 'Мои знаки', cards: [{...copy.cards[0], description: 'Моё пояснение'}, ...copy.cards.slice(1)]};
    expect((await call(other, 'PUT', path, body)).code).toBe(403);
    expect((await call(cookie, 'PUT', path, body)).code).toBe(200);
    expect((await call(cookie, 'GET', path)).cards[0]).toMatchObject({id: copy.cards[0].id, description: 'Моё пояснение'});
    expect((await russian(url, cookie)).cards).toEqual(original.cards);
    expect((await call(cookie, 'DELETE', path)).code).toBe(200);
    expect((await russian(url, cookie)).libraryId).toBeNull();
    expect((await save()).json().id).not.toBe(id);
  });

  it('edits a deck inside an already saved catalog folder and keeps its study progress there', async () => {
    const cookie = await signIn('Анна'), other = await signIn('Борис');
    const folder = '/api/folders/lab-glassware', deck = '/api/decks/flasks';
    await call(cookie, 'PUT', folder + '/saved');
    await call(cookie, 'PUT', folder + '/pace', {n: 10});
    expect(await call(cookie, 'PUT', folder, {name: 'Моя посуда', icon: 29})).toMatchObject({code: 200});
    expect(await russian(folder, cookie)).toMatchObject({name: 'Моя посуда', icon: 29, changes: null});
    expect(await russian(folder, other)).toMatchObject({name: 'Лабораторная посуда и оборудование'});

    const before = await russian(deck, cookie);
    expect(before).toMatchObject({edit: true, own: false, inFolder: true, pace: {folder: {id: 'lab-glassware', name: 'Моя посуда', n: 10}}});
    const body = {name: 'Мои колбы', icon: before.icon, cards: [{...before.cards[0], description: 'Моя заметка'}, ...before.cards.slice(1)]};
    expect((await call(other, 'PUT', deck, body)).code).toBe(403);
    await call(cookie, 'POST', '/api/study/answers', {answers: [answer(before.cards[0].id, 3)]});
    const xp = (await call(cookie, 'GET', '/api/me')).user.xp;
    const result = await app.inject({method: 'PUT', url: deck, headers: {cookie, 'x-lang': 'ru'}, payload: body});
    expect(result.statusCode).toBe(200);
    const {id} = result.json();
    const updated = await russian(folder, cookie);
    expect(updated).toMatchObject({changes: null, decks: [{id, name: 'Мои колбы', stats: {learning: 1}}, ...updated.decks.slice(1)]});
    expect(updated.decks.map((d: {id: string}) => d.id)).not.toContain('flasks');
    expect(await russian(`/api/decks/${id}`, cookie)).toMatchObject({own: true, cards: [{description: 'Моя заметка'}, ...before.cards.slice(1).map(({name}: Card) => ({name}))]});
    expect((await russian(deck, other)).cards[0].description).toBe(before.cards[0].description);
    expect((await call(cookie, 'GET', '/api/me')).user.xp).toBe(xp);
    const study = await call(cookie, 'GET', '/api/study?folder=lab-glassware');
    expect(study.folder).toBe('Моя посуда');
    expect(study.decks).toContain(id);
    expect(study.decks).not.toContain('flasks');
  });

  it('does not translate names or editable copies in a user deck', async () => {
    const cookie = await signIn('Ольга');
    const library = (await russian('/api/library', cookie)).cards;
    const c = library.find((x: {id: string}) => x.id === 'lab-nmr-tube');
    expect(c).toMatchObject({name: 'Ампула для ЯМР', otherName: 'NMR tube'});
    const {id} = await call(cookie, 'POST', '/api/decks', {name: 'Lab glassware', cards: [c]});
    const url = '/api/decks/' + id;
    const mine = await russian(url, cookie);
    expect(mine.name).toBe('Lab glassware');
    expect(mine.cards[0].id).not.toBe(c.id);
    expect((await call(cookie, 'GET', url)).cards[0].name).toBe(c.name);
  });

  it('uses the selected language on the demo form', async () => {
    const res = await app.inject('/auth/login?lang=ru&to=/decks');
    expect(res.body).toContain('<html lang="ru">');
    expect(res.body).toContain('Продолжить');
    expect((await app.inject('/auth/login?lang=en')).body).toContain('Continue');
  });
});

describe('decks', () => {
  it('opens by link without signing in, changes only for the owner', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Mine', cards: words(2)});
    expect((await call('', 'GET', `/api/decks/${id}`)).name).toBe('Mine');
    expect((await call('', 'GET', '/api/decks')).explore.map((d: {id: string}) => d.id)).not.toContain(id);
    expect((await call(b, 'PUT', `/api/decks/${id}`, {name: 'x', cards: words(1)})).code).toBe(403);
    expect((await call(b, 'DELETE', `/api/decks/${id}`)).code).toBe(403);
    expect((await call('', 'POST', '/api/decks', {name: 'x', cards: words(1)})).code).toBe(401);
  });
  it('a deleted deck stays with those who saved it', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris');
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Mine', cards: words(2)});
    await call(b, 'PUT', `/api/decks/${id}/saved`); await call(a, 'DELETE', `/api/decks/${id}`);
    expect((await call(b, 'GET', `/api/decks/${id}`)).code).toBe(200);
    expect((await call('', 'GET', `/api/decks/${id}`)).code).toBe(404);
    expect((await call(a, 'GET', '/api/decks')).mine).toEqual([]);
  });
  it('Undo brings a deleted deck back whole: cards, progress, folder, class and those who saved it', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), tables = ['decks', 'cards', 'progress', 'saved', 'folder_decks', 'deck_pace', 'group_shares', 'card_history'];
    // `opened` changes with every look, so it is not compared.
    const all = () => tables.map((t) => [t, db.prepare(`SELECT * FROM ${t} ORDER BY 1, 2`).all()]);
    for (const savedByOther of [false, true]) {
      const {id} = await call(a, 'POST', '/api/decks', {name: 'Mine', cards: words(3)}), g = (await call(a, 'POST', '/api/groups', {name: '9A', kind: 'class'})).id;
      await call(a, 'POST', '/api/folders', {name: 'Set', deck: id}); await call(a, 'POST', `/api/groups/${g}/add`, {kind: 'deck', item: id, give: false}); await call(a, 'PUT', `/api/decks/${id}/pace`, {n: 5});
      const cards = (await call(a, 'GET', `/api/decks/${id}`)).cards.map((c: {id: string}) => c.id); await call(a, 'POST', '/api/study/answers', {answers: [answer(cards[0], 3), answer(cards[1], 1)]});
      if (savedByOther) await call(b, 'PUT', `/api/decks/${id}/saved`);
      const before = all(); expect(db.prepare('SELECT COUNT(*) n FROM progress WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?)').get(id)).toEqual({n: 2});
      expect((await call(a, 'DELETE', `/api/decks/${id}`)).code).toBe(200); expect((await call(a, 'GET', '/api/decks')).mine.map((d: {id: string}) => d.id)).not.toContain(id); expect(all()).not.toEqual(before);
      expect((await call(b, 'POST', `/api/decks/${id}/restore`, {})).code).toBe(404);
      expect((await call(a, 'POST', `/api/decks/${id}/restore`, {})).code).toBe(200); expect(all()).toEqual(before);
      expect((await call(a, 'POST', `/api/decks/${id}/restore`, {})).code).toBe(404);
      // The folder went in the meantime: the deck comes back without it.
      if (!savedByOther) { await call(a, 'DELETE', `/api/decks/${id}`); db.prepare('DELETE FROM folders').run(); expect((await call(a, 'POST', `/api/decks/${id}/restore`, {})).code).toBe(200); expect((await call(a, 'GET', `/api/decks/${id}`)).cards.length).toBe(3); }
      // A day later there is nothing to put back.
      await call(a, 'DELETE', `/api/decks/${id}`); db.prepare('UPDATE undo SET at = at - 90000000').run(); expect((await call(a, 'POST', `/api/decks/${id}/restore`, {})).code).toBe(404);
    }
  });
  it('Undo brings a deleted folder back with its decks and its number', async () => {
    const a = await signIn('Anna'), b = await signIn('Boris'), one = (await call(a, 'POST', '/api/decks', {name: 'A', cards: words(2)})).id, two = (await call(a, 'POST', '/api/decks', {name: 'B', cards: words(2)})).id;
    const f = (await call(a, 'POST', '/api/folders', {name: 'Set', deck: one})).id; await call(a, 'PUT', `/api/folders/${f}/decks`, {decks: [one, two]}); await call(a, 'PUT', `/api/folders/${f}/pace`, {n: 7});
    for (const saved of [false, true]) {
      if (saved) { await call(a, 'PUT', `/api/folders/${f}/public`, {public: true}); await call(b, 'PUT', `/api/folders/${f}/saved`, {}); }
      const look = async () => { const x = await call(a, 'GET', `/api/folders/${f}`); return [x.code, x.name, x.public, x.pace, x.decks?.map((d: {id: string}) => d.id)]; }, before = await look(); expect(before[4]).toEqual([one, two]);
      expect((await call(a, 'DELETE', `/api/folders/${f}`)).code).toBe(200); expect((await call(a, 'GET', '/api/decks')).folders.filter((x: {own?: boolean}) => x.own)).toEqual([]);
      expect((await call(b, 'POST', `/api/folders/${f}/restore`, {})).code).toBe(404); expect((await call(a, 'POST', `/api/folders/${f}/restore`, {})).code).toBe(200); expect(await look()).toEqual(before);
    }
  });
  it('cards of another deck cannot be taken over', async () => {
    const a = await signIn('Anna');
    await call(a, 'POST', '/api/decks', {name: 'x', cards: [{id: 'verb-go', name: 'hacked', description: 'x'}]});
    expect(db.prepare("SELECT name FROM cards WHERE id = 'verb-go'").get()).toEqual({name: 'go'});
  });
  it('refuses a card without an answer, foreign pictures and other file types', async () => {
    const a = await signIn('Anna');
    expect((await call(a, 'POST', '/api/decks', {name: 'x', cards: [{name: 'x'}]})).code).toBe(400);
    expect((await call(a, 'POST', '/api/decks', {name: 'x', cards: [{name: 'x', images: ['https://evil.com/a.png']}]})).code).toBe(400);
    const up = (payload: Buffer) => app.inject({method: 'POST', url: '/api/uploads', headers: {cookie: a, 'content-type': 'image/png'}, payload});
    expect((await up(Buffer.from('<svg onload=alert(1)>______'))).statusCode).toBe(415);
    const ok = await up(Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(20)]));
    expect(ok.statusCode).toBe(201);
    expect((await call(a, 'POST', '/api/decks', {name: 'x', cards: [{name: 'x', images: [ok.json().image]}]})).code).toBe(201);
  });
  it('shares a drawing as a PNG and keeps its editable document with the author', async () => {
    const author = await signIn('Ada'), player = await signIn('Ben');
    const ket = JSON.stringify({root: {nodes: [{type: 'text', content: 'example'}]}});
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const save = (source: string, data = png) => call(author, 'POST', '/api/drawings', {ket: source, png: data});
    expect((await save('{"root":{"nodes":[]}}')).code).toBe(400);
    expect((await save(ket, 'bad')).code).toBe(400);
    const {image, code} = await save(ket);
    expect(code).toBe(201);
    const source = image.replace('/uploads/', '/api/drawings/');
    expect((await call(author, 'GET', source)).ket).toBe(ket);
    expect((await call(player, 'GET', source)).ket).toBeNull();
    expect((await app.inject({url: source})).statusCode).toBe(401);
    const rendered = await app.inject({url: image});
    expect(rendered.headers['content-type']).toBe('image/png');
    expect(rendered.rawPayload.toString('base64')).toBe(png);
  });
  it('requests from another site are refused', async () => {
    const cookie = await signIn('Anna');
    expect((await app.inject({method: 'POST', url: '/api/decks', headers: {cookie, origin: 'https://evil.com', host: 'localhost'}, payload: {name: 'x', cards: words(1)}})).statusCode).toBe(403);
  });
});

describe('multiplayer', () => {
  let port: number;
  const open: WebSocket[] = [];
  beforeEach(async () => { await app.listen({port: 0, host: '127.0.0.1'}); port = (app.server.address() as AddressInfo).port; });
  afterEach(() => { open.splice(0).forEach((w) => w.terminate()); });
  const line = async (hello: object, cookie = '') => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {headers: {cookie}}); open.push(ws);
    const got: any[] = []; ws.on('message', (m) => got.push(JSON.parse(String(m))));
    await new Promise((r) => ws.on('open', r)); ws.send(JSON.stringify(hello));
    return {ws, got, say: (m: object) => ws.send(JSON.stringify(m)), until: (f: (m: any) => boolean) => vi.waitFor(() => { const m = got.findLast(f); if (!m) throw new Error(`no message: ${JSON.stringify(got.at(-1))?.slice(0, 300)}`); return m; }, {timeout: 4500, interval: 15})};
  };
  const game = async (cookie = '', o = {}) => call(cookie, 'POST', '/api/live', {decks: ['world-capitals'], mode: 'name', count: 2, seconds: 20, ...o});
  it('accepts only free guest avatars, keeps them on reconnect and respects account avatars', async () => {
    const {pin, key} = await game();
    const board = await line({t: 'host', pin, key});
    const guest = await line({t: 'join', pin, name: 'Guest', avatar: 23});
    const {token} = await guest.until((m) => m.t === 'joined');
    expect((await guest.until((m) => m.me)).me.avatar).toBe(23);
    expect((await board.until((m) => m.count === 1)).players[0].avatar).toBe(23);
    expect(board.got.filter((m) => m.t === 'player-joined')).toHaveLength(1);
    const back = await line({t: 'join', pin, token, avatar: 24});
    expect((await back.until((m) => m.me)).me.avatar).toBe(23);
    const other = await line({t: 'join', pin, name: 'Other', avatar: 34});
    expect(FREE_AVATARS).toContain((await other.until((m) => m.me)).me.avatar);
    await board.until((m) => m.count === 2);
    expect(board.got.filter((m) => m.t === 'player-joined')).toHaveLength(2);
    await back.until((m) => m.count === 2);
    expect(back.got.some((m) => m.t === 'player-joined')).toBe(false);
    expect(other.got.some((m) => m.t === 'player-joined')).toBe(false);
    const cookie = await signIn('Anna');
    await call(cookie, 'PATCH', '/api/me', {avatar: 15});
    const player = await line({t: 'join', pin, name: 'Anna', avatar: 21}, cookie);
    expect((await player.until((m) => m.me)).me.avatar).toBe(15);
  });
  it('reserves the profile avatar across reconnects and frees it on leaving the lobby', async () => {
    const {pin, key} = await game();
    const board = await line({t: 'host', pin, key});
    const anna = await signIn('Anna'), ben = await signIn('Ben');
    for (const cookie of [anna, ben]) await call(cookie, 'PATCH', '/api/me', {avatar: 21});
    const a = await line({t: 'join', pin, name: 'Anna'}, anna);
    expect((await a.until((m) => m.me)).me.avatar).toBe(21);
    board.got.length = 0;
    a.ws.terminate();
    await board.until((m) => m.count === 0);
    const b = await line({t: 'join', pin, name: 'Ben'}, ben);
    expect((await b.until((m) => m.me)).me.avatar).not.toBe(21);
    expect((await call(ben, 'GET', '/api/me')).user.avatar).toBe(21);
    const back = await line({t: 'join', pin}, anna);
    expect((await back.until((m) => m.me)).me.avatar).toBe(21);
    b.got.length = 0;
    back.say({t: 'leave'});
    await b.until((m) => m.count === 1 && m.others.length === 0);
    const c = await signIn('Cara');
    await call(c, 'PATCH', '/api/me', {avatar: 21});
    const next = await line({t: 'join', pin, name: 'Cara'}, c);
    expect((await next.until((m) => m.me)).me.avatar).toBe(21);
  });
  it('resolves matching saved guest avatars in this room only', async () => {
    const {pin} = await game();
    const join = async (room: string, name: string) => {
      const connection = await line({t: 'join', pin: room, name, avatar: 23});
      return (await connection.until((m) => m.me)).me.avatar;
    };
    expect(await join(pin, 'Anna')).toBe(23);
    const other = await join(pin, 'Ben');
    expect(other).not.toBe(23);
    expect(FREE_AVATARS).toContain(other);
    expect(await join((await game()).pin, 'Ben')).toBe(23);
  });
  it('uses the entire avatar catalogue before repeating, with stable numbers on all screens', async () => {
    const {pin, key} = await game(), n = avatars.length;
    const board = await line({t: 'host', pin, key});
    const guest = (i: number) => line({t: 'join', pin, name: `Guest ${i}`});
    const guests = await Promise.all(Array.from({length: 3 * n}, (_, i) => guest(i)));
    const {players} = await board.until((m) => m.count === 3 * n);
    const ids = new Set(avatars.map((a) => a.id));
    for (let i = 0; i < 3; i++) {
      const group = players.slice(i * n, (i + 1) * n);
      expect(new Set(group.map((p: {avatar: number}) => p.avatar))).toEqual(ids);
      for (const p of group) expect(p.avatarNumber).toBe(i ? i + 1 : undefined);
    }
    const {avatar, id, avatarNumber, name} = players.at(-1);
    const extra = guests[Number(name.split(' ')[1])];
    const {token} = await extra.until((m) => m.t === 'joined');
    extra.ws.terminate();
    const back = await line({t: 'join', pin, token});
    expect((await back.until((m) => m.me)).me).toMatchObject({id, avatar, avatarNumber});
    const second = players.find((p: {avatar: number; avatarNumber?: number}) => p.avatar === avatar && p.avatarNumber === 2);
    guests[Number(second.name.split(' ')[1])].say({t: 'leave'});
    await back.until((m) => m.count === 3 * n - 1);
    const replacement = await guest(3 * n);
    expect((await replacement.until((m) => m.me)).me).toMatchObject({avatar, avatarNumber: 2});
    board.say({t: 'start'});
    await board.until((m) => m.phase === 'countdown');
    board.say({t: 'leave'});
    expect((await back.until((m) => m.phase === 'final')).table).toContainEqual(expect.objectContaining({id, avatar, avatarNumber}));
  });
  it('sends confirmed scores and places after a round and retains them in the next question', async () => {
    const {pin, key} = await game();
    const board = await line({t: 'host', pin, key});
    const a = await line({t: 'join', pin, name: 'Anna'});
    const b = await line({t: 'join', pin, name: 'Ben'});
    const c = await line({t: 'join', pin, name: 'Cara'});
    const d = await line({t: 'join', pin, name: 'Dan'});
    await board.until((m) => m.count === 4);
    board.say({t: 'start'});
    const first = await a.until((m) => m.phase === 'question' && m.i === 0);
    expect(first.me).toMatchObject({score: 0, place: 0});
    expect(first.table).toEqual([]);
    [a, b, c, d].forEach((player, choice) => player.say({t: 'answer', i: 0, choice}));
    const review = await a.until((m) => m.phase === 'result' && m.i === 0);
    const hostReview = await board.until((m) => m.phase === 'result' && m.i === 0);
    expect(review.table.map((row: {place: number}) => row.place)).toEqual([1, 2, 2, 2]);
    expect(review.table[0].score).toBeGreaterThan(0);
    expect(review.table).toEqual(hostReview.standings.map(({gained, ...row}: {gained: number}) => row));
    expect(review.table.find((row: {id: number}) => row.id === review.me.id)).toMatchObject({score: review.me.score, place: review.me.place});
    board.say({t: 'next', i: 0});
    const countdown = await a.until((m) => m.phase === 'countdown' && m.i === 1);
    expect(countdown.table).toEqual(review.table);
    const {token} = await a.until((m) => m.t === 'joined');
    a.ws.terminate();
    const back = await line({t: 'join', pin, token});
    const next = await back.until((m) => m.phase === 'question' && m.i === 1);
    expect(next.table).toEqual(review.table);
    expect(next.me).toMatchObject({score: review.me.score, place: review.me.place});
    expect(next).not.toHaveProperty('correct');
  }, 12_000);
  it('a finished game is written down for those who are signed in, a stopped one is not', async () => {
    const h = await signIn('Host'), u = await signIn('Anna');
    const run = async (stop: boolean) => {
      const {pin, key} = await game(h, {count: 1});
      const board = await line({t: 'host', pin, key}, h), a = await line({t: 'join', pin, name: 'Anna'}, u), b = await line({t: 'join', pin, name: 'Guest 1'}), c = await line({t: 'join', pin, name: 'Guest 2'});
      await board.until((m) => m.count === 3); board.say({t: 'start'});
      await a.until((m) => m.phase === 'question');
      if (stop) board.say({t: 'leave'});
      else {
        a.say({t: 'answer', i: 0, choice: 0});
        b.say({t: 'answer', i: 0, choice: 1});
        c.say({t: 'leave'});
      }
      const round = await a.until((m) => m.phase === 'result' || m.phase === 'final');
      if (!stop) {
        expect(db.prepare('SELECT COUNT(*) n FROM games').get()).toEqual({n: 0});
        board.say({t: 'next', i: 0});
        await a.until((m) => m.phase === 'final');
        const {items} = await call(u, 'GET', '/api/profile/games');
        expect(items).toMatchObject([{total: 1, right: Number(round.correct === 0)}]);
        const path = '/api/profile/games/' + items[0].id;
        expect((await call(h, 'GET', path)).code).toBe(404);
        expect((await call('', 'GET', path)).code).toBe(401);
        const saved = await call(u, 'GET', path);
        expect(saved.choices).toEqual([0]);
        expect(saved).not.toHaveProperty('roster');
        const hosted = await call(h, 'GET', '/api/profile/games?host=1');
        expect(hosted.items).toMatchObject([{total: 1, players: 3, right: Number(round.correct < 2)}]);
        const hostPath = '/api/profile/games/' + hosted.items[0].id;
        expect((await call(h, 'GET', hostPath)).code).toBe(404);
        expect((await call(u, 'GET', hostPath + '?host=1')).code).toBe(404);
        expect((await call('', 'GET', hostPath + '?host=1')).code).toBe(401);
        const report = await call(h, 'GET', hostPath + '?host=1');
        expect(report.questions).toEqual(saved.questions);
        expect(report).not.toHaveProperty('choices');
        expect(report.roster).toEqual(expect.arrayContaining([
          expect.objectContaining({name: 'Anna', choices: [0]}),
          expect.objectContaining({name: 'Guest 1', choices: [1]}),
          expect.objectContaining({name: 'Guest 2', choices: [null]}),
        ]));
        for (const p of report.roster) {
          expect(p).not.toHaveProperty('userId');
          expect(p).not.toHaveProperty('token');
        }
        expect(saved.questions).toMatchObject([{...round.q, correct: round.correct}]);
        expect(saved.questions[0].options[round.correct].card).toMatchObject(round.review);
      }
    };
    await run(true);
    expect(db.prepare('SELECT COUNT(*) n FROM games').get()).toEqual({n: 0});
    await run(false);
    await vi.waitFor(() => expect(db.prepare('SELECT user_id, hosted, players FROM games ORDER BY hosted').all()).toEqual([{user_id: 2, hosted: 0, players: 3}, {user_id: 1, hosted: 1, players: 3}]), {timeout: 7000});
  }, 25_000);
  it('at the end the board gets the points of every question, and the phones wait for the board', async () => {
    const {pin, key} = await game('', {count: 2});
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'}), b = await line({t: 'join', pin, name: 'Ben'});
    await board.until((m) => m.count === 2);
    board.say({t: 'start'});
    for (const i of [0, 1]) {
      await a.until((m) => m.phase === 'question' && m.i === i);
      a.say({t: 'answer', i, choice: 0}); b.say({t: 'answer', i, choice: 1});
      const round = await board.until((m) => m.phase === 'result' && m.i === i);
      expect(JSON.stringify(round)).not.toContain('gains');
      board.say({t: 'next', i});
    }
    const end = await board.until((m) => m.phase === 'final');
    expect(end).toMatchObject({revealed: false, players: [{place: 1}, {}]});
    for (const p of end.players) { expect(p.gains).toHaveLength(2); expect(p.gains[0] + p.gains[1]).toBe(p.score); }
    const wait = await a.until((m) => m.phase === 'final');
    expect(wait).toMatchObject({revealed: false, table: []}); expect(JSON.stringify(wait)).not.toContain('gains');
    board.say({t: 'shown'});
    const shown = await a.until((m) => m.phase === 'final' && m.revealed);
    expect(shown.table).toHaveLength(2); expect(JSON.stringify(shown)).not.toContain('gains');
    board.say({t: 'again'});
    await board.until((m) => m.phase === 'lobby');
  }, 15_000);
  it('archives a game even when every participant is a guest', async () => {
    const h = await signIn('Host');
    const {pin, key} = await game(h, {count: 1});
    const board = await line({t: 'host', pin, key}, h);
    const player = await line({t: 'join', pin, name: 'Guest'});
    await board.until(m => m.count === 1);
    board.say({t: 'start'});
    await player.until(m => m.phase === 'question');
    player.say({t: 'answer', i: 0, choice: 2});
    await board.until(m => m.phase === 'result');
    board.say({t: 'next', i: 0});
    await board.until(m => m.phase === 'final');
    const {items} = await call(h, 'GET', '/api/profile/games?host=1');
    const review = await call(h, 'GET', '/api/profile/games/' + items[0].id + '?host=1');
    expect(review.roster).toMatchObject([{name: 'Guest', choices: [2]}]);
    // The same decks can be hosted once more.
    expect(review.again).toMatch(/^\/host\?(decks|quiz)=/); expect(review).not.toHaveProperty('source');
    expect(review.questions).toHaveLength(1);
    expect((await call(h, 'GET', '/api/profile/games')).items).toEqual([]);
  }, 10_000);
  it('keeps the host’s quiz language for every participant', async () => {
    const created = await app.inject({method: 'POST', url: '/api/live', headers: {'x-lang': 'ru'},
      payload: {decks: ['flasks'], mode: 'name', count: 1}});
    const {pin, key} = created.json();
    const board = await line({t: 'host', pin, key});
    const player = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1);
    board.say({t: 'start'});
    const q = (await player.until((m) => m.phase === 'question')).q;
    expect((await board.until((m) => m.phase === 'question')).q).toEqual(q);
    for (const option of q.options) expect(option.text).toMatch(/[а-яё]/i);
    player.say({t: 'answer', i: 0, choice: 0});
    const result = await player.until((m) => m.phase === 'result');
    expect(result.review.description).toMatch(/[а-яё]/i);
    expect(result.review.name).toBe(q.options[result.correct].text);
    expect(result.alternatives.map((c: {index: number}) => c.index))
      .toEqual(q.options.map((_: unknown, i: number) => i).filter((i: number) => i !== result.correct));
    for (const card of result.alternatives) {
      expect(card.name).toBe(q.options[card.index].text);
      expect(card.description).toMatch(/[а-яё]/i);
      expect(card.image).toBeTruthy();
    }
    expect(await board.until(m => m.phase === 'result')).not.toHaveProperty('alternatives');
  }, 10_000);
  it('sends the photos of a question during the countdown and nothing that gives the answer away', async () => {
    const {pin, key} = await game('', {decks: ['flasks'], mode: 'find', count: 1}), board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'});
    const c = await a.until((m) => m.phase === 'countdown'), q = await a.until((m) => m.phase === 'question');
    expect(c.q).toBeNull(); expect(c).not.toHaveProperty('correct');
    expect(c.early).toEqual(q.q.options.map((o: {image: string}) => o.image).sort());
    expect(JSON.stringify(c)).not.toContain(q.q.prompt.text); expect(q).not.toHaveProperty('early');
  }, 10_000);
  it('a whole game: answers, points, reconnection, the end', async () => {
    const {pin, key} = await game('', {count: 1});
    const board = await line({t: 'host', pin, key});
    const a = await line({t: 'join', pin, name: 'Anna'}), b = await line({t: 'join', pin, name: 'Boris'});
    const token = (await b.until((m) => m.t === 'joined')).token;
    const same = await line({t: 'join', pin, name: 'anna'});
    expect(await same.until((m) => m.t === 'error')).toMatchObject({error: 'Name is taken', free: 'anna 2'});
    await board.until((m) => m.count === 2); board.say({t: 'start'});
    const c = await a.until((m) => m.phase === 'countdown');
    expect(c).toMatchObject({i: 0, n: 1, totalMs: 3000, q: null});
    a.say({t: 'answer', i: 0, choice: 0}); // too early, does not count
    const q = await a.until((m) => m.phase === 'question');
    expect(q.me.choice).toBeNull();
    expect(JSON.stringify(q)).not.toContain('correct');
    b.ws.terminate(); await board.until((m) => m.count === 1 && m.phase === 'question');
    const b2 = await line({t: 'join', pin, token});
    expect((await b2.until((m) => m.t === 'state')).me.name).toBe('Boris');
    const cards = (await call('', 'GET', '/api/decks/world-capitals')).cards as {name: string; description: string}[];
    const right = q.q.options.findIndex((o: {text: string}) => o.text === cards.find((c) => c.description === q.q.prompt.text)!.name);
    a.say({t: 'answer', i: 0, choice: right}); a.say({t: 'answer', i: 0, choice: (right + 1) % 4});
    b2.say({t: 'answer', i: 0, choice: (right + 1) % 4});
    const ra = await a.until((m) => m.phase === 'result'), rb = await b2.until((m) => m.phase === 'result');
    expect(ra.me).toMatchObject({ok: true, place: 1}); expect(ra.me.gained).toBeGreaterThan(900);
    expect(rb.me).toMatchObject({ok: false, gained: 0, place: 2}); expect(rb).toMatchObject({correct: right, totalMs: 0, leftMs: 0});
    expect((await board.until((m) => m.phase === 'result'))).toMatchObject({counts: [0, 1, 2, 3].map((i) => Number(i === right || i === (right + 1) % 4)), correct: right, players: [{name: 'Anna'}, {name: 'Boris'}],
      right: 1, standings: [{place: 1, score: ra.me.score, gained: ra.me.gained}, {place: 2, score: 0, gained: 0}]});
    expect(ra).not.toHaveProperty('standings');
    board.got.length = 0;
    a.ws.terminate();
    expect(await board.until((m) => m.phase === 'result')).toMatchObject({count: 2, counts: [0, 1, 2, 3].map((i) => Number(i === right || i === (right + 1) % 4))});
    board.say({t: 'leave'});
    const end = await b2.until((m) => m.phase === 'final');
    expect(end.wrong).toHaveLength(1); expect(end.table.map((p: {name: string}) => p.name)).toEqual(['Anna', 'Boris']);
  });
  it('who comes late plays from the current question, but not after the end', async () => {
    const {pin, key} = await game('', {count: 2});
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'});
    await a.until((m) => m.phase === 'question');
    expect(await call('', 'GET', `/api/live/${pin}`)).toMatchObject({title: expect.any(String)});
    a.say({t: 'answer', i: 0, choice: 0});
    await board.until((m) => m.phase === 'result');
    const taken = await line({t: 'join', pin, name: 'Anna'});
    expect((await taken.until((m) => m.t === 'error')).error).toBe('Name is taken');
    const late = await line({t: 'join', pin, name: 'Late'});
    expect(await late.until((m) => m.phase === 'result')).toMatchObject({me: {score: 0, waits: true}});
    // Somebody else came late with a name the host does not like.
    const rude = await line({t: 'join', pin, name: 'Rude'});
    const all = await board.until((m) => m.players?.length === 3);
    board.say({t: 'kick', id: all.players.find((p: {name: string}) => p.name === 'Rude').id});
    await rude.until((m) => m.t === 'kicked'); await board.until((m) => m.players?.length === 2);
    board.say({t: 'next', i: 0});
    const q = await late.until((m) => m.phase === 'question' && m.i === 1);
    expect(q.me.waits).toBeUndefined();
    // Leaves by mistake and comes back under the same name.
    a.say({t: 'answer', i: 1, choice: 0}); late.say({t: 'leave'});
    const again = await line({t: 'join', pin, name: ' late'});
    expect((await again.until((m) => m.t === 'state')).me.name).toBe('Late');
    again.say({t: 'answer', i: 1, choice: 0});
    await board.until((m) => m.phase === 'result' && m.i === 1); board.say({t: 'next', i: 1});
    const end = await board.until((m) => m.phase === 'final');
    expect(end.players.map((p: {gains: number[]}) => p.gains.length)).toEqual([2, 2]);
    expect(end.players.find((p: {name: string}) => p.name === 'Late').gains[0]).toBe(0);
    const over = await line({t: 'join', pin, name: 'Nobody'});
    expect((await over.until((m) => m.t === 'error')).error).toBe('Game is over');
  }, 20_000);
  it('the host may show the answer before everybody has answered, a player may not', async () => {
    const {pin, key} = await game('', {count: 2});
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'}), b = await line({t: 'join', pin, name: 'Boris'});
    await board.until((m) => m.count === 2); board.say({t: 'start'});
    await a.until((m) => m.phase === 'question');
    a.say({t: 'skip', i: 0}); a.say({t: 'answer', i: 0, choice: 0});
    expect(await board.until((m) => m.answered === 1)).toMatchObject({phase: 'question'});
    board.say({t: 'skip', i: 1}); // not this question
    board.say({t: 'skip', i: 0});
    expect(await b.until((m) => m.phase === 'result')).toMatchObject({i: 0, me: {choice: null, ok: false}});
    expect((await a.until((m) => m.phase === 'result')).me.choice).toBe(0);
  });
  it('sends the others only two numbers when somebody answers', async () => {
    const {pin, key} = await game('', {count: 1});
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'}), b = await line({t: 'join', pin, name: 'Boris'}), c = await line({t: 'join', pin, name: 'Clara'});
    await board.until((m) => m.count === 3); board.say({t: 'start'});
    for (const p of [a, b, c]) await p.until((m) => m.phase === 'question');
    a.got.length = b.got.length = 0;
    a.say({t: 'answer', i: 0, choice: 0});
    expect(await b.until((m) => m.t === 'count')).toEqual({t: 'count', i: 0, answered: 1, count: 3});
    expect((await a.until((m) => m.t === 'state')).me.choice).toBe(0);
    b.say({t: 'answer', i: 0, choice: 0}); c.say({t: 'answer', i: 0, choice: 1});
    // The end of the question is news for everybody.
    for (const p of [a, b, c]) expect((await p.until((m) => m.phase === 'result')).table).toHaveLength(3);
  });
  it('answers a page that asks whether the line is alive', async () => {
    const {pin} = await game('', {count: 1});
    const a = await line({t: 'join', pin, name: 'Anna'});
    await a.until((m) => m.t === 'joined'); a.say({t: 'ping'});
    expect(await a.until((m) => m.t === 'pong')).toEqual({t: 'pong'});
  });
  it('the host may finish before the last question: the game is as long as what has been played, and it is kept', async () => {
    const me = await signIn('Host'), {pin, key} = await game(me, {count: 6});
    const board = await line({t: 'host', pin, key}, me), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'});
    await a.until((m) => m.phase === 'question' && m.i === 0); board.say({t: 'finish'}); // nothing to show yet
    a.say({t: 'answer', i: 0, choice: 0}); await board.until((m) => m.phase === 'result' && m.i === 0);
    board.say({t: 'next', i: 0}); await a.until((m) => m.phase === 'question' && m.i === 1); board.say({t: 'finish'});
    expect(await board.until((m) => m.phase === 'final')).toMatchObject({n: 1, players: [{name: 'Anna'}]});
    expect((await a.until((m) => m.phase === 'final')).n).toBe(1);
    const [kept] = (await call(me, 'GET', '/api/profile/games?host=1')).items;
    expect(kept).toMatchObject({total: 1, players: 1});
    expect((await call(me, 'GET', `/api/profile/games/${kept.id}?host=1`)).roster[0].choices).toHaveLength(1);
  }, 20000);
  it('a player who opens the game in a second tab plays there, and the first one is told', async () => {
    const {pin} = await game('', {count: 1});
    const a = await line({t: 'join', pin, name: 'Anna'}), {token} = await a.until((m) => m.t === 'joined');
    const again = await line({t: 'join', pin, token});
    await a.until((m) => m.t === 'moved'); expect((await again.until((m) => m.phase === 'lobby')).me.name).toBe('Anna');
  });
  it('the game waits while the board is away, and another screen of the same account takes over', async () => {
    const me = await signIn('Host');
    const {pin, key} = await game(me);
    const board = await line({t: 'host', pin, key}, me), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'}); await a.until((m) => m.phase === 'question');
    board.ws.terminate(); await a.until((m) => m.paused);
    const second = await line({t: 'host', pin, key: ''}, me);
    await second.until((m) => m.phase === 'question' && !m.paused);
    const third = await line({t: 'host', pin, key: ''}, me);
    await second.until((m) => m.t === 'moved'); await third.until((m) => m.phase === 'question');
    const thief = await line({t: 'host', pin, key: 'x'});
    expect((await thief.until((m) => m.t === 'error')).error).toBe('Game not found');
  });
  it('shows the same explanation after answers and waits for the host, including on reconnect', async () => {
    const {pin, key} = await game('', {test: 'element-names', decks: undefined, seconds: 5});
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'}); await a.until((m) => m.phase === 'countdown');
    board.ws.terminate(); const p = await a.until((m) => m.paused); expect(p.phase).toBe('countdown');
    const again = await line({t: 'host', pin, key}); await again.until((m) => m.phase === 'question' && !m.paused);
    const question = await a.until((m) => m.phase === 'question');
    expect(question).not.toHaveProperty('review');
    expect(question).not.toHaveProperty('alternatives');
    expect(again.got.at(-1)).not.toHaveProperty('review');
    a.say({t: 'answer', i: 0, choice: [0]});
    const result = await a.until((m) => m.phase === 'result');
    const card = elements.find(e => e.en.name === question.q.prompt.text)!;
    expect(result.explanation).toContain(card.en.note);
    expect(result.explanation).toContain(card.url);
    expect((await again.until((m) => m.phase === 'result')).explanation).toEqual(result.explanation);
    again.ws.terminate();
    const back = await line({t: 'host', pin, key});
    expect((await back.until((m) => m.phase === 'result')).explanation).toEqual(result.explanation);
    a.say({t: 'next', i: 0});
    back.say({t: 'next', i: 1});
    // Outlast both the question clock and the former automatic result transition.
    await new Promise((r) => setTimeout(r, 5300));
    expect(a.got.at(-1)).toMatchObject({phase: 'result', i: 0, me: {score: result.me.score}});
    back.say({t: 'next', i: 0});
    back.say({t: 'next', i: 0});
    const next = await a.until((m) => m.phase === 'countdown' && m.i === 1);
    expect(next).toMatchObject({me: {choice: null}});
    expect(next).not.toHaveProperty('review');
    expect(next).not.toHaveProperty('alternatives');
  }, 20_000);
  it('one account plays from one device, and may host and play at once', async () => {
    const me = await signIn('Anna');
    const {pin, key} = await game(me);
    await line({t: 'host', pin, key}, me);
    const one = await line({t: 'join', pin, name: 'Anna'}, me); await one.until((m) => m.t === 'joined');
    const two = await line({t: 'join', pin, name: 'Anna 2'}, me);
    expect((await two.until((m) => m.t === 'error')).error).toBe('Already playing on another device');
  });
  it('a guest hosts only with decks from Explore', async () => {
    const a = await signIn('Anna');
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Mine', cards: words(2)});
    expect((await game('', {decks: [id]})).code).toBe(400);
    expect((await game(a, {decks: [id]})).code).toBe(201);
  });
});

describe.each([undefined, 's'])('Odan (client secret %s)', (secret) => {
  let odan: Server, issuer: string, nonce: string | null, keys: Awaited<ReturnType<typeof generateKeyPair>>;
  const errors: string[] = [];
  let grants: number;
  beforeEach(async () => {
    errors.length = grants = 0;
    vi.spyOn(console, 'error').mockImplementation((line) => { errors.push(line); });
    keys = await generateKeyPair('RS256');
    odan = createServer(async (req, res) => {
      const u = new URL(req.url!, issuer);
      const json = (o: object) => res.setHeader('content-type', 'application/json').end(JSON.stringify(o));
      if (u.pathname.endsWith('openid-configuration')) json({issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256']});
      else if (u.pathname === '/jwks') json({keys: [{...await exportJWK(keys.publicKey), kid: 'k', alg: 'RS256', use: 'sig'}]});
      else {
        grants++;
        if (grants > 1) { res.statusCode = 400; return json({error: 'invalid_grant', error_description: 'private details'}); }
        json({access_token: 'a', token_type: 'Bearer', id_token: await new SignJWT({nonce, name: 'Anna Petrova', email: 'a@odan.org'}).setProtectedHeader({alg: 'RS256', kid: 'k'}).setIssuer(issuer).setAudience('quiz').setSubject('42').setIssuedAt().setExpirationTime('5m').sign(keys.privateKey)});
      }
    }).listen(0, 'localhost');
    await new Promise((r) => odan.on('listening', r));
    issuer = `http://localhost:${(odan.address() as AddressInfo).port}`;
    await app.close(); db.close(); await start({ODAN_ISSUER: issuer, ODAN_CLIENT_ID: 'quiz', ODAN_CLIENT_SECRET: secret, PUBLIC_URL: 'http://localhost:3000'});
  });
  afterEach(() => { vi.restoreAllMocks(); odan.close(); });
  it.each([
    ['/register', 'https://odanchem.org/register'],
    ['/privacy-policy', 'https://odanchem.org/privacy-policy'],
  ])('redirects the Odan login page link %s to OdanChem without forwarding query data', async (path, target) => {
    for (const url of [path, path + '?state=private&to=https://example.com']) {
      const r = await app.inject(url);
      expect(r.statusCode).toBe(302);
      expect(r.headers.location).toBe(target);
    }
  });
  const go = async (previous = '', to = '/decks', avatar?: number) => {
    const query = new URLSearchParams({to});
    if (avatar !== undefined) query.set('avatar', String(avatar));
    const r = await app.inject({url: '/auth/login?' + query, headers: {cookie: previous}});
    const url = new URL(r.headers.location!); nonce = url.searchParams.get('nonce');
    return {state: url.searchParams.get('state'), url, cookie: `login=${encodeURIComponent(r.cookies[0].value)}`};
  };
  it('signs in, asks a new person nothing, and has no demo form', async () => {
    const {state, url, cookie} = await go();
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const back = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    expect(back.headers.location).toBe('/decks');
    const sid = back.cookies.find((c) => c.name === 'sid')!;
    expect(sid.httpOnly).toBe(true);
    expect((await call(`sid=${sid.value}`, 'GET', '/api/me')).user).toMatchObject({name: 'Anna Petrova', email: 'a@odan.org'});
    expect((await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'x'}})).statusCode).toBe(404);
  });
  it('uses the guest avatar for the matching Odan sign-in only on registration', async () => {
    const first = await go('', '/study', 21);
    const {state, cookie, url} = await go(first.cookie, '/play', 23);
    expect(url.searchParams.has('avatar')).toBe(false);
    const finish = async (state: string | null, cookie: string) => {
      const r = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
      return 'sid=' + r.cookies.find(c => c.name === 'sid')!.value;
    };
    const sid = await finish(state, cookie);
    expect((await call(sid, 'GET', '/api/me')).user.avatar).toBe(23);
    await call(sid, 'PATCH', '/api/me', {avatar: 15});
    grants = 0;
    const next = await go('', '/decks', 0);
    const signedIn = await finish(next.state, next.cookie);
    expect((await call(signedIn, 'GET', '/api/me')).user.avatar).toBe(15);
  });
  it('rejects a locked avatar even if it is inserted into the pending login cookie', async () => {
    const {state, cookie} = await go('', '/', 21);
    const pending = JSON.parse(decodeURIComponent(cookie.slice('login='.length)));
    pending[0].avatar = 34;
    const changed = 'login=' + encodeURIComponent(JSON.stringify(pending));
    const r = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie: changed}});
    const sid = r.cookies.find(c => c.name === 'sid')!.value;
    expect(FREE_AVATARS).toContain((await call('sid=' + sid, 'GET', '/api/me')).user.avatar);
  });
  it('a repeated return with a live session goes back into the app without redeeming the code again', async () => {
    const {state, cookie} = await go();
    const url = `/auth/callback?code=c&state=${state}`;
    const first = await app.inject({url, headers: {cookie}});
    const sid = 'sid=' + first.cookies.find(c => c.name === 'sid')!.value;
    const repeat = await app.inject({url, headers: {cookie: sid}});
    expect(repeat.headers.location).toBe('/');
    expect(repeat.cookies.some(c => c.name === 'sid')).toBe(false);
    expect((await app.inject({url, headers: {cookie: sid}})).headers.location).toBe('/');
    expect(errors).toEqual([]);
    await call(sid, 'POST', '/auth/logout');
    expect((await app.inject({url, headers: {cookie: sid}})).headers.location).toBe('/sign-in-error?to=%2F');
    expect(grants).toBe(1);
  });
  it('simultaneous copies of the same return exchange the code once and issue one session', async () => {
    const {state, cookie} = await go();
    const back = () => app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    const replies = await Promise.all([back(), back()]);
    expect(replies.map(r => r.headers.location)).toEqual(['/decks', '/decks']);
    const ids = replies.map(r => r.cookies.find(c => c.name === 'sid')!.value);
    expect(ids[0]).toBe(ids[1]);
    expect(grants).toBe(1);
    expect(errors).toEqual([]);
  });
  it('a duplicate return still works if a different tab has a pending login', async () => {
    const first = await go();
    const back = (cookie: string) => app.inject({url: `/auth/callback?code=c&state=${first.state}`, headers: {cookie}});
    const done = await back(first.cookie);
    const sid = 'sid=' + done.cookies.find(c => c.name === 'sid')!.value;
    const other = await go(sid, '/study');
    const repeat = await back(`${sid}; ${other.cookie}`);
    expect(repeat.headers.location).toBe('/');
    expect(repeat.cookies).toEqual([]);
    expect(grants).toBe(1);
    expect(errors).toEqual([]);
  });
  it('cancelling one tab leaves the other tab able to finish its own login', async () => {
    const first = await go();
    const second = await go(first.cookie, '/study');
    const cancel = await app.inject({url: `/auth/callback?error=access_denied&state=${first.state}`, headers: {cookie: second.cookie}});
    expect(cancel.headers.location).toBe('/decks');
    const cookie = 'login=' + encodeURIComponent(cancel.cookies.find(c => c.name === 'login')!.value);
    const done = await app.inject({url: `/auth/callback?code=c&state=${second.state}`, headers: {cookie}});
    expect(done.headers.location).toBe('/study');
    expect(errors).toEqual([]);
  });
  it('a stale state does not erase another login or leak query values into error logs', async () => {
    const {cookie} = await go();
    const bad = await app.inject({url: '/auth/callback?code=private-code&state=private-state', headers: {cookie}});
    expect(bad.headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect(bad.cookies).toEqual([]);
    expect(grants).toBe(0);
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({event: 'sso_error', stage: 'callback', reason: 'state_mismatch'});
    expect(errors.join('')).not.toMatch(/private|verifier|nonce|login=/);
  });
  it('logs a missing login cookie even when request logging is disabled', async () => {
    const r = await app.inject('/auth/callback?state=private-state&code=private-code');
    expect(r.headers.location).toBe('/sign-in-error?to=%2F');
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({event: 'sso_error', stage: 'callback', reason: 'missing_login', requestId: expect.any(String)});
    expect(errors.join('')).not.toContain('private');
  });
  it('logs a rejected grant without the provider message, code, cookies or state', async () => {
    const {state, cookie} = await go();
    grants = 1;
    const r = await app.inject({url: `/auth/callback?code=private-code&state=${state}`, headers: {cookie}});
    expect(r.headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({event: 'sso_error', stage: 'exchange', reason: 'invalid_grant'});
    expect(errors.join('')).not.toContain(state);
    expect(errors.join('')).not.toMatch(/private|verifier|nonce|login=/);
  });
  it('logs a failed start without leaking the issuer URL', async () => {
    await app.close(); db.close(); await start({ODAN_ISSUER: 'private-invalid-url', ODAN_CLIENT_ID: 'quiz'});
    expect((await app.inject('/auth/login')).headers.location).toBe('/sign-in-error');
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({event: 'sso_error', stage: 'login'});
    expect(errors.join('')).not.toContain('private');
  });
  it('distinguishes a refused authorization from a token exchange and redacts unfamiliar provider errors', async () => {
    const {state, cookie} = await go();
    const url = `/auth/callback?error=private-value&error_description=private-text&state=${state}`;
    const refused = await app.inject({url, headers: {cookie}});
    expect(refused.headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect(grants).toBe(0);
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({stage: 'callback', reason: 'provider_error'});
    expect(errors.join('')).not.toContain('private');
  });
  it('distinguishes a local session storage failure from an Odan failure', async () => {
    const {state, cookie} = await go();
    db.exec('DROP TABLE sessions');
    const r = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    expect(r.headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect(JSON.parse(errors[0] ?? '{}')).toMatchObject({stage: 'session', reason: 'storage_error'});
    expect(r.cookies.some(c => c.name === 'sid')).toBe(false);
  });
  it('does not reissue a completed session if an old login cookie is replayed', async () => {
    const {state, cookie} = await go();
    const back = () => app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    expect((await back()).headers.location).toBe('/decks');
    const replay = await back();
    expect(replay.headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect(replay.cookies.some(c => c.name === 'sid')).toBe(false);
  });
  it('a successful retry from the error page cannot return to the same error', async () => {
    const {state, cookie} = await go('', '/sign-in-error?to=%2F');
    const done = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    expect(done.headers.location).toBe('/');
  });
  it('refuses a wrong state, returns quietly after Cancel', async () => {
    const {cookie} = await go();
    expect((await app.inject({url: '/auth/callback?code=c&state=other', headers: {cookie}})).headers.location).toBe('/sign-in-error?to=%2Fdecks');
    expect((await app.inject({url: '/auth/callback?error=access_denied', headers: {cookie}})).headers.location).toBe('/decks');
  });
});

it('cuts the old glassware deck into categories and keeps what people had', () => {
  const d = openDb(':memory:');
  d.exec(`INSERT INTO users (id, sub, name, created_at) VALUES (1, 'a', 'A', 0);
    INSERT INTO decks (id, name, created_at, updated_at) VALUES ('lab-glassware', 'Lab glassware', 0, 0);
    INSERT INTO cards (id, deck_id, position, name) VALUES ('lab-beaker', 'lab-glassware', 0, 'Beaker');
    INSERT INTO saved VALUES (1, 'lab-glassware', 5);
    INSERT INTO progress (user_id, card_id, state, due_day, interval, intro_day, last_day) VALUES (1, 'lab-beaker', '{}', 1, 1, 1, 1);`);
  seed(d); seed(d);
  const n = (q: string) => (d.prepare(q).get() as {n: number}).n;
  expect(n("SELECT COUNT(*) n FROM decks WHERE id = 'lab-glassware'")).toBe(0);
  expect(n('SELECT COUNT(*) n FROM saved')).toBe(0);
  expect(n('SELECT COUNT(*) n FROM saved_folders')).toBe(1);
  expect(n('SELECT COUNT(*) n FROM saved_folder_decks')).toBe(13);
  expect(n("SELECT COUNT(*) n FROM progress p JOIN cards c ON c.id = p.card_id WHERE c.deck_id = 'flasks'")).toBe(1);
});

describe('folders', () => {
  let a: string, b: string, d1: string, d2: string, d3: string, folder: string;
  const deck = async (who: string, name: string) => (await call(who, 'POST', '/api/decks', {name, cards: words(3)})).id as string;
  const list = async (who: string) => call(who, 'GET', '/api/decks');
  const ids = (l: {id: string}[]) => l.map((x) => x.id);
  beforeEach(async () => {
    a = await signIn('Anna'); b = await signIn('Boris');
    d1 = await deck(a, 'One'); d2 = await deck(a, 'Two'); d3 = await deck(a, 'Three');
    folder = (await call(a, 'POST', '/api/folders', {name: 'Set'})).id;
    await call(a, 'PUT', `/api/folders/${folder}/decks`, {decks: [d1, d2]});
  });
  it('a deck is in one own folder; a folder can be renamed and deleted, the decks stay', async () => {
    const second = (await call(a, 'POST', '/api/folders', {name: 'Other', deck: d1})).id;
    const l = await list(a);
    expect(Object.fromEntries(l.folders.map((f: {name: string; decks: string[]}) => [f.name, f.decks]))).toEqual({Set: [d2], Other: [d1]});
    await call(a, 'PUT', `/api/decks/${d1}/folder`, {folder: null});
    await call(a, 'PUT', `/api/folders/${second}`, {name: 'New name'});
    expect((await call(a, 'GET', `/api/folders/${second}`))).toMatchObject({name: 'New name', decks: [], own: true});
    await call(a, 'DELETE', `/api/folders/${folder}`);
    expect((await call(a, 'GET', `/api/folders/${folder}`)).code).toBe(404);
    expect(ids((await list(a)).mine)).toEqual(expect.arrayContaining([d1, d2, d3]));
  });
  it('only the owner changes a folder; someone else’s deck goes in only when saved', async () => {
    expect((await call(b, 'PUT', `/api/folders/${folder}`, {name: 'x'})).code).toBe(403);
    expect((await call(b, 'PUT', `/api/folders/${folder}/decks`, {decks: []})).code).toBe(403);
    expect((await call('', 'POST', '/api/folders', {name: 'x'})).code).toBe(401);
    const mine = (await call(b, 'POST', '/api/folders', {name: 'B'})).id;
    expect((await call(b, 'PUT', `/api/decks/${d1}/folder`, {folder: mine})).code).toBe(404);
    await call(b, 'PUT', `/api/decks/${d1}/saved`);
    expect((await call(b, 'PUT', `/api/decks/${d1}/folder`, {folder})).code).toBe(404);
    await call(b, 'PUT', `/api/decks/${d1}/folder`, {folder: mine});
    expect(ids((await call(b, 'GET', `/api/folders/${mine}`)).decks)).toEqual([d1]);
    expect(ids((await call(a, 'GET', `/api/folders/${folder}`)).decks)).toEqual([d1, d2]);
    await call(b, 'DELETE', `/api/decks/${d1}/saved`);
    expect((await call(b, 'GET', `/api/folders/${mine}`)).decks).toEqual([]);
  });
  it('changes of the author wait until the person agrees', async () => {
    await call(b, 'PUT', `/api/folders/${folder}/saved`);
    expect(ids((await list(b)).mine).sort()).toEqual([d1, d2].sort());
    await call(a, 'PUT', `/api/folders/${folder}/decks`, {decks: [d1, d3]});
    const l = await list(b);
    expect(l.folders[0]).toMatchObject({update: true, own: false, decks: [d1, d2]});
    expect(ids(l.mine).sort()).toEqual([d1, d2].sort());
    const f = await call(b, 'GET', `/api/folders/${folder}`);
    expect([ids(f.changes.added), f.changes.removed, ids(f.decks)]).toEqual([[d3], [d2], [d1, d2]]);
    // The author changes it once more before the answer.
    await call(a, 'PUT', `/api/folders/${folder}/decks`, {decks: [d3]});
    expect((await call(b, 'POST', `/api/folders/${folder}/update`, {decks: f.changes.decks})).code).toBe(409);
    expect((await call(b, 'POST', `/api/folders/${folder}/update`, {decks: [d3]})).code).toBe(200);
    expect(await call(b, 'GET', `/api/folders/${folder}`)).toMatchObject({changes: null, decks: [{id: d3}]});
    expect(ids((await list(b)).mine)).toEqual([d3]);
  });
  it('an offer disappears when the author puts everything back', async () => {
    await call(b, 'PUT', `/api/folders/${folder}/saved`);
    await call(a, 'PUT', `/api/folders/${folder}/decks`, {decks: [d1]});
    await call(a, 'PUT', `/api/folders/${folder}/decks`, {decks: [d2, d1]});
    expect((await list(b)).folders[0].update).toBe(false);
  });
  it('what the author deletes stays with those who saved the folder', async () => {
    await call(b, 'PUT', `/api/folders/${folder}/saved`);
    await call(a, 'DELETE', `/api/decks/${d1}`);
    expect((await call(b, 'GET', `/api/decks/${d1}`))).toMatchObject({code: 200, saved: false, inFolder: true});
    expect((await call(b, 'GET', `/api/folders/${folder}`)).changes.removed).toEqual([d1]);
    await call(a, 'DELETE', `/api/folders/${folder}`);
    expect(await call(b, 'GET', `/api/folders/${folder}`)).toMatchObject({code: 200, changes: null, decks: [{id: d1}, {id: d2}]});
    expect((await call('', 'GET', `/api/folders/${folder}`)).code).toBe(404);
    expect((await list(a)).folders).toEqual([]);
    await call(b, 'DELETE', `/api/folders/${folder}/saved`);
    expect((await list(b)).mine).toEqual([]);
  });
  it('a folder in Explore shows its decks to everybody and can be hosted by a guest', async () => {
    expect((await call('', 'POST', '/api/live', {decks: [d1]})).code).toBe(400);
    await call(a, 'PUT', `/api/folders/${folder}/public`, {public: true});
    const l = await list('');
    expect(l.exploreFolders.map((f: {name: string}) => f.name)).toEqual(['Lab glassware', 'Set']);
    expect(ids(l.explore)).toContain(d1);
    expect(ids(l.explore)).not.toContain(d3);
    expect((await call('', 'POST', '/api/live', {decks: [d1]})).code).toBe(201);
  });
  it('Study of a folder takes only its decks', async () => {
    const r = await call(a, 'GET', `/api/study?folder=${folder}`);
    expect(r).toMatchObject({folder: 'Set', decks: [d1, d2]});
    expect(r.groups.every((g: {deckId: string}) => [d1, d2].includes(g.deckId))).toBe(true);
  });
});

describe('achievements', () => {
  const done = async (c: string) => ((await call(c, 'GET', '/api/achievements')).list as {key: string; done: boolean}[]).filter((a) => a.done).map((a) => a.key);
  const fresh = async (c: string) => (await call(c, 'GET', '/api/me')).fresh as string[];
  const userId = (name: string) => (db.prepare('SELECT id FROM users WHERE name = ?').get(name) as {id: number}).id;
  it('the first one comes with the sign-in; the others are shown once', async () => {
    const a = await signIn('Anna');
    // The sign-in opens an avatar with no window.
    expect(await fresh(a)).toEqual([]); expect(await done(a)).toEqual(['welcome']);
    await call(a, 'POST', '/api/decks', {name: 'Big', cards: words(10)});
    expect(await fresh(a)).toEqual(['author']); expect(await fresh(a)).toEqual(['author']);
    await call(a, 'POST', '/api/achievements/seen', {});
    expect(await fresh(a)).toEqual([]);
    expect((await call('', 'GET', '/api/me')).fresh).toEqual([]);
    expect((await call('', 'GET', '/api/achievements')).code).toBe(401);
  });
  it('a locked avatar cannot be taken; one in use stays', async () => {
    const a = await signIn('Anna');
    expect((await call(a, 'PATCH', '/api/me', {avatar: 12})).code).toBe(403);
    for (const n of [1, 11, 26, 34]) expect((await call(a, 'PATCH', '/api/me', {avatar: n})).code).toBe(403);
    expect((await call(a, 'PATCH', '/api/me', {avatar: 35})).code).toBe(400);
    for (const n of [0, 21, 25, 15]) expect((await call(a, 'PATCH', '/api/me', {avatar: n})).code).toBe(200);
    db.prepare('UPDATE users SET avatar = 12').run();
    expect((await call(a, 'PATCH', '/api/me', {avatar: 12})).code).toBe(200);
  });
  it('a perfect quiz needs ten questions', async () => {
    const a = await signIn('Anna');
    for (const [total, right] of [[9, 9], [10, 9], [20, 19]]) await call(a, 'POST', '/api/play/done', {total, right});
    expect(await done(a)).toEqual(['welcome']);
    await call(a, 'POST', '/api/play/done', {total: 10, right: 10});
    expect(await done(a)).toEqual(['welcome', 'perfect']);
  });
  it('a deck of ten cards counts and stays counted after the deck is deleted', async () => {
    const a = await signIn('Anna');
    await call(a, 'POST', '/api/decks', {name: 'Small', cards: words(9)});
    expect((await call(a, 'GET', '/api/achievements')).list.find((x: {key: string}) => x.key === 'author')).toEqual({key: 'author', done: false, have: 9});
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Big', cards: words(10)});
    expect(await done(a)).toContain('author');
    await call(a, 'DELETE', `/api/decks/${id}`);
    expect(await done(a)).toContain('author');
  });
  it('seven days in a row, a gap starts again', async () => {
    const a = await signIn('Anna'), u = userId('Anna'), today = Math.floor(Date.now() / 86_400_000);
    const day = (d: number) => db.prepare("INSERT INTO reviews (user_id, card_id, rating, at, day, counted) VALUES (?,'x',3,0,?,1)").run(u, d);
    for (const k of [1, 2, 3, 5, 6, 7, 8]) day(today - k);
    expect((await call(a, 'GET', '/api/achievements')).list.find((x: {key: string}) => x.key === 'week')).toEqual({key: 'week', done: false, have: 3});
    day(today - 4);
    expect(await done(a)).toContain('week');
  });
  it('a hundred learned cards', async () => {
    const a = await signIn('Anna'), {id} = await call(a, 'POST', '/api/decks', {name: 'Many', cards: words(100)});
    const learn = (n: number) => db.prepare("INSERT OR REPLACE INTO progress SELECT ?, id, '{}', 1, 60, NULL, 1, 1 FROM cards WHERE deck_id = ? LIMIT ?").run(userId('Anna'), id, n);
    learn(99); expect(await done(a)).not.toContain('cards');
    learn(100); expect(await done(a)).toContain('cards');
  });
  it('games: finishing, winning and hosting; small games and zero points are no wins', async () => {
    const [a, b, h] = [await signIn('Anna'), await signIn('Boris'), await signIn('Host')];
    const {achievements} = await import('../server/achievements.ts');
    const p = achievements(db), [A, B, H] = [userId('Anna'), userId('Boris'), userId('Host')];
    const play = (total: number, place: number, score = 900) => p.finished({title: 'Capitals', hostUser: H, total, players: [{userId: A, place, score}, {userId: B, place: 2, score: 10}, {userId: null, place: 3, score: 0}]});
    play(2, 1); play(3, 1, 0);
    expect([await done(a), await done(h)]).toEqual([['welcome', 'game'], ['welcome', 'host']]);
    for (let i = 0; i < 9; i++) play(3, 1);
    expect(await done(a)).toEqual(['welcome', 'game', 'win']);
    play(5, 1);
    expect(await done(a)).toEqual(['welcome', 'game', 'win', 'champion']);
    expect(await done(b)).toEqual(['welcome', 'game']);
    const m = (await call(a, 'GET', '/api/profile')).multiplayer;
    expect(m).toMatchObject({games: 12, wins: 10}); expect(m.last).toHaveLength(3);
    expect(m.last[0]).toMatchObject({title: 'Capitals', place: 1, players: 5});
    const {items} = await call(a, 'GET', '/api/profile/games');
    expect(items).toHaveLength(12);
    expect(items[0]).toMatchObject({total: null, right: null});
    expect((await call(a, 'GET', '/api/profile/games/' + items[0].id)).code).toBe(404);
    // A game that was only hosted is not in the list.
    expect((await call(h, 'GET', '/api/profile')).multiplayer).toEqual({games: 0, wins: 0, hosted: 12, last: []});
  });
});

it('shares the saved questions but keeps choices private and records missed answers', async () => {
  const a = await signIn('Anna'), b = await signIn('Boris');
  const {achievements} = await import('../server/achievements.ts');
  const q = {kind: 'find' as const, prompt: {text: 'Select'}, correct: 0, options: [{image: '/img/a.webp'}, {image: '/img/b.webp'}]};
  achievements(db).finished({title: 'Pictures', total: 2, hostUser: null, questions: [q, q], players: [
    {userId: 1, place: 1, score: 100, choices: [0, null]},
    {userId: 2, place: 2, score: 0, choices: [1, 1]},
  ]});
  const games = '/api/profile/games';
  const [first] = (await call(a, 'GET', games)).items;
  const [second] = (await call(b, 'GET', games)).items;
  expect(first.right).toBe(1);
  expect(second.right).toBe(0);
  expect((await call(b, 'GET', games + '/' + first.id)).code).toBe(404);
  expect(await call(a, 'GET', games + '/' + first.id)).toMatchObject({choices: [0, null], questions: [q, q]});
  db.prepare('DELETE FROM games WHERE id = ?').run(first.id);
  expect((await call(b, 'GET', games + '/' + second.id)).choices).toEqual([1, 1]);
  db.prepare('DELETE FROM games WHERE id = ?').run(second.id);
  expect(db.prepare('SELECT COUNT(*) n FROM game_sets').get()).toEqual({n: 0});
});

describe('experience', () => {
  it('a card brings 1 when first answered and 10 when learned, once, and nothing is taken back', async () => {
    vi.useFakeTimers({toFake: ['Date'], now: Date.parse('2026-12-01T10:00:00Z')});
    let a = await signIn('Anna'), me = async () => call(a, 'GET', '/api/me');
    const {id} = await call(a, 'POST', '/api/decks', {name: 'Words', cards: words(2)});
    const [c1, c2] = (await call(a, 'GET', `/api/decks/${id}`)).cards.map((c: {id: string}) => c.id);
    expect((await me()).user.xp).toBe(0);
    const say = (c: string, rating: number, extra = false) => call(a, 'POST', '/api/study/answers', {answers: [answer(c, rating, undefined, extra)]});
    await say(c2, 3, true); expect((await me()).user.xp).toBe(0); // Study anyway
    await say(c1, 1); await say(c1, 3); expect((await me()).user.xp).toBe(1);
    for (const day of ['2026-12-05', '2026-12-20', '2027-02-01', '2027-05-01']) { vi.setSystemTime(Date.parse(`${day}T10:00:00Z`)); a = await signIn('Anna'); await say(c1, 4); }
    expect((await me()).user.xp).toBe(11);
    vi.setSystemTime(Date.parse('2027-05-02T10:00:00Z')); await say(c1, 1);
    await call(a, 'DELETE', `/api/decks/${id}`);
    expect((await me()).user.xp).toBe(11);
  });
  it('a new level is offered once; the first visit shows nothing', async () => {
    const a = await signIn('Anna'), add = (n: number) => db.prepare("INSERT OR IGNORE INTO xp SELECT 1, id, 1 FROM cards LIMIT ?").run(n);
    add(2); expect((await call(a, 'GET', '/api/me')).newLevel).toBeNull();
    add(6); expect(await call(a, 'GET', '/api/me')).toMatchObject({newLevel: {level: 3, from: 2}, user: {xp: 66}});
    expect((await call(a, 'GET', '/api/me')).newLevel).toEqual({level: 3, from: 2});
    expect((await call(a, 'PATCH', '/api/me', {avatar: 26})).code).toBe(200);
    expect((await call(a, 'PATCH', '/api/me', {avatar: 27})).code).toBe(403);
    await call(a, 'POST', '/api/level/seen', {});
    expect((await call(a, 'GET', '/api/me')).newLevel).toBeNull();
  });
});
it('stores presets and uploaded covers for decks and folders', async () => {
  const me = await signIn('Anna');
  const image = '/uploads/11111111-2222-3333-4444-555555555555.jpg';
  for (const kind of ['decks', 'folders']) {
    const body = {name: 'Lab', ...(kind === 'decks' && {cards: words(1)})};
    const {id} = await call(me, 'POST', '/api/' + kind, {...body, icon: 28});
    const url = '/api/' + kind + '/' + id;
    expect((await call(me, 'GET', url)).icon).toBe(28);
    await call(me, 'PUT', url, {...body, icon: image});
    await call(me, 'PUT', url, {...body, name: 'Lab II'});
    expect(await call(me, 'GET', url)).toMatchObject({name: 'Lab II', icon: image});
    for (const icon of [31, 60]) {
      await call(me, 'PUT', url, {...body, icon});
      expect((await call(me, 'GET', url)).icon).toBe(icon);
    }
    for (const icon of [30, 61, -1, 'https://example.com/image.jpg']) {
      expect((await call(me, 'PUT', url, {...body, icon})).code).toBe(400);
    }
  }
});
describe('guides and import', () => {
  it('flags only the first deck for Study, whether created or saved', async () => {
    const create = (cookie: string) => call(cookie, 'POST', '/api/decks', {name: 'Words', cards: words(2)});
    const author = await signIn('Author'), reader = await signIn('Reader');
    const first = await create(author);
    expect(first.firstDeck).toBe(true);
    expect((await create(author)).firstDeck).toBe(false);
    const path = `/api/decks/${first.id}`;
    await call(author, 'PUT', path + '/public', {public: true});
    const save = (cookie: string) => call(cookie, 'PUT', path + '/saved');
    expect((await save(reader)).firstDeck).toBe(true);
    expect((await save(reader)).firstDeck).toBe(false);
    expect((await create(reader)).firstDeck).toBe(false);
    const owner = await signIn('Owner');
    await create(owner);
    expect((await save(owner)).firstDeck).toBe(false);
  });

  it('the flags of the guides start off and are kept by the account', async () => {
    const me = await signIn('Gina');
    expect((await call(me, 'GET', '/api/me')).user).toMatchObject({studyGuideDone: false, importGuideDone: false});
    await call(me, 'POST', '/api/guides', {import: true});
    expect((await call(me, 'GET', '/api/me')).user).toMatchObject({studyGuideDone: false, importGuideDone: true});
    await call(me, 'POST', '/api/guides', {study: true});
    // Another device reads the same account.
    expect((await call(await signIn('Gina'), 'GET', '/api/me')).user).toMatchObject({studyGuideDone: true, importGuideDone: true});
    expect((await call('', 'POST', '/api/guides', {study: true})).code).toBe(401);
  });
  it('a card may be a picture only; with no picture it needs a name and a description', async () => {
    const me = await signIn('Pia');
    expect((await call(me, 'POST', '/api/decks', {name: 'P', cards: [{name: '', description: '', images: ['/img/beaker.webp']}]})).code).toBe(201);
    expect((await call(me, 'POST', '/api/decks', {name: 'P', cards: [{name: '', description: 'x'}]})).code).toBe(400);
    expect((await call(me, 'POST', '/api/decks', {name: 'P', cards: [{name: 'x', description: ''}]})).code).toBe(400);
  });
  it('without the test setting, addresses inside the network are not fetched', async () => {
    const me = await signIn('Ola');
    expect((await call(me, 'POST', '/api/import/images', {urls: ['http://127.0.0.1:1/a.png', 'http://169.254.169.254/x.png']})).images).toEqual([null, null]);
  });
});



it('verifies only the selected account and publishes an editable first day deck once', async () => {
  const cookie = await signIn('Denis Chusov');
  const owner = (await call(cookie, 'GET', '/api/me')).user.id;
  expect(() => publishFirstDay(db, owner)).toThrow();
  db.prepare("UPDATE users SET sub='odan:selected' WHERE id=?").run(owner);
  db.prepare("INSERT INTO users(sub,name,created_at) VALUES ('odan:other','Denis Chusov',1)").run();
  publishFirstDay(db, owner);
  const id = 'first-day-in-the-lab';
  const page = await call(cookie, 'GET', '/api/decks/' + id);
  expect(page).toMatchObject({own:true, edit:true, public:true, total:20, verifiedAuthor:'Denis Chusov', ours:false});
  expect(page.cards.every((c: Card) => c.images.length)).toBe(true);
  expect((await call(cookie,'GET','/api/decks')).mine).toContainEqual(expect.objectContaining({id, verifiedAuthor:'Denis Chusov'}));
  expect((await call('','GET','/api/decks')).explore).toContainEqual(expect.objectContaining({id, verifiedAuthor:'Denis Chusov'}));
  db.exec("INSERT INTO decks(id,owner_id,author,name,public,created_at,updated_at) SELECT sub,id,name,'Next',1,1,1 FROM users");
  expect(await call('', 'GET', '/api/decks/odan:selected')).toMatchObject({verifiedAuthor:'Denis Chusov'});
  expect(await call('', 'GET', '/api/decks/odan:other')).not.toHaveProperty('verifiedAuthor');
  expect(db.prepare('SELECT * FROM verified_authors').all()).toEqual([{user_id:owner}]);
  db.prepare("UPDATE decks SET name='Edited', public=0 WHERE id=?").run(id);
  publishFirstDay(db, owner);
  expect(await call(cookie,'GET','/api/decks/'+id)).toMatchObject({name:'Edited',public:false,total:20});
});

it('binds the single existing Odan author once and preserves subsequent edits and withdrawal', () => {
  db.exec("INSERT INTO users(sub,name,created_at) VALUES ('odan:a','Denis Chusov',1),('demo:b','Denis Chusov',1)");
  importFirstDay(db);
  const deck = db.prepare("SELECT owner_id, public FROM decks WHERE id='first-day-in-the-lab'");
  expect(deck.get()).toEqual({owner_id:1, public:1});
  expect(db.prepare('SELECT user_id FROM verified_authors').get()).toEqual({user_id:1});
  db.exec("UPDATE decks SET public=0 WHERE owner_id=1; UPDATE users SET name='Renamed' WHERE id=1");
  importFirstDay(db);
  expect(deck.get()).toEqual({owner_id:1, public:0});
});

it.each(['absent', 'duplicate', 'late'])('skips an %s match permanently', (scenario) => {
  const add = db.prepare("INSERT INTO users(sub,name,created_at) VALUES (?, 'Denis Chusov', ?)");
  if (scenario === 'duplicate') { add.run('odan:b', 1); add.run('odan:c', 1); }
  if (scenario === 'late') add.run('odan:d', Date.parse('2026-12-29'));
  importFirstDay(db);
  db.exec("UPDATE users SET name='Other'");
  add.run('odan:a', 1);
  importFirstDay(db);
  expect(db.prepare('SELECT * FROM verified_authors').all()).toEqual([]);
  expect(db.prepare("SELECT 1 FROM decks WHERE id='first-day-in-the-lab'").get()).toBeUndefined();
});

it('upgrades First Day once, retaining card IDs and Russian content in both interfaces', async () => {
  db.exec("INSERT INTO users(sub,name,created_at) VALUES ('odan:a','Denis Chusov',1)");
  importFirstDay(db);
  const url = '/api/decks/first-day-in-the-lab';
  const read = async (lang: string) => (await app.inject({url, headers:{'x-lang':lang}})).json();
  const before = await read('en');
  updateFirstDay(db);
  const after = await read('en');
  expect(after).toMatchObject({name:'Первый день в лаборатории', total:24, public:true, verifiedAuthor:'Denis Chusov'});
  expect((await read('ru')).cards).toEqual(after.cards);
  expect(after.cards.slice(0,20).map((c: Card) => c.id)).toEqual(before.cards.map((c: Card) => c.id));
  expect(after.cards.slice(-4).map((c: Card) => c.name)).toEqual(['Ловушка для роторного испарителя','Колба Бунзена','Холодильник Либиха','Холодильник Аллина (шариковый)']);
  for (const c of after.cards) {
    expect(c.images.length).toBeGreaterThan(0);
    for (const text of [c.name,c.description,c.topic]) expect(text).toMatch(/[а-яё]/i);
  }
  db.prepare('UPDATE cards SET name=? WHERE id=?').run('Изменено',after.cards[0].id);
  updateFirstDay(db);
  expect((await read('en')).cards[0].name).toBe('Изменено');
});
