// Where everything stands on the last screen of a multiplayer game. No drawing here.
import {ABOVE, columnsOf} from '../../../shared/final.ts';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (x: number) => { const k = clamp(x); return k * k * (3 - 2 * k); };
/** Goes a little too far and comes back. */
export const back = (x: number) => { const k = clamp(x) - 1; return 1 + 2.7 * k * k * k + 1.7 * k * k; };
/** The same number for the same i, so that bubbles do not jump between frames. */
export const rnd = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Points and places (from 0) of every player after every question. `n` is a number of questions, whole or not. */
export function history(players: {id: number; gains?: number[]}[]) {
  const n = Math.max(1, ...players.map((p) => p.gains?.length ?? 0));
  const sums = players.map((p) => { let s = 0; return [0, ...Array.from({length: n}, (_, i) => (s += p.gains?.[i] ?? 0))]; });
  // Equal players stand in the order in which they joined, as on the server.
  const ranks: number[][] = players.map(() => []);
  for (let q = 0; q <= n; q++) players.map((_, i) => i).sort((a, b) => sums[b][q] - sums[a][q] || players[a].id - players[b].id).forEach((i, place) => { ranks[i][q] = place; });
  const at = (list: number[], u: number) => { const v = clamp(u, 0, n), q = Math.min(n - 1, Math.floor(v)); return mix(list[q], list[q + 1], ease(v - q)); };
  return {n, ranks, rank: (i: number, u: number) => at(ranks[i], u), score: (i: number, u: number) => at(sums[i], u)};
}
export type History = ReturnType<typeof history>;

const TOP = 82, FOOT = 92, LEFT = 56;
/** The tubes. Sizes are for a board of 1280 × 720 and grow with the free height. */
export function tubes(width: number, height: number, players: number, questions: number) {
  const water = players > ABOVE;
  const waterY = height * 516 / 720;
  const gap = water ? (waterY - 35 - TOP) / (ABOVE - 1) : Math.min(96, (height - 64 - FOOT) / players);
  const y0 = water ? TOP : (64 + height - FOOT) / 2 - gap * (players - 1) / 2;
  const scale = clamp(gap / 57, .9, 1.5);
  const end = width - 314 * scale, pace = (end - LEFT) / questions;
  // Under the water: the more players, the closer the lines and the smaller the avatars.
  const under = Math.max(0, players - ABOVE), first = waterY + 24, last = height - 78 - 13.5 * Math.min(scale, 1.2);
  const step = under > 1 ? Math.min(8 * scale, (last - first) / (under - 1)) : 0;
  const zone = width - 24 - end - 48;
  let small = 27 * Math.min(scale, 1.2), cols = 1, pitch = small + 7;
  for (; small > 6; small -= .5) {
    pitch = small + Math.max(2, small / 4);
    cols = under * step < small ? under : Math.ceil((small + 1.5) / step);
    if (cols <= Math.floor(zone / pitch)) break;
  }
  cols = Math.max(1, cols);
  const thin = step ? clamp(step * .56, 1, 4.5) : 4.5;
  const y = (r: number) => (r <= ABOVE - 1 ? y0 + r * gap : mix(y0 + (ABOVE - 1) * gap, first, clamp(r - ABOVE + 1)) + Math.max(0, r - ABOVE) * step);
  /** 0 above the water, 1 under it. */
  const deep = (r: number) => (water ? ease((r - 7.1) / .9) : 0);
  return {
    water, waterY, scale, end, y, thin, step, small, big: 54 * scale,
    x: (u: number) => LEFT + u * pace, pace, deep,
    thick: (r: number) => (water ? mix(21 * scale, thin, ease((r - 7) / 1.2)) : 21 * scale),
    pale: (r: number) => (water ? 1 - .72 * ease((r - 7) / .8) : 1),
    /** A tube goes on straight for a little and ends behind the avatar. */
    edge: 34 * Math.max(1, scale),
    /** Space from the end of a tube to the middle of its avatar. */
    head: (r: number) => mix(58 * scale, 34 + small / 2 + (Math.max(ABOVE, r) - ABOVE) % cols * pitch, deep(r)),
    size: (r: number) => mix(54 * scale, small, deep(r)),
    name: width - end - 58 * scale - 38 * scale - 20,
    /** The lines between questions keep a distance that can be read. */
    labels: Math.max(1, Math.ceil(26 / pace)),
  };
}
export type Tubes = ReturnType<typeof tubes>;

/** The leaderboard: up to 48 rows in one, two or three columns. `players` decides the columns, so that every page looks the same.
 * `widest` is the width of the longest name in heights of its letters: the names take no more than they need, the tubes get the rest. */
export function rows(width: number, height: number, players: number, count: number, best: number, widest = Infinity) {
  const cols = columnsOf(players), lines = Math.max(1, Math.ceil(count / cols));
  const top = 62, bottom = 82, between = cols === 3 ? 18 : 40;
  const full = (width - 96 - between * (cols - 1)) / cols, col = cols === 1 ? Math.min(full, 860) : Math.min(full, 760);
  const left = (width - col * cols - between * (cols - 1)) / 2;
  const h = Math.min(cols === 1 ? 84 : 78, (height - top - bottom) / lines);
  const y0 = top + (height - top - bottom - h * lines) / 2;
  const avatar = Math.min(h * .88, cols === 3 ? Math.min(48, col * .1) : cols === 2 ? 54 : 64), font = 9.6 + avatar * .196;
  const medal = Math.max(avatar * .36, font * .86), tube = avatar * .63;
  const name = medal * 2 + 8 + avatar + 11, score = font * .62 * (String(Math.max(0, best)).length + .6);
  const free = col - name - score - tube - font * 1.4;
  // A name longer than this is cut: one long name does not make all the tubes short.
  const most = clamp(free * [0, .45, .38, .45][cols], font * 5.2, font * (cols === 1 ? 12 : 9.4));
  const long = clamp((widest + .15) * font, Math.min(font * 4, most), most);
  const from = name + long + font * .7 + tube / 2;
  return {
    cols, lines, h, avatar, font, medal, tube, name, long, from,
    /** Middle of the left and right ends of a tube, and the start of the points. */
    length: col - from - tube / 2 - font * .6 - score, score: col - score,
    face: medal * 2 + 8 + avatar / 2,
    place: (k: number) => ({x: left + Math.floor(k / lines) * (col + between), y: y0 + (k % lines + .5) * h, col: Math.floor(k / lines), line: k % lines}),
  };
}
export type Rows = ReturnType<typeof rows>;

export type Point = [x: number, y: number, thickness: number];
/** Points of a tube on a fixed grid: the moving end uses the same points, so the parts meet exactly. */
export const gridOf = (t: Tubes) => clamp(Math.ceil(t.pace / 4.5), 6, 40);
export const pointAt = (h: History, t: Tubes, i: number, u: number): Point => { const r = h.rank(i, u); return [t.x(u), t.y(r), t.thick(r)]; };
const f = (v: number) => Math.round(v * 10) / 10;
/** The outline of a tube of changing thickness. The first point only gives the direction when `skip` is set. */
export function outline(pts: Point[], part: number, add: number, dy = 0, skip = 0) {
  const last = pts.length - 1, upper: string[] = [], lower: string[] = [];
  for (let j = skip; j <= last; j++) {
    const a = pts[Math.max(0, j - 1)], b = pts[Math.min(last, j + 1)];
    const slope = (b[1] - a[1]) / (b[0] - a[0] || 1), long = Math.hypot(1, slope), w = Math.max(0, pts[j][2] * part / 2 + add);
    const dx = -slope / long * w, up = w / long;
    upper.push(`${f(pts[j][0] - dx)} ${f(pts[j][1] + dy - up)}`); lower.push(`${f(pts[j][0] + dx)} ${f(pts[j][1] + dy + up)}`);
  }
  return `M${upper.join('L')}L${lower.reverse().join('L')}Z`;
}
/** The whole way of a player. Straight parts need no points in the middle. */
export function way(h: History, t: Tubes, i: number): Point[] {
  const grid = gridOf(t), pts: Point[] = [];
  for (let q = 0; q < h.n; q++) {
    pts.push(pointAt(h, t, i, q));
    if (h.ranks[i][q] !== h.ranks[i][q + 1]) for (let k = 1; k < grid; k++) pts.push(pointAt(h, t, i, q + k / grid));
    else pts.push(pointAt(h, t, i, q + 1 / grid), pointAt(h, t, i, q + (grid - 1) / grid));
  }
  return [...pts, pointAt(h, t, i, h.n)];
}
