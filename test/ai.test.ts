import {mkdtempSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {buildApp} from '../server/app.ts';
import * as commons from '../server/commons.ts';
import * as images from '../server/images.ts';
import {openDb} from '../server/db.ts';
import {problemOf} from '../shared/test.ts';
import {suggestedPhotos, type AiDraft} from '../shared/ai.ts';
import elements from '../data/element-photos.json';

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
afterEach(async () => { vi.restoreAllMocks(); vi.unstubAllGlobals(); await app.close(); db.close(); rmSync(uploads, {recursive: true}); });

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
  for (const bad of [{topic: '  '}, {topic: 'x'.repeat(6001)}, {level: 'extreme'}, {count: 0}, {count: 11}, {count: 1.5}, {photos: 'url'}, {photos: null}])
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

it('suggests a photo mode for a topic in either language, without mistaking photosynthesis for a photo request', () => {
  for (const t of ['Химические элементы по фото: названия', 'Угадай по картинке', 'Identify elements by photograph', 'Узнай по фото, варианты ответа текстом'])
    expect(suggestedPhotos(t)).toBe('question');
  for (const t of ['Фото в вариантах ответа', 'Выбери фото меди', 'Answers as pictures', 'Elements with image options'])
    expect(suggestedPhotos(t)).toBe('answers');
  for (const t of ['Фотосинтез', 'Элементы без фото', 'Photosynthesis', 'Elements without photos'])
    expect(suggestedPhotos(t)).toBe('none');
});

it('keeps element photos paired with their names in the draft, saved quiz and game', async () => {
  const topic = 'Химические элементы по фото: названия';
  const items = elements.slice(0, 10);
  expect(items).toHaveLength(10);
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: topic, ids: items.map(p => p.symbol)})));
  const draft = (await post(quiz, {topic, count: items.length, level: 'hard'}, 'ru')).json<AiDraft>();
  const body = await new Request(...provider.mock.calls[0]).json();
  expect(body.response_format.json_schema.schema.properties.ids.items.enum).toEqual(elements.map(e => e.symbol));
  expect(body.messages[0].content).not.toContain('/img/');
  expect(draft.questions).toHaveLength(items.length);
  expect(new Set(draft.questions.map(q => q.id)).size).toBe(items.length);
  for (const [i, q] of draft.questions.entries()) {
    expect(problemOf(q)).toBeNull();
    expect(q.image).toBe(items[i].image);
    expect(q.answers.filter(a => a.ok).map(a => a.text)).toEqual([items[i].ru]);
    expect(q.answers).toHaveLength(6);
    expect(new Set(q.answers.map(a => elements.find(e => e.ru === a.text)!.appearance)).size).toBe(6);
  }
  for (const {image} of elements) {
    const r = await app.inject({url: image});
    expect(r.statusCode).toBe(200);
    expect(r.rawPayload.toString('ascii', 8, 12)).toBe('WEBP');
  }
  const created = await post('/api/tests', draft);
  expect(created.statusCode).toBe(201);
  const play = (await post(`/api/tests/${created.json().id}/play`, {preview: true})).json();
  expect(play.questions.map((q: {prompt: {image: string}}) => q.prompt.image)).toEqual(items.map(p => p.image));
});

it('builds playable photo options from the catalogue, ignoring model-provided URLs and keys', async () => {
  const ids = ['lab-round-bottom-flask', 'ghs01'];
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Find it', ids, image: 'https://example.org/fake', correct: 7})));
  const draft = (await post(quiz, {...plan, topic: 'Lab', photos: 'answers'})).json<AiDraft>();
  expect(draft.questions).toHaveLength(2);
  for (const [i, q] of draft.questions.entries()) {
    expect(problemOf(q)).toBeNull();
    expect(q.photos).toBe(true);
    expect(q.image).toBe('');
    expect(q.answers.every(a => a.image.startsWith('/img/') && a.description && !a.text)).toBe(true);
    expect(q.answers.filter(a => a.ok).map(a => a.image)).toEqual([i ? '/img/ghs01.webp' : '/img/round-bottom-flask-1.webp']);
    expect(q.text).toContain(q.answers.find(a => a.ok)!.description);
  }
  expect((await post('/api/tests', draft)).statusCode).toBe(201);
  expect(provider).toHaveBeenCalledOnce();
});

it('does not substitute imaginary images, repeats or a text-only draft for unavailable photos', async () => {
  for (const ids of [[], ['Cu'], ['Cu', 'Cu'], ['Cu', 'https://example.org/fake']]) {
    provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Quiz', ids})));
    const r = await post(quiz, {...plan, photos: 'question'});
    expect(r.statusCode).toBe(ids.join().includes('https') ? 502 : 422);
    expect(r.body).not.toMatch(/questions|example.org/);
  }
  const overrides = {...plan, topic: 'Elements by photo', count: 1, photos: 'none'};
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Symbols', questions: [first]})));
  expect((await post(quiz, overrides)).json().questions[0].image).toBe('');
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Quiz', questions: [{...first, text: 'На фото — какой элемент?'}]})));
  expect((await post(quiz, overrides)).statusCode).toBe(502);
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

const webPlan = (labels: string[], options: string[] = [], ids: string[] = []) => {
  const subject = (label: string) => ({label, query: label});
  provider.mockResolvedValueOnce(completion(JSON.stringify({name: 'Photos', ids,
    search: labels.map(subject), alternatives: options.map(subject)})));
};
function photoService(missing: string[] = []) {
  const data = Buffer.from('ffd8ff000102030405060708', 'hex');
  const download = vi.spyOn(images, 'download').mockResolvedValue({data, ext: 'jpg'});
  const lookup = vi.spyOn(commons, 'commonsPhotos').mockImplementation(async (terms, hits) =>
    new Map(terms.filter(t => !missing.includes(t)).map(t => [t, {
      url: 'https://upload.wikimedia.org/wikipedia/commons/' + t + '.jpg',
      source: 'https://commons.wikimedia.org/?curid=' + t.charCodeAt(0), author: 'A. Photo',
      license: 'CC0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
      provider: hits.has(t) ? 'google' : 'wikipedia',
    }])));
  return {data, download, lookup};
}

it('searches Google only for the missing subject and verifies it on Commons without forwarding study notes', async () => {
  await app.close();
  app = await buildApp(db, {UPLOADS_DIR: uploads, AI_BASE_URL: 'http://model.test/v1', SERPER_API_KEY: 'test-secret'});
  const {lookup, download} = photoService();
  webPlan(['Potassium', 'Iron'], ['Sodium'], ['S']);
  provider.mockResolvedValueOnce(Response.json({images: [{link: 'https://commons.wikimedia.org/wiki/File:Potassium_sample.jpg'}]}));
  const r = await post(quiz, {...plan, photos: 'question', topic: 'Sulfur and potassium for my PRIVATE class'});
  expect(r.statusCode).toBe(200);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(JSON.parse(String(provider.mock.calls[1][1]?.body)).q).toBe('Potassium photo site:commons.wikimedia.org');
  expect(lookup).toHaveBeenCalledWith(['Potassium'], new Map([['Potassium', 'Potassium sample.jpg']]), expect.anything());
  expect(download).toHaveBeenCalledOnce();
  expect(r.body).not.toMatch(/PRIVATE|test-secret|upload\.wikimedia/);
  const {questions, webPhotos} = r.json<AiDraft>();
  expect(questions[0].image).toBe(elements.find(e => e.symbol === 'S')!.image);
  expect(questions[1].answers.filter(a => a.ok).map(a => a.text)).toEqual(['Potassium']);
  expect(webPhotos![questions[1].image]).toMatchObject({provider: 'google', query: 'Potassium'});
  webPlan(['Venus'], [], ['Cu', 'S']);
  expect((await post(quiz, {...plan, photos: 'question'})).statusCode).toBe(200);
  expect(lookup).toHaveBeenCalledOnce();
  expect(provider).toHaveBeenCalledTimes(3);
});

it('keeps web previews private and saves only accepted pictures once, with sources and working game images', async () => {
  const {lookup, data} = photoService(['Venus']);
  webPlan(['Mars', 'Venus', 'Saturn'], ['Jupiter']);
  provider.mockResolvedValueOnce(Response.json({results: []}));
  const draft = (await post(quiz, {...plan, photos: 'question'})).json<AiDraft>();
  expect(lookup.mock.calls.map(([terms]) => terms)).toEqual([['Mars', 'Venus'], ['Saturn']]);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(new URL(String(provider.mock.calls[1][0])).searchParams.get('q')).toBe('"venus"');
  expect(readdirSync(uploads)).toEqual([]);
  const [q, other] = draft.questions;
  expect(q.image).toMatch(/^\/api\/ai\/photos\//);
  expect(q.explanation).toBe('Mars\n' + draft.webPhotos![q.image].source);
  const login = await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'Ben'}});
  const second = 'sid=' + login.cookies.find(c => c.name === 'sid')!.value;
  const read = (cookie: string) => app.inject({url: q.image, headers: {cookie}});
  expect((await read(second)).statusCode).toBe(404);
  const preview = await read(cookie);
  expect(preview.headers['cache-control']).toContain('no-store');
  expect(preview.rawPayload).toEqual(data);
  const url = '/api/ai/photos', payload = {images: [q.image]};
  expect((await post(url, payload, 'en', second)).statusCode).toBe(410);
  expect((await app.inject({method: 'POST', url, headers: {cookie, 'x-expected-user': '99999'}, payload})).statusCode).toBe(409);
  expect((await post(url, {images: [q.image, other.image.slice(0, -36) + '0'.repeat(36)]})).statusCode).toBe(410);
  expect((await post(url, {images: ['https://example.com/image.jpg']})).statusCode).toBe(400);
  expect(readdirSync(uploads)).toHaveLength(0);
  const [a, b] = await Promise.all([post(url, payload), post(url, payload)]);
  expect(a.json()).toEqual(b.json());
  const image = a.json().images[q.image];
  expect(image).toMatch(/^\/uploads\/[a-f0-9-]+\.jpg$/);
  expect(readdirSync(uploads)).toHaveLength(1);
  const saved = await post('/api/tests', {name: draft.name, questions: [{...q, image}]});
  expect(saved.statusCode).toBe(201);
  expect((await post('/api/tests/' + saved.json().id + '/play', {preview: true})).json().questions[0].prompt.image).toBe(image);
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60000);
  expect((await read(cookie)).statusCode).toBe(404);
  expect((await post(url, payload)).statusCode).toBe(410);
  expect((await app.inject({url: image})).rawPayload).toEqual(data);
});

it('maps searched answer photos to their labels, reusing local options without an external lookup', async () => {
  const {lookup} = photoService();
  webPlan(['Potassium', 'Lithium'], ['Sulfur', 'Barium']);
  const draft = (await post(quiz, {...plan, photos: 'answers'})).json<AiDraft>();
  expect(lookup.mock.calls.map(([terms]) => terms)).toEqual([['Potassium', 'Lithium']]);
  expect(provider).toHaveBeenCalledOnce();
  for (const q of draft.questions) {
    expect(problemOf(q)).toBeNull();
    expect(q.answers).toHaveLength(3);
    for (const a of q.answers) {
      if (a.description === 'Sulfur') expect(a.image).toBe(elements.find(e => e.symbol === 'S')!.image);
      else {
        expect(draft.webPhotos![a.image].query).toBe(a.description);
        expect(q.explanation).toContain(draft.webPhotos![a.image].source);
      }
      if (a.ok) expect(q.text).toContain(a.description);
    }
  }
});

it('uses the English caption in Openverse only after a failed Commons download and keeps both credits in photo options', async () => {
  const {lookup, download} = photoService();
  const item = {id: '377698df-b548-417a-b43a-71ece33aa3fa', creator: 'A. Photo', title: 'Copper sulfate crystals',
    license: 'by', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by/4.0/',
    width: 900, height: 600, mature: false, foreign_landing_url: 'https://www.flickr.com/photos/sample/12345'};
  const subject = {label: 'Сульфат меди', query: 'Copper(II) sulfate', phrase: 'Copper sulfate'};
  const content = {name: 'Фото', ids: [], search: [subject, {label: 'Кварц', query: 'Quartz'}],
    alternatives: [{label: 'Сера', query: 'Sulfur'}]};
  provider.mockResolvedValueOnce(completion(JSON.stringify(content))).mockResolvedValueOnce(Response.json({results: [item]}));
  download.mockResolvedValueOnce(null);
  const r = await post(quiz, {...plan, topic: 'PRIVATE', photos: 'answers'}, 'ru');
  expect(r.statusCode).toBe(200);
  const draft = r.json<AiDraft>();
  expect(lookup.mock.calls[0][0]).toEqual(['Copper(II) sulfate', 'Quartz']);
  expect(provider).toHaveBeenCalledTimes(2);
  const request = new Request(...provider.mock.calls[1]);
  expect(new URL(request.url).searchParams.get('q')).toBe('"copper sulfate"');
  expect(request.url).not.toContain('PRIVATE');
  expect(request.headers.has('authorization')).toBe(false);
  expect(download).toHaveBeenCalledWith('https://api.openverse.org/v1/images/' + item.id + '/thumb/', expect.anything());
  const source = 'https://openverse.org/image/' + item.id + '/';
  const image = draft.questions[0].answers.find(a => a.ok)!.image;
  expect(draft.webPhotos![image]).toMatchObject({source, original: item.foreign_landing_url, author: item.creator,
    license: 'CC BY 4.0', provider: 'openverse', query: subject.phrase});
  for (const q of draft.questions) {
    expect(q.explanation).toContain(source);
    expect(q.explanation).toContain('https://commons.wikimedia.org/?curid=');
    expect(q.answers.find(a => a.description === subject.label)!.image).toBe(image);
    expect(problemOf(q)).toBeNull();
  }
  const previews = Object.keys(draft.webPhotos!);
  const saved = (await post('/api/ai/photos', {images: previews})).json().images;
  for (const q of draft.questions) for (const a of q.answers) a.image = saved[a.image] ?? a.image;
  expect((await post('/api/tests', {name: draft.name, questions: draft.questions})).statusCode).toBe(201);
  expect(readdirSync(uploads)).toHaveLength(2);
});

it('rejects links, repeated subjects and missing or oversized downloads instead of inventing pictures', async () => {
  const {lookup, download} = photoService();
  for (const term of ['https://example.org', 'site:example', 'person@company', 'one two three four five six seven eight nine']) {
    webPlan(['Mars', term]);
    expect((await post(quiz, {...plan, photos: 'question'})).statusCode).toBe(502);
  }
  webPlan(['Mars', 'mars']);
  expect((await post(quiz, {...plan, photos: 'question'})).statusCode).toBe(422);
  expect(lookup).not.toHaveBeenCalled();
  download.mockResolvedValueOnce(null).mockResolvedValueOnce({data: Buffer.alloc(1024 * 1024 + 1), ext: 'jpg'});
  webPlan(['Mars', 'Saturn']);
  provider.mockResolvedValueOnce(new Response(null, {status: 429})).mockRejectedValueOnce(new Error('offline'));
  expect((await post(quiz, {...plan, photos: 'question'})).statusCode).toBe(422);
  expect(readdirSync(uploads)).toEqual([]);
});
