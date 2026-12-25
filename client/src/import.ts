import {workbookPhotos, type Photos} from './import-photos.ts';
// Lists of cards: rows pasted from Excel, Google Sheets or Numbers, .csv and .txt files, .xlsx files, Quizlet and Anki exports.
// Column A: term, B: definition, C: a photo. For a table with more columns see import-quiz.ts.
export interface Row {name: string; description: string; image: string; /** Line of the row in the text, from 1. */ line: number; /** The name or the description was too long and lost its end. */ cut?: boolean; /** No name says that the third column is a photo. */ loose?: boolean}
/** All cells of one row, cleaned from HTML. */
export interface RawRow {cells: string[]; line: number}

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
/** The row with the names: the first one, or a lower one when there are only titles above it. */
function headAt(rows: unknown[][]) {
  const filled = (r: unknown[]) => r.filter((c) => String(c ?? '').trim()).length;
  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const c = deckHead(rows[i]);
    if (c && (!i || filled(rows[i]) > 1)) return {i, c};
    if (filled(rows[i]) > 1) break;
  }
  return null;
}
export const deckPhotoColumn = (rows: unknown[][]) => { const h = headAt(rows); return h && h.c.image >= 0 ? h.c.image : 2; };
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

/** What an AI chat gives: a table drawn with |, words between ** and a block of code. Any other text stays as it was. */
export function unmark(text: string): string {
  const all = text.replace(/\r\n?/g, '\n').split('\n').filter((l) => !/^\s*```/.test(l)), full = all.filter((l) => l.trim());
  const row = /^\s*\|.*\|\s*$/;
  if (full.length > 1 && full.filter((l) => row.test(l)).length > full.length * .7 && full.some((l) => /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(l)))
    return full.filter((l) => row.test(l) && !/^[\s|:-]+$/.test(l)).map((l) => l.trim().slice(1, -1).replaceAll('\\|', '\u0001').split('|').map((c) => c.trim().replaceAll('\u0001', '|').replace(/\*\*(.+?)\*\*/g, '$1').replace(/<br\s*\/?>/gi, ' ')).join('\t')).join('\n');
  return all.length === text.split(/\r\n?|\n/).length ? text : all.join('\n');
}
/** Reads the cells and knows nothing about what they mean. Empty rows are left out, the others keep their line numbers. */
export function readCells(text: string): RawRow[] {
  const t = unmark(text.replace(/^\uFEFF/, '')).replace(/\r\n?/g, '\n');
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
    if (cells.some((x) => x.trim())) out.push({cells, line: at});
  }
  return out;
}
export const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
export const lines = (s: string) => s.replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').trim();

/** Notes written as text: «Term — what it is», one in a line, with or without numbers. They become two columns; a table stays as it is. */
export function unlist(text: string): string {
  const all = text.replace(/\r\n?/g, '\n').split('\n'), full = all.filter((l) => l.trim());
  if (!full.length || full.some((l) => /^\s*["#]/.test(l))) return text;
  const most = (r: RegExp, share: number) => full.filter((l) => r.test(l)).length >= full.length * share;
  // Numbers or dots before every line, and ** around the words of an AI chat.
  const start = /^\s*(?:\d+[.)]|[•*–—-])\s+/, bare = (full.length > 1 && most(start, .7) ? all.map((l) => l.replace(start, '')) : all).map((l) => l.replace(/\*\*(.+?)\*\*/g, '$1'));
  if (bare.some((l) => l.includes('\t')) || most(/;/, .5)) return bare.join('\n');
  const sep = most(/\S\s+[—–]\s+\S/, .7) ? /\s+[—–]\s+/ : most(/\S\s+-\s+\S/, 1) ? /\s+-\s+/ : full.length > 1 && most(/^[^=]+\s=\s[^=]+$/, 1) && !most(/^[^=]*,/, 1) ? /\s+=\s+/
    : full.length > 1 && most(/^[^:,]+:\s+\S/, 1) && (bare.join('\n') !== all.join('\n') || !most(/,/, 1)) ? /:\s+/ : null;
  // A term, under it its meaning, then an empty line.
  const pairs = bare.join('\n').trim().split(/\n\s*\n/).map((x) => x.split('\n'));
  if (!sep && pairs.length > 1 && pairs.every((x) => x.length === 2)) return pairs.map((x) => x.join('\t')).join('\n');
  return (sep ? bare.map((l) => l.trim().replace(sep, '\t')) : bare).join('\n');
}
const NAME = 200, LONG = 2000;
export function parseRows(text: string): Row[] {
  const raw = readCells(unlist(text)), head = headAt(raw.map((r) => r.cells));
  // «1 | Term | Meaning», «2 | …»: the first column only counts the rows.
  const n = (r?: RawRow) => (r && r.cells.filter((c) => c.trim()).length > 2 && /^\s*\d+\.?\s*$/.test(r.cells[0]) ? parseInt(r.cells[0]) : NaN), counts = !head && raw.length > 1 && raw.every((r, i) => n(r) === n(raw[0]) + i);
  const at = head?.c ?? (counts ? {name: 1, description: 2, image: 3} : USUAL);
  return (head ? raw.slice(head.i + 1) : raw).map(({cells, line}) => {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? '');
    const name = oneLine(cell(at.name)), description = lines(cell(at.description));
    return {name: name.slice(0, NAME), description: description.slice(0, LONG), image: cell(at.image).trim(), line, ...(!head && cell(at.image).trim() && {loose: true}), ...((name.length > NAME || description.length > LONG) && {cut: true})};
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

/** The reader of a file did not come: no connection, or the site has been updated since this page was opened. */
export const NO_PART = 'no part';
export const noPart = (): never => { throw new Error(NO_PART); };

/** `column` says where the photos of the table stand, from 0. */
export async function sheetRows(file: File, photos: Photos, column: (rows: unknown[][]) => number): Promise<string> {
  if (!/\.xlsx$/i.test(file.name)) {
    const b = await file.arrayBuffer();
    // Excel saves "Unicode text" in UTF-16, and a .csv in Russia in windows-1251.
    const [x, y] = new Uint8Array(b.slice(0, 2));
    if (x === 0xff && y === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (x === 0xfe && y === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', {fatal: true}).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
  }
  const {readSheet} = await import('read-excel-file/browser').catch(noPart);
  const bytes = await file.arrayBuffer();
  const rows = await readSheet(bytes);
  for (const [name, photo] of workbookPhotos(bytes, rows, column(rows))) photos.set(name, photo);
  return sheetText(rows);
}
