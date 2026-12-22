// Quizzes from a table: Question, Photo, Explanation, Answer 1 … Answer 6. Right answers start with *.
import {MAX_ANSWERS, testAnswer} from '../../shared/test.ts';
import type {TestAnswer} from '../../shared/test.ts';
import {lines, oneLine, readCells} from './import.ts';

export interface QuizRow {text: string; photo: string; explanation: string; answers: TestAnswer[]; line: number; /** More answers than a question can hold: the row is not added. */ tooMany: boolean}
interface Columns {text: number; photo: number; explanation: number; answers: number[]}

const HEAD: [keyof Omit<Columns, 'answers'>, RegExp][] = [
  ['text', /^(question|вопрос)$/], ['photo', /^(photo|picture|image|фото|фотография|картинка|изображение)$/], ['explanation', /^(explanation|comment|пояснение|разбор|комментарий)$/]];
const ANSWER = /^(answer|option|вариант|ответ|вариант ответа)\s*\d*$/;
const usual = (width: number): Columns => ({text: 0, photo: 1, explanation: 2, answers: Array.from({length: Math.max(0, width - 3)}, (_, i) => i + 3)});

/** A row of column names lets the columns stand in any order. */
function columns(cells: unknown[]): Columns | null {
  const names = cells.map((c) => String(c ?? '').trim().toLowerCase());
  const at = (r: RegExp) => names.findIndex((n) => r.test(n));
  const answers = names.flatMap((n, i) => (ANSWER.test(n) ? [i] : []));
  const [text, photo, explanation] = HEAD.map(([, r]) => at(r));
  return text >= 0 && answers.length > 0 ? {text, photo, explanation, answers} : null;
}
export const photoColumn = (rows: unknown[][]) => { const c = rows.length ? columns(rows[0]) : null; return c && c.photo >= 0 ? c.photo : 1; };

export function parseQuiz(text: string): QuizRow[] {
  const raw = readCells(text);
  const head = raw.length ? columns(raw[0].cells) : null;
  return (head ? raw.slice(1) : raw).map(({cells, line, html}) => {
    const c = head ?? usual(cells.length), cell = (i: number) => (i < 0 ? '' : cells[i] ?? '');
    const answers = c.answers.map((i) => oneLine(cell(i))).filter(Boolean)
      .map((t) => (t.startsWith('*') ? testAnswer({text: t.slice(1).trim(), ok: true}) : testAnswer({text: t})));
    return {text: oneLine(cell(c.text)), photo: cell(c.photo).trim(), explanation: lines(cell(c.explanation), html), answers, line, tooMany: answers.length > MAX_ANSWERS};
  });
}
/** A table with a quiz in the window for decks: its answers would be lost. */
export const looksLikeQuiz = (text: string) => readCells(text).some(({cells}) => cells.filter((c) => c.trim()).length > 3 || !!columns(cells));
