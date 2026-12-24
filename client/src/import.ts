import {workbookPhotos, type Photos} from './import-photos.ts';
// Lists of cards: rows pasted from Excel, Google Sheets or Numbers, .csv and .txt files, .xlsx files, Quizlet and Anki exports.
// Column A: term, B: definition, C: a photo. For a table with more columns see import-quiz.ts.
export interface Row {name: string; description: string; image: string; /** Line of the row in the text, from 1. */ line: number}
/** All cells of one row, cleaned from HTML. */
export interface RawRow {cells: string[]; line: number; html: boolean}

// Names of columns that people really use; the first row with them is not a card.
const NAMES = /^(термины?|названи[ея]|имя|слов[оа]|карточк[аи]|вопросы?|понятие|лицевая сторона|terms?|names?|words?|cards?|title|front|questions?)$/;
const ABOUT = /^(определени[ея]|описани[ея]|значени[ея]|текст|перевод|ответы?|обратная сторона|definitions?|descriptions?|meanings?|text|translation|back|answers?)$/;
const PICTURE = /^(фото|фотографи[яи]|картинк[аи]|изображени[ея]|рисунок|photos?|pictures?|images?)( \(?(url|link|ссылка)\)?)?$/;
/** "A · Name", "NAME:" and "Name *" are all "name". */
export const headName = (c: unknown) => String(c ?? '').replace(/^\s*[A-Za-z]\s*·\s*/, '').replace(/[\s:*.]+$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
interface DeckColumns {name: number; description: number; image: number}
const USUAL: DeckColumns = {name: 0, description: 1, image: 2};
/** With names the columns may stand in any order. A column without a name keeps its usual place, if that is free. */
export function deckHead(cells: unknown[]): DeckColumns | null {
  const names = cells.map(headName), at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const name = at(NAMES), about = at(ABOUT), picture = at(PICTURE);
  if (name < 0 || (about < 0 && picture < 0 && !/^(термин|название|term|name)$/.test(names[name])) || (about < 0 && picture < 0 && names.some((n, i) => n && i !== name))) return null;
  const free = (i: number, ...used: number[]) => (used.includes(i) ? -1 : i);
  const description = about >= 0 ? about : free(1, name, picture);
  return {name, description, image: picture >= 0 ? picture : free(2, name, description)};
}
export const deckPhotoColumn = (rows: unknown[][]) => { const c = rows.length ? deckHead(rows[0]) : null; return c && c.image >= 0 ? c.image : 2; };
const ANKI_SEP: Record<string, string> = {tab: '\t', comma: ',', semicolon: ';', space: ' ', pipe: '|', colon: ':'};
export const isLink = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** Anki puts <br> for a new line and may keep other tags and entities. */
const plain = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Cells of one line from position i; quotes work as in CSV (RFC 4180): "a; b" is one cell and may hold line breaks. */
function cellsAt(t: string, i: number, sep: string): [string[], number] {
  const cells: string[] = [];
  let cell = '';
  for (let start = true; ; i++) {
    const ch = t[i];
    if (start && ch === '"') {
      const close = closing(t, i + 1, sep);
      if (close > 0) { cell = t.slice(i + 1, close).replaceAll('""', '"'); i = close; start = false; continue; }
    }
    if (ch === undefined || ch === '\n') { cells.push(cell); return [cells, i + 1]; }
    if (ch === sep) { cells.push(cell); cell = ''; start = true; continue; }
    cell += ch; start = false;
  }
}
/** End of a quoted cell, or -1 when the quote is just a character in the text. */
function closing(t: string, from: number, sep: string) {
  for (let i = from; i < t.length; i++) {
    if (t[i] !== '"') continue;
    if (t[i + 1] === '"') { i++; continue; }
    return t[i + 1] === undefined || t[i + 1] === '\n' || t[i + 1] === sep ? i : -1;
  }
  return -1;
}
/** A tab, then a semicolon, then a comma: the first that the first row has, not counting quoted cells. */
function separator(line: string) {
  const bare = line.replace(/"(?:[^"]|"")*"/g, '');
  return bare.includes('\t') ? '\t' : bare.includes(';') ? ';' : bare.includes(',') ? ',' : '\t';
}

/** Reads the cells and knows nothing about what they mean. Empty rows are left out, the others keep their line numbers. */
export function readCells(text: string): RawRow[] {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  let i = 0, line = 1, sep = '', html = false;
  // Anki "Notes in Plain Text": lines with # at the start say how the rest is written.
  const skip = new Set<number>();
  while (t[i] === '#') {
    const end = t.indexOf('\n', i), head = t.slice(i + 1, end < 0 ? t.length : end).trim();
    const [k, v = ''] = head.split(':').map((x) => x.trim());
    if (k === 'separator') sep = ANKI_SEP[v.toLowerCase()] ?? v[0] ?? '';
    if (k === 'html') html = v === 'true';
    const col = /^(notetype|deck|guid|tags) column$/.exec(k);
    if (col && Number(v) > 0) skip.add(Number(v) - 1);
    i = end < 0 ? t.length : end + 1; line++;
  }
  if (!sep) sep = separator(t.slice(i, t.indexOf('\n', i) < 0 ? t.length : t.indexOf('\n', i)));
  const out: RawRow[] = [];
  while (i < t.length) {
    const at = line;
    const [all, next] = cellsAt(t, i, sep);
    line += (t.slice(i, Math.min(next, t.length)).match(/\n/g) ?? []).length;
    i = next;
    const cells = all.filter((_, k) => !skip.has(k)).map((c) => (html || /<br\s*\/?>|<\/?(b|i|u|div|span|p)\b/i.test(c) ? plain(c) : c));
    if (cells.some((x) => x.trim())) out.push({cells, line: at, html: html || /<br/i.test(all.join(''))});
  }
  return out;
}
export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
export const lines = (s: string, html: boolean) => (html ? s : s.replace(/\n/g, ' ')).replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim();

export function parseRows(text: string): Row[] {
  const raw = readCells(text), head = raw.length ? deckHead(raw[0].cells) : null, at = head ?? USUAL;
  return (head ? raw.slice(1) : raw).map(({cells, line, html}) => {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? '');
    return {name: oneLine(cell(at.name)).slice(0, 200), description: lines(cell(at.description), html).slice(0, 2000), image: cell(at.image).trim(), line};
  });
}

/** A row becomes a card when it has a term or a link to a picture. */
/** A row without a name and a photo gives no card. */
export const usable = (r: Row) => !!r.name || !!r.image;

/** The first sheet of an .xlsx file as tab-separated text, so that it is read the same way as a pasted table. */
export function sheetText(rows: unknown[][]): string {
  const q = (v: unknown) => { const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ''); return /["\n\t]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return rows.map((r) => Array.from(r, q).join('\t').replace(/\t+$/, '')).join('\n');
}

/** `column` says where the photos of the table stand, from 0. */
export async function sheetRows(file: File, photos: Photos, column: (rows: unknown[][]) => number): Promise<string> {
  if (!/\.xlsx$/i.test(file.name)) {
    const b = await file.arrayBuffer();
    // UTF-8; Excel in Russia saves .csv in windows-1251.
    try { return new TextDecoder('utf-8', {fatal: true}).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
  }
  const {readSheet} = await import('read-excel-file/browser');
  const bytes = await file.arrayBuffer();
  const rows = await readSheet(bytes);
  for (const [name, photo] of workbookPhotos(bytes, rows, column(rows))) photos.set(name, photo);
  return sheetText(rows);
}
