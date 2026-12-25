import {describe, expect, it} from 'vitest';
import {history, rows, tubes} from '../client/src/pages/final-layout.ts';
import {columnsOf, finalTimes, pageSizes} from '../shared/final.ts';

const BOARDS = [[1280, 1600], [1513, 720], [1280, 720], [1707, 720]]; // 640×800, 1366×650, 1920×1080, 2560×1080 in units of the board
const PLAYERS = [1, 2, 3, 8, 9, 20, 24, 25, 48, 49, 100, 300], QUESTIONS = [1, 2, 10, 30, 100];

describe('the end of a multiplayer game', () => {
  it('splits players into columns and equal pages', () => {
    expect([8, 9, 24, 25, 48].map(columnsOf)).toEqual([1, 2, 2, 3, 3]);
    expect(pageSizes(48)).toEqual([48]); expect(pageSizes(49)).toEqual([25, 24]); expect(pageSizes(100)).toEqual([34, 33, 33]);
  });
  it('a long game does not take longer', () => {
    expect(finalTimes(10, 20).end).toBeCloseTo(12.1);
    for (const q of QUESTIONS) expect(finalTimes(q, 100).end).toBeLessThan(15);
  });
  it('counts places after every question, also for those who left', () => {
    const h = history([{id: 1, gains: [500, 0, 0]}, {id: 2, gains: [500]}, {id: 3, gains: [0, 900, 900]}, {id: 4}]);
    expect(h.n).toBe(3);
    expect(h.ranks).toEqual([[0, 0, 1, 1], [1, 1, 2, 2], [2, 2, 0, 0], [3, 3, 3, 3]]);
    expect(h.score(2, 3)).toBe(1800); expect(h.score(3, 3)).toBe(0);
  });
  it('everything stays on the screen and above the buttons', () => {
    for (const [w, h] of BOARDS) for (const n of PLAYERS) {
      for (const q of QUESTIONS) {
        const t = tubes(w, h, n, q);
        expect(t.name).toBeGreaterThan(120);
        for (let r = 0; r < n; r++) {
          const half = t.size(r) / 2;
          expect(t.y(r) - half).toBeGreaterThan(40); expect(t.y(r) + half).toBeLessThan(h - 72);
          expect(t.end + t.head(r) + half).toBeLessThan(w);
        }
      }
      const size = pageSizes(n)[0], r = rows(w, h, n, size, 45_000);
      expect(r.length).toBeGreaterThan(90);
      // Short names leave more room for the tubes, and one very long name takes no more than its share.
      const short = rows(w, h, n, size, 45_000, 3);
      expect(short.length).toBeGreaterThan(r.length); expect(short.length + short.long).toBeCloseTo(r.length + r.long);
      expect(rows(w, h, n, size, 45_000, 40).long).toBeCloseTo(r.long);
      for (let k = 0; k < size; k++) { const p = r.place(k); expect(p.y - r.h / 2).toBeGreaterThan(60); expect(p.y + r.h / 2).toBeLessThan(h - 80); expect(p.x).toBeGreaterThan(40); }
    }
  });
});
