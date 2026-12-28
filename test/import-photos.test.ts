import {expect, it} from 'vitest';
import {deckMoreColumns, parseRows, sheetText} from '../client/src/import.ts';

it('keeps rows with two columns next to rows with a photo', () => {
  const rows = parseRows(sheetText([['Название', 'Описание', 'Фото'], ['Соль', 'NaCl'], ['Вода', 'H₂O', 'вода.jpg']]));
  expect(rows.map(r => [r.name, r.description, r.image])).toEqual([['Соль', 'NaCl', ''], ['Вода', 'H₂O', 'вода.jpg']]);
});
it('reads several photos of a card', () => {
  const table = [['Название', 'Описание', 'Фото', 'Фото 2', 'Фото 3'], ['Бюретка', 'Для титрования', 'а.jpg', 'б.jpg', ''], ['Вода', 'H₂O']];
  const rows = parseRows(sheetText(table));
  expect(rows.map(r => [r.image, r.more])).toEqual([['а.jpg', ['б.jpg']], ['', undefined]]);
  expect(deckMoreColumns(table)).toEqual([3, 4]); expect(deckMoreColumns([['Name', 'Photo 1', 'Photo 2']])).toEqual([2]); expect(deckMoreColumns([['Соль', 'NaCl']])).toEqual([]);
  expect(parseRows(sheetText([['Name', 'Photo 1', 'Photo 2'], ['Flask', '1.png', '2.png']]))[0]).toMatchObject({name: 'Flask', image: '1.png', more: ['2.png']});
});
