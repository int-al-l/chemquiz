// The text of a Word document, as it would come by copying: with the numbers of lists, which are not in the text itself, and with tables.
import {strFromU8, unzipSync} from 'fflate';
import {sheetText} from './import.ts';
import {photo, photoKey} from './import-photos.ts';
import type {Photos} from './import-photos.ts';
import {parseQuiz} from './import-quiz.ts';

interface Tag {name: string; at: Record<string, string>; kids: (Tag | string)[]}
const plain = (s: string) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => (hex || dec ? String.fromCodePoint(parseInt(hex ?? dec, hex ? 16 : 10)) : ({amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"} as Record<string, string>)[name] ?? all));
/** Names without prefixes: they differ between Word and other editors. */
function tree(xml: string): Tag {
  const root: Tag = {name: '', at: {}, kids: []}, open = [root];
  for (const [, end, name, rest, alone, text] of xml.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w:.-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g)) {
    if (text !== undefined) open.at(-1)!.kids.push(plain(text));
    else if (end) { if (open.length > 1) open.pop(); }
    else {
      const tag: Tag = {name: name.replace(/^.*:/, ''), at: {}, kids: []};
      for (const [, key, a, b] of rest.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) tag.at[key.replace(/^.*:/, '')] = plain(a ?? b);
      open.at(-1)!.kids.push(tag);
      if (!alone) open.push(tag);
    }
  }
  return root;
}
const tags = (t: Tag | undefined, name?: string) => (t?.kids ?? []).filter((k): k is Tag => typeof k !== 'string' && (!name || k.name === name));
const find = (t: Tag | undefined, ...path: string[]): Tag | undefined => path.reduce<Tag | undefined>((x, name) => tags(x, name)[0], t);
const val = (t: Tag | undefined, ...path: string[]) => find(t, ...path)?.at.val;

// Formulas: H₂O and SO₄²⁻ keep their small digits when every sign has a small one.
const small = (from: string, to: string) => { const map = new Map([...from].map((c, i) => [c, [...to][i]])); return (s: string) => ([...s].every((c) => map.has(c)) ? [...s].map((c) => map.get(c)).join('') : s); };
const low = small('0123456789+-−–()nx', '₀₁₂₃₄₅₆₇₈₉₊₋₋₋₍₎ₙₓ'), high = small('0123456789+-−–()n', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻⁽⁾ⁿ');
/** Letters of the font Symbol, and ticks of Wingdings. */
const SYMBOL = new Map<number, string>([...[...'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ'].map((c, i): [number, string] => [0x41 + i, c]), ...[...'αβχδεφγηιϕκλμνοπθρστυϖωξψζ'].map((c, i): [number, string] => [0x61 + i, c]),
  [0xb0, '°'], [0xb1, '±'], [0xb4, '×'], [0xb7, '•'], [0xd7, '⋅'], [0xae, '→'], [0xac, '←'], [0xab, '↔'], [0xde, '⇒'], [0xdb, '⇔'], [0xa3, '≤'], [0xb3, '≥'], [0xb9, '≠'], [0xbb, '≈'], [0xa5, '∞'], [0xd6, '√'], [0x2d, '−'], [0x2b, '+'], [0x3d, '=']]);
const TICKS = new Map([[0xfc, '✔'], [0xfe, '☑'], [0xa8, '☐'], [0x6f, '☐'], [0xe0, '→']]);
const symbol = (code: number, font = '') => (/wingdings/i.test(font) ? TICKS : SYMBOL).get(code & 0xff) ?? '';

const LATIN = 'abcdefghijklmnopqrstuvwxyz', RUSSIAN = 'абвгдежзиклмнопрстуфхцчшщыэюя';
const letter = (n: number, all: string) => all[(n - 1) % all.length].repeat(Math.ceil(n / all.length));
const roman = (n: number) => ([[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as [number, string][]).reduce((s, [v, c]) => { while (n >= v) { s += c; n -= v; } return s; }, '');
const counted = (n: number, how = 'decimal') => (n < 1 ? String(n) : how === 'lowerLetter' ? letter(n, LATIN) : how === 'upperLetter' ? letter(n, LATIN).toUpperCase() : how === 'russianLower' ? letter(n, RUSSIAN) : how === 'russianUpper' ? letter(n, RUSSIAN).toUpperCase()
  : how === 'lowerRoman' ? roman(n) : how === 'upperRoman' ? roman(n).toUpperCase() : String(n));

/** What may set a right answer apart, the strongest first. While the text is put together, a run that has something of it starts with a sign that says what, and ends with a sign for nothing. */
const LOOKS = [1, 2, 4, 8], [LIGHT, COLOR, LINE, BOLD] = LOOKS, SIGN = 0xe100, SIGNS = /[\ue100-\ue10f]/g;
const bare = (s: string) => s.replace(SIGNS, '');
/** Black, white and grey are colours of an ordinary text. */
const vivid = (c = '') => /^[\da-f]{6}$/i.test(c) && ((x) => Math.max(...x) - Math.min(...x) > 60)([0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
const on = (t: Tag | undefined) => !!t && !/^(0|false|none|off)$/.test(t.at.val ?? '');
const lookOf = (p: Tag | undefined) => (on(find(p, 'highlight')) || vivid(find(p, 'shd')?.at.fill) ? LIGHT : 0) | (vivid(val(p, 'color')) ? COLOR : 0) | (on(find(p, 'u')) ? LINE : 0) | (on(find(p, 'b')) ? BOLD : 0);

export interface WordText {text: string; /** What each character of the text looks like. */ looks: number[]; /** Pictures by the names that stand in the text in their places. */ files: Photos; /** How many pictures could not be taken: old drawings and objects of other programs. */ photos: number}
export function docxText(bytes: ArrayBuffer): WordText {
  if (bytes.byteLength > 100 * 1024 ** 2) throw Error('Document too large');
  let size = 0;
  const files = unzipSync(new Uint8Array(bytes), {filter: ({name, originalSize}) => { if (!/^(word\/[^/]+\.xml|(?:word\/)?_rels\/[^/]*\.rels|word\/media\/[^/]+)$/i.test(name)) return false; size += originalSize; if (originalSize > 60 * 1024 ** 2 || size > 200 * 1024 ** 2) throw Error('Document too large'); return true; }});
  const main = tags(find(tree(files['_rels/.rels'] ? strFromU8(files['_rels/.rels']) : ''), 'Relationships'), 'Relationship').find((r) => r.at.Type?.endsWith('/officeDocument'))?.at.Target?.replace(/^\//, '') ?? 'word/document.xml';
  const part = (name: string, root: string) => find(files[name] ? tree(strFromU8(files[name])) : undefined, root);
  const body = find(part(main, 'document'), 'body');
  if (!body) throw Error('Not a document');

  // ---- numbers of lists
  const numbering = part('word/numbering.xml', 'numbering');
  const levels = (t: Tag) => new Map(tags(t, 'lvl').map((l) => [Number(l.at.ilvl), {start: Number(val(l, 'start') ?? 1), how: val(l, 'numFmt'), text: val(l, 'lvlText') ?? ''}]));
  const kinds = new Map(tags(numbering, 'abstractNum').map((a) => [a.at.abstractNumId, levels(a)]));
  const lists = new Map(tags(numbering, 'num').map((n) => [n.at.numId, {kind: val(n, 'abstractNumId') ?? '', from: new Map(tags(n, 'lvlOverride').flatMap((o): [number, number][] => { const s = val(o, 'startOverride'); return s === undefined ? [] : [[Number(o.at.ilvl), Number(s)]]; }))}]));
  const styles = new Map(tags(part('word/styles.xml', 'styles'), 'style').map((s) => [s.at.styleId, s]));
  const counts = new Map<string, number[]>(), begun = new Set<string>();
  const styled = (id: string | undefined, what: 'numId' | 'ilvl', deep = 0): string | undefined => { const s = id === undefined || deep > 10 ? undefined : styles.get(id); return s && (val(s, 'pPr', 'numPr', what) ?? styled(val(s, 'basedOn'), what, deep + 1)); };
  const numberOf = (p: Tag) => {
    const props = find(p, 'pPr'), style = val(props, 'pStyle'), id = val(props, 'numPr', 'numId') ?? styled(style, 'numId'), at = Number(val(props, 'numPr', 'ilvl') ?? styled(style, 'ilvl') ?? 0);
    const list = id ? lists.get(id) : undefined, kind = list && kinds.get(list.kind), level = kind?.get(at);
    if (!list || !level) return '';
    if (level.how === 'bullet') return '• ';
    const now = counts.get(list.kind) ?? []; counts.set(list.kind, now);
    if (!begun.has(id!)) { begun.add(id!); for (const [k, start] of list.from) now[k] = start - 1; }
    now[at] = (now[at] ?? level.start - 1) + 1; now.length = at + 1;
    const text = level.how === 'none' ? '' : level.text.replace(/%(\d)/g, (_, k) => { const l = kind!.get(k - 1); return counted(now[k - 1] ?? l?.start ?? 1, l?.how); });
    return text && `${text} `;
  };

  // ---- text
  let photos = 0, taken = 0;
  const pictures: Photos = new Map(), links = new Map(tags(part(main.replace(/([^/]+)$/, '_rels/$1.rels'), 'Relationships'), 'Relationship').map((r) => [r.at.Id, new URL(r.at.Target ?? '', `https://docx.local/${main}`).pathname.slice(1)]));
  const first = (t: Tag, name: string): Tag | undefined => { for (const k of tags(t)) { const x = k.name === name ? k : first(k, name); if (x) return x; } };
  /** The name of a picture stands in the text where the picture was. */
  const pictureOf = (t: Tag) => {
    const path = links.get(first(t, 'blip')?.at.embed ?? first(t, 'imagedata')?.at.id ?? '') ?? '';
    if (!/\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(path) || !files[path]) { photos++; return ''; }
    const name = `Word-${++taken}-${path.split('/').pop()!.replace(/\s/g, '')}`;
    pictures.set(photoKey(name), photo(files[path], name));
    return ` ${name} `;
  };
  const kids = (t: Tag | undefined): string => (t?.kids ?? []).map((k) => (typeof k === 'string' ? '' : inline(k))).join('');
  const inline = (t: Tag): string => {
    switch (t.name) {
      case 't': return t.kids.filter((k) => typeof k === 'string').join('').replace(/[\uf020-\uf0ff]/g, (c) => symbol(c.charCodeAt(0)) || c);
      case 'tab': case 'ptab': return '\t';
      case 'br': case 'cr': return '\n';
      case 'noBreakHyphen': return '-';
      case 'sym': return symbol(parseInt(t.at.char ?? '', 16), t.at.font);
      case 'drawing': case 'pict': case 'object': return pictureOf(t);
      // The same picture for a new Word and for an old one.
      case 'AlternateContent': return kids(tags(t)[0]);
      case 'pPr': case 'rPr': case 'del': case 'moveFrom': case 'instrText': return '';
      case 'r': { if (find(t, 'rPr', 'vanish') && val(t, 'rPr', 'vanish') !== '0') return ''; const props = find(t, 'rPr'), shift = val(props, 'vertAlign'), all = kids(t), text = shift === 'subscript' ? low(all) : shift === 'superscript' ? high(all) : all, look = lookOf(props) | lookOf(find(styles.get(val(props, 'rStyle') ?? ''), 'rPr'));
        return look && text.trim() ? String.fromCharCode(SIGN + look) + text + String.fromCharCode(SIGN) : text; }
      // Formulas of the editor of equations
      case 'sSub': return kids(find(t, 'e')) + low(kids(find(t, 'sub')));
      case 'sSup': return kids(find(t, 'e')) + high(kids(find(t, 'sup')));
      case 'sSubSup': return kids(find(t, 'e')) + low(kids(find(t, 'sub'))) + high(kids(find(t, 'sup')));
      case 'sPre': return high(kids(find(t, 'sup'))) + low(kids(find(t, 'sub'))) + kids(find(t, 'e'));
      case 'f': return `${kids(find(t, 'num'))}/${kids(find(t, 'den'))}`;
      case 'rad': return `√(${kids(find(t, 'e'))})`;
      default: return kids(t);
    }
  };
  const paragraph = (p: Tag) => {
    const text = numberOf(p) + kids(p);
    // After a number and between «а) …» and «б) …» a tab is only a space; between a term and its meaning it stays.
    return /^\s*(?:[•*+–—-]|\(?(?:\d+|[a-zа-я])\s*[.)])/i.test(bare(text)) ? text.replace(/\t+/g, ' ') : text;
  };
  const blocks = (t: Tag, table: (t: Tag) => string[]): string[] => tags(t).flatMap((k) => (k.name === 'p' ? [paragraph(k)] : k.name === 'tbl' ? table(k) : ['sdt', 'sdtContent', 'ins', 'customXml', 'smartTag'].includes(k.name) ? blocks(k, table) : []));
  const rows = (t: Tag, name: string): Tag[] => tags(t).flatMap((k) => (k.name === name ? [k] : ['sdt', 'sdtContent', 'ins', 'customXml'].includes(k.name) ? rows(k, name) : []));
  // A table inside a cell is read as lines.
  const lines = (t: Tag): string[] => rows(t, 'tr').map((r) => rows(r, 'tc').map((c) => blocks(c, lines).join(' ')).join(' '));
  const table = (t: Tag) => [sheetText(rows(t, 'tr').map((r) => rows(r, 'tc').map((c) => blocks(c, lines).join('\n').trim())))];
  const signed = blocks(body, table).join('\n').replace(/[^\S\n\t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim(), looks: number[] = [];
  let text = '', look = 0;
  for (const c of signed.split('')) { const code = c.charCodeAt(0); if (code >= SIGN && code < SIGN + 16) look = code - SIGN; else { text += c; looks.push(look); } }
  return {text, looks, files: pictures, photos};
}

/** In many tests the right answer is highlighted, coloured, underlined or bold. When nothing else marks the answers, those that stand out get a *. `marked`: the stars were put here. */
export function starredByLook({text, looks}: WordText): {text: string; marked: boolean} {
  const rows = parseQuiz(text), from = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) from.push(i + 1);
  if (rows.some((r) => r.answers.some((a) => a.ok))) return {text, marked: false};
  /** Where an answer begins, and what all of it looks like. */
  const found = rows.map((r, n) => {
    let at = from[r.line - 1] ?? 0;
    const end = from[(rows[n + 1]?.line ?? Infinity) - 1] ?? text.length;
    const asked = text.indexOf(r.text.slice(0, 20), at);
    if (r.text && asked >= 0 && asked < end) at = Math.min(end, asked + Math.min(20, r.text.length));
    return r.answers.map((a) => {
      const words = a.text.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), m = a.text ? new RegExp(words).exec(text.slice(at, end)) : null;
      if (!m) return null;
      const start = at + m.index; at = start + m[0].length;
      let look = 15;
      for (let i = start; i < at; i++) if (/[\p{L}\p{N}]/u.test(text[i])) look &= looks[i];
      return {start, look};
    });
  }).filter((x) => x.length > 1);
  // Some answers of a question have it and some have not; an emphasis here and there is not a mark.
  const apart = LOOKS.map((k) => found.filter((x) => { const n = x.filter((a) => a && a.look & k).length; return n > 0 && n < x.length; }).length), best = apart.indexOf(Math.max(...apart));
  if (!found.length || apart[best] * 2 < found.length) return {text, marked: false};
  const stars = found.flatMap((x) => { const right = x.filter((a) => a && a.look & LOOKS[best]); return right.length < x.length ? right.map((a) => a!.start) : []; }).sort((a, b) => b - a);
  return {text: stars.reduce((t, i) => `${t.slice(0, i)}*${t.slice(i)}`, text), marked: true};
}
