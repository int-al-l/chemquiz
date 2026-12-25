// Quizzes from a table: Question, Photo, Explanation, Answer 1 … Answer 6. Right answers start with * or have a column with their numbers, as in the tables of Kahoot and Quizizz.
// Also a test written as text, see parseList.
import {MAX_ANSWERS, testAnswer} from '../../shared/test.ts';
import type {TestAnswer} from '../../shared/test.ts';
import {headName, lines, oneLine, readCells, unlist, unmark} from './import.ts';

export interface QuizRow {text: string; photo: string; explanation: string; answers: TestAnswer[]; line: number; /** More answers than a question can hold: the row is not added. */ tooMany: boolean}
interface Columns {text: number; photo: number; explanation: number; answers: number[]; /** From here on every cell is an answer. */ rest: number; /** Columns with only right answers: they need no *. */ right: number[]; /** Such a column stands next to answers that are not judged: it says which of them are right. */ key?: number}

const TEXT = /^((текст )?вопроса?|вопросы|questions?( text)?)$/, PHOTO = /^(photos?|pictures?|images?|фото|фотографи[яи]|картинк[аи]|изображени[ея]|рисунок)( links?| urls?)?$/;
const EXPLANATION = /^((answer )?explanations?|comments?|notes?|пояснени[ея]|объяснени[ея]|разбор|комментари[йи])$/;
const ANSWER = /^((in)?correct |right |wrong |(не)?правильный |(не)?верный )?(answers?|options?|choice|варианты?( ответов| ответа)?|ответы?)( ?№? ?(\d+|[a-fа-е]))?$/;

const JUDGED = /^((in)?correct|right|wrong|(не)?правильн(ый|ые)|(не)?верн(ый|ые))( (answers?|options?|choices?|варианты?|ответы?))?( ?№? ?\d+)?$/, RIGHT = /^(correct|right|правильн|верн)/;
/** A row of column names lets the columns stand in any order. */
function columns(cells: unknown[]): Columns | null {
  // «Answer 1 - max 75 characters», «Correct answer(s) - choose at least one»
  const names = cells.map((c) => headName(c).replace(/\s[–—-]\s.*$/, '').replace('(s)', 's'));
  const at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const text = at(TEXT), photo = at(PHOTO), explanation = at(EXPLANATION);
  const lettersOnly = names.filter((n) => /^[a-fа-е]$/.test(n)).length > 1;
  const answers = names.flatMap((n, i) => (ANSWER.test(n) || JUDGED.test(n) || (lettersOnly && /^[a-fа-е]$/.test(n)) ? [i] : []));
  let right = answers.filter((i) => RIGHT.test(names[i])), key: number | undefined;
  if (text < 0 || (!answers.length && photo < 0 && explanation < 0)) return null;
  // Answers may have other names, such as A and B, or none at all: then they are the columns after the known ones.
  if (!answers.length) return {text, photo, explanation, answers, right, rest: Math.max(text, photo, explanation) + 1};
  let rest = answers.at(-1)! + 1;
  if (right.length === 1 && answers.filter((i) => !JUDGED.test(names[i])).length > 1) { key = right[0]; right = []; answers.splice(answers.indexOf(key), 1); }
  while (names[rest]) rest++;
  return {text, photo, explanation, answers, right, key, rest: Math.max(rest, photo + 1, explanation + 1, text + 1)};
}
const starred = (x?: string) => !!x?.trim().startsWith('*'), isPhoto = (x: string) => /^https?:|^data:|\.(png|jpe?g|gif|webp|svg|avif|heic|bmp)$/i.test(x.trim());
/** Without names: Question, Photo, Explanation, answers; or a question with answers right after it. That is seen from a * there, or, when nothing has a *, from words where photos would be. */
const usual = (rows: string[][]): Columns => {
  const second = rows.map((c) => c[1] ?? '').filter((x) => x.trim());
  return rows.some((c) => starred(c[1]) || starred(c[2])) || (second.length > 0 && !rows.some((c) => c.some(starred)) && !second.some(isPhoto))
    ? {text: 0, photo: -1, explanation: -1, answers: [], right: [], rest: 1} : {text: 0, photo: 1, explanation: 2, answers: [], right: [], rest: 3};
};
/** The row with the names. In the table of Kahoot there are a title and advice above it. */
const headAt = (rows: unknown[][]) => { const i = rows.slice(0, 12).findIndex((r, i) => { const c = columns(r); return !!c && (!i || c.answers.length > 1); }); return i < 0 ? null : {i, c: columns(rows[i])!}; };
export const photoColumn = (rows: unknown[][]) => { const h = headAt(rows); return h && h.c.photo >= 0 ? h.c.photo : 1; };
/** «2», «1,3», «b»: the places of the right answers. */
const POINTS = /^\s*(?:\d|[a-fа-е])(?:\s*[,;]\s*(?:\d|[a-fа-е]))*\s*$/i;
const placeOf = (x: string) => (/\d/.test(x) ? Number(x) : Math.max('abcdef'.indexOf(x.toLowerCase()), 'абвгде'.indexOf(x.toLowerCase())) + 1);

// A test from a document or an AI chat, line by line: a question, then «а) …», «б) …» or «+ …», «- …».
const LETTER = /^(?:[•–—-]\s+)?([*+]?)\s*\(?([a-zа-я])\s*[).]\s*([*+]?)\s*(\S.*)$/i, MARK = /^([*+•]|[–—−-](?=\s))\s*(\S.*)$/;
const NUMBER = /^(?:#+\s*)?(?:(?:вопрос|question)\s*(?:№\s*)?\d+\s*[).:]?|№?\s*\d+\s*[).:])\s*/i, NEXT = /\s+(?=\(?[б-еb-f]\s*\)\s*\S)/i;
const KEY = /^(?:(?:(?:правильн|верн)\S*\s+)?ответы?|ключи?)\s*[:.–—-]\s*(.*)$|^(?:(?:correct|right)\s+)?answers?\s*[:.–—-]\s*(.*)$/i, WHY = /^(?:пояснение|объяснение|explanation)\s*[:.–—-]\s*(.+)$/i;
/** The key at the end of a test: «1-б, 2-а». */
const PAIRS = /^(?:\d+\s*[).:–—-]?\s*[a-zа-я](?:\s*,\s*[a-zа-я](?![a-zа-я]))*\s*[;,.]?\s*)+$/i, PAIR = /(\d+)\s*[).:–—-]?\s*([a-zа-я](?:\s*,\s*[a-zа-я](?![a-zа-я]))*)/gi;
const KEYS = /^\s*(?:ключи?|ответы|keys?|answers)\s*[:.–—-]/i;
const TICK = /[✅✔☑]\ufe0f?/g;
/** «[x] …», «☐ …», «○ …»: rows of a form. */
const BOX = /^(?:\[\s*([xхv✓*+]?)\s*\]|[☐○◯⬜□]|([☒●◉]))\s*(\S.*)$/i;
/** «… +», «… (верно)» after a right answer. */
const AFTER = /\s(?:\+|\((?:верно|правильно|верный ответ|правильный ответ|correct|right)\))$/i;
/** Answers under numbers with a bracket, «1) …», below questions with another number or none, get letters: from here on they are read like any others. */
function lettered(text: string): string {
  const all = text.split(/\r?\n/), at = (l = '') => Number(/^\s*(\d)\s*\)\s*\S/.exec(l)?.[1] ?? 0), inside = (l: string) => /^\s*1\s*\).*\S\s+2\s*\)\s*\S/.test(l);
  const full = all.filter((l) => l.trim());
  let runs = 0;
  for (let i = 0; i < full.length; i++) {
    if (!at(full[i])) continue;
    if (at(full[i]) !== 1 || !i) return text;
    let n = 1;
    while (at(full[i + 1]) === n + 1) { n++; i++; }
    if (n < 2 && !inside(full[i])) return text;
    runs++;
  }
  const letter = (n: string) => 'абвгдежз'[Number(n) - 1] ?? n;
  return !runs ? text : all.map((l) => (inside(l) ? l.replace(/(^|\s)([1-8])\s*\)\s*(?=\S)/g, (_, s, n) => `${s}${letter(n)}) `) : at(l) ? l.replace(/(\d)\s*\)\s*/, (_, n) => `${letter(n)}) `)
    : KEYS.test(l) || /^[\s\d,;.)–—-]+$/.test(l) ? l.replace(/(\d+\s*[–—-]\s*)([1-8])(?!\d)/g, (_, s, n) => s + letter(n)) : l.replace(/^(\s*(?:(?:правильн|верн)\S*\s+)?(?:ответы?|answers?)\s*[:.–—-]\s*)([1-8](?:\s*[,;]\s*[1-8])*)\s*\.?$/i, (_, s, n: string) => s + n.replace(/\d/g, letter)))).join('\n');
}
const answer = (t: string, ok: boolean, letter = '') => { const text = t.replace(TICK, '').trim().replace(letter ? /[;.]$/ : /;$/, '').trim(); return {text: text.replace(AFTER, '').trim(), ok: ok || AFTER.test(text), letter}; };
/** «бюретка*»: the star of a right answer may stand after it. It counts only when nothing else in the test marks an answer and not every answer of the question has it. In «n → π*» the star belongs to the text. */
const starredAfter = (rows: QuizRow[]): QuizRow[] => (rows.some((r) => r.answers.some((a) => a.ok)) ? rows : rows.map((r) => {
  const bare = r.answers.map((a) => (/[^*]\s\*$|[^\s*α-ωΑ-Ω]\*$/.test(a.text) ? a.text.slice(0, -1).replace(/[\s;]+$/, '') : null)), n = bare.filter((x) => x !== null).length;
  return !n || n === bare.length ? r : {...r, answers: r.answers.map((a, i) => (bare[i] === null ? a : testAnswer({...a, text: bare[i]!, ok: true})))};
}));
interface Asked {text: string; explanation: string; line: number; answers: {text: string; ok: boolean; letter: string}[]}
export function parseList(source: string): QuizRow[] | null {
  // Word puts a tab after the number of a line, a chat puts ** around words.
  const text = lettered(unmark(source).replace(/^([ \t]*(?:\d+|[a-zа-я*+•–—-])[).]?)\t/gim, '$1 ').replace(/\*\*|__/g, ''));
  if (text.includes('\t')) return null;
  const all: Asked[] = [], numbered = text.split(/\r?\n/).filter((l) => NUMBER.test(l.trim())).length > 1;
  let gap = true, key = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = oneLine(raw), q = all.at(-1);
    if (q && /^(?:варианты(?: ответ(?:а|ов))?|answer choices|options)\s*:?$/i.test(l)) return;
    if (!l || /^(-{3,}|_{3,}|#+)$/.test(l)) { gap = true; return; }
    const first = LETTER.exec(l), mark = !first && q ? MARK.exec(l) : null, said = q?.answers.length ? KEY.exec(l) : null, why = q?.answers.length ? WHY.exec(l) : null, box = q ? BOX.exec(l) : null;
    const pairs = (x: string) => PAIRS.test(x) && [...x.matchAll(PAIR)].forEach(([, n, letters]) => { for (const a of all[Number(n) - 1]?.answers ?? []) if (letters.toLowerCase().includes(a.letter) && a.letter) a.ok = true; });
    if (said) {
      const words = (said[1] ?? said[2]).replace(TICK, '').replace(/\.$/, '').trim().toLowerCase(), letters = words.split(/[\s,;]+/).map((x) => x.replace(/[).]/g, ''));
      if (PAIRS.test(words) || !words) { key = true; if (words) pairs(words); } else q!.answers.forEach((a) => { if (a.text.toLowerCase() === words || (a.letter && letters.includes(a.letter))) a.ok = true; });
    } else if (key && PAIRS.test(l)) pairs(l);
    else if (why) q!.explanation = why[1];
    else if (box) q!.answers.push(answer(box[3], !!(box[1] || box[2])));
    else if (q && first && (q.answers.length ? !!q.answers.at(-1)!.letter : /[aа]/i.test(first[2]))) {
      // «а) … б) … в) …» may stand in one line.
      for (const part of l.replace(/^[•–—-]\s+/, '').split(NEXT)) { const [, x, letter, y, t] = LETTER.exec(part) ?? ['', '', '', '', part]; q.answers.push(answer(t, !!(x || y) || part.search(TICK) >= 0, letter.toLowerCase())); }
    } else if (q && mark && !NUMBER.test(l) && (!q.answers.length || !q.answers.at(-1)!.letter)) q.answers.push(answer(mark[2], /[*+]/.test(mark[1]) || l.search(TICK) >= 0));
    else if (q?.answers.length && numbered && !gap && !NUMBER.test(l)) q.answers.at(-1)!.text += ` ${l}`;
    else if (q && !q.answers.length && (!gap || !q.text) && !(numbered && NUMBER.test(l))) q.text = `${q.text} ${l}`.trim();
    else all.push({text: l.replace(NUMBER, '').replace(/^#+\s*/, ''), explanation: '', line: i + 1, answers: []});
    gap = false;
  });
  // Something else, such as a list of words with a dash, is left to the table. Titles and remarks around the questions have no answers.
  const full = all.filter((q) => q.answers.length > 1), marked = full.some((q) => q.answers.some((a) => a.ok));
  if (!full.length || full.length < all.length / 2) return null;
  // «* …» may be only a bullet: then every answer has it.
  if (marked && full.every((q) => q.answers.every((a) => a.ok))) full.forEach((q) => q.answers.forEach((a) => { a.ok = false; }));
  return starredAfter((numbered && full.length > 1 ? full : all).map((q) => ({text: q.text, photo: '', explanation: q.explanation, answers: q.answers.map((a) => testAnswer({text: a.text, ok: a.ok})), line: q.line, tooMany: q.answers.length > MAX_ANSWERS})));
}

export function parseQuiz(text: string): QuizRow[] {
  const list = parseList(text);
  if (list) return list;
  const raw = readCells(text), head = headAt(raw.map((r) => r.cells)), rows = head ? raw.slice(head.i + 1) : raw;
  const c = head?.c ?? usual(raw.map((r) => r.cells)), said = (cells: string[]) => (c.key === undefined ? '' : oneLine(cells[c.key] ?? '')), same = (a: string, b: string) => oneLine(a).toLowerCase() === b.toLowerCase();
  // Numbers in the column are places, unless every one of them is an answer itself.
  const places = c.key !== undefined && rows.every((r) => !said(r.cells) || POINTS.test(said(r.cells))) && rows.some((r) => said(r.cells) && !c.answers.some((i) => same(r.cells[i] ?? '', said(r.cells))));
  return starredAfter(rows.map(({cells, line}) => {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? ''), key = said(cells), at = places ? key.split(/[,;]/).map((x) => placeOf(x.trim())) : [];
    const right = places || !key ? [] : c.answers.some((i) => same(cell(i), key)) ? [key] : key.split(/\s*[,;]\s*/);
    const answers = [...c.answers.map((i, k) => ({t: cell(i), ok: c.right.includes(i) || at.includes(k + 1) || right.some((x) => !!x && same(cell(i), x))})), ...cells.slice(c.rest).map((t) => ({t, ok: false}))].map(({t, ok}) => ({t: oneLine(t), ok})).filter(({t}) => t)
      .map(({t, ok}) => (t.startsWith('*') ? testAnswer({text: t.slice(1).trim(), ok: true}) : testAnswer({text: t, ok})));
    // The right answer may be written only in its own column.
    if (key && !places && !answers.some((a) => a.ok)) answers.push(testAnswer({text: key, ok: true}));
    return {text: oneLine(cell(c.text)), photo: cell(c.photo).trim(), explanation: lines(cell(c.explanation)), answers, line, tooMany: answers.length > MAX_ANSWERS};
    // Below the questions the table of Kahoot has rows with nothing but a number.
  }).filter((r) => !head || r.text || r.photo || r.answers.length));
}
/** A table with a quiz in the window for decks: its answers would be lost. */
export const looksLikeQuiz = (text: string) => !!parseList(text) || readCells(unlist(text)).some(({cells}) => cells.filter((c) => c.trim()).length > 3 || (columns(cells)?.answers.length ?? 0) > 1);
