// Spaced repetition. Every rule from the "Как считаются повторения" section of the spec lives here.
import {createEmptyCard, fsrs} from 'ts-fsrs';
import type {Card, Grade} from 'ts-fsrs';

export const LEARNED_DAYS = 21;
export const REVIEWS_PER_NEW = 6;
const DAY = 86_400_000;
const DAY_STARTS_AT = 4 * 3_600_000; // 4:00 local time, like Anki

// enable_short_term is off: intervals are whole days, "Again" today is handled by the study queue.
const scheduler = fsrs({request_retention: 0.9, enable_short_term: false, enable_fuzz: false});

export function validTz(tz: unknown): string {
  try {
    if (typeof tz === 'string' && tz.length < 60) return new Intl.DateTimeFormat('en', {timeZone: tz}).resolvedOptions().timeZone;
  } catch { /* unknown zone */ }
  return 'UTC';
}

/** Number of the study day for a moment in the person's time zone. */
export function dayOf(at: number, tz: string): number {
  const p = new Intl.DateTimeFormat('en-CA', {timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'})
    .formatToParts(new Date(at));
  const v = (t: string) => Number(p.find((x) => x.type === t)!.value);
  const midnight = Date.UTC(v('year'), v('month') - 1, v('day'));
  return Math.floor((midnight + v('hour') * 3_600_000 - DAY_STARTS_AT) / DAY);
}

const date = (day: number) => new Date(day * DAY);
export type Saved = string | null;

function load(state: Saved, day: number): Card {
  if (!state) return createEmptyCard(date(day));
  const c = JSON.parse(state);
  return {...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined};
}

export function grade(state: Saved, rating: number, day: number) {
  const {card} = scheduler.next(load(state, day), date(day), rating as Grade);
  const interval = Math.max(1, card.scheduled_days);
  return {state: JSON.stringify(card), interval, due: day + interval};
}

/** Days until the next review for Again, Hard, Good, Easy. 0 means "today". */
export function preview(state: Saved, day: number): number[] {
  const r = scheduler.repeat(load(state, day), date(day));
  return [0, ...[2, 3, 4].map((g) => Math.max(1, r[g as Grade].card.scheduled_days))];
}

export function recall(state: string, day: number): number {
  return scheduler.get_retrievability(load(state, day), date(day), false);
}
