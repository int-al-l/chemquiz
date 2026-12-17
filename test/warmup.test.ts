import {expect, it} from 'vitest';
import avatars from '../shared/avatars.json';
import {warmups} from '../client/src/pages/warmup-questions.ts';

it('every playable avatar has a warm-up with four distinct choices in both languages', () => {
  expect(Object.keys(warmups).map(Number).sort()).toEqual(avatars.map(a => a.id).sort());
  for (const {id} of avatars) {
    const quiz = warmups[id];
    for (const lang of ['ru', 'en'] as const) {
      const [question, ...choices] = quiz[lang];
      expect(question).toMatch(/\?$/);
      expect(new Set(choices).size).toBe(4);
      expect(choices[quiz.correct]).toBeTruthy();
    }
  }
});
