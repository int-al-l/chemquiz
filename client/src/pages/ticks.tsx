// A list where some are marked: cards for a game or a quiz, questions for a game or a deck.
import {Checkbox} from '@gravity-ui/uikit';
import {useMemo, useState} from 'react';
import {matches, meant} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Photo} from '../photo.tsx';
import {Search, fmt, soft} from '../ui.tsx';

export interface Tickable {id: string}
export function Ticks<T extends Tickable>({groups, selected, onChange, face, texts, parts = [], some}: {
  groups: {id: string; name?: string; items: T[]}[]; selected: ReadonlySet<string>; onChange: (v: Set<string>) => void;
  face: (x: T) => {image?: string; name: string; note?: string}; /** What it is found by: the name first. */ texts: (x: T) => string[];
  /** Parts marked with one tap. */ parts?: {key: string; name: string; ids: string[]}[]; /** So many of them by chance. */ some?: number;
}) {
  const [query, search] = useState(''), all = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const term = useMemo(() => meant(query, () => all.flatMap(texts)), [query, all]).trim();
  const shown = groups.map((g) => ({...g, items: g.items.filter((x) => { const [name, ...others] = texts(x); return matches(name, term, ...others); })}));
  const visible = shown.flatMap((g) => g.items), checked = visible.every((x) => selected.has(x.id));
  const toggle = (ids: string[], add: boolean) => { const next = new Set(selected); for (const id of ids) if (add) next.add(id); else next.delete(id); onChange(next); };
  const chance = () => { const ids = all.map((x) => x.id); for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; } onChange(new Set(ids.slice(0, some))); };
  const chips = !term && (parts.length > 0 || (!!some && all.length > some));
  return <><Search value={query} onChange={search} label={tr('Search', 'Поиск')} near={term !== query.trim()} />
    {!visible.length ? <p>{tr('No matches', 'Ничего не найдено')}</p> :
      <button type="button" className="link card-bulk" onClick={() => toggle(visible.map((x) => x.id), !checked)}>
        {term ? checked ? tr('Clear matches', 'Снять выбор с найденных') : tr('Select matches', 'Выбрать найденные') : checked ? tr('Clear all', 'Снять все') : tr('Select all', 'Выбрать все')}</button>}
    {chips && <div className="only">{parts.map((p) => <button type="button" key={p.key} className="cat-ours" aria-pressed={selected.size === p.ids.length && p.ids.every((id) => selected.has(id))} onClick={() => onChange(new Set(p.ids))}>{p.name} {fmt(p.ids.length)}</button>)}
      {!!some && all.length > some && <button type="button" className="cat-ours" onClick={chance}>{tr(`${some} at random`, `${some} случайных`)}</button>}</div>}
    {shown.filter((g) => g.items.length).map((g) => <div key={g.id}>{g.name && <b>{soft(g.name)}</b>}
      {g.items.map((x) => { const f = face(x); return <label className="card-pick" key={x.id}>{f.image && <Photo loading="lazy" src={f.image} />}
        <span className="grow">{f.name}{f.note && <small>{f.note}</small>}</span>
        <Checkbox size="l" controlProps={{'aria-label': f.name}} checked={selected.has(x.id)} onUpdate={(on) => toggle([x.id], on)} /></label>; })}</div>)}</>;
}
