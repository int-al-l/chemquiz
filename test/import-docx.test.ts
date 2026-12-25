import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {docxText, starredByLook} from '../client/src/import-docx.ts';
import {parseQuiz} from '../client/src/import-quiz.ts';

const read = (name: string) => { const b = readFileSync(new URL(`./fixtures/${name}.docx`, import.meta.url)); return docxText(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
const show = (t: string) => parseQuiz(t).map((r) => [r.text, ...r.answers.map((a) => (a.ok ? '*' : '') + a.text)]);

it('a Word test keeps the numbers of its lists and the small digits of formulas', () => {
  const {text, photos} = read('word-test');
  expect(text).toContain('2. Формула серной кислоты?\nа) H₂SO₄*\nб) H₂SO₃\nв) SO₄²⁻'); expect(photos).toBe(0);
  expect(show(text)).toEqual([['Чем титруют?', '*Бюретка', 'Стакан', 'Колба'], ['Формула серной кислоты?', '*H₂SO₄', 'H₂SO₃', 'SO₄²⁻'], ['Индикатор?', 'Вода', '*Фенолфталеин']]);
});
it('a table in a Word document is a table', () => {
  expect(show(read('word-table').text)).toEqual([['Вода?', '*H2O', 'CO2'], ['Газ?', 'медь', '*азот']]);
});
it('what is not seen in the document does not come, photos are counted', () => {
  const {text, photos} = read('word-photo');
  expect(photos).toBe(1); expect(text).not.toMatch(/СКРЫТО|УДАЛЕНО/);
  expect(show(text)).toEqual([['Что на рисунке?', '*Колба', 'Стакан'], ['Угол α и ключ?', '90°', '10⁻³']]);
});
it('right answers that stand out in the document get a star', () => {
  const {text, marked} = starredByLook(read('word-look'));
  expect(marked).toBe(true);
  expect(show(text)).toEqual([['Чем титруют?', '*Бюретка', 'Стакан', 'Колба'], ['Соли?', '*KBr', 'O2', '*NaCl'], ['Индикатор?', 'Вода', '*Фенолфталеин', 'Соль']]);
});
it('one emphasised word is not a mark, and marks of the author stay as they are', () => {
  for (const name of ['word-emphasis', 'word-test', 'word-table']) { const w = read(name); expect(starredByLook(w)).toEqual({text: w.text, marked: false}); expect(w.looks).toHaveLength(w.text.length); }
});
it('something else under this name is refused', () => { expect(() => docxText(new TextEncoder().encode('not a document').buffer as ArrayBuffer)).toThrow(); });
