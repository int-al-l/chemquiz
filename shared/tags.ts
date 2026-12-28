// Subjects of materials in Explore. The author picks from one to three when the material is shown there, and the filter works by them.
// A key stays in the database: a name can be changed (client/src/pages/tags.tsx), a key cannot.
export const TAGS = ['chemistry', 'biology', 'physics', 'maths', 'computing', 'medicine', 'geography', 'history', 'society', 'languages', 'literature', 'art', 'other'] as const;
export type Tag = (typeof TAGS)[number];
export const MAX_TAGS = 3;
/** In the order of the list, without repeats and without keys that are gone. */
export const tagsOf = (list: readonly string[]): Tag[] => TAGS.filter((t) => list.includes(t));

/** Ready materials are about chemistry, except these. The deck of a verified author has its subject until he picks one himself. */
const READY: Record<string, Tag[]> = {'irregular-verbs': ['languages'], 'world-capitals': ['geography'], 'first-day-in-the-lab': ['chemistry']};
/** The subjects of a material nobody has picked them for. */
export const tagsByDefault = (id: string, ready: boolean): Tag[] => READY[id] ?? [ready ? 'chemistry' : 'other'];
