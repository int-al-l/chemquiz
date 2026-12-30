import squirrel from './squirrel.svg';
// Explore: the order, a row with the number of saves and the OdanQuiz label.
import {useEffect, useId, useRef, useSyncExternalStore, useState} from 'react';
import type {ReactNode} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import {Icon, Label, Popover, Sheet} from '@gravity-ui/uikit';
import {Bookmark, ChevronDown, SealCheck} from '../icons.ts';
import type {Marks} from '../api.ts';
import type {Choice} from './library-items.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {useWide, soft} from '../ui.tsx';
import {useBackStep} from '../trail.ts';
import './catalog.css';

// ---- the order and the filter of the catalogue stay while the site is open
let choice: Choice = {sort: 'popular', ours: false, tags: []};
const listeners = new Set<() => void>();
export const choose = (x: Partial<Choice>) => { choice = {...choice, ...x}; listeners.forEach((f) => f()); };
export const useChoice = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => choice);
export function Sort() {
  const {sort} = useChoice();
  return <SortBy value={sort} options={[['popular', tr('Popular', 'Популярные')], ['new', tr('New', 'Новые')]]} onChange={(v) => choose({sort: v})} />;
}
/** The list lies over the words, so the arrow always stands right after them. */
export function SortBy<T extends string>({value, options, onChange, label = tr('Sort', 'Сортировка')}: {value: T; options: [T, string][]; onChange: (v: T) => void; label?: string}) {
  return <span className="cat-sort"><b>{options.find(([v]) => v === value)![1]}</b><Icon data={ChevronDown} size={16} />
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></span>;
}
// ---- what is written about one material
export function Saves({n, size = 16}: {n: number; size?: number}) {
  return n > 0 ? <span className="saves" role="img" aria-label={currentLabels().saves(n)}><Icon data={Bookmark} size={size} />{currentLabels().fmt(n)}</span> : null;
}
/** The label says who made the material. On its own page a press explains it; in a list (`still`) the whole row opens the material. */
export function Badge({still, verified}: {still?: boolean; verified?: string}) {
  const [open, setOpen] = useState(false);
  const wide = useWide();
  const text = verified === 'Denis Chusov' ? 'Doctor of Sciences Denis Chusov' : verified ? tr('Verified author', 'Подтверждённый автор') : tr('Created by the OdanQuiz team.', 'Материал создан командой OdanQuiz.');
  const label = verified === 'Denis Chusov' ? <img src={squirrel} width={23} height={23} alt={text} title={still ? text : undefined} /> : <Label theme="info" size="s" icon={<Icon data={SealCheck} size={14} />}>{verified ? tr('Verified', 'Проверен') : 'OdanQuiz'}</Label>;
  useBackStep(open, () => setOpen(false));
  if (still) return <span className="badge">{label}</span>;
  if (wide) return <Popover trigger="click" placement="bottom" open={open} onOpenChange={setOpen} content={<p className="badge-text">{text}</p>} aria-label={text}>
    <button type="button" className="badge">{label}</button></Popover>;
  return <><button type="button" className="badge" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{label}</button>
    <Sheet open={open} onOpenChange={setOpen} aria-label={text}><p className="badge-text">{text}</p></Sheet></>;
}
/** What is typed into the search of a list. The address keeps it for the way back, but it follows a moment later:
 *  the router changes it in its own time, and a field that waited for that lost letters on a slow phone. */
export function useTyped(): [string, (v: string) => void] {
  const [p, setP] = useSearchParams(), there = p.get('q') ?? '', [typed, setTyped] = useState(there), known = useRef(there);
  useEffect(() => { if (there !== known.current) { known.current = there; setTyped(there); } }, [there]);
  useEffect(() => {
    if (typed === known.current) return;
    const t = setTimeout(() => { known.current = typed; setP((now) => { const x = new URLSearchParams(now); if (typed) x.set('q', typed); else x.delete('q'); return x; }, {replace: true}); }, 250);
    return () => clearTimeout(t);
  }, [typed]);
  return [typed, setTyped];
}
/** On the page of a material the author leads to everything of theirs in the Library: the search knows names too. */
const Author = ({name}: {name: string}) => <Link className="author" title={tr(`Everything by ${name}`, `Всё от автора ${name}`)} to={`/library/catalog?${new URLSearchParams({q: name})}`}>{name}</Link>;
/** With `more` the name of the author is a link. Only team materials have no name of the author. */
export const Facts = ({count, author, verifiedAuthor, more, ours, saves = 0, still, children}: {count: ReactNode; author?: string; verifiedAuthor?: string; more?: boolean; ours?: boolean; saves?: number; still?: boolean; children?: ReactNode}) =>
  <small className="facts">
    {verifiedAuthor ? <>
      {count && <span className="verified-count">{count}</span>}
      <span className="verified-byline"><span>by {more ? <Author name={verifiedAuthor} /> : verifiedAuthor}</span><Badge still={still} verified={verifiedAuthor} /></span>
    </> : <>
      {(count || author) && <span>{count}{!ours && author && <> · {tr('by', 'автор')} {more ? <Author name={author} /> : author}</>}</span>}
      {ours && <Badge still={still} />}
    </>}
    {children}<Saves n={saves} size={18} />
  </small>;

/** A row of Explore. The link covers the row and the label lies over it, so one button is never inside another. */
export function CatalogRow({to, icon, name, count, m, on, className = 'side-deck', end, onClick, note}: {note?: ReactNode;
  to: string; icon: ReactNode; name: string; count: string; m: Marks & {author: string; verifiedAuthor?: string}; on?: boolean; className?: string; end?: ReactNode; onClick?: () => void;
}) {
  const id = useId();
  return <div className={`${className} cat-row ${on ? 'on' : ''}`}>
    <Link to={to} className="cat-link" aria-labelledby={id} aria-current={on ? 'page' : undefined} onClick={onClick} />
    {icon}<span className="grow"><b id={id}>{soft(name)}</b><Facts still count={count} author={m.author} verifiedAuthor={m.verifiedAuthor} ours={m.ours}>{note}</Facts></span><Saves n={m.saves} />{end}
  </div>;
}
