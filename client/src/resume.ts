// A solo game lives in the page. A phone may drop the page in the background, and a reload drops it too: the game goes on from the same question.
// The questions are written once: with a thousand of them a phone would be busy after every answer.
const KEY = 'play-now', STEP = 'play-step', LONG_AGO = 6 * 3_600_000;
interface Held {/** The entry of the browser's history: a new visit to Play starts from the beginning. */ place: string; user: number; /** The step belongs to this game. */ id: number; kind: string; game: object}
interface Step {id: number; at: number; now: object}

let kept: {of: object; id: number} | null = null;
/** `of` is the same object while the same game goes on; `game` never changes in it, `now` does. */
export const hold = (kind: string, place: string, user: number | undefined, of: object, game: object, now: object) => {
  try {
    if (kept?.of !== of) {
      kept = {of, id: Math.random()};
      sessionStorage.removeItem(KEY);
      sessionStorage.setItem(KEY, JSON.stringify({kind, place, user: user ?? 0, id: kept.id, game} satisfies Held));
    }
    sessionStorage.setItem(STEP, JSON.stringify({id: kept.id, at: Date.now(), now} satisfies Step));
  } catch { /* full or blocked: the game just does not survive a reload */ }
};
/** The first page of a visit has no entry of its own, so an address that was typed anew looks like a reload. A game started since then (`kept`) is not such a case: its author may come back from the editor. */
const typed = (place: string) => place === 'default' && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate' && !(document as {wasDiscarded?: boolean}).wasDiscarded;
export function held<T>(kind: string, place: string, user: number | undefined): T | null {
  try {
    const h = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Held | null, s = JSON.parse(sessionStorage.getItem(STEP) ?? 'null') as Step | null;
    return h && s && s.id === h.id && (kept?.id === h.id || !typed(place)) && h.kind === kind && h.place === place && h.user === (user ?? 0) && Date.now() - s.at < LONG_AGO ? {...h.game, ...s.now} as T : null;
  } catch { return null; }
}
export const letGo = () => { kept = null; try { sessionStorage.removeItem(KEY); sessionStorage.removeItem(STEP); } catch { /* blocked */ } };
