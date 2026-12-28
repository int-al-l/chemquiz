import {expect, it} from 'vitest';
import {mixed} from '../client/src/mixed.ts';

it('the cards change places and every one of them stays', () => {
  const cards = Array.from({length: 40}, (_, i) => ({id: `c${i}x${i * 7}`, n: i})), a = mixed(cards, 7), b = mixed(cards, 8);
  expect(mixed(cards, 0)).toBe(cards);
  expect(a.map((c) => c.n).sort((x, y) => x - y)).toEqual(cards.map((c) => c.n));
  expect(a).not.toEqual(cards); expect(a).not.toEqual(b);
  // A reload and a corrected card do not change the order.
  expect(mixed(cards.map((c) => ({...c})), 7).map((c) => c.id)).toEqual(a.map((c) => c.id));
  // The first card is not always the same.
  expect(new Set(Array.from({length: 30}, (_, i) => mixed(cards, i * 991 + 1)[0].n)).size).toBeGreaterThan(12);
});
