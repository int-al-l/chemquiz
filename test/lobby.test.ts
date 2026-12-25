import {describe, expect, it} from 'vitest';
import {FACE, RINGS, blocks, boxOf, hidden, seating, spot} from '../client/src/pages/lobby-layout.ts';

const BOARDS = [[1280, 720], [1513, 720], [1280, 960], [1280, 800], [1707, 720]] as const; // 1920×1080, 1366×650, 1024×768, 1280×800, 2560×1080
const QR = 158;
type P = {x: number; y: number};
/** The space between two shapes: a face is a circle with a name under it. */
const toRound = (p: P, x: number, y: number, r: number) => Math.hypot(Math.max(p.x - FACE.side, Math.min(x, p.x + FACE.side)) - x, Math.max(p.y + FACE.up, Math.min(y, p.y + FACE.down)) - y) - r;
const space = (a: P, b: P) => Math.min(Math.hypot(a.x - b.x, a.y - b.y) - 2 * FACE.up, toRound(a, b.x, b.y, FACE.up), toRound(b, a.x, a.y, FACE.up),
  Math.max(Math.abs(a.x - b.x) - 2 * FACE.side, Math.abs(a.y - b.y) - (FACE.down - FACE.up)));

describe('people around the QR code', () => {
  it('nobody touches anybody, the QR code, the buttons or the edge at any turn', () => {
    for (const [w, h] of BOARDS) for (const count of [1, 2, 9, 10, 25, 26, 49, 79, 300]) {
      const {seats, moreAt} = seating(count, w, h, false), all = moreAt ? [...seats, moreAt] : seats;
      let least = Infinity, inside = Infinity, over = 0;
      for (let turn = 0; turn < 360; turn += 3) {
        const seen = all.flatMap(({ring, angle}) => (hidden(RINGS[ring].r, angle + turn, w, h) ? [] : [spot(RINGS[ring].r, angle + turn)]));
        for (const [i, a] of seen.entries()) {
          const [l, t, r, b] = boxOf(a);
          least = Math.min(least, toRound(a, 0, 0, QR), Math.hypot(a.x, a.y) - FACE.up - QR);
          inside = Math.min(inside, l + w / 2, w / 2 - r, t + h / 2, h / 2 - b);
          over += blocks(w, h).filter(([bl, bt, br, bb]) => l < br && r > bl && t < bb && b > bt).length;
          for (let j = i + 1; j < seen.length; j++) least = Math.min(least, space(a, seen[j]));
        }
      }
      expect(least).toBeGreaterThan(0); expect(inside).toBeGreaterThan(0); expect(over).toBe(0);
    }
  });
  it('+N stands where it is always in sight, and nobody is lost', () => {
    for (const [w, h] of BOARDS) for (const still of [false, true]) for (const count of [0, 1, 10, 11, 60, 79, 80, 200]) {
      const {seats, more, moreAt} = seating(count, w, h, still);
      expect(seats.length + more).toBe(count); expect(!!moreAt).toBe(more > 0); expect(more).not.toBe(1);
      expect(new Set(seats.concat(moreAt ?? []).map((s) => `${s.ring} ${s.angle}`)).size).toBe(seats.length + (moreAt ? 1 : 0));
      if (moreAt) for (let turn = 0; turn < 360; turn++) expect(hidden(RINGS[moreAt.ring].r, moreAt.angle + turn, w, h)).toBe(false);
      // Circles that do not turn hide nobody for ever.
      if (still) for (const s of seats) expect(hidden(RINGS[s.ring].r, s.angle, w, h)).toBe(false);
    }
  });
  it('five people on an outer circle are never all out of sight', () => {
    for (const [w, h] of BOARDS) for (const count of [30, 54]) {
      const {seats} = seating(count, w, h, false), last = seats[count - 1].ring, outer = seats.filter((s) => s.ring === last);
      expect(outer).toHaveLength(5);
      for (let turn = 0; turn < 360; turn++) expect(outer.some((s) => !hidden(RINGS[last].r, s.angle + turn, w, h))).toBe(true);
    }
  });
});
