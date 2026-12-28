// Quizzes from a table: Question, Photo, Explanation, Answer 1 … Answer 6. Right answers start with * or have a column with their numbers, as in the tables of Kahoot and Quizizz.
// Also a test written as text, see parseList.
import {MAX_ANSWERS, TIME, testAnswer} from '../../shared/test.ts';
import type {TestAnswer} from '../../shared/test.ts';
import {headName, lines, oneLine, photosIn, readCells, unlist, unmark} from './import.ts';

export interface QuizRow {text: string; photo: string; explanation: string; answers: TestAnswer[]; /** The answers are photos: links or names, in `image`. */ photos?: boolean; line: number; /** Seconds. */ time?: number; /** More answers than a question can hold: the row is not added. */ tooMany: boolean}
interface Columns {/** Where the descriptions of answers stand, by the place of the answer. */ about: number[]; text: number; photo: number; explanation: number; time?: number; answers: number[]; /** From here on every cell is an answer. */ rest: number; /** Columns with only right answers: they need no *. */ right: number[]; /** Such a column stands next to answers that are not judged: it says which of them are right. */ key?: number}

const TEXT = /^((текст )?вопроса?|вопросы|questions?( text)?)$/, PHOTO = /^(photos?|pictures?|images?|фото|фотографи[яи]|картинк[аи]|изображени[ея]|рисунок)( links?| urls?)?$/;
const EXPLANATION = /^((answer )?explanations?|comments?|notes?|пояснени[ея]|объяснени[ея]|разбор|комментари[йи])$/;
/** Kahoot: «Time limit (sec)», Quizizz: «Time in seconds». */
const SECONDS = /^(time( limit)?( in seconds| \(?s(ec)?\w*\)?)?|seconds?|секунд\S*( на вопрос)?|время( на вопрос)?( ?,? ?\(?с(ек)?\S*\)?)?)$/;
const ANSWER = /^((in)?correct |right |wrong |(не)?правильный |(не)?верный )?(answers?|options?|choice|варианты?( ответов| ответа)?|ответы?)( ?№? ?(\d+|[a-fа-е]))?$/;

/** «О варианте 2», as in the table that the site gives. */
const ABOUT = /^(?:о варианте|описание (?:варианта|ответа)|about (?:the )?(?:answer|option)|(?:answer|option) description)(?: ?№? ?(\d+))?$/;
const JUDGED = /^((in)?correct|right|wrong|(не)?правильн(ый|ые)|(не)?верн(ый|ые))( (answers?|options?|choices?|варианты?|ответы?))?( ?№? ?\d+)?$/, RIGHT = /^(correct|right|правильн|верн)/;
/** A row of column names lets the columns stand in any order. */
function columns(cells: unknown[]): Columns | null {
  // «Answer 1 - max 75 characters», «Correct answer(s) - choose at least one»
  const full = cells.map((c) => headName(c).replace('(s)', 's')), SURE = /\s*(?:[–—-]\s*|\()(?:верн|правильн|correct|right)\S*(?:\s.*)?$/;
  // «Вариант 1 — верный»: the right answer itself stands in this column.
  const names = full.map((n) => (SURE.test(n) && /^(answer|option|choice|вариант|ответ)/.test(n) ? `right ${n.replace(SURE, '')}` : n.replace(/\s[–—-]\s.*$/, '')));
  const at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const text = at(TEXT), photo = at(PHOTO), explanation = at(EXPLANATION), time = at(SECONDS);
  const lettersOnly = names.filter((n) => /^[a-fа-е]$/.test(n)).length > 1;
  const answers = names.flatMap((n, i) => (ANSWER.test(n) || JUDGED.test(n) || (lettersOnly && /^[a-fа-е]$/.test(n)) ? [i] : []));
  let right = answers.filter((i) => RIGHT.test(names[i])), key: number | undefined;
  const about: number[] = [];
  names.forEach((n, i) => { const m = ABOUT.exec(n); if (m) about[m[1] ? Number(m[1]) - 1 : about.length] = i; });
  if (text < 0 || (!answers.length && photo < 0 && explanation < 0)) return null;
  // Answers may have other names, such as A and B, or none at all: then they are the columns after the known ones.
  if (!answers.length) return {about, text, photo, explanation, time, answers, right, rest: Math.max(text, photo, explanation, time) + 1};
  let rest = answers.at(-1)! + 1;
  if (right.length === 1 && !SURE.test(full[right[0]]) && answers.filter((i) => !JUDGED.test(names[i])).length > 1) { key = right[0]; right = []; answers.splice(answers.indexOf(key), 1); }
  while (names[rest]) rest++;
  return {about, text, photo, explanation, time, answers, right, key, rest: Math.max(rest, time + 1, photo + 1, explanation + 1, text + 1)};
}
const starred = (x?: string) => !!x?.trim().startsWith('*'), isPhoto = (x: string) => /^https?:|^data:|\.(png|jpe?g|gif|webp|svg|avif|heic|bmp)$/i.test(x.trim());
/** Without names: Question, Photo, Explanation, answers; or a question with answers right after it. That is seen from a * there, or, when nothing has a *, from words where photos would be. */
const usual = (rows: string[][]): Columns => {
  const second = rows.map((c) => c[1] ?? '').filter((x) => x.trim());
  return rows.some((c) => starred(c[1]) || starred(c[2])) || (second.length > 0 && !rows.some((c) => c.some(starred)) && !second.some(isPhoto))
    ? {about: [], text: 0, photo: -1, explanation: -1, answers: [], right: [], rest: 1} : {about: [], text: 0, photo: 1, explanation: 2, answers: [], right: [], rest: 3};
};
/** The row with the names. In the table of Kahoot there are a title and advice above it. */
const headAt = (rows: unknown[][]) => { const i = rows.slice(0, 12).findIndex((r, i) => { const c = columns(r); return !!c && (!i || c.answers.length > 1); }); return i < 0 ? null : {i, c: columns(rows[i])!}; };
export const photoColumn = (rows: unknown[][]) => { const h = headAt(rows); return h && h.c.photo >= 0 ? h.c.photo : 1; };
/** The columns where pictures may be answers. */
export const answerColumns = (rows: unknown[][]) => { const h = headAt(rows), from = h ? h.c.rest : 3; return h?.c.answers.length ? h.c.answers : Array.from({length: MAX_ANSWERS}, (_, i) => from + i); };
/** An answer that is a photo: a link to a picture or a picture of the workbook. */
const EMBEDDED = /^(?:Excel|Word)-\d+-\S+$/, PICTURE = /^(?:https?:\/\/\S+\.(?:png|jpe?g|gif|webp|avif|bmp)(?:\?\S*)?|data:image\/\S+|(?:Excel|Word)-\d+-\S+)$/i;
/** «2», «1,3», «b»: the places of the right answers. */
const POINTS = /^\s*(?:\d|[a-fа-е])(?:\s*[,;]\s*(?:\d|[a-fа-е]))*\s*$/i;
const placeOf = (x: string) => (/\d/.test(x) ? Number(x) : Math.max('abcdef'.indexOf(x.toLowerCase()), 'абвгде'.indexOf(x.toLowerCase())) + 1);

// A test from a document or an AI chat, line by line: a question, then «а) …», «б) …» or «+ …», «- …».
const LETTER = /^(?:[•–—-]\s+)?([*+]?)\s*\(?([a-zа-я])\s*[).]\s*([*+]?)\s*(\S.*)$/i, MARK = /^([*+•]|[–—−-](?=\s))\s*(\S.*)$/;
const NUMBER = /^(?:#+\s*)?(?:(?:вопрос|question)\s*(?:№\s*)?\d+\s*[).:]?|№?\s*\d+\s*[).:])\s*/i, NEXT = /\s+(?=\(?[б-еb-f]\s*\)\s*\S)/i;
const KEY = /^(?:(?:(?:правильн|верн)\S*\s+)?(?:ответ|вариант)ы?|(?:правильн|верн)(?:ый|ые|о)|ключи?)\s*[:.–—-]\s*(.*)$|^(?:(?:(?:correct|right)\s+)?answers?|correct)\s*[:.–—-]\s*(.*)$/i, WHY = /^(?:пояснение|объяснение|explanation)\s*[:.–—-]\s*(.+)$/i;
/** The key at the end of a test: «1-б, 2-а». */
const PAIRS = /^(?:\d+\s*[).:–—-]?\s*[a-zа-я](?:\s*,\s*[a-zа-я](?![a-zа-я]))*\s*[;,.]?\s*)+$/i, PAIR = /(\d+)\s*[).:–—-]?\s*([a-zа-я](?:\s*,\s*[a-zа-я](?![a-zа-я]))*)/gi;
const KEYS = /^\s*(?:ключи?|ответы|keys?|answers)\s*[:.–—-]/i;
const TICK = /[✅✔✓☑]\ufe0f?/g, CROSS = /[❌✗✘✖❎]\ufe0f?/g;
/** «[x] …», «☐ …», «○ …»: rows of a form. */
const BOX = /^(?:\[\s*([xхv✓*+]?)\s*\]|[☐○◯⬜□]|([☒●◉]))\s*(\S.*)$/i;
// Words that judge an answer: «верно», «верный ответ», "correct", "right answer" and the opposite.
const YES = '(?:верн(?:о|ый)|правильн(?:о|ый)|correct|right|true)(?:\\s+(?:ответ|вариант|answer|option))?', NO = '(?:неверн(?:о|ый)|неправильн(?:о|ый)|incorrect|wrong|false)(?:\\s+(?:ответ|вариант|answer|option))?';
/** «… +», «… (верно)», «… — верный ответ» after a right answer; «… — неверно» after a wrong one. */
const AFTER = new RegExp(`\\s(?:\\+|[([]${YES}[)\\]]|[–—-]\\s*${YES})\\.?$`, 'i'), AFTER_NOT = new RegExp(`\\s(?:[([]${NO}[)\\]]|[–—-]\\s*${NO})\\.?$`, 'i');
const JUDGE = new RegExp(`^(?:(${YES})|${NO})\\.?$`, 'i');
/** «Ответ 1: H₂O», «Верный вариант 2 — H₂O», «Answer 1 — correct», «1 — верно». */
const LABEL = /^(?:(верн\S*|правильн\S*|correct|right)\s+|(?:неверн\S*|неправильн\S*|incorrect|wrong)\s+)?(?:ответ|вариант(?:\s+ответа)?|answer|option|choice)\s*№?\s*(\d|[a-fа-е])(?![\p{L}\d])\s*[).:]?\s*(?:[=–—-]\s*)?(.*)$/iu, SHORT = /^\(?(\d|[a-fа-е])\s*[).:]?\s*[=–—:-]?\s*(\S.*)$/iu;
/** «Неверные: CO₂; O₂», "Wrong answers: a, b". */
const REST = /^(?:(?:неверн\S*|неправильн\S*)(?:\s+(?:ответ|вариант)\S*)?|(?:incorrect|wrong)(?:\s+(?:answers?|options?))?)\s*[:–—-]\s*(\S.*)$/i;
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
const answer = (t: string, ok: boolean, letter = '') => { const text = t.replace(TICK, '').replace(CROSS, '').trim().replace(letter ? /[;.]$/ : /;$/, '').trim(); return {text: text.replace(AFTER, '').replace(AFTER_NOT, '').trim(), ok: ok || AFTER.test(text), letter}; };
/** «бюретка*»: the star of a right answer may stand after it. It counts only when it is the usual mark of this test and not every answer of the question has it. In «n → π*» the star belongs to the text. */
const starredAfter = (rows: QuizRow[]): QuizRow[] => {
  const bareOf = (r: QuizRow) => r.answers.map((a) => (/[^*]\s\*$|[^\s*α-ωΑ-Ω]\*$/.test(a.text) ? a.text.slice(0, -1).replace(/[\s;]+$/, '') : null));
  const sure = rows.filter((r) => r.answers.some((a) => a.ok)).length, later = rows.map((r) => { if (r.answers.some((a) => a.ok)) return null; const bare = bareOf(r), n = bare.filter((x) => x !== null).length; return n && n < bare.length ? bare : null; });
  return sure && sure >= later.filter(Boolean).length ? rows : rows.map((r, k) => { const bare = later[k]; return bare ? {...r, answers: r.answers.map((a, i) => (bare[i] === null ? a : testAnswer({...a, text: bare[i]!, ok: true})))} : r; });
};

const secondsOf = (x: string) => { const n = Math.round(Number(x.trim().replace(/\s*(с|сек|s|sec)\S*$/i, ''))); return n > 0 ? {time: Math.min(TIME.max, Math.max(TIME.min, n))} : {}; };
/** Stands where a line has been, so that the others keep their numbers. */
const GONE = '\u2060';
/** A picture of a document stands in a line of its own: it belongs to the question above it, and after the answers to the next one. */
function hung(text: string): string {
  const all = text.split(/\r?\n/), only = (l = '') => { const [names, rest] = photosIn(l); return names.length > 0 && !rest; };
  if (!all.some(only)) return text;
  const isAnswer = (i: number) => { const l = all[i].trim(); return LETTER.test(l) || MARK.test(l) || BOX.test(l) || LABEL.test(l) || (!NUMBER.test(l) && !!all[i - 1]?.trim()); };
  const near = (i: number, step: number) => { for (let k = i + step; k >= 0 && k < all.length; k += step) if (all[k].trim() && all[k] !== GONE) return k; return -1; };
  for (let i = 0; i < all.length; i++) {
    if (!only(all[i])) continue;
    // Several pictures under a question and nothing else are its answers.
    let end = i; while (only(all[end + 1])) end++;
    const up = near(i, -1), down = near(end, 1);
    if (end > i && up >= 0 && !isAnswer(up) && (down < 0 || NUMBER.test(all[down].trim()) || !all[end + 1]?.trim())) { i = end; continue; }
    const to = up >= 0 && (!isAnswer(up) || (down >= 0 && LETTER.test(all[down].trim()) && !/[aа]/i.test(LETTER.exec(all[down].trim())![2]))) ? up : down >= 0 ? down : up;
    if (to >= 0) { all[to] += ` ${all[i].trim()}`; all[i] = GONE; }
  }
  return all.join('\n');
}
/** Names of pictures leave the text: the first one is the photo of the question, and pictures in every answer are photo answers. */
const pictured = (rows: QuizRow[]): QuizRow[] => rows.map((r) => {
  const [own, text] = photosIn(r.text), said = r.answers.map((a) => photosIn(a.text));
  if (!own.length && !said.some(([n]) => n.length)) return r;
  const photos = r.answers.length > 1 && said.every(([n]) => n.length);
  return {...r, text, photo: r.photo || own[0] || (photos ? '' : said.flatMap(([n]) => n)[0] ?? ''), ...(photos && {photos}),
    answers: r.answers.map((a, i) => (photos ? {...a, image: said[i][0][0], text: '', description: a.description || said[i][1]} : {...a, text: said[i][1]})).filter((a) => a.text || a.image)};
});
/** The same test in fewer ways: answers in the line of their question, «Варианты: а, б, в», the right answer in bold. */
function plainer(text: string): string {
  let all = text.split(/\r?\n/);
  // «- [x] H₂O»: a list of boxes. A table «№ | Ответ» at the end is the key.
  all = all.map((l) => l.replace(/^\s*[•*+–—-]\s+(?=\[\s*[xхv✓*+]?\s*\]\s*\S|[☐☒○◯●◉⬜□]\s*\S)/i, ''));
  const cells = /^\s*\|\s*№?\s*(\d+)\.?\s*\|\s*\**([a-fа-е])\**(?:\s*[).].*)?\s*\|\s*$/i, lead = all.findIndex((l, i) => i > 1 && /^\s*\|[\s|:-]+\|\s*$/.test(l) && cells.test(all[i + 1] ?? ''));
  if (lead > 0) { all[lead - 1] = 'Ответы:'; all[lead] = GONE; all = all.map((l, i) => { const m = i > lead && cells.exec(l); return m ? `${m[1]}-${m[2]}` : l; }); }
  // «1. Вопрос? а) … б) … в) …»
  all = all.flatMap((l) => { const m = l.length < 3000 && /^(.*?[^\s(])\s+(\(?[аa]\s*\)\s*\S.*?\s\(?[бb]\s*\)\s*\S.*)$/i.exec(l); return m && !/^[^\p{L}]*\p{L}[^\p{L}]*$/u.test(m[1]) && !LETTER.test(l.trim()) && !KEYS.test(l) ? [m[1], m[2]] : [l]; });
  all = all.flatMap((l) => { const m = /^\s*(?:варианты(?:\s+ответ(?:а|ов))?|options|choices)\s*:\s*(\S.*)$/i.exec(l), parts = m ? m[1].split(m[1].includes(';') ? /\s*;\s*/ : /\s*,\s+/) : []; return parts.length > 1 ? parts : [l]; });
  all = all.map((l) => l.replace(/^\s*(?:вопрос|question)\s*:\s*(?=\S)/i, ''));
  const BOLD = /^(\s*(?:[•–—-]\s+|\(?[a-zа-я]\s*[).]\s*)?)(\*\*|__)([^*_]+)\2\s*$/i, bold = (l: string) => { const m = BOLD.exec(l); return m && !/[?:]\s*$/.test(m[3]) && !NUMBER.test(m[3].trim()) && !NUMBER.test(l.trim()) && !KEY.test(m[3].trim()) ? m : null; };
  if (!all.some((l) => /(?:^|[\s).])\*(?!\*)\S/.test(l) || l.search(TICK) >= 0 || KEY.test(l.replace(/\*\*|__/g, '').trim()) || AFTER.test(l))) all = all.map((l) => { const m = bold(l); return m ? `${m[1]}*${m[3]}` : l; });
  return all.join('\n');
}
/** The GIFT format of Moodle: «::Title:: Question {=right ~wrong ~wrong}». */
function gift(source: string): QuizRow[] | null {
  if (!/\{\s*[=~]/.test(source)) return null;
  const end = source.lastIndexOf('}'), eol = source.indexOf('\n', end), text = eol < 0 ? source : source.slice(0, eol);
  const plain = text.replace(/^\s*\/\/.*$/gm, '').replace(/^\s*\$CATEGORY:.*$/gm, ''), hide = plain.replace(/\\([~=#{}:])/g, (_, c: string) => String.fromCharCode(0xe000 + '~=#{}:'.indexOf(c)));
  const show = (s: string) => oneLine(s.replace(/[\ue000-\ue005]/g, (c) => '~=#{}:'[c.charCodeAt(0) - 0xe000]).replace(/\\n/g, ' ').replace(/<[^<>]+>/g, ' ').replace(/^\s*\[(?:html|markdown|plain|moodle)\]/i, ''));
  const rows: QuizRow[] = [];
  for (const m of hide.matchAll(/([^{}]*)\{([^{}]*)\}([^\n{}]*)/g)) {
    if (!/^\s*[=~]/.test(m[2]) || !m[2].includes('~') || !m[2].includes('=') && !/~%\d/.test(m[2])) continue;
    const [, before, inside, after] = m, asked = before.replace(/^[\s\S]*\n\s*\n/, '').replace(/^\s*::[^]*?::/, '');
    const answers = [...inside.matchAll(/([=~])([^=~]*)/g)].map(([, sign, x]) => { const [t, about = ''] = x.split('#'), share = /^\s*%(-?[\d.]+)%/.exec(t); return testAnswer({text: show(t.replace(/^\s*%-?[\d.]+%/, '')), description: show(about), ok: sign === '=' || Number(share?.[1]) > 0}); });
    rows.push({text: show(after.trim() ? `${asked} ___ ${after}` : asked), photo: '', explanation: '', answers, line: text.slice(0, text.indexOf(before.trim().slice(0, 20))).split('\n').length, tooMany: answers.length > MAX_ANSWERS});
  }
  return rows.length ? rows : null;
}
interface Line {l: string; line: number}
/** A line that asks: «Какой газ легче воздуха?», «Выберите соль:», «Вода кипит при …». */
const ASKS = /(?:[?:…_]|\?\s*\([^()]*\))$/;
/** Empty lines may stand anywhere, for example after every line of a page or of a chat. When they do not separate the questions, longer gaps and the questions themselves do. */
function regrouped(groups: Line[][]): Line[][] {
  const star = (x: Line) => /^\*/.test(x.l) || x.l.search(TICK) >= 0 || KEY.test(x.l), asks = (x: Line) => ASKS.test(x.l) && !MARK.test(x.l) && !KEY.test(x.l) && !WHY.test(x.l);
  const answersIn = (g: Line[]) => g.slice(1).filter((x) => !KEY.test(x.l) && !WHY.test(x.l)).length, whole = (g: Line[]) => !star(g[0]) && answersIn(g) > 1 && answersIn(g) <= MAX_ANSWERS;
  const right = (gs: Line[][]) => gs.length > 0 && gs.every(whole) && (gs.every((g) => g.some(star)) || !gs.some((g) => g.some(star)));
  if (right(groups)) return groups;
  const gap = (i: number) => groups[i][0].line - groups[i - 1].at(-1)!.line, widest = Math.max(0, ...groups.map((_, i) => (i ? gap(i) : 0)));
  const wide = groups.reduce<Line[][]>((all, g, i) => { if (!i || gap(i) === widest) all.push([...g]); else all.at(-1)!.push(...g); return all; }, []);
  if (widest > 2 && right(wide)) return wide;
  // Groups that begin with a question and have its answers show how many there usually are.
  const usual = groups.filter((g) => asks(g[0]) && whole(g)).map(answersIn), most = Math.max(0, ...usual), tight = usual.length >= groups.flat().filter(asks).length / 2;
  const asked: Line[][] = [];
  let n = 0;
  for (const g of groups) {
    const last = asked.at(-1);
    // A heading between questions stays apart, an answer that has slipped away comes back.
    if (last && asks(last[0]) && !asks(g[0]) && (!tight || n < 2 || (n + g.length <= most && !(g.length > 2 && g.some(star) && last.some(star))))) { last.push(...g); n += answersIn([g[0], ...g]); } else { asked.push([...g]); n = answersIn(g); }
  }
  // No empty lines at all: a new question begins where the next one asks.
  const cut = asked.flatMap((g) => g.reduce<Line[][]>((all, x, i) => { const last = all.at(-1); if (!i || (asks(g[0]) && asks(x) && answersIn(last!) > 1 && last!.some(star) && g.length - i > 2)) all.push([x]); else last!.push(x); return all; }, []));
  const good = (gs: Line[][]) => gs.filter(whole).length;
  if (good(cut) && good(cut) >= good(groups) && cut.filter((g) => g.length > 1).every(whole)) return cut;
  // Questions without a question mark: one line, then a group of answers, and so on.
  const pairs = groups.length > 3 && groups.length % 2 === 0 ? groups.flatMap((g, i) => (i % 2 ? [] : [[...g, ...groups[i + 1]]])) : [];
  return pairs.length && right(pairs) && groups.every((g, i) => (i % 2 ? g.length > 1 : g.length === 1)) ? pairs : groups;
}
/** «В пробирку налили щёлочь.» above a question belongs to it, a title of the test or of its part does not. */
function told(groups: Line[][]): Line[][] {
  const join = (a: Line, g: Line[]) => [{l: `${a.l} ${g[0].l}`, line: a.line}, ...g.slice(1)], tale = (x: Line) => /[^.]\.$/.test(x.l) && !MARK.test(x.l), first = (g?: Line[]) => !!g && g.length > 2 && ASKS.test(g[0].l) && !MARK.test(g[0].l) && !g.slice(1).some((x) => ASKS.test(x.l) && !KEY.test(x.l));
  return groups.map((g) => (g.length > 3 && tale(g[0]) && first(g.slice(1)) ? join(g[0], g.slice(1)) : g)).flatMap((g, i, all) => {
    if (g.length === 1 && !ASKS.test(g[0].l) && !MARK.test(g[0].l) && first(all[i + 1])) return [];
    const above = all[i - 1];
    return [above?.length === 1 && tale(above[0]) && first(g) ? join(above[0], g) : g];
  });
}
/** The plainest way to write a test: a question, its answers line by line with a mark only at the right one, an empty line or the next number. */
function blocks(text: string): QuizRow[] | null {
  const all = text.split(/\r?\n/).map((l, i): Line => ({l: oneLine(l), line: i + 1})).filter((x) => x.l !== GONE), full = all.filter((x) => x.l);
  let groups: Line[][] = [];
  // Questions 1, 2, 3… begin at their numbers, whatever empty lines there are. A title above them is left out.
  const starts = full.flatMap((x, i) => (NUMBER.test(x.l) ? [{i, n: Number(/\d+/.exec(x.l)![0])}] : [])), byNumber = starts.length > 1 && starts.every(({n}, k) => !k || n === starts[k - 1].n + 1);
  if (byNumber) starts.forEach(({i}, k) => groups.push(full.slice(i, starts[k + 1]?.i)));
  else for (const x of all) if (!x.l) { if (groups.at(-1)?.length !== 0) groups.push([]); } else if (groups.length) groups.at(-1)!.push(x); else groups.push([x]);
  if (!groups.at(-1)?.length) groups.pop();
  if (!byNumber) groups = told(regrouped(groups.filter((g) => g.length)));
  let marked = 0, plain = 0, asks = 0;
  const rows = groups.map(([q, ...rest]): QuizRow => {
    // «Вопрос 1» may stand above the question.
    const head = q.l.replace(NUMBER, '').replace(/^#+\s*/, ''), text = head || rest.shift()?.l || '', answers: TestAnswer[] = []; let explanation = '', key = '';
    for (const {l} of rest) {
      const why = WHY.exec(l), said = KEY.exec(l), mark = MARK.exec(l);
      if (why && answers.length) explanation = why[1];
      else if (said && answers.length) key = said[1] ?? said[2] ?? '';
      else { const a = answer(mark ? mark[2] : l, (!!mark && /[*+]/.test(mark[1])) || l.search(TICK) >= 0); answers.push(testAnswer({text: a.text, ok: a.ok})); if (!mark) plain++; }
    }
    if (key) { const k = key.replace(/\.$/, '').trim().toLowerCase(), n = /^\d$/.test(k) ? Number(k) - 1 : -1; answers.forEach((a, i) => { if (a.text.toLowerCase() === k || i === n) a.ok = true; }); }
    if (answers.some((a) => a.ok || /[^*]\*$/.test(a.text))) marked++; else if (/[?:…_]$/.test(text) || NUMBER.test(q.l)) asks++;
    return {text, photo: '', explanation, answers, line: q.line, tooMany: answers.length > MAX_ANSWERS};
  });
  const good = rows.filter((r) => r.answers.length > 1);
  // Letters, boxes, bullets at every answer and lines with a label are read below.
  if (!plain || good.length < rows.length * .8 || groups.some(([, ...rest]) => rest.some(({l}) => /[aа]/i.test(LETTER.exec(l)?.[2] ?? '') || BOX.test(l) || LABEL.test(l) || REST.test(l) || JUDGE.test(SHORT.exec(l)?.[2] ?? '')))) return null;
  return marked >= good.length / 2 || (good.length > 1 && marked + asks >= good.length * .8) ? starredAfter(good) : null;
}
interface Asked {text: string; explanation: string; line: number; answers: {text: string; ok: boolean; letter: string}[]}
export const parseList = (source: string): QuizRow[] | null => { const rows = listed(source); return rows && pictured(rows); };
function listed(raw: string): QuizRow[] | null {
  // Word has a sign of its own for a new line in a paragraph, a page may leave signs without width.
  const source = raw.replace(/[\v\u2028\u2029]/g, '\n').replace(/[\u200b\ufeff]/g, '');
  // Word puts a tab after the number of a line, a chat puts ** around words.
  const moodle = gift(source);
  if (moodle) return moodle;
  let text = lettered(unmark(plainer(hung(source))).replace(/^([ \t]*(?:\d+|[a-zа-я*+•–—-])[).]?)\t+/gim, '$1 ').replace(/\*\*|__/g, ''));
  // Tabs only before and after the words are margins, not a table.
  if (!/\S[^\S\n]*\t[^\S\n]*\S/.test(text)) text = text.replace(/\t/g, ' ');
  if (text.includes('\t')) return null;
  const simple = blocks(text);
  if (simple) return simple;
  const all: Asked[] = [], numbered = text.split(/\r?\n/).filter((l) => NUMBER.test(l.trim())).length > 1;
  let gap = true, key = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const l = oneLine(raw), q = all.at(-1);
    if (l === GONE) return;
    if (q && /^(?:варианты(?: ответ(?:а|ов))?|answer choices|options)\s*:?$/i.test(l)) return;
    if (!l || /^(-{3,}|_{3,}|#+)$/.test(l)) { gap = true; return; }
    const first = LETTER.exec(l), mark = !first && q ? MARK.exec(l) : null, said = q?.answers.length ? KEY.exec(l) : null, why = q?.answers.length ? WHY.exec(l) : null, box = q ? BOX.exec(l) : null;
    const label = q && !first ? LABEL.exec(l) : null, short = q?.answers.length && (!first || q.answers.some((a) => a.letter === first[2].toLowerCase())) ? SHORT.exec(l) : null, judged = label ? JUDGE.exec(label[3]) : short && JUDGE.exec(short[2]);
    const place = (x: string) => q!.answers.find((a) => a.letter === x.toLowerCase()) ?? q!.answers[placeOf(x) - 1];
    const pairs = (x: string) => PAIRS.test(x) && [...x.matchAll(PAIR)].forEach(([, n, letters]) => { for (const a of all[Number(n) - 1]?.answers ?? []) if (letters.toLowerCase().includes(a.letter) && a.letter) a.ok = true; });
    if (judged && q!.answers.length) { const a = place((label?.[2] ?? short?.[1])!); if (a && (judged[1] || label?.[1])) a.ok = true; }
    // «Ответ 1: H₂O»
    else if (label && label[3] && (!q!.answers.length || q!.answers.at(-1)!.letter)) q!.answers.push(answer(label[3], !!label[1], label[2].toLowerCase()));
    else if (!said && q && REST.test(l)) { const t = REST.exec(l)![1]; for (const x of t.split(t.includes(';') ? /\s*;\s*/ : /\s*,\s+/)) if (x.trim()) q.answers.push(answer(x, false)); }
    // «Правильный ответ: H₂O» right under the question, before the wrong ones.
    else if (q && !q.answers.length && q.text && /^(?:верн|правильн|correct|right)/i.test(l) && KEY.test(l) && (KEY.exec(l)![1] ?? KEY.exec(l)![2])) q.answers.push(answer(KEY.exec(l)![1] ?? KEY.exec(l)![2], true));
    // «H₂O — верно» without any letter
    else if (q && !first && !mark && !box && !said && !NUMBER.test(l) && (AFTER.test(l) || AFTER_NOT.test(l)) && (!q.answers.length || !q.answers.at(-1)!.letter)) q.answers.push(answer(l, false));
    else if (said) {
      const words = (said[1] ?? said[2]).replace(TICK, '').replace(/\.$/, '').trim().toLowerCase(), letters = words.split(/[\s,;]+/).map((x) => x.replace(/[).]/g, ''));
      if (PAIRS.test(words) || !words) { key = true; if (words) pairs(words); } else {
        const before = q!.answers.filter((a) => a.ok).length;
        q!.answers.forEach((a, n) => { if (a.text.toLowerCase() === words || (a.letter ? letters.includes(a.letter) : letters.length > 0 && letters.every((x) => /^[1-8]$/.test(x)) && letters.includes(String(n + 1)))) a.ok = true; });
        // The right answer is written only here: the ones above are wrong.
        if (/^(?:верн|правильн|correct|right)/i.test(l) && !before && !q!.answers.some((a) => a.ok) && !/^[a-zа-я\d]$/i.test(words) && q!.answers.length < MAX_ANSWERS) q!.answers.push(answer((said[1] ?? said[2]).replace(/\.$/, ''), true));
      }
    } else if (key && PAIRS.test(l)) pairs(l);
    else if (why) q!.explanation = why[1];
    else if (box) q!.answers.push(answer(box[3], !!(box[1] || box[2])));
    else if (q && first && (q.answers.length ? !!q.answers.at(-1)!.letter : /[aа]/i.test(first[2]))) {
      // «а) … б) … в) …» may stand in one line.
      for (const part of l.replace(/^[•–—-]\s+/, '').split(NEXT)) { const [, x, letter, y, t] = LETTER.exec(part) ?? ['', '', '', '', part]; q.answers.push(answer(t, !!(x || y) || part.search(TICK) >= 0, letter.toLowerCase())); }
    } else if (q && mark && !NUMBER.test(l) && (!q.answers.length || !q.answers.at(-1)!.letter)) q.answers.push(answer(mark[2], /[*+]/.test(mark[1]) || l.search(TICK) >= 0));
    else if (q?.answers.length && numbered && !gap && !NUMBER.test(l)) q.answers.at(-1)!.text += ` ${l}`;
    else if (q && !q.answers.length && (!gap || !q.text) && !(numbered && NUMBER.test(l))) { if (q.text.length < 5000) q.text = `${q.text} ${l}`.trim(); }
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
  return pictured(starredAfter(rows.map(({cells, line}) => {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? ''), key = said(cells), at = places ? key.split(/[,;]/).map((x) => placeOf(x.trim())) : [];
    const right = places || !key ? [] : c.answers.some((i) => same(cell(i), key)) ? [key] : key.split(/\s*[,;]\s*/);
    let answers = [...c.answers.map((i, k) => ({t: cell(i), about: cell(c.about[k] ?? -1), ok: c.right.includes(i) || at.includes(k + 1) || right.some((x) => !!x && same(cell(i), x))})), ...cells.slice(c.rest).map((t) => ({t, about: '', ok: false}))].map(({t, about, ok}) => ({t: oneLine(t), description: lines(about), ok})).filter(({t}) => t)
      .map(({t, description, ok}) => (t.startsWith('*') ? testAnswer({text: t.slice(1).trim(), description, ok: true}) : AFTER.test(t) || AFTER_NOT.test(t) ? testAnswer({text: t.replace(AFTER, '').replace(AFTER_NOT, '').trim(), description, ok: ok || AFTER.test(t)}) : testAnswer({text: t, description, ok})));
    const photos = answers.length > 1 && answers.every((a) => PICTURE.test(a.text));
    // A picture that has slipped over the cells of answers in words.
    if (photos) answers = answers.map((a) => ({...a, image: a.text, text: ''})); else answers = answers.filter((a) => !EMBEDDED.test(a.text));
    // The right answer may be written only in its own column.
    if (key && !places && !answers.some((a) => a.ok)) answers.push(testAnswer({text: key, ok: true}));
    return {text: oneLine(cell(c.text)), photo: cell(c.photo).trim(), explanation: lines(cell(c.explanation)), answers, line, ...(photos && {photos}), ...secondsOf(cell(c.time ?? -1)), tooMany: answers.length > MAX_ANSWERS};
    // Below the questions the table of Kahoot has rows with nothing but a number.
  }).filter((r) => !head || r.text || r.photo || r.answers.length)));
}
/** A table with a quiz in the window for decks: its answers would be lost. */
export const looksLikeQuiz = (text: string) => !!parseList(text) || readCells(unlist(text)).some(({cells}) => cells.filter((c) => c.trim()).length > 3 || (columns(cells)?.answers.length ?? 0) > 1);

/** A list pasted into the field of one answer: a column or a row of a table, lines of a document. Marks of right answers are understood as in the import. */
export function pastedAnswers(text: string): {text: string; ok: boolean}[] {
  const lines = text.split(/[\r\n\t]+/).map(oneLine).filter(Boolean), list = lines.join('\n');
  const read = parseList(`?\n${list}`);
  if (read?.length === 1 && read[0]!.answers.length === lines.length) return read[0]!.answers.map((a) => ({text: a.text, ok: a.ok}));
  const marked = lines.map((l) => /^[*+]\s*(?=\S)/.test(l) || /\S\s?\*$/.test(l) || l.search(TICK) >= 0), few = marked.some(Boolean) && !marked.every(Boolean);
  return lines.map((l, i) => ({text: l.replace(/^(?:[-–—•·]\s+|(?:\d|[a-zа-я])[).]\s+)/i, '').replace(few ? /^[*+]\s*|\s?\*$/g : /$^/, '').replace(TICK, '').trim(), ok: few && marked[i]!}));
}
