import {workbookPhotos, type Photos} from './import-photos.ts';
// Lists of cards: rows pasted from Excel, Google Sheets or Numbers, .csv and .txt files, .xlsx files, Quizlet and Anki exports.
// Column A: term, B: definition, C: a photo. For a table with more columns see import-quiz.ts.
export interface Row {name: string; description: string; image: string; /** The other photos of the card: columns «Фото 2», «Фото 3»… */ more?: string[]; /** Line of the row in the text, from 1. */ line: number; /** The name or the description was too long and lost its end. */ cut?: boolean; /** No name says that the third column is a photo. */ loose?: boolean}
/** All cells of one row, cleaned from HTML. */
/** The name of a photo that came inside a file, in the place where the photo was. */
export const INSIDE = /(?:Excel|Word)-\d+-\S+\.(?:png|jpe?g|webp|gif|avif|bmp)/gi;
/** The names of photos in a text, and the text without them. */
export const photosIn = (s: string): [string[], string] => { const all = s.match(INSIDE) ?? []; return all.length ? [all, s.replace(INSIDE, ' ').replace(/[^\S\n]{2,}/g, ' ').trim()] : [all, s]; };
export interface RawRow {cells: string[]; line: number}

// Names of columns that people really use; the first row with them is not a card.
const NAMES = /^(термины?|названи[ея]|имя|слов[оа]|карточк[аи]|вопросы?|понятие|лицевая сторона|terms?|names?|words?|cards?|title|front|questions?)$/;
const ABOUT = /^(определени[ея]|описани[ея]|значени[ея]|текст|перевод|ответы?|обратная сторона|definitions?|descriptions?|meanings?|text|translation|back|answers?)$/;
const PICTURE = /^(фото|фотографи[яи]|картинк[аи]|изображени[ея]|рисунок|photos?|pictures?|images?)( \(?(url|link|ссылка)\)?)?$/;
/** «Фото 2», "Photo 3": a card may have several. */
const MORE = /^(фото|фотография|картинка|изображение|рисунок|photo|picture|image) ?№? ?\d+$/, MOST = 10;
/** "A · Name", "NAME:" and "Name *" are all "name". */
export const headName = (c: unknown) => String(c ?? '').replace(/^\s*[A-Za-z]\s*·\s*/, '').replace(/[\s:*.]+$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
interface DeckColumns {name: number; description: number; image: number; more?: number[]}
const USUAL: DeckColumns = {name: 0, description: 1, image: 2};
/** With names the columns may stand in any order. A column without a name keeps its usual place, if that is free. */
export function deckHead(cells: unknown[]): DeckColumns | null {
  const names = cells.map(headName), at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const name = at(NAMES), about = at(ABOUT), numbered = names.flatMap((n, i) => (MORE.test(n) ? [i] : [])), picture = at(PICTURE) >= 0 ? at(PICTURE) : numbered.shift() ?? -1;
  if (name < 0 || (about < 0 && picture < 0 && !/^(термин|название|term|name)$/.test(names[name])) || (about < 0 && picture < 0 && names.some((n, i) => n && i !== name))) return null;
  const free = (i: number, ...used: number[]) => (used.includes(i) ? -1 : i);
  const description = about >= 0 ? about : free(1, name, picture);
  return {name, description, image: picture >= 0 ? picture : free(2, name, description), ...(numbered.length && {more: numbered.slice(0, MOST - 1)})};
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
/** The columns of the other photos. */
export const deckMoreColumns = (rows: unknown[][]) => headAt(rows)?.c.more ?? [];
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
  // The whole answer is copied, so there may be a few words above the table and under it, and a second table with the same head.
  if (full.length > 1 && full.filter((l) => row.test(l)).length > full.length * .4 && full.some((l) => /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(l)))
    return full.filter((l) => row.test(l) && !/^[\s|:-]+$/.test(l)).filter((l, i, t) => !i || l !== t[0]).map((l) => l.trim().slice(1, -1).replaceAll('\\|', '\u0001').split('|').map((c) => c.trim().replaceAll('\u0001', '|').replace(/\*\*(.+?)\*\*/g, '$1').replace(/<br\s*\/?>/gi, ' ')).join('\t')).join('\n');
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

/** «Термин: …» and under it «Определение: …», "Q: …" and "A: …". */
const ASKED = /^(?:q|question|вопрос|term|термин|word|слово|front|лицевая сторона|name|название)(?:\s*№?\s*\d+)?\s*[:.]\s*(.*)$/i, TOLD = /^(?:a|answer|ответ|definition|определение|meaning|значение|back|обратная сторона|description|описание|translation|перевод)\s*[:.]\s*(.*)$/i;
const cellOf = (x: string) => (/["\n]/.test(x) ? `"${x.replaceAll('"', '""')}"` : x);
/** Cards that take several lines each: a name and all that is said under it. Null when the text is written another way. */
function parts(all: string[]): string | null {
  const cards: {name: string; about: string[]; at: number}[] = [], last = () => cards.at(-1);
  const full = all.map((l, at) => ({l: l.replace(/\*\*(.+?)\*\*/g, '$1').trim(), raw: l, at})).filter((x) => x.l), took = (n: number) => cards.length >= n && cards.every((c) => c.name && c.about.length);
  const asked = full.filter((x) => ASKED.test(x.l)).length, told = full.filter((x) => TOLD.test(x.l)).length;
  if (asked && asked === told && ASKED.test(full[0].l)) {
    let answered = true;
    for (const {l, at} of full) {
      const q = ASKED.exec(l), a = TOLD.exec(l);
      if (q && answered) { cards.push({name: q[1], about: [], at}); answered = false; } else if (a && !answered) { if (a[1]) last()!.about.push(a[1]); answered = true; } else if (answered) last()!.about.push(l); else last()!.name = `${last()!.name} ${l}`.trim();
    }
    if (took(1)) return put();
  }
  // «### Term» of an AI chat or a note, and the text under it.
  const level = (l: string) => /^(#{1,6})\s+\S/.exec(l)?.[1].length ?? 0, levels = full.map((x) => level(x.l)).filter(Boolean), often = (n: number) => levels.filter((x) => x === n).length, most = [1, 2, 3, 4, 5, 6].reduce((a, b) => (often(b) > often(a) ? b : a));
  if (levels.length > 1) {
    cards.length = 0;
    for (const {l, at} of full) if (level(l) === most) cards.push({name: l.replace(/^#+\s+/, ''), about: [], at}); else if (!level(l)) last()?.about.push(l);
    if (took(2)) return put();
  }
  // «1. Term» and under it lines with dashes or none.
  const n = (x: {raw: string}) => Number(/^(\d+)[.)]\s+\S/.exec(x.raw)?.[1] ?? 0), starts = full.filter(n);
  if (starts.length > 1 && starts.every((x, i) => !i || n(x) === n(starts[i - 1]) + 1)) {
    cards.length = 0;
    for (const x of full) if (n(x)) cards.push({name: x.l.replace(/^\d+[.)]\s+/, ''), about: [], at: x.at}); else last()?.about.push(x.l);
    if (took(2)) return put();
  }
  // A term, under it its meaning in one line or more, then an empty line.
  cards.length = 0;
  all.forEach((l, at) => { if (!l.trim()) return; if (!at || !all[at - 1].trim()) cards.push({name: l.replace(/\*\*(.+?)\*\*/g, '$1').trim(), about: [], at}); else last()!.about.push(l.replace(/\*\*(.+?)\*\*/g, '$1').trim()); });
  return took(2) && cards.every((c) => c.name.length <= 200) ? put() : null;
  /** The rows keep their places, so that a remark about line 7 is about line 7 of the text. */
  function put() { const rows = Array<string>(all.length).fill(''); for (const c of cards) rows[c.at] = [c.name, c.about.length > 1 ? c.about.join('\n') : c.about[0].replace(/^[•*–—-]\s+/, '')].map(cellOf).join('\t'); return joined(rows); }
}
/** A cell of several lines stands in place of the empty ones under it. */
const joined = (rows: string[]) => { let spare = 0; return rows.filter((r) => { if (r) { spare = r.split('\n').length - 1; return true; } return spare-- <= 0; }).join('\n'); };
/** Signs between a term and its meaning, and how many of the lines should have one. */
const SIGNS: {is: RegExp; at: RegExp; share: number; many?: boolean; not?: RegExp}[] = [
  {is: /\S\s+[—–]\s+\S/, at: /\s+[—–]\s+/, share: .7}, {is: /\S\s+-\s+\S/, at: /\s+-\s+/, share: 1}, {is: /\S\s*::\s*\S/, at: /\s*::\s*/, share: 1, many: true},
  // An equation of a reaction has an arrow too.
  {is: /\S\s*(?:→|⇒|➔|➜|⟶|=>|->)\s*\S/, at: /\s*(?:→|⇒|➔|➜|⟶|=>|->)\s*/, share: 1, many: true, not: /\s\+\s/}, {is: /^[^=]+\s=\s[^=]+$/, at: /\s+=\s+/, share: 1, many: true, not: /^[^=]*,/},
  {is: /^[^:,]+:\s+\S/, at: /:\s+/, share: 1, many: true}, {is: /^[^|]*\S\s*\|\s*\S[^|]*(?:\|[^|]*)?$/, at: /\s*\|\s*/, share: 1, many: true}, {is: /^\s*\S+(?:\s{1,2}\S+)*\s{3,}\S/, at: /\s{3,}/, share: 1, many: true},
];
/** Notes written as text: «Term — what it is», one in a line, with or without numbers. They become two columns; a table stays as it is. `loose`: cards of several lines are looked for too. */
export function unlist(source: string, loose = true): string {
  const text = unmark(source);
  const all = text.replace(/\r\n?/g, '\n').split('\n'), full = all.filter((l) => l.trim());
  if (!full.length || full.some((l) => /^\s*"/.test(l) || /^#[^\s#]/.test(l))) return text;
  // Numbers or dots before every line, and ** around the words of an AI chat.
  const start = /^\s*(?:\d+[.)]|[•*–—-])\s+/, bare = (full.length > 1 && full.filter((l) => start.test(l)).length >= full.length * .7 ? all.map((l) => l.replace(start, '')) : all).map((l) => l.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)\*([^*\s](?:[^*]*[^*\s])?)\*(?=[\s:.,;]|$)/g, '$1$2'));
  if (bare.some((l) => l.includes('\t')) || full.filter((l) => l.includes(';')).length >= full.length * .5) return bare.join('\n');
  const whole = loose ? parts(all) : null, labelled = !!whole && ASKED.test(full[0].replaceAll('*', '').trim());
  if (labelled) return whole;
  for (const {is, at, share, many, not} of SIGNS) {
    // A line that goes on in small letters belongs to the one above it; a title above the list is left out.
    const lines = [...bare]; let up = -1;
    lines.forEach((l, i) => { if (!l.trim()) return; if (is.test(l)) up = i; else if (up >= 0 && bare[i - 1].trim() && /^\s*[\p{Ll}(,;]/u.test(l)) { lines[up] += ` ${l.trim()}`; lines[i] = ''; } });
    const title = lines.findIndex((l) => l.trim());
    if (title >= 0 && !is.test(lines[title]) && !lines[title + 1]?.trim() && lines.filter((l) => is.test(l)).length > 1) lines[title] = '';
    const now = lines.filter((l) => l.trim()), fit = (r: RegExp) => now.filter((l) => r.test(l)).length;
    if (now.length <= (many ? 1 : 0) || fit(is) < now.length * share || (not && fit(not))) continue;
    // «Закон: Ома, U = IR»: a table with commas has colons too.
    if (at.source === ':\\s+' && bare.join('\n') === all.join('\n') && now.every((l) => l.includes(',')) ) continue;
    return lines.map((l) => (at.source === '\\s*\\|\\s*' ? l.trim().replaceAll(/\s*\|\s*/g, '\t') : l.trim().replace(at, '\t'))).join('\n');
  }
  if (whole) return whole;
  const pairs = bare.join('\n').trim().split(/\n\s*\n/).map((x) => x.split('\n'));
  return pairs.length > 1 && pairs.every((x) => x.length === 2) ? pairs.map((x) => x.join('\t')).join('\n') : bare.join('\n');
}
const NAME = 200, LONG = 2000;
/** «Meaning — term»: the two columns change places. */
export const swapRows = (rows: Row[]): Row[] => rows.map((r) => { const name = r.description.replace(/\s*\n\s*/g, ' '); return {...r, name: name.slice(0, NAME), description: r.name, ...(name.length > NAME && {cut: true})}; });
/** A picture in a line of its own goes to the line above it, or to the one below when the text begins with a picture. */
function tucked(text: string): string {
  const all = text.split(/\r?\n/), only = (l: string) => { const [names, rest] = photosIn(l); return names.length > 0 && !rest; }, full = all.filter((l) => l.trim());
  if (text.includes('\t') || !full.some(only) || full.every(only)) return text;
  const out: string[] = [], below = only(full[0]); let wait = '';
  for (const l of all) if (only(l)) { if (below) wait += ` ${l.trim()}`; else { let k = out.length - 1; while (k > 0 && !out[k].trim()) k--; out[k] += ` ${l.trim()}`; } } else if (wait && l.trim()) { out.push(l + wait); wait = ''; } else out.push(l);
  return out.join('\n') + wait;
}
export function parseRows(source: string, loose = true): Row[] {
  const text = tucked(source), raw = readCells(unlist(text, loose)), head = headAt(raw.map((r) => r.cells));
  // «1 | Term | Meaning», «2 | …»: the first column only counts the rows.
  const n = (r?: RawRow) => (r && r.cells.filter((c) => c.trim()).length > 2 && /^\s*\d+\.?\s*$/.test(r.cells[0]) ? parseInt(r.cells[0]) : NaN), counts = !head && raw.length > 1 && raw.every((r, i) => n(r) === n(raw[0]) + i);
  const at = head?.c ?? (counts ? {name: 1, description: 2, image: 3} : USUAL);
  const held: Row[] = [];
  for (const {cells: all, line} of head ? raw.slice(head.i + 1) : raw) {
    // Photos of a Word document stand anywhere: in a cell of their own, in the text or in a line under it.
    const inside = all.map(photosIn), names = inside.flatMap(([n], i) => (i === at.image && !inside[i][1] ? [] : n));
    const cells = names.length ? inside.flatMap(([n, rest], i) => (!head && n.length && !rest && i !== at.image ? [] : [i === at.image && n.length && !rest ? n[0] : rest])) : all;
    held.push(rowOf(cells, line, names));
  }
  return held;
  function rowOf(cells: string[], line: number, names: string[]): Row {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? '');
    const name = oneLine(cell(at.name)), description = lines(cell(at.description)), own = cell(at.image).trim(), photos = own ? names : names.slice(1), more = [...('more' in at ? at.more ?? [] : []).map((i) => cell(i).trim()).filter(Boolean), ...photos], image = own || names[0] || '';
    return {name: name.slice(0, NAME), description: description.slice(0, LONG), image, ...(more.length && {more}), line, ...(!head && own && !names.includes(own) && {loose: true}), ...((name.length > NAME || description.length > LONG) && {cut: true})};
  }
}

/** A sentence copied from a PDF comes in several lines: it is not a list. */
export const wrapped = (text: string) => { const l = text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); return l.length > 1 && !text.includes('\t') && l.slice(0, -1).every((x) => x.length >= 25) && l.slice(1).every((x) => /^[^\p{Lu}\d*+•–—-]/u.test(x)); };
/** A list pasted into the name of one card: a table, «term — meaning», or a column of names. */
export function pastedCards(text: string) {
  if (wrapped(text)) return false;
  const rows = parseRows(text, false).filter((r) => r.name || r.image);
  return rows.length > 1 && (unlist(text, false).includes('\t') || text.split('\n').every((l) => l.trim().length <= 70)) && (rows.filter((r) => r.description || r.image).length > 1 || rows.length > 2);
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
export async function sheetRows(file: File, photos: Photos, column: (rows: unknown[][]) => number, answers: (rows: unknown[][]) => number[] = () => []): Promise<string> {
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
  for (const [name, photo] of workbookPhotos(bytes, rows, column(rows), answers(rows))) photos.set(name, photo);
  return sheetText(rows);
}
