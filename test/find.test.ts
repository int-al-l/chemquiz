import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterEach, beforeEach, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';

let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>, ann: string, max: string;
const signIn = async (name: string) => `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name, to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
beforeEach(async () => { db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`)}); [ann, max] = [await signIn('Ann'), await signIn('Max')]; });
afterEach(async () => { await app.close(); db.close(); });
const find = async (cookie: string, q: string, lang = 'ru') => (await app.inject({url: `/api/find?q=${encodeURIComponent(q)}`, headers: {cookie, 'x-lang': lang}})).json();

it('finds a card by its name and a question by its words, with mistakes and in the other layout', async () => {
  for (const q of ['бюретка', 'бюредка', ',.htnrf']) expect((await find('', q)).decks, q).toMatchObject([{id: 'measuring', name: 'Измерения', text: 'Бюретка', more: 0}]);
  expect((await find('', 'burette', 'en')).decks[0]).toMatchObject({name: 'Measuring', text: 'Burette'});
  const none = await find('', 'бю'); expect(none.decks).toEqual([]);
});
it('looks only into what the person sees, and into the answers only of their own quizzes', async () => {
  const q = testQuestion({id: 'q1', text: 'Чем пахнет гиацинт?', answers: [testAnswer({text: 'Гиацинтолом', ok: true}), testAnswer({text: 'Ничем'})]}), {v: _, ...sent} = q;
  const id = (await app.inject({method: 'POST', url: '/api/tests', headers: {cookie: ann}, payload: {name: 'Запахи', questions: [sent]}})).json().id;
  await app.inject({method: 'POST', url: '/api/decks', headers: {cookie: ann}, payload: {name: 'Цветы', cards: [{name: 'Гиацинт', description: 'x'}]}});
  expect(await find(ann, 'гиацинт')).toMatchObject({decks: [{name: 'Цветы'}], quizzes: [{id, text: 'Чем пахнет гиацинт?'}], total: {decks: 1, quizzes: 1}});
  expect((await find(max, 'гиацинт')).total).toEqual({decks: 0, quizzes: 0});
  // Nothing by names: the answers of an own quiz and the other side of a card are looked through.
  expect(await find(ann, 'гиацинтолом')).toMatchObject({decks: [], quizzes: [{id, at: 0, text: 'Чем пахнет гиацинт?', by: 'Гиацинтолом · Ничем'}], total: {quizzes: 1}});
  await app.inject({method: 'PUT', url: `/api/tests/${id}/public`, headers: {cookie: ann}, payload: {public: true}});
  expect((await find(max, 'гиацинт')).total.quizzes).toBe(1); for (const who of [max, '']) expect((await find(who, 'гиацинтолом')), who).toMatchObject({quizzes: [], total: {quizzes: 0}});
  await app.inject({method: 'POST', url: '/api/decks', headers: {cookie: ann}, payload: {name: 'Соли', cards: [{name: 'Поваренная соль', description: 'NaCl'}, {name: 'Сильвин', description: `${'Минерал. '.repeat(20)}Состав KClBr и ещё${' много слов'.repeat(20)}`}]}});
  expect((await find(ann, 'NaCl')).decks).toMatchObject([{name: 'Соли', text: 'Поваренная соль', by: 'NaCl'}]);
  const long = (await find(ann, 'KClBr')).decks[0]; expect(long).toMatchObject({at: 1, text: 'Сильвин'}); expect(long.by).toMatch(/^… .*KClBr.*…$/); expect(long.by.length).toBeLessThan(90);
});
