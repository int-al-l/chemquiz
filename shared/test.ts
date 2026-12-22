// A quiz with the author's own questions and answers. In the interface it is a Quiz; in the code it is a "test",
// because "quiz" here already means the game made from cards (shared/quiz.ts).
import {shuffle} from './quiz.ts';

export const MIN_ANSWERS = 2, MAX_ANSWERS = 6, MAX_TEST_QUESTIONS = 200, TEST_NAME = 80;
/** Its picture in DeckIcon. Covers of decks end at 29. */
export const TEST_ICON = 30;

export interface TestAnswer {text: string; ok: boolean; description: string}
export interface TestQuestion {id: string; text: string; image: string; answers: TestAnswer[]; explanation: string}

/** What a player may see before the answer. */
export interface TestAsked {kind: 'test'; prompt: {text?: string; image?: string}; options: {text: string}[]; multi: boolean}
/** What opens after it. */
export interface TestKey {correct: number[]; explanation: string}
/** One question of a game that has started: answers are shuffled, later changes of the quiz do not reach it. */
export type TestDealt = TestAsked & TestKey & {descriptions: string[]};

export type Problem = 'empty' | 'few' | 'blank' | 'same' | 'none' | 'all';
/** The first thing to fix in a question. Case matters: Co and CO are different answers. */
export function problemOf(q: TestQuestion): Problem | null {
  const texts = q.answers.map((a) => a.text.trim());
  const right = q.answers.filter((a) => a.ok).length;
  if (!q.text.trim() && !q.image) return 'empty';
  if (texts.length < MIN_ANSWERS) return 'few';
  if (texts.some((t) => !t)) return 'blank';
  if (new Set(texts).size < texts.length) return 'same';
  if (!right) return 'none';
  return right === texts.length ? 'all' : null;
}
export const isReady = (name: string, questions: TestQuestion[]) => !!name.trim() && questions.length > 0 && questions.every((q) => !problemOf(q));

export function deal(q: TestQuestion): TestDealt {
  const list = shuffle(q.answers);
  const correct = list.flatMap((a, i) => (a.ok ? [i] : []));
  return {
    kind: 'test', prompt: {...(q.text && {text: q.text}), ...(q.image && {image: q.image})},
    options: list.map(({text}) => ({text})), multi: correct.length > 1,
    correct, explanation: q.explanation, descriptions: list.map((a) => a.description),
  };
}
export const asked = ({kind, prompt, options, multi}: TestDealt): TestAsked => ({kind, prompt, options, multi});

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
