// A deck made from a quiz: the question is on the front of a card, the right answer on its back. It is a new deck of its own: later changes of the quiz do not reach it.
import {finished} from './test.ts';
import type {TestQuestion} from './test.ts';

export interface NewCard {name: string; description: string; images: string[]}
const NAME = 200, TEXT = 2000, PHOTOS = 10;
const lines = (...parts: string[]) => parts.map((x) => x.trim()).filter(Boolean).join('\n\n').slice(0, TEXT);

/** One card for every finished question, in their order. */
export function toDeck(questions: TestQuestion[]): NewCard[] {
  const list = finished(questions), times = new Map<string, number>();
  for (const q of list) times.set(q.text.trim(), (times.get(q.text.trim()) ?? 0) + 1);
  return list.map((q) => {
    const right = q.answers.filter((a) => a.ok), text = q.text.trim();
    // «Что на фото?» under every photo tells nothing, so it is not written on every card.
    const asked = times.get(text)! > 1 ? '' : text;
    // The right photo is the front, its name is the back.
    if (q.photos) {
      const names = [...new Set(right.map((a) => a.description.trim()).filter(Boolean))].join(', ');
      return {name: (names || text).slice(0, NAME), description: lines(names ? asked : '', q.explanation), images: [...new Set(right.map((a) => a.image))].slice(0, PHOTOS)};
    }
    const answer = right.map((a) => a.text.trim()).join('\n'), more = right.length === 1 ? right[0].description : '';
    // A photo is the front by itself: the words of the question go to the back.
    if (q.image) return {name: right.map((a) => a.text.trim()).join(', ').slice(0, NAME), description: lines(asked, more, q.explanation), images: [q.image]};
    return {name: text.slice(0, NAME), description: lines(answer, more, q.explanation), images: []};
  });
}
