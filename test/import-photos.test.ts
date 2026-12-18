import {expect, it} from 'vitest';
import {zipSync, strToU8} from 'fflate';
import {matchPhoto, zipPhotos} from '../client/src/import-photos.ts';
import {parseRows, sheetText} from '../client/src/import.ts';

function archive(files: Record<string, string>) {
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, value]) => [name, strToU8(value)])));
  return new File([new Uint8Array(zip)], 'photos.zip');
}

it('keeps two columns and binds optional photos by name even in nested folders', async () => {
  const rows = parseRows(sheetText([['Название', 'Описание', 'Фото'], ['Соль', 'NaCl'], ['Вода', 'H₂O', 'вода.jpg']]));
  expect(rows.map(r => [r.name, r.description, r.image])).toEqual([['Соль', 'NaCl', ''], ['Вода', 'H₂O', 'вода.jpg']]);
  const photos = await zipPhotos(archive({'photos/Вода.JPG': 'water', '__MACOSX/Вода.JPG': 'ignore'}));
  expect(await matchPhoto(photos, rows[1].image)?.text()).toBe('water');
  expect(matchPhoto(photos, rows[0].image)).toBeUndefined();
});

it('requires a path for ambiguous filenames', async () => {
  const photos = await zipPhotos(archive({'a/x.png': 'first', 'b/x.png': 'second'}));
  expect(matchPhoto(photos, 'x.png')).toBeNull();
  expect(await matchPhoto(photos, 'b/x.png')?.text()).toBe('second');
  expect(matchPhoto(photos, 'absent.png')).toBeUndefined();
});

it('rejects archives without supported photos', async () => {
  await expect(zipPhotos(archive({'file.txt': 'none', '.hidden.jpg': 'ignored'}))).rejects.toThrow();
});
