// The left side of both import windows: a field for rows, and a button for a file.
import {useEffect, useMemo, useRef, useState} from 'react';
import type {DragEvent, ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {Copy, FileArrowDown} from '../icons.ts';
import {api} from '../api.ts';
import type {ApiError} from '../api.ts';
import {copyAndSay} from '../copy.ts';
import {sayLeft} from '../toast.tsx';
import {smallIn, withSmall} from '../formulas.ts';
import {tr, useI18n} from '../i18n.tsx';
import {deckPrompt, quizPrompt} from '../import-prompts.ts';
import {NO_PART, isLink, noPart, sheetRows} from '../import.ts';
import {matchPhoto, type Photos} from '../import-photos.ts';
import {Pic} from '../ui.tsx';
import {Photo, takePhoto} from '../photo.tsx';

const NO_PHOTOS: Photos = new Map();
/** `column` says where the photos stand in a table, from 0; `anki` is how many cards of an Anki deck the window takes. */
export function useImportFiles(column: (rows: unknown[][]) => number, anki = 0, start: string | File = '', answers?: (rows: unknown[][]) => number[]) {
  const [text, setText] = useState(typeof start === 'string' ? start : '');
  const [bad, setBad] = useState(''), [note, setNote] = useState('');
  const [reading, setReading] = useState(false);
  const [embedded, setEmbedded] = useState(NO_PHOTOS);
  const read = useRef<{file: File; text: string} | null>(null);
  /** After the window is closed: what has been in it, to open it again. */
  const leave = (again: (start: string | File) => void) => { if (text.trim()) sayLeft(tr('The import is closed', 'Импорт закрыт'), () => again(read.current?.text === text ? read.current.file : text)); };
  /** A photo that came inside the file. */
  const local = (name: string) => matchPhoto(embedded, name);
  const load = async (f?: File) => {
    if (!f || reading) return;
    const isAnki = /\.(apkg|colpkg)$/i.test(f.name), isWord = /\.docx$/i.test(f.name);
    setNote('');
    if (isAnki && !anki) return setBad(tr('Import an Anki file into a deck, then make a quiz from that deck.', 'Импортируйте файл Anki в колоду, а затем создайте квиз из неё.'));
    if (/\.(doc|odt|rtf|pdf|pages|pptx?|odp|key|gdoc|html?|epub)$/i.test(f.name)) return setBad(tr('Open this file, copy the text and paste it here.', 'Откройте этот файл, скопируйте текст и вставьте сюда.'));
    if (/\.(xls|xlsb|xlsm|ods|numbers|gsheet)$/i.test(f.name)) return setBad(tr('Save this table as .xlsx and choose it again.', 'Сохраните эту таблицу как .xlsx и выберите снова.'));
    if (f.type.startsWith('image/')) return setBad(tr('The site does not read text from photos. Send the photo to an AI chat with our prompt: it is under the example.', 'Текст с фото сайт не читает. Отправьте фото ИИ вместе с промтом: он под примером.'));
    if (!isAnki && !isWord && !/\.(xlsx|csv|tsv|txt|md|gift)$/i.test(f.name)) return setBad(anki ? tr('Choose .xlsx, .docx, .csv, .tsv, .txt, .apkg or .colpkg.', 'Выберите .xlsx, .docx, .csv, .tsv, .txt, .apkg или .colpkg.') : tr('Choose .xlsx, .docx, .csv, .tsv or .txt.', 'Выберите .xlsx, .docx, .csv, .tsv или .txt.'));
    setReading(true); setBad('');
    try {
      const photos: Photos = new Map(), docx = isWord ? await import('../import-docx.ts').catch(noPart) : null, word = docx?.docxText(await f.arrayBuffer());
      word?.files.forEach((file, name) => photos.set(name, file));
      // Only a quiz has right answers.
      const seen = word && !anki ? docx!.starredByLook(word) : null;
      const got = word ? seen?.text ?? word.text : isAnki ? await (await import('../import-anki.ts').catch(noPart)).ankiDeck(f, photos, [tr('Name', 'Название'), tr('Description', 'Описание'), tr('Photo', 'Фото')], anki) : await sheetRows(f, photos, column, answers);
      if (!got.trim()) return setBad(word?.photos ? tr('There is no text in this document, only photos.', 'В этом документе нет текста, только фото.') : tr('The file is empty.', 'Файл пустой.'));
      setNote([seen?.marked && tr('Answers that stand out in the document are marked as correct. Check them.', 'Верными отмечены варианты, выделенные в документе. Проверьте их.'),
        word?.photos && tr(`Pictures that could not be copied: ${word.photos}. Add them in the editor.`, `Не удалось скопировать картинок: ${word.photos}. Добавьте их в редакторе.`)].filter(Boolean).join(' '));
      setText(got); read.current = {file: f, text: got};
      setEmbedded(photos);
    } catch (e) {
      const why = (e as Error).message;
      setBad(why === NO_PART ? navigator.onLine ? tr('The site has been updated. Save your work and reload the page.', 'Сайт обновился. Сохраните изменения и обновите страницу.') : tr('No connection. Try again.', 'Нет соединения. Попробуйте ещё раз.') : isAnki ? why === 'too big' ? tr('The Anki file is too big. Export one deck, or export it without media.', 'Файл Anki слишком большой. Экспортируйте одну колоду или уберите медиафайлы.') : why === 'empty' ? tr('There are no cards in this Anki file.', 'В этом файле Anki нет карточек.') : tr('Cannot read the Anki file. Try to export the deck again.', 'Не удалось прочитать файл Anki. Экспортируйте колоду ещё раз.') : isWord ? tr('Cannot read the document. Open it, copy the text and paste it here.', 'Не удалось прочитать документ. Откройте его, скопируйте текст и вставьте сюда.') : tr('Cannot read the table.', 'Не удалось прочитать таблицу.'));
    } finally { setReading(false); }
  };
  // A file that was dropped on the editor.
  useEffect(() => { if (typeof start !== 'string') void load(start); }, []);
  return {leave, text, setText, bad, setBad, note, setNote, reading, embedded, local, load};
}
export type ImportFiles = ReturnType<typeof useImportFiles>;

export const photoError = (name: string) => tr(`Photo not found: ${name}`, `Фото не найдено: ${name}`);

export function ImportInput({files, label, hint, locked, wrong, anki, more}: {/** Other places to take from. */ more?: ReactNode; files: ImportFiles; label: string; /** What may be pasted. */ hint: string; locked: boolean; wrong?: string; /** Files of Anki are welcome. */ anki?: boolean}) {
  const table = useRef<HTMLInputElement>(null);
  const {text, setText, bad, setBad, note, setNote} = files;
  const error = bad || wrong, small = useMemo(() => smallIn(text), [text]);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    if (locked) return;
    if (e.dataTransfer.files.length === 1) void files.load(e.dataTransfer.files[0]);
    else if (e.dataTransfer.files.length) setBad(tr('Drop one file at a time.', 'Перетащите файлы по одному.'));
  };
  return <div className="part" onDragOver={(e) => e.preventDefault()} onDrop={drop}>
    <textarea className={`field paste ${error ? 'bad' : ''}`} aria-label={label} aria-invalid={!!error} placeholder={hint} value={text} disabled={locked} onChange={(e) => { setText(e.target.value); setBad(''); if (!e.target.value) setNote(''); }} />
    {error ? <p className="error" role="alert">{error}</p> : note && <p className="note" role="status">{note}</p>}
    {small.length > 0 && !locked && <p className="small-digits" role="status">{tr('Formulas can have small digits:', 'Индексы в формулах:')} {small.slice(0, 3).join(', ')}{small.length > 3 && '…'} <button type="button" className="link" onClick={() => setText(withSmall(text))}>{tr('Change', 'Исправить')}</button></p>}
    <div className="import-files"><button type="button" className="add line-btn" disabled={locked} onClick={() => table.current?.click()}><Icon data={FileArrowDown} size={20} />{tr('Choose file', 'Файл')}</button>{more}</div>
    <input ref={table} type="file" accept={`.csv,.txt,.tsv,.md,.gift,.xlsx,.docx${anki ? ',.apkg,.colpkg,application/octet-stream' : ''}`} hidden onChange={(e) => { void files.load(e.target.files?.[0]); e.target.value = ''; }} />
  </div>;
}

export const ownPhoto = (link: string) => { try { const x = new URL(link); return x.origin === location.origin && /^\/(uploads\/[a-f0-9-]{36}(-zoom)?\.(webp|jpg|png|gif)|img\/[a-z0-9-]+\.webp)$/.test(x.pathname) ? x.pathname : ''; } catch { return ''; } };
/** Links to photos become photos of the site; null: the link has no photo. */
export async function takeLinks(links: string[], step: (n: number) => void = () => {}) {
  // A photo of this very site, as in a table downloaded from it, is taken as it is.
  const got = new Map<string, string | null>(links.flatMap((u) => { const own = ownPhoto(u); return own ? [[u, own]] : []; }));
  links = links.filter((u) => !got.has(u)); step(got.size);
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
    if (!done.has(f)) done.set(f, await takePhoto(f).catch((e: ApiError) => { if (e.status === 0) throw e; return e; }));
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
  return <Photo className="pic" src={url} loading="lazy" />;
}

/** A photo inside a cell of an example. */
export const CellPic = ({name}: {name: string}) => <span className="mini"><Pic src={`/img/${name}.webp`} alt={tr('Photo', 'Фото')} /></span>;
/** Shown until there are rows: what the table looks like, the same table as a file, and a prompt for an AI chat that makes such a table. */
export function TableExample({file, head, rows, note}: {file: 'quiz' | 'deck'; head: string[]; rows: ReactNode[][]; note: string}) {
  const {lang} = useI18n();
  return <div className="table-example"><h3>{tr('Example', 'Пример')}</h3>
    <div className="scroll"><table><thead><tr>{head.map((t) => <th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={String(r[0])}>{r.map((t, i) => <td key={i}>{t}</td>)}</tr>)}</tbody></table></div>
    <p>{note}</p>
    <div className="links"><a className="link" href={`/templates/${file}-${lang === 'ru' ? 'ru' : 'en'}.xlsx`} download><Icon data={FileArrowDown} size={18} />{tr('Download example', 'Скачать пример')}</a>
      <button type="button" className="link" onClick={() => void copyAndSay((file === 'quiz' ? quizPrompt : deckPrompt)(tr))}><Icon data={Copy} size={18} />{tr('Copy a prompt for AI to generate the table', 'Скопировать промт для ИИ для генерации таблицы')}</button></div></div>;
}
/** Formulas are not drawn yet: the author sees it before the import, and may go on. */
export const LatexHint = () => <p className="quiz-hint">{tr('The text has LaTeX formulas. The site will show them as code.', 'В тексте есть формулы LaTeX. На сайте они будут видны кодом.')}</p>;
