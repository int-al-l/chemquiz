// The left side of both import windows: a field for rows, and a button for a file.
import {useEffect, useMemo, useRef, useState} from 'react';
import type {DragEvent, ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {FileArrowDown} from '../icons.ts';
import {api, uploadPhoto} from '../api.ts';
import type {ApiError} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {isLink, sheetRows} from '../import.ts';
import {matchPhoto, type Photos} from '../import-photos.ts';
import {Pic} from '../ui.tsx';

const NO_PHOTOS: Photos = new Map();
/** `column` says where the photos stand in a table, from 0; `anki` is how many cards of an Anki deck the window takes. */
export function useImportFiles(column: (rows: unknown[][]) => number, anki = 0) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState('');
  const [reading, setReading] = useState(false);
  const [embedded, setEmbedded] = useState(NO_PHOTOS);
  /** A photo that came inside the file. */
  const local = (name: string) => matchPhoto(embedded, name);
  const load = async (f?: File) => {
    if (!f || reading) return;
    const isAnki = /\.(apkg|colpkg)$/i.test(f.name);
    if (isAnki && !anki) return setBad(tr('Import an Anki file into a deck, then make a quiz from that deck.', 'Импортируйте файл Anki в колоду, а затем создайте квиз из неё.'));
    if (!isAnki && !/\.(xlsx|csv|tsv|txt)$/i.test(f.name)) return setBad(anki ? tr('Choose .xlsx, .csv, .tsv, .txt, .apkg or .colpkg.', 'Выберите .xlsx, .csv, .tsv, .txt, .apkg или .colpkg.') : tr('Choose .xlsx, .csv, .tsv or .txt.', 'Выберите .xlsx, .csv, .tsv или .txt.'));
    setReading(true); setBad('');
    try {
      const photos: Photos = new Map();
      setText(isAnki ? await (await import('../import-anki.ts')).ankiDeck(f, photos, [tr('Name', 'Название'), tr('Description', 'Описание'), tr('Photo', 'Фото')], anki) : await sheetRows(f, photos, column));
      setEmbedded(photos);
    } catch (e) {
      const why = (e as Error).message;
      setBad(isAnki ? why === 'too big' ? tr('The Anki file is too big. Export one deck, or export it without media.', 'Файл Anki слишком большой. Экспортируйте одну колоду или уберите медиафайлы.') : why === 'empty' ? tr('There are no cards in this Anki file.', 'В этом файле Anki нет карточек.') : tr('Cannot read the Anki file. Try to export the deck again.', 'Не удалось прочитать файл Anki. Экспортируйте колоду ещё раз.') : tr('Cannot read the table.', 'Не удалось прочитать таблицу.'));
    } finally { setReading(false); }
  };
  return {text, setText, bad, setBad, reading, embedded, local, load};
}
export type ImportFiles = ReturnType<typeof useImportFiles>;

export const photoError = (name: string) => tr(`Photo not found: ${name}`, `Фото не найдено: ${name}`);

export function ImportInput({files, label, locked, wrong, anki}: {files: ImportFiles; label: string; locked: boolean; wrong?: string; /** Files of Anki are welcome. */ anki?: boolean}) {
  const table = useRef<HTMLInputElement>(null);
  const {text, setText, bad, setBad} = files;
  const error = bad || wrong;
  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (locked) return;
    if (e.dataTransfer.files.length === 1) void files.load(e.dataTransfer.files[0]);
    else if (e.dataTransfer.files.length) setBad(tr('Drop one file at a time.', 'Перетащите файлы по одному.'));
  };
  return <div className="part" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
    <textarea className={`field paste ${error ? 'bad' : ''}`} aria-label={label} aria-invalid={!!error} placeholder={tr('Paste from a spreadsheet', 'Вставьте строки из таблицы')} value={text} disabled={locked} onChange={(e) => { setText(e.target.value); setBad(''); }} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="import-files"><button type="button" className="add line-btn" disabled={locked} onClick={() => table.current?.click()}><Icon data={FileArrowDown} size={20} />{anki ? tr('Choose file', 'Файл') : tr('Choose table', 'Таблица')}</button></div>
    <input ref={table} type="file" accept={`.csv,.txt,.tsv,.xlsx${anki ? ',.apkg,.colpkg,application/octet-stream' : ''}`} hidden onChange={(e) => { void files.load(e.target.files?.[0]); e.target.value = ''; }} />
  </div>;
}

/** Links to photos become photos of the site; null: the link has no photo. */
export async function takeLinks(links: string[], step: (n: number) => void = () => {}) {
  const got = new Map<string, string | null>();
  for (let i = 0; i < links.length; i += 20) {
    const urls = links.slice(i, i + 20);
    const r = await api<{images: (string | null)[]}>('/api/import/images', 'POST', {urls});
    urls.forEach((u, k) => got.set(u, r.images[k]));
    step(got.size);
  }
  return got;
}
/** A photo that cannot be read does not stop the others; a lost connection stops everything, and nothing is added. */
export async function takeFiles(list: Map<string, File>, step: (n: number) => void = () => {}) {
  const got = new Map<string, string | Error>(), done = new Map<File, string | Error>();
  for (const [name, f] of list) {
    if (!done.has(f)) done.set(f, await uploadPhoto(f).catch((e: ApiError) => { if (e.status === 0) throw e; return e; }));
    got.set(name, done.get(f)!);
    step(got.size);
  }
  return got;
}
export const photoNames = (names: string[]) => [...new Set(names.filter(Boolean))];
export {isLink};

/** A photo that is still on this device. */
export function LocalPic({file}: {file: File}) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img className="pic" src={url} alt="" />;
}

/** A photo inside a cell of an example. */
export const CellPic = ({name}: {name: string}) => <span className="mini"><Pic src={`/img/${name}.webp`} alt={tr('Photo', 'Фото')} /></span>;
/** Shown until there are rows: what the table looks like, and the same table as a file. */
export function TableExample({file, head, rows, note}: {file: 'quiz' | 'deck'; head: string[]; rows: ReactNode[][]; note: string}) {
  const {lang} = useI18n();
  return <div className="table-example"><h3>{tr('Example', 'Пример')}</h3>
    <div className="scroll"><table><thead><tr>{head.map((t) => <th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={String(r[0])}>{r.map((t, i) => <td key={i}>{t}</td>)}</tr>)}</tbody></table></div>
    <p>{note}</p>
    <a className="link" href={`/templates/${file}-${lang === 'ru' ? 'ru' : 'en'}.xlsx`} download><Icon data={FileArrowDown} size={18} />{tr('Download example', 'Скачать пример')}</a></div>;
}
