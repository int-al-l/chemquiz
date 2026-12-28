// A quiz with the author's own questions and answers. In the interface it is a Quiz; in the code it is a "test",
// because "quiz" here already means the game made from cards (shared/quiz.ts).
import {TEXT} from './proposals.ts';
import {shuffle} from './quiz.ts';

export const MIN_ANSWERS = 2, MAX_ANSWERS = 6, MAX_TEST_QUESTIONS = 200, TEST_NAME = 80;
/** Its picture in DeckIcon. Reserved between the original and additional covers. */
export const TEST_ICON = 30;

/** The answers of a question are either all words or all photos; the other field waits in case the author switches back. */
export interface TestAnswer {text: string; image: string; ok: boolean; description: string}
export interface TestQuestion {
  id: string; text: string; image: string; photos: boolean; answers: TestAnswer[]; explanation: string;
  /** The name of a photo that was in a table but could not be found or loaded. */ missing: string;
  /** Explicitly allow a multiple-choice question with no distractors. */ allowAll?: boolean;
  /** Seconds for this question; without them the time of the game counts. */ time?: number;
  /** The version of a question in a quiz of a group; personal quizzes do without it. */ v?: number;
}
export const testAnswer = (o: Partial<TestAnswer> = {}): TestAnswer => ({text: '', image: '', ok: false, description: '', ...o});
export const testQuestion = (o: Partial<TestQuestion> & {id: string}): TestQuestion => ({text: '', image: '', photos: false, answers: [], explanation: '', missing: '', ...o});

/** What a player may see before the answer. */
export interface TestAsked {kind: 'test'; prompt: {text?: string; image?: string}; options: {text?: string; image?: string}[]; multi: boolean; time?: number}
/** What opens after it. */
export interface TestKey {correct: number[]; explanation: string}
/** One question of a game that has started: later changes of the quiz do not reach it. */
export type TestDealt = TestAsked & TestKey & {descriptions: string[]; /** In a solo game: to find the question in the editor. */ id?: string};

export type Problem = 'empty' | 'missing' | 'long' | 'few' | 'blank' | 'noPhoto' | 'same' | 'none' | 'all' | 'longAnswer' | 'longMore';
/** The first thing to fix in a question. Case matters: Co and CO are different answers. */
export function problemOf(q: TestQuestion): Problem | null {
  const texts = q.answers.map((a) => (q.photos ? a.image : a.text.trim()));
  const right = q.answers.filter((a) => a.ok).length;
  if (q.missing) return 'missing';
  if (!q.text.trim() && !q.image) return 'empty';
  if (q.text.trim().length > TEXT.question) return 'long';
  if (texts.length < MIN_ANSWERS) return 'few';
  if (texts.some((t) => !t)) return q.photos ? 'noPhoto' : 'blank';
  if (!q.photos && texts.some((t) => t.length > TEXT.answer)) return 'longAnswer';
  if (new Set(texts).size < texts.length) return 'same';
  if (!right) return 'none';
  if (right === texts.length && !q.allowAll) return 'all';
  return q.explanation.trim().length > TEXT.explanation || q.answers.some((a) => a.description.trim().length > TEXT.description) ? 'longMore' : null;
}
export const finished = (questions: TestQuestion[]) => questions.filter((q) => !problemOf(q));
/** The questions somebody has marked, in the order of the quiz. */
export const chosenOnly = <T extends {id: string}>(questions: T[], only?: string[]) => { if (!only?.length) return questions; const on = new Set(only); return questions.filter((q) => on.has(q.id)); };
/** One finished question is enough to play. The others are skipped in games, and only those who write the quiz see them. */
export const isReady = (name: string, questions: TestQuestion[]) => !!name.trim() && questions.some((q) => !problemOf(q));

/** The own time of a question, in seconds. */
export const TIME = {min: 5, max: 300};
/** The author's order stays in previews and in a whole quiz, unless the questions are to be mixed. */
export function sampleQuestions(questions: TestQuestion[], count?: number, mixed = false) {
  return count && count > 0 && count < questions.length ? shuffle(questions).slice(0, count) : mixed ? shuffle(questions) : questions;
}

export function deal(q: TestQuestion): TestDealt {
  return dealInOrder({...q, answers: shuffle(q.answers)});
}

export function dealInOrder(q: TestQuestion): TestDealt {
  const list = q.answers;
  const correct = list.flatMap((a, i) => (a.ok ? [i] : []));
  return {
    kind: 'test', prompt: {...(q.text && {text: q.text}), ...(q.image && {image: q.image})},
    options: list.map(({text, image}) => (q.photos ? {image} : {text})), multi: correct.length > 1,
    ...(q.time && {time: q.time}), correct, explanation: q.explanation, descriptions: list.map((a) => a.description),
  };
}
/** The same question again: only the order of its options changes. */
export function redeal(q: TestDealt): TestDealt {
  const order = shuffle(q.options.map((_, i) => i));
  return {...q, options: order.map((i) => q.options[i]), correct: q.correct.map((c) => order.indexOf(c)).sort((a, b) => a - b), descriptions: order.map((i) => q.descriptions[i])};
}
export const asked = ({kind, prompt, options, multi, time}: TestDealt): TestAsked => ({kind, prompt, options, multi, ...(time && {time})});

// A question about a card has one right option, a quiz question has a list of them. The same holds for the choice.
export type Choice = number | number[];
export const includes = (list: Choice | null | undefined, i: number) => (Array.isArray(list) ? list.includes(i) : list === i);
/** Only a complete answer counts: every right option and nothing else. */
export const isRight = (correct: Choice, choice: Choice | null | undefined) => (Array.isArray(correct)
  ? Array.isArray(choice) && choice.length === correct.length && correct.every((i) => choice.includes(i))
  : choice === correct);
/** Different whole numbers within the question, in order; null when it is not that. */
export function choiceOf(v: unknown, options: number): number[] | null {
  if (!Array.isArray(v) || v.length > options || !v.every((n) => Number.isInteger(n) && n >= 0 && n < options)) return null;
  const list = [...new Set(v as number[])].sort((a, b) => a - b);
  return list.length === v.length ? list : null;
}
