// Quizzes from a table: Question, Photo, Explanation, Answer 1 … Answer 6. Right answers start with *.
import {MAX_ANSWERS, testAnswer} from '../../shared/test.ts';
import type {TestAnswer} from '../../shared/test.ts';
import {headName, lines, oneLine, readCells} from './import.ts';

export interface QuizRow {text: string; photo: string; explanation: string; answers: TestAnswer[]; line: number; /** More answers than a question can hold: the row is not added. */ tooMany: boolean}
interface Columns {text: number; photo: number; explanation: number; answers: number[]; /** From here on every cell is an answer. */ rest: number}

const TEXT = /^((текст )?вопроса?|вопросы|questions?( text)?)$/, PHOTO = /^(photos?|pictures?|images?|фото|фотографи[яи]|картинк[аи]|изображени[ея]|рисунок)$/;
const EXPLANATION = /^(explanations?|comments?|notes?|пояснени[ея]|объяснени[ея]|разбор|комментари[йи])$/;
const ANSWER = /^((in)?correct |right |wrong |(не)?правильный |(не)?верный )?(answers?|options?|choice|варианты?( ответов| ответа)?|ответы?)( ?№? ?(\d+|[a-fа-е]))?$/;

/** A row of column names lets the columns stand in any order. */
function columns(cells: unknown[]): Columns | null {
  const names = cells.map(headName);
  const at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const text = at(TEXT), photo = at(PHOTO), explanation = at(EXPLANATION);
  const answers = names.flatMap((n, i) => (ANSWER.test(n) ? [i] : []));
  if (text < 0 || (!answers.length && photo < 0 && explanation < 0)) return null;
  // Answers may have other names, such as A and B, or none at all: then they are the columns after the known ones.
  if (!answers.length) return {text, photo, explanation, answers, rest: Math.max(text, photo, explanation) + 1};
  let rest = answers.at(-1)! + 1;
  while (names[rest]) rest++;
  return {text, photo, explanation, answers, rest: Math.max(rest, photo + 1, explanation + 1, text + 1)};
}
/** Without names: Question, Photo, Explanation, answers; or a question with answers right after it, which * gives away. */
const usual = (rows: string[][]): Columns => (rows.some((c) => [c[1], c[2]].some((x) => x?.trim().startsWith('*')))
  ? {text: 0, photo: -1, explanation: -1, answers: [], rest: 1} : {text: 0, photo: 1, explanation: 2, answers: [], rest: 3});
export const photoColumn = (rows: unknown[][]) => { const c = rows.length ? columns(rows[0]) : null; return c && c.photo >= 0 ? c.photo : 1; };

export function parseQuiz(text: string): QuizRow[] {
  const raw = readCells(text);
  const head = raw.length ? columns(raw[0].cells) : null;
  const c = head ?? usual(raw.map((r) => r.cells));
  return (head ? raw.slice(1) : raw).map(({cells, line, html}) => {
    const cell = (i: number) => (i < 0 ? '' : cells[i] ?? '');
    const answers = [...c.answers.map(cell), ...cells.slice(c.rest)].map(oneLine).filter(Boolean)
      .map((t) => (t.startsWith('*') ? testAnswer({text: t.slice(1).trim(), ok: true}) : testAnswer({text: t})));
    return {text: oneLine(cell(c.text)), photo: cell(c.photo).trim(), explanation: lines(cell(c.explanation), html), answers, line, tooMany: answers.length > MAX_ANSWERS};
  });
}
/** A table with a quiz in the window for decks: its answers would be lost. */
export const looksLikeQuiz = (text: string) => readCells(text).some(({cells}) => cells.filter((c) => c.trim()).length > 3 || (columns(cells)?.answers.length ?? 0) > 1);
