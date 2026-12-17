import {createServer} from 'node:http';
import type {Server} from 'node:http';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import type {AddressInfo} from 'node:net';
import {SignJWT, exportJWK, generateKeyPair} from 'jose';
import WebSocket from 'ws';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {openDb} from '../server/db.ts';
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

describe('study', () => {
  let me: string, deck: string;
  beforeEach(async () => {
    vi.useFakeTimers({toFake: ['Date'], now: Date.parse('2026-12-16T10:00:00Z')});
    me = await signIn('Anna'); await call(me, 'PATCH', '/api/me', {newPerDay: 5});
    deck = (await call(me, 'POST', '/api/decks', {name: 'Words', cards: words(12)})).id;
  });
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
  it('a new daily number works from the next day', async () => {
    await call(me, 'PATCH', '/api/me', {newPerDay: 2});
    expect(await today()).toHaveLength(5);
    vi.setSystemTime(Date.parse('2026-12-17T10:00:00Z'));
    expect(await today()).toHaveLength(2);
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
  it('a whole game: answers, points, reconnection, the end', async () => {
    const {pin, key} = await game('', {count: 1});
    const board = await line({t: 'host', pin, key});
    const a = await line({t: 'join', pin, name: 'Anna'}), b = await line({t: 'join', pin, name: 'Boris'});
    const token = (await b.until((m) => m.t === 'joined')).token;
    const same = await line({t: 'join', pin, name: 'anna'});
    expect((await same.until((m) => m.t === 'error')).error).toBe('Name is taken');
    await board.until((m) => m.count === 2); board.say({t: 'start'});
    const c = await a.until((m) => m.phase === 'countdown');
    expect(c).toMatchObject({i: 0, n: 1, totalMs: 3000, q: null});
    a.say({t: 'answer', i: 0, choice: 0}); // too early, does not count
    const q = await a.until((m) => m.phase === 'question');
    expect(q.me.choice).toBeNull();
    expect(JSON.stringify(q)).not.toContain('correct');
    const late = await line({t: 'join', pin, name: 'Late'});
    expect((await late.until((m) => m.t === 'error')).error).toBe('Game has started');
    b.ws.terminate(); await board.until((m) => m.count === 1 && m.phase === 'question');
    const b2 = await line({t: 'join', pin, token});
    expect((await b2.until((m) => m.t === 'state')).me.name).toBe('Boris');
    const cards = (await call('', 'GET', '/api/decks/world-capitals')).cards as {name: string; description: string}[];
    const right = q.q.options.findIndex((o: {text: string}) => o.text === cards.find((c) => c.description === q.q.prompt.text)!.name);
    a.say({t: 'answer', i: 0, choice: right}); a.say({t: 'answer', i: 0, choice: (right + 1) % 4});
    b2.say({t: 'answer', i: 0, choice: (right + 1) % 4});
    const ra = await a.until((m) => m.phase === 'result'), rb = await b2.until((m) => m.phase === 'result');
    expect(ra.me).toMatchObject({ok: true, place: 1}); expect(ra.me.gained).toBeGreaterThan(900);
    expect(rb.me).toMatchObject({ok: false, gained: 0, place: 2}); expect(rb).toMatchObject({correct: right, totalMs: 5000});
    expect((await board.until((m) => m.phase === 'result'))).toMatchObject({right: 1, correct: right});
    board.say({t: 'leave'});
    const end = await b2.until((m) => m.phase === 'final');
    expect(end.wrong).toHaveLength(1); expect(end.table.map((p: {name: string}) => p.name)).toEqual(['Anna', 'Boris']);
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
  it('a countdown waits for the board too, and comes again before the second question', async () => {
    const {pin, key} = await game();
    const board = await line({t: 'host', pin, key}), a = await line({t: 'join', pin, name: 'Anna'});
    await board.until((m) => m.count === 1); board.say({t: 'start'}); await a.until((m) => m.phase === 'countdown');
    board.ws.terminate(); const p = await a.until((m) => m.paused); expect(p.phase).toBe('countdown');
    const again = await line({t: 'host', pin, key}); await again.until((m) => m.phase === 'question' && !m.paused);
    a.say({t: 'answer', i: 0, choice: 0}); await a.until((m) => m.phase === 'result');
    await new Promise((r) => setTimeout(r, 4000));
    expect(await a.until((m) => m.phase === 'countdown' && m.i === 1)).toMatchObject({me: {choice: null}});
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

describe('Odan', () => {
  let odan: Server, issuer: string, nonce: string | null, keys: Awaited<ReturnType<typeof generateKeyPair>>;
  beforeEach(async () => {
    keys = await generateKeyPair('RS256');
    odan = createServer(async (req, res) => {
      const u = new URL(req.url!, issuer);
      const json = (o: object) => res.setHeader('content-type', 'application/json').end(JSON.stringify(o));
      if (u.pathname.endsWith('openid-configuration')) json({issuer, authorization_endpoint: `${issuer}/authorize`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/jwks`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256']});
      else if (u.pathname === '/jwks') json({keys: [{...await exportJWK(keys.publicKey), kid: 'k', alg: 'RS256', use: 'sig'}]});
      else json({access_token: 'a', token_type: 'Bearer', id_token: await new SignJWT({nonce, name: 'Anna Petrova', email: 'a@odan.org'}).setProtectedHeader({alg: 'RS256', kid: 'k'}).setIssuer(issuer).setAudience('quiz').setSubject('42').setIssuedAt().setExpirationTime('5m').sign(keys.privateKey)});
    }).listen(0, 'localhost');
    await new Promise((r) => odan.on('listening', r));
    issuer = `http://localhost:${(odan.address() as AddressInfo).port}`;
    await app.close(); db.close(); await start({ODAN_ISSUER: issuer, ODAN_CLIENT_ID: 'quiz', ODAN_CLIENT_SECRET: 's', PUBLIC_URL: 'http://localhost:3000'});
  });
  afterEach(() => { odan.close(); });
  const go = async () => {
    const r = await app.inject('/auth/login?to=/decks');
    const url = new URL(r.headers.location!); nonce = url.searchParams.get('nonce');
    return {state: url.searchParams.get('state'), url, cookie: `login=${encodeURIComponent(r.cookies[0].value)}`};
  };
  it('signs in, asks a new person for the daily number, and has no demo form', async () => {
    const {state, url, cookie} = await go();
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const back = await app.inject({url: `/auth/callback?code=c&state=${state}`, headers: {cookie}});
    expect(back.headers.location).toBe('/welcome?to=%2Fdecks');
    const sid = back.cookies.find((c) => c.name === 'sid')!;
    expect(sid.httpOnly).toBe(true);
    expect((await call(`sid=${sid.value}`, 'GET', '/api/me')).user).toMatchObject({name: 'Anna Petrova', email: 'a@odan.org'});
    expect((await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'x'}})).statusCode).toBe(404);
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
