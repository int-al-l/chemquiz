// Decks from Anki: .apkg and .colpkg, new and old. Such a file is a ZIP with a database of notes, a list of media and the media.
import {Decompress} from 'fzstd';
import {strFromU8, unzipSync} from 'fflate';
import {deckHead, sheetText} from './import.ts';
import {photo, photoKey, type Photos} from './import-photos.ts';
import {openSqlite} from './sqlite.ts';

const MB = 1024 ** 2, MAX_FILE = 200 * MB, MAX_DATA = 150 * MB;
/** `too big` and `empty` have their own words in the window. */
export class AnkiError extends Error {}

function unzstd(data: Uint8Array, max: number) {
  const parts: Uint8Array[] = [];
  let size = 0;
  const d = new Decompress((x) => { size += x.length; if (size > max) throw new AnkiError('too big'); parts.push(x); });
  // By pieces: a tiny file that unpacks into gigabytes is stopped on the way.
  for (let i = 0; i < data.length; i += 65536) d.push(data.subarray(i, i + 65536), i + 65536 >= data.length);
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** Numbers in the archive by the names in the notes. New files keep the list as protobuf: entries {1: name …} in their order. */
function mediaList(data: Uint8Array | undefined, modern: boolean) {
  const out = new Map<string, string>();
  if (!data?.length) return out;
  if (!modern) { for (const [n, name] of Object.entries(JSON.parse(strFromU8(data)) as Record<string, string>)) out.set(name, n); return out; }
  const b = unzstd(data, 20 * MB);
  const varint = (at: number): [number, number] => { let n = 0, k = 1; for (;;) { const x = b[at++]; n += (x & 127) * k; k *= 128; if (!(x >= 128)) return [n, at]; } };
  let at = 0, index = 0;
  while (at < b.length) {
    let tag: number, len: number;
    [tag, at] = varint(at); [len, at] = varint(at);
    if (tag !== 10) throw Error('Unknown media list');
    for (let i = at; i < at + len;) {
      let field: number, n: number;
      [field, i] = varint(i); [n, i] = varint(i);
      if (field === 10) out.set(strFromU8(b.subarray(i, i + n)), String(index));
      if (field % 8 === 2) i += n;
    }
    at += len; index++;
  }
  return out;
}

const DOWN = '₀₁₂₃₄₅₆₇₈₉', UP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const small = (s: string, digits: string, plus: string, minus: string) => s.replace(/\d/g, (d) => digits[Number(d)]).replace(/\+/g, plus).replace(/[-−–]/g, minus);
/** Words of a field without its markup; H<sub>2</sub>O stays a formula. */
export function ankiText(html: string) {
  return html.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '').replace(/\[(sound|anki:play):[^\]]*\]/g, '')
    .replace(/<sub>([\d+\-−–]+)<\/sub>/gi, (_, x: string) => small(x, DOWN, '₊', '₋')).replace(/<sup>([\d+\-−–]+)<\/sup>/gi, (_, x: string) => small(x, UP, '⁺', '⁻'))
    .replace(/<br\s*\/?>|<\/?(div|p|li|ul|ol|tr|h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#(x?)([\da-f]+);/gi, (_, x: string, n: string) => { const c = parseInt(n, x ? 16 : 10); return c <= 0x10ffff ? String.fromCodePoint(c) : ''; })
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/[^\S\n]+/g, ' ').replace(/ *\n\s*/g, '\n').trim();
}
const imagesOf = (html: string) => Array.from(html.matchAll(/<img\b[^>]*?\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi), (m) => (m[1] ?? m[2] ?? m[3] ?? '').replace(/&amp;/g, '&')).filter(Boolean);
const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

/** One note is one card; a text with gaps gives a card for every number, as in Anki. */
/** Name, description and photos: the first one, then the others if there are any. */
export function noteCards(fields: string[], names: string[]): string[][] {
  const [image = '', ...more] = [...new Set(fields.flatMap(imagesOf))].slice(0, 10);
  const gaps = fields.find((f) => new RegExp(CLOZE).test(f));
  if (gaps !== undefined) return [...new Set(Array.from(gaps.matchAll(CLOZE), (m) => m[1]))].map((n) => {
    const answers = [...new Set(Array.from(gaps.matchAll(CLOZE)).filter((m) => m[1] === n).map((m) => ankiText(m[2])))];
    return [answers.join(', '), ankiText(gaps.replace(CLOZE, (_, k: string, x: string) => (k === n ? '[…]' : x))), image, ...more];
  });
  const words = fields.map(ankiText), at = deckHead(names);
  let [name, about] = at ? [words[at.name] ?? '', words[at.description] ?? ''] : words;
  // An empty front: the first words of the note are the name. So a picture and its name behind it make a card with a photo.
  if (!name) [name = '', about = ''] = words.filter(Boolean);
  return name || about || image ? [[name ?? '', about ?? '', image, ...more]] : [];
}

/** The deck as a table in the import field, and its photos. */
export async function ankiDeck(file: File, photos: Photos, head: string[], limit: number): Promise<string> {
  if (file.size > MAX_FILE) throw new AnkiError('too big');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const take = (names: Set<string>, max: number) => { let sum = 0; return unzipSync(bytes, {filter: ({name, originalSize}) => { if (!names.has(name)) return false; sum += originalSize; if (sum > max) throw new AnkiError('too big'); return true; }}); };
  const files = take(new Set(['collection.anki21b', 'collection.anki21', 'collection.anki2', 'media']), MAX_DATA);
  // New files also carry an old database: it holds only a request to update Anki.
  const modern = !!files['collection.anki21b'];
  const data = modern ? unzstd(files['collection.anki21b'], MAX_DATA) : files['collection.anki21'] ?? files['collection.anki2'];
  if (!data) throw Error('Not an Anki file');
  const table = openSqlite(data);
  const names = new Map<number, string[]>();
  for (const {values: [type, ord, name]} of table('fields') ?? []) { const list = names.get(Number(type)) ?? []; list[Number(ord)] = String(name); names.set(Number(type), list); }
  if (!names.size) for (const {values} of table('col') ?? []) {
    const models = JSON.parse(String(values[9] || '{}')) as Record<string, {flds: {name: string; ord: number}[]}>;
    for (const [id, m] of Object.entries(models)) names.set(Number(id), [...m.flds].sort((a, b) => a.ord - b.ord).map((f) => f.name));
  }
  const rows = (table('notes') ?? []).sort((a, b) => a.rowid - b.rowid).flatMap(({values}) => noteCards(String(values[6] ?? '').split('\x1f'), names.get(Number(values[2])) ?? []));
  if (!rows.length) throw new AnkiError('empty');
  // Too many rows are refused by the window, so their photos are not needed.
  if (rows.length <= limit) {
    const media = mediaList(files.media, modern), wanted = new Map<string, string>();
    for (const r of rows) for (let k = 2; k < r.length; k++) {
      if (!r[k] || /^https?:/i.test(r[k])) continue;
      if (!media.has(r[k])) try { const x = decodeURIComponent(r[k]); if (media.has(x)) r[k] = x; } catch { /* a name with a plain % */ }
      const n = media.get(r[k]);
      if (n !== undefined) wanted.set(r[k], n);
    }
    const found = take(new Set(wanted.values()), MAX_DATA);
    let sum = 0;
    for (const [name, n] of wanted) if (found[n]) { const x = modern ? unzstd(found[n], MAX_DATA - sum) : found[n]; sum += x.length; photos.set(photoKey(name), photo(x, name)); }
  }
  const widest = Math.max(...rows.map((r) => r.length));
  return sheetText([[...head, ...Array.from({length: widest - 3}, (_, i) => `${head[2]} ${i + 2}`)], ...rows]);
}
