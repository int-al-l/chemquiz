// One card is changed where it is seen: in Study and in looking through a deck.
import {api} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {onDemand} from '../part.tsx';
import {say} from '../toast.tsx';

export const CardPanel = onDemand(() => import('./card-panel.tsx').then((m) => m.CardPanel), {failed: (p) => { p.onClose(); say(tr('No connection', 'Нет соединения')); }});
/** Changes one card outside the editor: the rest of its deck stays as the server has it. */
export async function saveCard(deck: string, c: Card) {
  const d = await api<DeckFull>(`/api/decks/${deck}`), text = {id: c.id, name: c.name, description: c.description, images: c.images};
  const now = d.cards.find((x) => x.id === c.id);
  if (!now) throw new Error('Card not found');
  if (d.owned && d.groups.length) await api(`/api/decks/${deck}/sync`, 'POST', {set: [{...text, v: (now as Card & {v?: number}).v ?? 1}]});
  else {
    const all = d.cards.map((x) => x.id);
    await api(`/api/decks/${deck}`, 'PUT', {icon: d.icon, name: d.name, cards: d.cards.map((x) => (x.id === c.id ? text : {id: x.id, name: x.name, description: x.description, images: x.images})), since: {seen: all, same: all.filter((x) => x !== c.id), head: true}});
  }
}
