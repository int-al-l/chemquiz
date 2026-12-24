// The end of a multiplayer game: how the players are split and when each part starts. The server needs the times
// to show the places on the phones together with the big screen.
import {FINAL} from './proposals.ts';

/** Players on one page, and places that stay above the water. */
export const PAGE = 48, ABOVE = 8;

export const columnsOf = (players: number) => (players <= ABOVE ? 1 : players <= 24 ? 2 : 3);

export function pageSizes(players: number): number[] {
  const n = Math.max(1, Math.ceil(players / PAGE));
  return Array.from({length: n}, (_, i) => (FINAL.evenPages ? Math.floor(players / n) + Number(i < players % n) : Math.min(PAGE, players - i * PAGE)));
}

/** Seconds from the start. */
export function finalTimes(questions: number, players: number) {
  const n = Math.max(1, questions), first = pageSizes(players)[0];
  const start = .6, step = Math.max(2 / n, Math.min(FINAL.questionSeconds, FINAL.tubesSeconds / n));
  const end = start + step * n, fly = end + 1.4;
  /** The last row comes first, the winner closes the page. */
  const gap = Math.min(.05, 1.2 / first), winner = fly + gap * (first - 1);
  return {start, step, end, drain: end + .7, fly, gap, shown: winner + .8, ready: winner + 2.1};
}
