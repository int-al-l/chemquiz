import {expect, it} from 'vitest';
import {parseRows, sheetText} from '../client/src/import.ts';

it('keeps rows with two columns next to rows with a photo', () => {
  const rows = parseRows(sheetText([['Название', 'Описание', 'Фото'], ['Соль', 'NaCl'], ['Вода', 'H₂O', 'вода.jpg']]));
  expect(rows.map(r => [r.name, r.description, r.image])).toEqual([['Соль', 'NaCl', ''], ['Вода', 'H₂O', 'вода.jpg']]);
});
