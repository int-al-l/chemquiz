import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {makeQuestion} from '../shared/quiz.ts';
import {ZOOM, glass, layout} from '../client/src/closeup.ts';

it('a close-up fits its picture for any photo', () => {
  for (const [w, h] of [[720, 720], [258, 800], [1200, 300], [4000, 3000], [90, 60]]) {
    const l = layout(w, h);
    expect(Math.max(l.W, l.H)).toBeLessThanOrEqual(1200); expect(l.w).toBeLessThanOrEqual(l.W + 1); expect(l.h).toBeLessThanOrEqual(l.H + 1);
    for (const corner of [0, 1, 2, 3]) {
      for (const zoom of [ZOOM.min, 4, ZOOM.max]) {
        const g = glass(l, {x: 0.5, y: 0.5, zoom, corner});
        expect(g.x - g.R).toBeGreaterThan(0); expect(g.x + g.R).toBeLessThan(l.W); expect(g.y - g.R).toBeGreaterThan(0); expect(g.y + g.R).toBeLessThan(l.H);
        // The glass shows exactly what the ring holds, and the two do not touch.
        expect(g.r * zoom).toBeCloseTo(g.R); if (w === h) { expect(g.free).toBe(true); expect(Math.hypot(g.x - g.px, g.y - g.py)).toBeGreaterThan(g.R + g.r); }
      }
      // A part in the same corner: another corner is better.
      if (w === h) expect(glass(l, {x: corner === 0 || corner === 3 ? 0.1 : 0.9, y: corner < 2 ? 0.1 : 0.9, zoom: 4, corner}).free).toBe(false);
    }
  }
  // A tall narrow photo stays free: the glass stands beside it.
  const l = layout(258, 800), g = glass(l, {x: 0.5, y: 0.5, zoom: 4, corner: 1}); expect(g.x - g.R).toBeGreaterThan(l.w);
});
it('a game shows the close-up of a card, where things that look alike differ', () => {
  const deck = [{name: 'Pipette', images: ['/img/pipette-1.webp', '/img/pipette-zoom.webp', '/img/pipette-2.webp']}, {name: 'Thermometer', images: ['/uploads/0-zoom.jpg', '/img/thermometer-1.webp']}, {name: 'Flask', images: ['/img/flask-1.webp', '/img/flask-2.webp']}].map((c, i) => ({id: String(i), description: 'x', ...c}));
  const flasks = new Set<string>();
  for (let n = 0; n < 60; n++) {
    expect(makeQuestion(deck[0], deck, 'name').prompt.image).toBe('/img/pipette-zoom.webp');
    const {options} = makeQuestion(deck[2], deck, 'find'), of = (id: string) => options.find((o) => o.cardId === id)!.image!;
    expect([of('0'), of('1')]).toEqual(['/img/pipette-zoom.webp', '/uploads/0-zoom.jpg']); flasks.add(of('2'));
  }
  expect(flasks.size).toBe(2);
  expect(readFileSync('data/decks.json', 'utf8').match(/-zoom\.webp/g)!.length).toBeGreaterThanOrEqual(2);
});
