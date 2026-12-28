// Where people stand around the QR code before a multiplayer game. No drawing here. Sizes are in units of the board, 1280 × 720 or more.

/** Radius of a circle and the places on it. The step between circles keeps a face and its name clear of the neighbours at any turn. */
export const RINGS = [{r: 228, n: 10, step: 1}, {r: 324, n: 15, step: 1}, {r: 420, n: 24, step: 7}, {r: 516, n: 30, step: 11}];
/** From the middle of a face: to the sides for the name, up to the top of the avatar, down to the end of the name. */
export const FACE = {side: 46, up: 28, down: 47};
export const TURN_MS = 240_000;
/** A face starts to go before it touches something: this is how far it moves while it fades. */
const SPARE = 9;

export type Box = [left: number, top: number, right: number, bottom: number];
/** What stands on the board besides the people, from the middle of the board: the cross with the full screen button, the number of people and Start. */
export const blocks = (w: number, h: number): Box[] => [[-w / 2, -h / 2, -w / 2 + 168, -h / 2 + 88], [w / 2 - 200, -h / 2, w / 2, -h / 2 + 88], [w / 2 - 228, h / 2 - 108, w / 2, h / 2]];
export const spot = (r: number, angle: number) => { const a = angle * Math.PI / 180; return {x: r * Math.sin(a), y: -r * Math.cos(a)}; };
export const boxOf = ({x, y}: {x: number; y: number}): Box => [x - FACE.side, y - FACE.up, x + FACE.side, y + FACE.down];
/** Whether a face at this angle would leave the screen or touch something. */
export function hidden(r: number, angle: number, w: number, h: number) {
  const [left, top, right, bottom] = boxOf(spot(r, angle)), s = SPARE;
  return left < -w / 2 + s || right > w / 2 - s || top < 3 - h / 2 || bottom > h / 2 - 3
    || blocks(w, h).some((b) => left < b[2] + s && right > b[0] - s && top < b[3] + s && bottom > b[1] - s);
}

export interface Seat {ring: number; angle: number}
/** Places for this many people. When there are more people than places, `more` counts the others, and a place on the first circle, which is always in sight, belongs to them.
 *  `still`: the circles do not turn, so only the places in sight are used. */
export function seating(count: number, w: number, h: number, still: boolean): {seats: Seat[]; more: number; moreAt?: Seat} {
  const all = RINGS.flatMap(({r, n, step}, ring) => Array.from({length: n}, (_, i) => ({ring, angle: i * step % n * 360 / n})).filter((p) => !still || !hidden(r, p.angle, w, h)));
  const first = RINGS[0].n;
  if (count > all.length) return {seats: [...all.slice(0, first - 1), ...all.slice(first)], more: count - all.length + 1, moreAt: all[first - 1]};
  const seats = all.slice(0, count);
  // A few people stand evenly.
  return {seats: count < first ? seats.map((p, i) => ({...p, angle: 360 / count * i})) : seats, more: 0};
}
