import elements from '../data/element-names.json';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import WebSocket from 'ws';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {OPENING_SCORE, PICKS, type WagerView} from '../shared/wagerGame.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
let uploads: string, cookie: string, url: string;
const sockets: WebSocket[] = [];
beforeEach(async () => {
  db = openDb(':memory:');
  seed(db);
  uploads = mkdtempSync(`${tmpdir()}/wager-`);
  app = await buildApp(db, {UPLOADS_DIR: uploads});
  url = (await app.listen({host: '127.0.0.1', port: 0})).replace('http:', 'ws:') + '/ws';
  const login = await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'Host', to: '/'}});
  cookie = 'sid=' + login.cookies.find(c => c.name === 'sid')!.value;
});
afterEach(async () => {
  for (const ws of sockets.splice(0)) ws.terminate();
  await app.close();
  db.close();
  rmSync(uploads, {recursive: true, force: true});
});

const create = async () => {
  const result = await app.inject({method: 'POST', url: '/api/wager', headers: {cookie, 'x-lang': 'ru'}, payload: {}});
  expect(result.statusCode).toBe(201);
  return result.json<{pin: string; key: string}>();
};

interface Packet {t: string; token?: string; phase?: string; count?: number; paused?: boolean; wager?: WagerView | null}
async function line(hello: object, auth = '') {
  const ws = new WebSocket(url, {headers: {cookie: auth}});
  sockets.push(ws);
  await new Promise(resolve => ws.once('open', resolve));
  const got: Packet[] = [];
  ws.on('message', data => got.push(JSON.parse(String(data))));
  const say = (m: object) => ws.send(JSON.stringify(m));
  const until = (predicate: (m: Packet) => boolean) => vi.waitFor(() => {
    const index = got.findIndex(predicate);
    if (index < 0) throw new Error('Last message: ' + JSON.stringify(got.at(-1))?.slice(0, 300));
    return got.splice(0, index + 1).at(-1)!;
  }, {interval: 10, timeout: 2000});
  const view = async (phase: WagerView['phase'], i = 0) => (await until(m => m.wager?.phase === phase && m.wager.i === i)).wager!;
  say(hello);
  return {say, until, view, close: () => ws.close()};
}

it('keeps practice and room creation behind sign-in and leaves deck history alone', async () => {
  for (const method of ['GET', 'POST'] as const) {
    expect((await app.inject({method, url: '/api/wager'})).statusCode).toBe(401);
  }
  const practice = async (lang: string) => (await app.inject({url: '/api/wager', headers: {cookie, 'x-lang': lang}})).json().clues;
  const ru = await practice('ru');
  expect(ru).toHaveLength(21);
  expect(ru[0].topic).toMatch(/[а-яё]/i);
  expect((await practice('en'))[0].topic).toMatch(/[a-z]/i);
  const {pin, key} = await create();
  expect((await app.inject('/api/live/' + pin)).json()).toEqual({title: 'Ва-банк', icon: 7});
  expect(db.prepare('SELECT * FROM opened').all()).toEqual([]);
  const host = await line({t: 'host', pin, key});
  host.say({t: 'leave'});
  await host.until(m => m.t === 'ended');
});

it('hides stakes and answers, pauses without the host and restores the player by token', async () => {
  const {pin, key} = await create();
  const host = await line({t: 'host', pin, key});
  const a = await line({t: 'join', pin, name: 'Anna'});
  const {token} = await a.until(m => m.t === 'joined');
  const b = await line({t: 'join', pin, name: 'Boris'});
  expect(await host.until(m => m.count === 2)).toMatchObject({phase: 'lobby', wager: null});
  host.say({t: 'start'});
  const start = await a.view('board');
  expect(start.board).toHaveLength(20);
  expect(start.board[0]).toEqual({topic: expect.stringMatching(/[а-яё]/i), price: 100, used: false});
  a.say({t: 'pick', i: 0, cell: 0});
  expect((await b.view('bet')).q).toBeUndefined();
  a.say({t: 'bet', i: 0, amount: 400});
  const waiting = (await b.until(m => m.wager?.ready === 1)).wager!;
  expect(waiting.standings[0]).not.toHaveProperty('bet');
  expect(waiting.me?.bet).toBeNull();
  host.close();
  await b.until(m => !!m.paused);
  b.say({t: 'bet', i: 0, amount: 300});
  const back = await line({t: 'host', pin}, cookie);
  expect((await back.view('bet')).ready).toBe(1);
  b.say({t: 'bet', i: 0, amount: 200});
  const question = await back.view('question');
  expect(question.q?.options).toHaveLength(4);
  expect(question).not.toHaveProperty('correct');
  expect(question).not.toHaveProperty('review');
  expect(question).not.toHaveProperty('me');
  a.close();
  expect((await back.until(m => m.count === 1)).wager).toMatchObject({phase: 'question', ready: 0, total: 1});
  const again = await line({t: 'join', pin, token});
  expect(await again.view('question')).toMatchObject({total: 2, me: {bet: 400}});
  again.say({t: 'answer', i: 0, choice: 0});
  await b.until(m => m.wager?.phase === 'question' && m.wager.ready === 1);
  b.close(); // The remaining player has answered, so results are ready.
  const result = await again.view('result');
  expect(result.me?.score).toBe(OPENING_SCORE + (result.correct === 0 ? 400 : -400));
  back.say({t: 'leave'});
  await again.until(m => m.t === 'ended');
  expect((await app.inject('/api/live/' + pin)).statusCode).toBe(404);
});

it('promotes a connected picker and counts only live bets without losing a returning stake', async () => {
  const {pin, key} = await create();
  const host = await line({t: 'host', pin, key});
  const a = await line({t: 'join', pin, name: 'Anna'});
  const {token} = await a.until(m => m.t === 'joined');
  const b = await line({t: 'join', pin, name: 'Boris'});
  const bToken = (await b.until(m => m.t === 'joined')).token;
  await host.until(m => m.count === 2);
  host.say({t: 'start'});
  const initial = await b.view('board');
  expect(initial.picker).not.toBe(initial.me!.id);
  a.close();
  expect((await b.until(m => m.count === 1)).wager?.picker).toBe(initial.me!.id);
  b.say({t: 'pick', i: 0, cell: 0});
  expect(await b.view('bet')).toMatchObject({ready: 0, total: 1});
  const back = await line({t: 'join', pin, token});
  expect(await back.view('bet')).toMatchObject({ready: 0, total: 2});
  b.say({t: 'bet', i: 0, amount: 700});
  await back.until(m => m.wager?.ready === 1);
  b.close();
  expect((await back.until(m => m.count === 1)).wager).toMatchObject({ready: 0, total: 1});
  const resumed = await line({t: 'join', pin, token: bToken});
  expect(await resumed.view('bet')).toMatchObject({ready: 1, total: 2, me: {bet: 700}});
  host.say({t: 'open', i: 0});
  await resumed.view('question');
  resumed.close(); // The only remaining connection skipped the wager.
  await back.until(m => m.wager?.phase === 'question' && m.wager.total === 0);
  const bidder = await line({t: 'join', pin, token: bToken});
  expect(await bidder.view('question')).toMatchObject({ready: 0, total: 1, me: {bet: 700}});
  host.say({t: 'leave'});
  await bidder.until(m => m.t === 'ended');
});

it('removes explicit leavers from the standings, rejects stale tokens and reopens an empty room', async () => {
  const {pin, key} = await create();
  const host = await line({t: 'host', pin, key});
  const a = await line({t: 'join', pin, name: 'Anna'});
  const {token} = await a.until(m => m.t === 'joined');
  const b = await line({t: 'join', pin, name: 'Boris'});
  await host.until(m => m.count === 2);
  host.say({t: 'start'});
  await b.view('board');
  a.say({t: 'leave'});
  const active = (await b.until(m => m.count === 1)).wager!;
  expect(active.picker).toBe(active.me!.id);
  expect(active.standings).toMatchObject([{name: 'Boris', place: 1}]);
  expect((await app.inject(`/api/live/${pin}?token=${token}`)).statusCode).toBe(409);
  // The host comes back to the running game with the key, others do not.
  expect((await app.inject(`/api/live/${pin}?key=${key}`)).statusCode).toBe(200);
  expect((await app.inject(`/api/live/${pin}?key=x`)).statusCode).toBe(409);
  const stale = await line({t: 'join', pin, token});
  expect(await stale.until(m => m.t === 'error')).toMatchObject({error: 'Game has started'});
  stale.close();
  b.say({t: 'pick', i: 0, cell: 1});
  await b.view('bet');
  host.close();
  await b.until(m => !!m.paused);
  b.say({t: 'leave'});
  const back = await line({t: 'host', pin, key});
  expect(await back.until(m => m.phase === 'lobby')).toMatchObject({count: 0, wager: null});
  const fresh = await line({t: 'join', pin, name: 'Anna'});
  await back.until(m => m.count === 1);
  back.say({t: 'start'});
  expect((await fresh.view('board')).standings).toMatchObject([{name: 'Anna', score: OPENING_SCORE}]);
  back.say({t: 'leave'});
  await fresh.until(m => m.t === 'ended');
});

it('reassigns first place and the next pick if the fastest correct player leaves during review', async () => {
  const {pin, key} = await create();
  const host = await line({t: 'host', pin, key});
  const a = await line({t: 'join', pin, name: 'Anna'});
  const b = await line({t: 'join', pin, name: 'Boris'});
  const c = await line({t: 'join', pin, name: 'Chris'});
  await host.until(m => m.count === 3);
  host.say({t: 'start'});
  await host.view('board');
  host.say({t: 'pick', i: 0, cell: 0});
  await host.view('bet');
  a.say({t: 'bet', i: 0, amount: 800});
  b.say({t: 'bet', i: 0, amount: 400});
  c.say({t: 'bet', i: 0, amount: 200});
  const q = (await host.view('question')).q!;
  const right = elements.find(x => x.ru.name === q.prompt.text)!.ru.description;
  const choice = q.options.findIndex(x => x.text === right);
  a.say({t: 'answer', i: 0, choice});
  await host.until(m => m.wager?.ready === 1);
  c.say({t: 'answer', i: 0, choice});
  await host.until(m => m.wager?.ready === 2);
  b.say({t: 'answer', i: 0, choice});
  expect((await host.view('result')).standings[0].name).toBe('Anna');
  a.say({t: 'leave'});
  expect((await host.until(m => m.count === 2)).wager?.standings).toMatchObject([
    {name: 'Boris', place: 1}, {name: 'Chris', place: 2},
  ]);
  host.say({t: 'next', i: 0});
  const board = await c.view('board', 1);
  expect(board.picker).toBe(board.me!.id);
  host.say({t: 'leave'});
  await b.until(m => m.t === 'ended');
});

it('finishes, replays in the same room and awards no multiplayer statistics', async () => {
  const {pin, key} = await create();
  const host = await line({t: 'host', pin, key});
  const player = await line({t: 'join', pin, name: 'Anna'});
  await host.until(m => m.count === 1);
  host.say({t: 'start'});
  for (let i = 0; i <= PICKS; i++) {
    if (i < PICKS) {
      await host.view('board', i);
      host.say({t: 'pick', i, cell: i});
    }
    const {clue} = await player.view('bet', i);
    player.say({t: 'bet', i, amount: clue!.price});
    player.say({t: 'answer', i, choice: 1});
    await host.view('result', i);
    host.say({t: 'next', i});
  }
  expect(await player.until(m => m.phase === 'final')).toMatchObject({wager: {phase: 'final'}});
  expect(db.prepare('SELECT * FROM games').all()).toEqual([]);
  host.say({t: 'again'});
  await host.until(m => m.phase === 'lobby' && m.wager === null);
  host.say({t: 'start'});
  const replay = await player.view('board');
  expect(replay.me?.score).toBe(OPENING_SCORE);
  expect(replay.board.every(cell => !cell.used)).toBe(true);
  host.say({t: 'leave'});
  await player.until(m => m.t === 'ended');
});
