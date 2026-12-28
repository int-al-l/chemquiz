// A description that is asked about must not say the answer. «В круглодонной колбе проводят реакции…» becomes «В ______ проводят реакции…».

export const GAP = '______';
const WORD = /[\p{L}\p{N}][\p{L}\p{N}₀-₉⁰¹²³⁴-⁹⁺⁻'’]*/gu;
const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е');
/** Words of a name that say something: «для», «с» and other short ones do not. */
export function nameWords(name: string): string[] {
  let list = known.get(name);
  if (!list) { if (known.size > 20_000) known.clear(); known.set(name, list = (plain(name).match(WORD) ?? []).filter((w) => w.length > 3)); }
  return list;
}
const known = new Map<string, string[]>();

/** Forms of one word begin alike: «колба» and «колбой», «мерная» and «мерной». */
export function sameWord(a: string, b: string) {
  if (a === b) return true;
  const long = Math.max(a.length, b.length), short = Math.min(a.length, b.length);
  if (short < 4 || long - short > 3) return false;
  let n = 0;
  while (n < short && a[n] === b[n]) n++;
  // A short word loses one letter at its end, a long one up to three: «воронка», «воронок», «двугорлая», «двугорлыми».
  return n >= Math.max(4, long - (long > 5 ? 3 : 2));
}
/** The word that names the thing itself: «колба» in «Колба для титрования», «flask» in "Round-bottom flask with a valve". */
function headOf(name: string) {
  const list = nameWords(name);
  if (/[а-яё]/i.test(name)) return list.find((w) => !/(ый|ий|ой|ая|яя|ое|ее|ые|ие)$/.test(w)) ?? list[0];
  return nameWords(name.split(/\s(?:with|for|of|to|in|on|and)\s|[(,]/i)[0]).at(-1) ?? list.at(-1);
}

/**
 * Puts a gap in place of the name. It goes whole («в мерной колбе»), by its main word when no other card has it («шприцем»),
 * and by a surname («Бунзена»). Other words stay: «колба» in a deck of flasks says nothing, and a sentence without «давление» is hard to read.
 * Two or three words are not a sentence («became, become», «Бразилиа»): there a gap would leave nothing to answer by.
 * `others`: the names of the other cards.
 */
export function hideName(text: string, name: string, others: readonly string[] = []): string {
  const words = nameWords(name), whole = plain(name.trim());
  if (!whole || (text.match(WORD) ?? []).length < 4) return text;
  // «pH» or «Li»: a short name is looked for as it is written.
  if (!words.length) return [...whole].length < 2 ? text : text.replace(WORD, (w) => (w === name.trim() ? GAP : w));
  const small = new Set((whole.match(WORD) ?? []).filter((w) => w.length <= 3));
  const rare = new Set(words.filter((w) => !others.some((o) => nameWords(o).some((x) => sameWord(x, w))))), head = headOf(name);
  const found = [...text.matchAll(WORD)].map((m) => ({at: m.index, end: m.index + m[0].length, word: plain(m[0]), surname: /^\p{Lu}/u.test(m[0]) && /[^\s.!?…:\n]\s*[(«"]?$/.test(text.slice(0, m.index))}))
    .map((t) => ({...t, of: words.filter((w) => sameWord(w, t.word))}));
  let out = '', last = 0;
  for (let i = 0; i < found.length; i++) {
    if (!found[i].of.length) continue;
    // The words of the name that stand together, with the short ones between them.
    let j = i;
    for (let k = i + 1; k < found.length && /^[\s()«»"–-]*$/.test(text.slice(found[k - 1].end, found[k].at)); k++) {
      if (found[k].of.length) j = k; else if (!small.has(found[k].word)) break;
    }
    const run = found.slice(i, j + 1), said = new Set(run.flatMap((t) => t.of)), only = [...said].filter((w) => rare.has(w));
    if (said.size === new Set(words).size || (only.length > 0 && (said.has(head!) || run.some((t) => t.surname && t.of.some((w) => rare.has(w)))))) { out += text.slice(last, found[i].at) + GAP; last = found[j].end; }
    i = j;
  }
  out += text.slice(last);
  // «колба (Эрленмейера)» leaves its bracket behind.
  return last ? out.replace(new RegExp(`${GAP}\\)`, 'g'), (m, at: number, s: string) => (s.lastIndexOf('(', at) > s.lastIndexOf(')', at - 1) ? m : GAP)) : text;
}
/** Whether anything is left to answer by. */
export const tells = (text: string) => /\p{L}{2,}|\p{N}/u.test(text.replaceAll(GAP, ''));
