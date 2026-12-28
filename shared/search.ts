// Search in the lists of the site: any layout of the keyboard, any order of words, small mistakes.

// Word starts in either language, including Бюхнер/Buchner and Дина — Старка/Дина-Старка.
// H2O finds H₂O, «ежик» finds «Ёжик».
export const searchText = (s: string) => s.toLowerCase().replaceAll('ё', 'е')
  .normalize('NFKD').replace(/([a-z])\p{M}+/gu, '$1').normalize('NFKC')
  .replace(/[\s«»"()[\]‐‑–—-]+/g, ' ').trim();
const LATIN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`", RUSSIAN = 'йцукенгшщзхъфывапролджэячсмитьбюё';
/** The same keys in the other layout: «rjk,f» is «колба». */
export const retyped = (q: string) => [...q.toLowerCase()].map((c) => { const i = LATIN.indexOf(c), k = RUSSIAN.indexOf(c); return i >= 0 ? RUSSIAN[i] : k >= 0 ? LATIN[k] : c; }).join('');

/** Between the names that `meant` puts in place of a query. */
const OR = '\u0001';
/** From the start of a word, or from any place in it when there are enough letters: «метан» finds «дихлорметан». */
export function matches(name: string, q: string, ...others: (string | undefined)[]) {
  if (q.includes(OR)) { const list = q.split(OR); return [name, ...others].some((x) => !!x && list.includes(searchText(x))); }
  const v = searchText(q);
  if (!v) return true;
  const texts = [name, ...others].map((x) => (x ? ' ' + searchText(x) : ''));
  const has = (x: string) => !!x && texts.some((t) => t.includes(' ' + x) || (x.length > 4 && t.includes(x)));
  return has(v) || (v.length > 2 && has(searchText(retyped(q))));
}

/** Mistakes that are forgiven in a word: a short word with another letter is another word. */
const slips = (n: number) => (n < 5 ? 0 : n < 7 ? 1 : n < 11 ? 2 : 3);
/** How many letters are wrong, missing, extra or swapped between a word and the start of another one. More than `most` is Infinity. */
export function slipsIn(q: string, word: string, most: number) {
  if (word.startsWith(q)) return 0;
  const n = q.length, m = Math.min(word.length, n + most);
  if (!most || m < n - most) return Infinity;
  let old: number[] = [], last = Array.from({length: m + 1}, (_, j) => j);
  for (let i = 1; i <= n; i++) {
    const row = [i];
    for (let j = 1; j <= m; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (q[i - 1] === word[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && q[i - 1] === word[j - 2] && q[i - 2] === word[j - 1]) row[j] = Math.min(row[j], old[j - 2] + 1);
    }
    if (Math.min(...row) > most) return Infinity;
    old = last; last = row;
  }
  const best = Math.min(...last);
  return best > most ? Infinity : best;
}
/** The query for the lists of a page. When it finds nothing in any of them, the closest names go in its place: words in another order, or with mistakes. */
export function meant(q: string, names: () => (string | undefined)[]) {
  if (searchText(q).length < 3) return q;
  const list = [...new Set(names().filter((x): x is string => !!x))];
  if (!list.length || list.some((x) => matches(x, q))) return q;
  let best = Infinity, near: string[] = [];
  for (const words of [searchText(q), searchText(retyped(q))].map((x) => x.split(' ').filter(Boolean))) for (const name of list) {
    const text = searchText(name), all = text.split(/[^\p{L}\p{N}]+/u);
    let sum = 0;
    for (const w of words) { const most = slips(w.length); let one = Infinity; for (const x of all) { one = Math.min(one, slipsIn(w, x, most)); if (!one) break; } sum += one; if (sum > best) break; }
    if (sum < best) { best = sum; near = []; }
    if (sum === best && sum < Infinity) near.push(text);
  }
  return near.length ? [...new Set(near)].join(OR) + OR : q;
}
/** A short piece of a long text with what was typed in it. */
export function around(text: string, q: string, most = 80) {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= most) return flat;
  const low = flat.toLowerCase().replaceAll('ё', 'е'), at = Math.max(0, ...[q, retyped(q)].map((x) => low.indexOf(x.trim().toLowerCase().replaceAll('ё', 'е'))));
  const from = at < 30 ? 0 : flat.lastIndexOf(' ', at - 20) + 1, cut = flat.slice(from, from + most), end = from + most >= flat.length ? cut : cut.slice(0, Math.max(cut.lastIndexOf(' '), 40));
  return `${from ? '… ' : ''}${end}${end.length < flat.length - from ? '…' : ''}`;
}
