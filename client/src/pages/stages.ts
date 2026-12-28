// Parts of a deck by how its cards go for this person: learned, in work, new, hard.
import type {DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';

export type Only = 'done' | 'work' | 'new' | 'hard';
type One = DeckFull['cards'][number];
const IS: Record<Only, (c: One) => boolean> = {done: (c) => c.stage === 'done', work: (c) => c.stage === 'work' || c.stage === 'hard', new: (c) => !c.stage, hard: (c) => c.stage === 'hard'};
/** Only the parts that say something: not an empty one, and not the whole deck. */
export const parts = (cards: One[]) => (!cards.some((c) => c.stage) ? [] : ([['done', tr('Learned', 'Выученные')], ['work', tr('Learning', 'В работе')], ['new', tr('New', 'Новые')], ['hard', tr('Hard', 'Трудные')]] as [Only, string][])
  .map(([key, name]) => ({key, name, cards: cards.filter(IS[key])})).filter((p) => p.cards.length > 0 && p.cards.length < cards.length));
/** The part named in the address of the page; the whole deck when there is none. */
export function onlyCards(d: DeckFull, only: string | null) {
  const all = parts(d.cards), on = all.find((p) => p.key === only);
  return {only: on?.key ?? 'all', cards: on?.cards ?? d.cards, tail: on ? `?only=${on.key}` : '', options: all.length ? [['all', tr('All', 'Все')] as [string, string], ...all.map((p): [string, string] => [p.key, `${p.name}: ${p.cards.length}`])] : []};
}
