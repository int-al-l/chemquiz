import {expect, it} from 'vitest';
import {matches, meant, slipsIn} from '../shared/search.ts';

const names = ['Лабораторная посуда и оборудование', 'Колбы и сосуды', 'Гексан', 'Гексен', 'Соль', 'Титрование', 'Происхождение названий элементов', 'Lab glassware', 'Знаки опасности', '9 «Б» · Химия'];
const find = (q: string, list = names) => { const v = meant(q, () => list); return list.filter((x) => matches(x, v)); };
it('finds what was meant: mistakes, another layout, another order of words', () => {
  expect(find('kf,jhfnjhyfo')).toEqual(['Лабораторная посуда и оборудование']);
  expect(find('лаболаторная')).toEqual(['Лабораторная посуда и оборудование']);
  expect(find('лабараторная пасуда')).toEqual(['Лабораторная посуда и оборудование']);
  expect(find('посуда лабораторная')).toEqual(['Лабораторная посуда и оборудование']);
  expect(find('клобы')).toEqual(['Колбы и сосуды']);
  expect(find('тетрование')).toEqual(['Титрование']);
  expect(find('glasware')).toEqual(['Lab glassware']);
  expect(find('пддфыыцфку')).toEqual(['Lab glassware']);
  expect(find('знаки апасности')).toEqual(['Знаки опасности']);
});
it('an exact match goes alone, and a short word with another letter is another word', () => {
  expect(find('гексан')).toEqual(['Гексан']);
  expect(find('соль')).toEqual(['Соль']);
  for (const q of ['моль', 'фывапролдж', 'zzzz', 'химия 10']) expect(find(q), q).toEqual([]);
  expect(find('')).toEqual(names);
});
it('counts mistakes against the start of a word', () => {
  expect(slipsIn('лабарат', 'лаборатория', 2)).toBe(1);
  expect(slipsIn('клоба', 'колба', 1)).toBe(1);
  expect(slipsIn('бюретка', 'пипетка', 2)).toBe(Infinity);
});
