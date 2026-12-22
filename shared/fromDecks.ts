// A quiz made from cards. It is a new quiz of its own: later changes of the decks do not reach it.
import {norm, quizName, shuffle} from './quiz.ts';
import type {Card} from './quiz.ts';
import {MAX_TEST_QUESTIONS, testAnswer, testQuestion} from './test.ts';
import type {TestQuestion} from './test.ts';

/** What the question shows: a photo, a description, or a name with photos to choose from. */
export type AskWith = 'photo' | 'description' | 'name';
export interface Words {what: string; find: (name: string) => string}
const WRONG = 3;

function ask(card: Card, deck: Card[], by: AskWith, words: Words, id: string): TestQuestion | null {
  // A scenario brings its own question and answers.
  if (card.lesson?.wrong) return testQuestion({id, text: card.name, image: card.images[0] ?? '', explanation: card.lesson.note ?? '',
    answers: shuffle([testAnswer({text: card.description, ok: true}), ...card.lesson.wrong.map((text) => testAnswer({text}))])});
  const name = quizName(card).trim(), photo = card.images[0] ?? '', description = card.description.trim();
  if (!name || (by === 'description' ? !description : !photo)) return null;
  const names = new Set([norm(name)]), photos = new Set([photo]), texts = new Set([norm(description)]);
  const wrong: Card[] = [];
  for (const c of shuffle(deck)) {
    if (wrong.length === WRONG) break;
    const n = norm(quizName(c));
    if (!n || names.has(n)) continue;
    if (by === 'name' && (!c.images[0] || photos.has(c.images[0]))) continue;
    // Two cards with one description would both be right.
    if (by === 'description' && c.description.trim() && texts.has(norm(c.description))) continue;
    if (by === 'photo' && c.images.includes(photo)) continue;
    names.add(n); photos.add(c.images[0] ?? ''); wrong.push(c);
  }
  if (!wrong.length) return null;
  const list = shuffle([card, ...wrong]);
  return testQuestion({id, photos: by === 'name', text: by === 'photo' ? words.what : by === 'description' ? description : words.find(name), image: by === 'photo' ? photo : '',
    // Behind a photo stands the name of the card: the board shows it after the question.
    answers: list.map((c) => testAnswer({ok: c === card, ...(by === 'name' ? {image: c.images[0], description: quizName(c).trim()} : {text: quizName(c).trim()})}))});
}

/** One question for every card that fits, in the order of the decks. Wrong answers come from the same deck. */
export const fromDecks = (decks: Card[][], by: AskWith, words: Words, newId: () => string) =>
  decks.flatMap((deck) => deck.flatMap((c) => ask(c, deck, by, words, newId()) ?? []));

/** Some of them, chosen by chance and still in order. */
export function sample(list: TestQuestion[], count: number) {
  const n = Math.min(count, MAX_TEST_QUESTIONS);
  if (n >= list.length) return list;
  const on = new Set(shuffle(list.map((_, i) => i)).slice(0, n));
  return list.filter((_, i) => on.has(i));
}
