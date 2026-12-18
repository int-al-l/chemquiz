export const MAX_STREAK = 4;

/** Before streak bonuses, a right answer brings 1000 points at once and 500 at the last moment. */
export const points = (leftMs: number, totalMs: number, streak = 1) => {
  const base = 500 + Math.round(500 * Math.min(1, Math.max(0, leftMs / totalMs)));
  const bonus = 10 * (Math.min(MAX_STREAK, Math.max(1, streak)) - 1);
  return Math.round(base * (100 + bonus) / 100);
};
