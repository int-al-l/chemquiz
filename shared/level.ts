/** Experience: a card brings it once when it is first answered in Study and once when it is learned. It is never taken back. */
export const XP_FIRST = 1;
export const XP_LEARNED = 10;
/** All the experience a level starts with: 0, 20, 60, 120, 200… Every next level is 20 longer. */
export const levelStart = (level: number) => 10 * level * (level - 1);
export function levelOf(xp: number) {
  let level = 1;
  while (xp >= levelStart(level + 1)) level++;
  return {level, have: xp - levelStart(level), need: levelStart(level + 1) - levelStart(level)};
}
/** Some levels open an avatar: the level and the id in client/src/avatars.json. */
export const LEVEL_AVATARS = [[3, 26], [5, 27], [7, 28], [10, 29], [12, 30], [15, 31], [20, 32], [25, 33], [30, 34]].map(([level, avatar]) => ({level, avatar}));
/** Avatars open to everybody. */
export const FREE_AVATARS = [0, 21, 22, 23, 24, 25];

/** Reuse a guest's saved avatar only if it is still available to everyone. */
export function starterAvatar(saved?: unknown): number {
  if (typeof saved === 'number' && FREE_AVATARS.includes(saved)) return saved;
  return FREE_AVATARS[Math.floor(Math.random() * FREE_AVATARS.length)];
}
