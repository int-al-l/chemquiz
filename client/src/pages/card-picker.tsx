import {useMemo, useState} from 'react';
import {api, type DeckBrief, type DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Panel, Main, Second, Failed, Waiting, useLoad, fmt} from '../ui.tsx';
import {playable} from '../../../shared/quiz.ts';
import {parts} from './stages.ts';
import {Ticks} from './ticks.tsx';

export const deckKey = (decks: DeckBrief[]) => JSON.stringify(decks.map(d => [d.id, d.total]));
export type Selection = {key: string; ids: string[]; briefs: DeckBrief[]};
type Props = {/** The person plays alone: the cards are also chosen by how they go. */ alone?: boolean; decks: DeckBrief[]; value?: Selection; change: (value?: Selection) => void};

export function CardPicker(props: Props) {
  const [open, setOpen] = useState(false);
  const n = props.value?.ids.length, total = props.decks.reduce((a, d) => a + d.total, 0);
  return <>
    <Second onClick={() => setOpen(true)}>{n ? tr(`Cards · ${fmt(n)} of ${fmt(total)}`, `Карточки · ${fmt(n)} из ${fmt(total)}`) : tr('Choose cards', 'Выбрать карточки')}</Second>
    {open && <CardDialog {...props} close={() => setOpen(false)} />}
  </>;
}

/** Cards of several decks with ticks: here and in a quiz made from decks. */
export function CardTicks({decks, selected, onChange, alone, some}: {decks: DeckFull[]; selected: ReadonlySet<string>; onChange: (v: Set<string>) => void; alone?: boolean; some?: number}) {
  const groups = useMemo(() => decks.map((d) => ({id: d.id, name: d.name, items: d.cards})), [decks]), all = decks.flatMap((d) => d.cards);
  const deckOf = useMemo(() => new Map(decks.flatMap((d) => d.cards.map((c) => [c.id, d.name] as const))), [decks]);
  return <Ticks groups={groups} selected={selected} onChange={onChange} some={some} parts={alone ? parts(all).map((p) => ({key: p.key, name: p.name, ids: p.cards.map((c) => c.id)})) : []}
    face={(c) => ({image: c.images[0], name: c.name || c.description || tr('Unnamed', 'Без названия')})} texts={(c) => [deckOf.get(c.id) ?? '', c.name, c.description]} />;
}

function CardDialog({alone, decks, value, change, close}: Props & {close: () => void}) {
  const load = useLoad(() => Promise.all(decks.map(d => api<DeckFull>(`/api/decks/${d.id}`))), deckKey(decks));
  const [draft, setDraft] = useState(() => value && new Set(value.ids));
  const full = load.data ?? [];
  const all = full.flatMap(d => d.cards);
  const selected = draft ?? new Set(all.map(c => c.id));
  const ids = all.filter(c => selected.has(c.id)).map(c => c.id);
  function apply() {
    const briefs = full.map(d => ({...d, total: d.cards.filter(c => selected.has(c.id)).length, play: playable(d.cards, selected)}));
    change(ids.length === all.length ? undefined : {key: deckKey(decks), ids, briefs});
    close();
  }
  return <Panel open tall title={tr('Choose cards', 'Выбрать карточки')} onClose={close}
    foot={<Main disabled={!ids.length} onClick={apply}>{tr(`Done · ${fmt(ids.length)} of ${fmt(all.length)}`, `Готово · ${fmt(ids.length)} из ${fmt(all.length)}`)}</Main>}>
    {load.error ? <Failed error={load.error} again={load.again} /> : !load.data ? <Waiting slow={load.slow} /> : <CardTicks decks={full} selected={selected} onChange={setDraft} alone={alone} />}
  </Panel>;
}
