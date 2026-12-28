import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {ankiDeck, ankiText, noteCards} from '../client/src/import-anki.ts';
import {parseRows} from '../client/src/import.ts';
import {matchPhoto, type Photos} from '../client/src/import-photos.ts';

// The files were made by Anki 26.11 itself: with "Support older Anki versions" off and on.
const bytes = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.apkg`, import.meta.url)));
const read = async (data: Uint8Array<ArrayBuffer>, limit = 1000) => { const photos: Photos = new Map(); return {rows: parseRows(await ankiDeck(new File([data], 'deck.apkg'), photos, ['Name', 'Description', 'Photo'], limit)), photos}; };

it.each(['anki-new', 'anki-old'])('reads a deck of Anki with its photos: %s', async (name) => {
  const {rows, photos} = await read(bytes(name));
  expect(rows).toHaveLength(66);
  expect(rows.slice(0, 5).map((r) => [r.name, r.description, r.image])).toEqual([
    ['Вода & лёд', 'H₂O\nжидкость', ''], ['Колба', '', 'flask one.png'], ['Стакан', 'Для жидкостей', 'колба.png'], ['воды', 'Формула […] — H₂O', ''], ['H₂O', 'Формула воды — […]', '']]);
  // A long note lies on several pages of the database.
  expect(rows[5].name).toBe('#hash'); expect(rows[5].description).toHaveLength(2000);
  expect(rows.at(-1)).toMatchObject({name: 'Term 59', description: 'About 59'});
  for (const image of ['flask one.png', 'колба.png']) { const f = matchPhoto(photos, image)!; expect(f.type).toBe('image/png'); expect([...new Uint8Array(await f.arrayBuffer()).slice(1, 4)]).toEqual([80, 78, 71]); }
  expect(photos.size).toBe(2);
});
it('does not unpack photos of a deck that is too long', async () => { const {rows, photos} = await read(bytes('anki-new'), 10); expect(rows).toHaveLength(66); expect(photos.size).toBe(0); });
it('a damaged file gives an error and does not hang', async () => {
  const good = bytes('anki-old');
  await expect(read(good.slice(0, 5000))).rejects.toThrow(); await expect(read(new Uint8Array(300))).rejects.toThrow();
  let seed = 7;
  const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648);
  for (let k = 0; k < 40; k++) { const bad = (k % 2 ? bytes('anki-new') : good.slice()); for (let i = 0; i < 5; i++) bad[next() % bad.length] = next() % 256; await read(bad).catch((e) => expect(e).toBeInstanceOf(Error)); }
}, 30000);
it('chooses fields by their names and cleans the markup', () => {
  expect(noteCards(['7', 'Вода', 'H2O'], ['№', 'Термин', 'Определение'])).toEqual([['Вода', 'H2O', '']]);
  expect(noteCards(['', 'A', '', 'B'], ['x', 'y', 'z', 'w'])).toEqual([['A', 'B', '']]);
  expect(noteCards(['', ''], ['Front', 'Back'])).toEqual([]);
  // Several photos in one note, the same one only once.
  expect(noteCards(['Колба<img src="a.jpg"><img src=b.png>', 'Посуда<img src="a.jpg"><img src=\'c.jpg\'>'], ['Front', 'Back'])).toEqual([['Колба', 'Посуда', 'a.jpg', 'b.png', 'c.jpg']]);
  expect(ankiText('<style>b{}</style>SO<sub>4</sub><sup>2-</sup>&nbsp;&#1048;<ul><li>a</li><li>b</li></ul>[sound:a.mp3]')).toBe('SO₄²⁻ И\na\nb');
});
