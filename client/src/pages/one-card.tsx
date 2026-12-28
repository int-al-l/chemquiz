// One card is changed where it is seen: in Study and in looking through a deck.
import {api} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {onDemand} from '../part.tsx';
import {say} from '../toast.tsx';

export const CardPanel = onDemand(() => import('./card-panel.tsx').then((m) => m.CardPanel), {failed: (p) => { p.onClose(); say(tr('No connection', 'Нет соединения')); }});

/** The first change of a saved deck makes a personal copy with cards of its own. A game or a round of Study goes on with the cards it has, and here is where they are now. */
const moved = new Map<string, string>();
export const nowAt = (id: string): string => { const to = moved.get(id); return to ? nowAt(to) : id; };
/** Changes one card outside the editor: the rest of its deck stays as the server has it. Gives the deck the card is in now. */
export async function saveCard(from: string, c: Card): Promise<string> {
  const deck = nowAt(from), d = await api<DeckFull>(`/api/decks/${deck}`);
  // Another tab has made the copy meanwhile: its cards stand in the same order until they are moved.
  if (!d.own && !d.edit && d.libraryId) {
    const mine = await api<DeckFull>(`/api/decks/${d.libraryId}`);
    moved.set(deck, mine.id);
    d.cards.forEach((x, i) => { const y = mine.cards[i]; if (y && (x.id === c.id || y.name === x.name)) moved.set(x.id, y.id); });
    return saveCard(mine.id, c);
  }
  const id = nowAt(c.id), text = {id, name: c.name, description: c.description, images: c.images};
  const now = d.cards.find((x) => x.id === id);
  if (!now) throw new Error('Card not found');
  if (d.owned && d.groups.length) { await api(`/api/decks/${deck}/sync`, 'POST', {set: [{...text, v: (now as Card & {v?: number}).v ?? 1}]}); return deck; }
  const all = d.cards.map((x) => x.id);
  const r = await api<{id: string; cards?: Record<string, string>}>(`/api/decks/${deck}`, 'PUT', {icon: d.icon, name: d.name, cards: d.cards.map((x) => (x.id === id ? text : {id: x.id, name: x.name, description: x.description, images: x.images})), since: {seen: all, same: all.filter((x) => x !== id), head: true}});
  if (r.id !== deck) { moved.set(deck, r.id); for (const [old, now] of Object.entries(r.cards ?? {})) moved.set(old, now); }
  return r.id;
}
