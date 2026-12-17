/** A right answer brings 1000 points at once and 500 at the last moment. */
export const points = (leftMs: number, totalMs: number) => 500 + Math.round(500 * Math.min(1, Math.max(0, leftMs / totalMs)));
