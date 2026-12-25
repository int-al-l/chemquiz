import {useState} from 'react';
import {api, type DeckBrief, type DeckFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Checkbox} from '@gravity-ui/uikit';
import {Panel, Search, Main, Second, Failed, Waiting, useLoad, fmt, soft} from '../ui.tsx';
import {playable} from '../../../shared/quiz.ts';
import {Photo} from '../photo.tsx';

export const deckKey = (decks: DeckBrief[]) => JSON.stringify(decks.map(d => [d.id, d.total]));
export type Selection = {key: string; ids: string[]; briefs: DeckBrief[]};
type Props = {decks: DeckBrief[]; value?: Selection; change: (value?: Selection) => void};

export function CardPicker(props: Props) {
  const [open, setOpen] = useState(false);
  const n = props.value?.ids.length, total = props.decks.reduce((a, d) => a + d.total, 0);
  return <>
    <Second onClick={() => setOpen(true)}>{n ? tr(`Cards · ${fmt(n)} of ${fmt(total)}`, `Карточки · ${fmt(n)} из ${fmt(total)}`) : tr('Choose cards', 'Выбрать карточки')}</Second>
    {open && <CardDialog {...props} close={() => setOpen(false)} />}
  </>;
}

function CardDialog({decks, value, change, close}: Props & {close: () => void}) {
  const load = useLoad(() => Promise.all(decks.map(d => api<DeckFull>(`/api/decks/${d.id}`))), deckKey(decks));
  const [query, search] = useState('');
  const [draft, setDraft] = useState(() => value && new Set(value.ids));
  const full = load.data ?? [];
  const all = full.flatMap(d => d.cards);
  const selected = draft ?? new Set(all.map(c => c.id));
  const ids = all.filter(c => selected.has(c.id)).map(c => c.id);
  const term = query.trim().toLowerCase();
  const groups = full.map(d => ({...d, cards: d.cards.filter(c => [d.name, c.name, c.description].some(s => s.toLowerCase().includes(term)))}));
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
      <Search value={query} onChange={search} />
      {!visible.length ? <p>{tr('No matches', 'Ничего не найдено')}</p> :
        <button type="button" className="link card-bulk" onClick={() => toggle(visible.map(c => c.id), !checked)}>
          {term ? checked ? tr('Clear matches', 'Снять выбор с найденных') : tr('Select matches', 'Выбрать найденные')
            : checked ? tr('Clear all', 'Снять все') : tr('Select all', 'Выбрать все')}
        </button>}
      {groups.filter(d => d.cards.length).map(d => <div key={d.id}>
        <b>{soft(d.name)}</b>
        {d.cards.map(c => <label className="card-pick" key={c.id}>
          {c.images[0] && <Photo loading="lazy" src={c.images[0]} />}
          <span className="grow">{c.name || c.description || tr('Unnamed', 'Без названия')}</span>
          <Checkbox size="l" checked={selected.has(c.id)} onUpdate={(on) => toggle([c.id], on)} />
        </label>)}
      </div>)}
    </>}
  </Panel>;
}
