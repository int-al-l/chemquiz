import {useMemo, useState} from 'react';
import {api, matches, meant, type DeckBrief, type DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Checkbox} from '@gravity-ui/uikit';
import {Panel, Search, Main, Second, Failed, Waiting, useLoad, fmt, soft} from '../ui.tsx';
import {playable} from '../../../shared/quiz.ts';
import {Photo} from '../photo.tsx';
import {parts} from './stages.ts';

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

function CardDialog({alone, decks, value, change, close}: Props & {close: () => void}) {
  const load = useLoad(() => Promise.all(decks.map(d => api<DeckFull>(`/api/decks/${d.id}`))), deckKey(decks));
  const [query, search] = useState('');
  const [draft, setDraft] = useState(() => value && new Set(value.ids));
  const full = load.data ?? [];
  const all = full.flatMap(d => d.cards);
  const selected = draft ?? new Set(all.map(c => c.id));
  const ids = all.filter(c => selected.has(c.id)).map(c => c.id);
  const texts = (d: DeckFull, c: DeckFull['cards'][number]) => [d.name, c.name, c.description];
  const term = useMemo(() => meant(query, () => full.flatMap(d => d.cards.flatMap(c => texts(d, c)))), [query, load.data]).trim();
  const groups = full.map(d => ({...d, cards: d.cards.filter(c => { const [name, ...others] = texts(d, c); return matches(name, term, ...others); })}));
  const visible = groups.flatMap(d => d.cards);
  const checked = visible.every(c => selected.has(c.id));
  function toggle(keys: string[], add: boolean) {
    const next = new Set(selected);
    for (const key of keys) add ? next.add(key) : next.delete(key);
    setDraft(next);
  }
  function apply() {
    const briefs = full.map(d => ({...d, total: d.cards.filter(c => selected.has(c.id)).length, play: playable(d.cards, selected)}));
    change(ids.length === all.length ? undefined : {key: deckKey(decks), ids, briefs});
    close();
  }
  return <Panel open tall title={tr('Choose cards', 'Выбрать карточки')} onClose={close}
    foot={<Main disabled={!ids.length} onClick={apply}>{tr(`Done · ${fmt(ids.length)} of ${fmt(all.length)}`, `Готово · ${fmt(ids.length)} из ${fmt(all.length)}`)}</Main>}>
    {load.error ? <Failed error={load.error} again={load.again} /> : !load.data ? <Waiting slow={load.slow} /> : <>
      <Search value={query} onChange={search} near={term !== query.trim()} />
      {!visible.length ? <p>{tr('No matches', 'Ничего не найдено')}</p> :
        <button type="button" className="link card-bulk" onClick={() => toggle(visible.map(c => c.id), !checked)}>
          {term ? checked ? tr('Clear matches', 'Снять выбор с найденных') : tr('Select matches', 'Выбрать найденные')
            : checked ? tr('Clear all', 'Снять все') : tr('Select all', 'Выбрать все')}
        </button>}
      {alone && !term && parts(all).length > 0 && <div className="only">{parts(all).map(p => <button type="button" key={p.key} className="cat-ours" aria-pressed={selected.size === p.cards.length && p.cards.every(c => selected.has(c.id))} onClick={() => setDraft(new Set(p.cards.map(c => c.id)))}>{p.name} {p.cards.length}</button>)}</div>}
      {groups.filter(d => d.cards.length).map(d => <div key={d.id}>
        <b>{soft(d.name)}</b>
        {d.cards.map(c => <label className="card-pick" key={c.id}>
          {c.images[0] && <Photo loading="lazy" src={c.images[0]} />}
          <span className="grow">{c.name || c.description || tr('Unnamed', 'Без названия')}</span>
          <Checkbox size="l" controlProps={{'aria-label': c.name || c.description || tr('Unnamed', 'Без названия')}} checked={selected.has(c.id)} onUpdate={(on) => toggle([c.id], on)} />
        </label>)}
      </div>)}
    </>}
  </Panel>;
}
