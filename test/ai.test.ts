import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {problemOf} from '../shared/test.ts';
import type {AiDraft} from '../shared/ai.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>, uploads: string, cookie: string;
const provider = vi.fn<typeof fetch>();
const completion = (content: string) => Response.json({choices: [{message: {role: 'assistant', content, reasoning_content: 'PRIVATE'}}]});
const post = async (url: string, payload: object, lang = 'en', sid = cookie) => app.inject({method: 'POST', url, headers: {cookie: sid, 'x-lang': lang}, payload});
const chat = '/api/ai/chat', quiz = '/api/ai/quiz';
const turn = {role: 'user', content: 'What is an isotope?'};
const plan = {topic: 'Elements', count: 2, level: 'easy'};
const first = {text: 'Symbol of helium?', options: ['He', 'H', 'Cl', 'Li'], correct: 0, explanation: 'Helium is He.'};

beforeEach(async () => {
  vi.stubGlobal('fetch', provider.mockReset());
  db = openDb(':memory:');
  uploads = mkdtempSync(`${tmpdir()}/cq-`);
  app = await buildApp(db, {UPLOADS_DIR: uploads, AI_BASE_URL: 'http://model.test/v1', AI_API_KEY: 'test-secret'});
  const login = await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'Anna'}});
  cookie = 'sid=' + login.cookies.find(c => c.name === 'sid')!.value;
});
afterEach(async () => { vi.unstubAllGlobals(); await app.close(); db.close(); rmSync(uploads, {recursive: true}); });

it('advertises only the model name to signed-in users and stays off without a provider', async () => {
  const me = async (sid: string) => (await app.inject({url: '/api/me', headers: {cookie: sid}})).json();
  const account = await me(cookie);
  expect(account.aiModel).toBe('deepseek-v4.1-flash');
  expect(JSON.stringify(account)).not.toMatch(/test-secret|model\.test/);
  expect((await me('')).aiModel).toBeFalsy();
  await app.close();
  app = await buildApp(db, {UPLOADS_DIR: uploads});
  expect((await me(cookie)).aiModel).toBeFalsy();
  expect((await post(chat, {messages: [turn]})).statusCode).toBe(503);
  expect((await post(quiz, plan)).statusCode).toBe(503);
  expect(provider).not.toHaveBeenCalled();
});

it('rejects guests, invalid conversation roles and out-of-range quiz requests before contacting the model', async () => {
  expect((await post(chat, {messages: [turn]}, 'en', '')).statusCode).toBe(401);
  expect((await post(quiz, plan, 'en', '')).statusCode).toBe(401);
  for (const messages of [[], [{...turn, role: 'system'}], [turn, turn], [{...turn, content: ' '}], [{...turn, content: 'a'.repeat(4001)}],
    Array.from({length: 13}, (_, i) => ({...turn, role: i % 2 ? 'assistant' : 'user'}))])
    expect((await post(chat, {messages})).statusCode).toBe(400);
  for (const bad of [{topic: '  '}, {topic: 'x'.repeat(6001)}, {level: 'extreme'}, {count: 0}, {count: 11}, {count: 1.5}])
    expect((await post(quiz, {...plan, ...bad})).statusCode).toBe(400);
  expect(provider).not.toHaveBeenCalled();
});

it('sends the conversation in order with the chosen language and returns only the final answer', async () => {
  const messages = [turn, {role: 'assistant', content: 'Atoms with the same proton count but different neutron counts.'}, {...turn, content: 'Example?'}];
  for (const lang of ['ru', 'en']) {
    provider.mockResolvedValueOnce(completion('¹²C, ¹³C'));
    expect((await post(chat, {messages}, lang)).json()).toEqual({answer: '¹²C, ¹³C'});
    const request = new Request(...provider.mock.calls.at(-1)!);
    expect(request.url).toBe('http://model.test/v1/chat/completions');
    expect(request.headers.get('authorization')).toBe('Bearer test-secret');
    const body = await request.json();
    expect(body.model).toBe('deepseek-v4.1-flash');
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain(lang === 'ru' ? 'Russian' : 'English');
    expect(body.messages.slice(1)).toEqual(messages);
  }
});

it('previews valid questions with their keys, leaving creation to the editor', async () => {
  const last = {...first, text: 'Symbol of lithium?', correct: 3, explanation: 'Lithium is Li.'};
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Symbols', questions: [first, last]})));
  const draft = (await post(quiz, plan)).json<AiDraft>();
  const body = await new Request(...provider.mock.calls[0]).json();
  expect(body.response_format.type).toBe('json_schema');
  expect(body.messages.at(-1)).toEqual({role: 'user', content: plan.topic});
  expect(draft.name).toBe('Symbols');
  expect(draft.questions).toHaveLength(2);
  expect(new Set(draft.questions.map(q => q.id)).size).toBe(2);
  for (const [i, q] of draft.questions.entries()) {
    expect(problemOf(q)).toBeNull();
    expect(q.explanation).toBe([first, last][i].explanation);
    expect(q.answers.filter(a => a.ok).map(a => a.text)).toEqual([i ? 'Li' : 'He']);
  }
  expect(db.prepare('SELECT id FROM tests WHERE owner_id IS NOT NULL').all()).toEqual([]);
  expect((await post('/api/tests', draft)).statusCode).toBe(201);
});

it('does not pass through provider errors or accept broken JSON, duplicate options or an invalid key', async () => {
  for (const response of [new Response('PRIVATE', {status: 500}), completion('<think>PRIVATE</think>')]) {
    provider.mockResolvedValueOnce(response);
    const failed = await post(chat, {messages: [turn]});
    expect(failed.statusCode).toBe(502);
    expect(failed.body).not.toMatch(/PRIVATE|test-secret|model\.test/);
  }
  const broken = (fields: object) => JSON.stringify({name: 'Symbols', questions: [{...first, ...fields}]});
  for (const bad of ['PRIVATE', broken({correct: 4}), broken({options: ['He', 'He', 'Cl', 'Li']})]) {
    provider.mockResolvedValueOnce(completion(bad));
    const r = await post(quiz, {...plan, count: 1});
    expect(r.statusCode).toBe(502);
    expect(r.body).not.toContain('PRIVATE');
  }
});

it('limits a user to one generation across both tools and releases the slot afterwards', async () => {
  let finish!: (response: Response) => void;
  provider.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const pending = post(chat, {messages: [turn]});
  await vi.waitFor(() => expect(provider).toHaveBeenCalledOnce());
  try { expect((await post(quiz, plan)).statusCode).toBe(429); }
  finally { finish(completion('Done')); await pending; }
  provider.mockResolvedValueOnce(completion('Again'));
  expect((await post(chat, {messages: [turn]})).statusCode).toBe(200);
});

it('does not send or create an AI draft under a different signed-in account', async () => {
  const headers = {cookie, 'x-expected-user': '99999'};
  for (const [url, payload] of [[quiz, plan], ['/api/tests', {name: 'Old draft', questions: []}]] as const) {
    const r = await app.inject({method: 'POST', url, headers, payload});
    expect(r.statusCode).toBe(409);
  }
  expect(provider).not.toHaveBeenCalled();
  expect(db.prepare('SELECT id FROM tests WHERE owner_id IS NOT NULL').all()).toEqual([]);
});
