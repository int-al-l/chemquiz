// What stays in Explore with the filters on. Without the interface, so that tests can use it.
import type {Tag} from '../../shared/tags.ts';

interface Marked {ours: boolean; tags: Tag[]}
/** With several tags a material has at least one of them. */
export const fits = ({ours, tags}: Marked) => (x: Marked) => (!ours || x.ours) && (!tags.length || x.tags.some((t) => tags.includes(t)));
