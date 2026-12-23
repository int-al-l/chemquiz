// The left side of both import windows: a field for rows, a button for a table and one for a ZIP with photos.
import {useEffect, useMemo, useRef, useState} from 'react';
import type {DragEvent} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {FileArrowDown, Picture} from '../icons.ts';
import {api, uploadPhoto} from '../api.ts';
import type {ApiError} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {isLink, sheetRows} from '../import.ts';
import {matchPhoto, zipPhotos, type Photos} from '../import-photos.ts';

const NO_PHOTOS: Photos = new Map();
/** `column` says where the photos stand in a table, from 0. */
export function useImportFiles(column: (rows: unknown[][]) => number, first?: File) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState('');
  const [reading, setReading] = useState(false);
  const [zip, setZip] = useState<{name: string; photos: Photos}>();
  const [embedded, setEmbedded] = useState(NO_PHOTOS);
  /** undefined: there is no such photo; null: several photos have this name. */
  const local = (name: string) => matchPhoto(embedded, name) ?? (zip && matchPhoto(zip.photos, name));
  const load = async (f?: File) => {
    if (!f || reading) return;
    if (!/\.(xlsx|csv|tsv|txt|zip)$/i.test(f.name)) return setBad(tr('Choose a table or ZIP.', 'Выберите таблицу или ZIP.'));
    const isZip = /\.zip$/i.test(f.name);
    setReading(true); setBad('');
    try {
      if (isZip) setZip({name: f.name, photos: await zipPhotos(f)});
      else {
        const photos: Photos = new Map();
        setText(await sheetRows(f, photos, column));
        setEmbedded(photos);
      }
    } catch {
      setBad(isZip ? tr('Cannot read ZIP. Check that it contains photos and is under 100 MB.', 'Проверьте, что ZIP содержит фото и весит до 100 МБ.') : tr('Cannot read the table.', 'Не удалось прочитать таблицу.'));
    } finally { setReading(false); }
  };
  useEffect(() => { if (first) void load(first); }, []);
  return {text, setText, bad, setBad, reading, zip, local, load};
}
export type ImportFiles = ReturnType<typeof useImportFiles>;

export const photoError = (name: string, local: ImportFiles['local']) => (local(name) === null
  ? tr(`Several photos are named ${name}, add the folder`, `Несколько фото с именем ${name}, укажите папку`) : tr(`Photo not found: ${name}`, `Фото не найдено: ${name}`));

export function ImportInput({files, label, locked, wrong}: {files: ImportFiles; label: string; locked: boolean; wrong?: string}) {
  const table = useRef<HTMLInputElement>(null), archive = useRef<HTMLInputElement>(null);
  const {text, setText, bad, setBad, zip} = files;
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
    <div className="import-files"><button type="button" className="add line-btn" disabled={locked} onClick={() => table.current?.click()}><Icon data={FileArrowDown} size={20} />{tr('Choose table', 'Таблица')}</button>
      <button type="button" className="add line-btn zip-btn" disabled={locked} onClick={() => archive.current?.click()}><Icon data={Picture} size={20} /><span>{zip?.name ?? tr('Photos (ZIP)', 'Фото (ZIP)')}</span></button></div>
    <input ref={archive} type="file" accept=".zip" hidden onChange={(e) => { void files.load(e.target.files?.[0]); e.target.value = ''; }} />
    <input ref={table} type="file" accept=".csv,.txt,.tsv,.xlsx,.zip" hidden onChange={(e) => { void files.load(e.target.files?.[0]); e.target.value = ''; }} />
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

/** Shown until there are rows: what the table looks like, and the same table as a file. */
export function TableExample({file, head, rows, note}: {file: 'quiz' | 'deck'; head: string[]; rows: string[][]; note: string}) {
  const {lang} = useI18n();
  return <div className="table-example"><h3>{tr('Example', 'Пример')}</h3>
    <div className="scroll"><table><thead><tr>{head.map((t) => <th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r[0]}>{r.map((t, i) => <td key={i}>{t}</td>)}</tr>)}</tbody></table></div>
    <p>{note}</p>
    <a className="link" href={`/templates/${file}-${lang === 'ru' ? 'ru' : 'en'}.xlsx`} download><Icon data={FileArrowDown} size={18} />{tr('Download example', 'Скачать пример')}</a></div>;
}
