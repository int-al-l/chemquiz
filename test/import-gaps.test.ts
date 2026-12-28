// Extra empty lines, margins and titles in the text of a test: they come with a paste from Word, a page or a chat.
import {expect, test} from 'vitest';
import {parseList, parseQuiz} from '../client/src/import-quiz.ts';

const TEST = [['Какой газ легче воздуха?', '*Гелий', 'Кислород', 'Углекислый газ'], ['Какой металл жидкий?', 'Железо', '*Ртуть', 'Медь'], ['Что показывает pH?', '*Кислотность', 'Плотность', 'Массу']];
const read = (text: string) => parseQuiz(text).map((r) => `${r.text} ${r.answers.map((a) => (a.ok ? '*' : '') + a.text).join(', ')}`);
const RIGHT = TEST.map(([q, ...a]) => `${q} ${a.join(', ')}`), rows = (f: (q: string[], i: number) => string, between = '\n\n') => TEST.map(f).join(between);

test.each<[string, string]>([
  ['as usual', rows((q) => q.join('\n'))],
  ['around the test and between questions', `\n\n\n${rows((q) => q.join('\n'), '\n\n\n\n')}\n\n`],
  ['spaces before and after', rows((q) => q.map((l) => `    ${l}  `).join('\n'), '\n  \u00a0\n')],
  ['a tab before every answer', rows((q) => q.map((l, i) => (i ? `\t${l}` : l)).join('\n'))],
  ['a tab before every line', rows((q) => q.map((l) => `\t${l}`).join('\n'), '\n\t\n')],
  ['after the question', rows(([q, ...a]) => `${q}\n\n${a.join('\n')}`)],
  ['after one question only', rows(([q, ...a], i) => (i === 1 ? `${q}\n\n` : `${q}\n`) + a.join('\n'))],
  ['inside the answers of one question', rows((q, i) => (i === 1 ? `${q.slice(0, 3).join('\n')}\n\n${q[3]}` : q.join('\n')))],
  ['after every line', TEST.flat().join('\n\n')],
  ['after every line, more between questions', rows((q) => q.join('\n\n'), '\n\n\n')],
  ['none at all', TEST.flat().join('\n')],
  ['numbers of questions', rows((q, i) => `${i + 1}. ${q.join('\n\n')}`)],
  ['a new line of Word', rows((q) => q.join('\v'))],
  ['signs without width', rows((q) => q.join('\n'), '\n\u200b\n')],
  ['a title and parts', `Тест по химии\n\n${rows((q) => q.join('\n'), '\n\nРаздел 2\n\n')}`],
])('empty lines: %s', (_, text) => expect(read(text)).toEqual(RIGHT));

test('questions without a question mark', () => {
  const want = ['Самый лёгкий газ *Водород, Кислород', 'Жидкий металл Железо, *Ртуть'];
  expect(read('Самый лёгкий газ\n\n*Водород\nКислород\n\nЖидкий металл\n\nЖелезо\n*Ртуть')).toEqual(want);
  expect(read('Самый лёгкий газ\n\n*Водород\n\nКислород\n\n\nЖидкий металл\n\nЖелезо\n\n*Ртуть')).toEqual(want);
  // One among others keeps its place.
  expect(read('Что легче?\n*Гелий\nКислород\nАргон\n\nСамый лёгкий металл\n*Литий\nНатрий\nКалий\n\nЧто тяжелее?\n*Ксенон\nГелий\nНеон')[1]).toBe('Самый лёгкий металл *Литий, Натрий, Калий');
});
test('answers that ask stay answers', () => expect(read('Which greeting is formal?\n*How do you do?\nHey\nHi\n\nWhich one is about age?\n*How old are you?\nHow are you?\nWhere are you?')).toEqual(['Which greeting is formal? *How do you do?, Hey, Hi', 'Which one is about age? *How old are you?, How are you?, Where are you?']));
test('a sentence above a question belongs to it', () => {
  const want = 'В пробирку налили щёлочь. Какого цвета станет индикатор? *Малиновый, Жёлтый';
  expect(read(`В пробирку налили щёлочь.\nКакого цвета станет индикатор?\n*Малиновый\nЖёлтый\n\n${TEST[1].join('\n')}`)).toEqual([want, RIGHT[1]]);
  expect(read(`В пробирку налили щёлочь.\n\nКакого цвета станет индикатор?\n\n*Малиновый\n\nЖёлтый\n\n${TEST[1].join('\n\n')}`)).toEqual([want, RIGHT[1]]);
});
test('words with meanings are not a test, and a long text is read at once', () => {
  expect(parseList('Кислота\n\nВещество с водородом\n\nСоль\n\nПродукт реакции')).toBe(null);
  const long = `Что такое кислота?\n\n${Array.from({length: 6000}, (_, i) => `Строка ${i}`).join('\n\n')}`, t = performance.now();
  parseList(long);
  expect(performance.now() - t).toBeLessThan(1500);
});
