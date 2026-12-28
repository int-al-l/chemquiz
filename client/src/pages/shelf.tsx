// A window to take ready things from: cards for a deck, questions for a quiz. They are sorted by topics, found by words and marked one by one.
import {useMemo, useState} from 'react';
import type {ReactNode} from 'react';
import {Checkbox, Icon} from '@gravity-ui/uikit';
import {matches, meant} from '../api.ts';
import {ruPlural, useI18n} from '../i18n.tsx';
import {Funnel} from '../icons.ts';
import {fmt, Failed, Main, Panel, Search, Waiting, useWide} from '../ui.tsx';

export interface Topic {name: string; /** The heading it stands under. */ part?: string}
interface Props<T> {
  /** Rows of text instead of tiles. */ plain?: boolean; title: string; aside?: ReactNode; hint?: ReactNode; search: string; onClose: () => void;
  items?: T[]; failed?: boolean; again: () => void; topics: Topic[]; topicOf: (x: T) => string; words: (x: T) => (string | undefined)[];
  /** What all the topics together and one of them are called. */ all: string; topicsName: string; count: (n: number) => string;
  row: (x: T, on: boolean, tap: () => void) => ReactNode; button: (n: number) => string; none?: string; most?: number; onAdd: (list: T[]) => void;
}
export function Shelf<T extends {id: string}>({plain, title, aside, hint, search, onClose, items, failed, again, topics: names, topicOf, words, all, topicsName, count, row, button, none, most = Infinity, onAdd}: Props<T>) {
  const {t} = useI18n(), wide = useWide();
  const [typed, setQ] = useState(''), [on, setOn] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]), [filter, setFilter] = useState<string[] | null>(null);
  const list = items ?? [];
  const q = useMemo(() => meant(typed, () => list.flatMap(words)), [typed, items]);
  const show = list.filter((x) => { const [first = '', ...others] = words(x); return matches(first, q, ...others) && (!topics.length || topics.includes(topicOf(x))); });
  const picked = show.length > 0 && show.every((x) => on.includes(x.id));
  const sizes = useMemo(() => { const m = new Map<string, number>(); for (const x of list) m.set(topicOf(x), (m.get(topicOf(x)) ?? 0) + 1); return m; }, [items]);
  const head = `${topics.length === 1 ? topics[0] : topics.length ? t(`${topics.length} topics`, `${topics.length} ${ruPlural(topics.length, 'тема', 'темы', 'тем')}`) : all} · ${count(show.length)}`;
  const parts = [...new Set(names.map((x) => x.part))];
  const topicRows = (draw: (name: string) => ReactNode) => parts.map((part) => <div className="topic-part" key={part ?? ''}>{part && <h3>{part}</h3>}{names.filter((x) => x.part === part).map((x) => draw(x.name))}</div>);
  return <><Panel tall kind="library" open aside={aside} title={title} onClose={onClose} foot={<Main disabled={!on.length || on.length > most} onClick={() => onAdd(list.filter((x) => on.includes(x.id)))}>{button(on.length)}</Main>}>
    {wide && <div className="topics" role="group" aria-label={topicsName}><label><span>{all}</span><small>{fmt(list.length)}</small><Checkbox size="l" controlProps={{'aria-label': all}} checked={!topics.length} onUpdate={() => setTopics([])} /></label>
      {topicRows((name) => <label key={name}><span>{name}</span><small>{sizes.get(name)}</small><Checkbox size="l" controlProps={{'aria-label': name}} checked={topics.includes(name)} onUpdate={(v) => setTopics(v ? [...topics, name] : topics.filter((x) => x !== name))} /></label>)}</div>}
    <div className="lib-main"><div className="with-filter"><Search value={typed} onChange={setQ} label={search} />{!wide && <button type="button" className={`icon-btn filter ${topics.length ? 'on' : ''}`} aria-label={topics.length ? `${topicsName}: ${topics.length}` : topicsName} onClick={() => setFilter(topics)}><Icon data={Funnel} size={20} />{topics.length > 0 && <i>{topics.length}</i>}</button>}</div>
    {q !== typed && <p className="near-note" role="status">{t('No exact match. Similar:', 'Точного совпадения нет. Похожее:')}</p>}
    {hint}
    {failed ? <Failed again={again} /> : !items ? <Waiting slow /> : !list.length ? <p className="nothing">{none}</p> : <><div className="lib-head"><span>{head}</span>{show.length > 0 && <button type="button" className="link" onClick={() => setOn(picked ? on.filter((id) => !show.some((x) => x.id === id)) : [...new Set([...on, ...show.map((x) => x.id)])])}>{picked ? t('Clear', 'Снять выделение') : t('Select all', 'Выбрать все')}</button>}</div>
      <div className={plain ? 'take-rows' : 'lib'}>{show.map((x) => { const s = on.includes(x.id); return row(x, s, () => setOn(s ? on.filter((id) => id !== x.id) : [...on, x.id])); })}</div>{!show.length && <p className="nothing">{t('Nothing found', 'Ничего не найдено')}</p>}</>}</div>
  </Panel>
  <Panel open={filter !== null} title={topicsName} onClose={() => setFilter(null)} foot={<Main onClick={() => { setTopics(filter!); setFilter(null); }}>{t('Done', 'Готово')}</Main>}>
    <label className="pick-row all"><span>{all}</span><Checkbox size="l" controlProps={{'aria-label': all}} checked={!filter?.length} onUpdate={() => setFilter([])} /></label>
    <div className="rows">{topicRows((name) => <label className="pick-row" key={name}><span className="grow"><b>{name}</b><small>{count(sizes.get(name) ?? 0)}</small></span><Checkbox size="l" controlProps={{'aria-label': name}} checked={!!filter?.includes(name)} onUpdate={(v) => setFilter(v ? [...filter!, name] : filter!.filter((x) => x !== name))} /></label>)}</div></Panel></>;
}
