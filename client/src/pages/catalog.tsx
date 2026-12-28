import squirrel from './squirrel.svg';
// Explore: the order, the filter, a row with the number of saves and the OdanQuiz label.
import {useEffect, useId, useRef, useSyncExternalStore, useState} from 'react';
import type {ReactNode} from 'react';
import {Link, useLocation, useNavigationType, useSearchParams} from 'react-router-dom';
import {Icon, Label, Popover, Sheet} from '@gravity-ui/uikit';
import {Bookmark, ChevronDown, SealCheck} from '../icons.ts';
import {matches} from '../api.ts';
import type {AllDecks, AllTests, DeckBrief, ExploreDeck, ExploreFolder, ExploreTest, Marks, QuizFolder} from '../api.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {DeckIcon, FolderIcon, cards, decksN, loose, useWide, soft} from '../ui.tsx';
import {useBackStep} from '../trail.ts';
import './catalog.css';

// ---- the order and the filter are the same for decks and quizzes and stay while the site is open
interface Choice {sort: 'popular' | 'new'; ours: boolean}
let choice: Choice = {sort: 'popular', ours: false};
const listeners = new Set<() => void>();
const choose = (x: Partial<Choice>) => { choice = {...choice, ...x}; listeners.forEach((f) => f()); };
export const useChoice = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => choice);

/** Popular: more saves first, then the newer one. New: by the first showing in Explore. */
const arrange = <T,>(items: T[], marks: (x: T) => Marks, sort: Choice['sort']) => [...items].sort((a, b) => {
  const x = marks(a), y = marks(b);
  return (sort === 'popular' ? y.saves - x.saves : 0) || y.shownAt - x.shownAt;
});
export type DeckItem = {f: ExploreFolder} | {d: ExploreDeck};
/** Folders and decks in one list. Without a search the decks of a folder are found inside it. */
export function exploreDecks(all: AllDecks, q: string, {sort, ours}: Choice): DeckItem[] {
  const folders = all.exploreFolders.filter((f) => !ours || f.ours);
  const decks = (q.trim() ? all.explore : loose({folders, decks: all.explore})).filter((d) => !ours || d.ours);
  return arrange<DeckItem>([...folders.filter((f) => matches(f.name, q, f.otherName, f.author)).map((f) => ({f})), ...decks.filter((d) => matches(d.name, q, d.otherName, d.author)).map((d) => ({d}))], (x) => ('f' in x ? x.f : x.d), sort);
}
export type TestItem = {f: QuizFolder} | {x: ExploreTest};
export function exploreTests(all: AllTests, q: string, {sort, ours}: Choice): TestItem[] {
  const folders = all.folders.filter((f) => !ours || f.ours), inside = new Set(q.trim() ? [] : folders.flatMap((f) => f.quizzes));
  const quizzes = all.explore.filter((x) => (!ours || x.ours) && !inside.has(x.id));
  return arrange<TestItem>([...folders.filter((f) => matches(f.name, q)).map((f) => ({f})), ...quizzes.filter((x) => matches(x.name, q, x.folder, x.author)).map((x) => ({x}))], (x) => ('f' in x ? x.f : x.x), sort);
}
export function Sort() {
  const {sort} = useChoice();
  return <SortBy value={sort} options={[['popular', tr('Popular', 'Популярные')], ['new', tr('New', 'Новые')]]} onChange={(v) => choose({sort: v})} />;
}
/** The list lies over the words, so the arrow always stands right after them. */
export function SortBy<T extends string>({value, options, onChange, label = tr('Sort', 'Сортировка')}: {value: T; options: [T, string][]; onChange: (v: T) => void; label?: string}) {
  return <span className="cat-sort"><b>{options.find(([v]) => v === value)![1]}</b><Icon data={ChevronDown} size={16} />
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select></span>;
}
export function OnlyOurs() {
  const {ours} = useChoice();
  return <button type="button" className="cat-ours" aria-pressed={ours} onClick={() => choose({ours: !ours})}>{tr('From OdanQuiz', 'От OdanQuiz')}</button>;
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
/** Words for the search of the Library that came with a link. Going back in the browser does not bring them again. */
export function useAskedFor(set: (q: string) => void) {
  const {key, state} = useLocation(), how = useNavigationType();
  useEffect(() => { if (how !== 'POP' && state?.q) set(state.q); }, [key]);
}
/** What is typed into the search of a list on a phone. The address keeps it for the way back, but it follows a moment later:
 *  the router changes it in its own time, and a field that waited for that lost letters on a slow phone. */
export function useTyped(): [string, (v: string) => void] {
  const [p, setP] = useSearchParams(), there = p.get('q') ?? '', [typed, setTyped] = useState(there), known = useRef(there);
  useEffect(() => { if (there !== known.current) { known.current = there; setTyped(there); } }, [there]);
  useEffect(() => {
    if (typed === known.current) return;
    const t = setTimeout(() => { known.current = typed; setP(typed ? {q: typed} : {}, {replace: true}); }, 250);
    return () => clearTimeout(t);
  }, [typed]);
  return [typed, setTyped];
}
/** The same search in the other tab of the Library. */
export const asked = (q: string) => (q ? `?${new URLSearchParams({q})}` : '');
/** On the page of a material the author leads to everything of theirs in the Library: the search knows names too. */
function Author({name, kind}: {name: string; kind: 'decks' | 'quizzes'}) {
  const wide = useWide(), {pathname, search, state} = useLocation(), beside = wide && /^\/(d|f|q|quizzes)\//.test(pathname);
  return <Link className="author" title={tr(`Everything by ${name}`, `Всё от автора ${name}`)} {...(beside ? {to: pathname + search, replace: true, state: {...state, q: name}} : wide ? {to: `/${kind}`, state: {q: name}} : {to: `/${kind}?${new URLSearchParams({q: name})}`})}>{name}</Link>;
}
/** With `more` the name of the author is a link. Only team materials have no name of the author. */
export const Facts = ({count, author, verifiedAuthor, more, ours, saves = 0, still, children}: {count: ReactNode; author?: string; verifiedAuthor?: string; more?: 'decks' | 'quizzes'; ours?: boolean; saves?: number; still?: boolean; children?: ReactNode}) =>
  <small className="facts">
    {verifiedAuthor ? <>
      {count && <span className="verified-count">{count}</span>}
      <span className="verified-byline"><span>by {more ? <Author name={verifiedAuthor} kind={more} /> : verifiedAuthor}</span><Badge still={still} verified={verifiedAuthor} /></span>
    </> : <>
      {(count || author) && <span>{count}{!ours && author && <> · {tr('by', 'автор')} {more ? <Author name={author} kind={more} /> : author}</>}</span>}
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
export const DeckRow = ({d, ...rest}: {d: ExploreDeck; on?: boolean; className?: string; onClick?: () => void; size?: number}) =>
  <CatalogRow to={`/d/${d.id}`} icon={<DeckIcon icon={d.icon} size={rest.size} />} name={d.name} count={cards(d.total)} m={d} {...rest} />;
export const FolderRow = ({f, ...rest}: {f: ExploreFolder; on?: boolean; className?: string; end?: ReactNode; size?: number}) =>
  <CatalogRow to={`/f/${f.id}`} icon={<FolderIcon icon={f.icon} size={rest.size} />} name={f.name} count={decksN(f.decks.length)} m={f} {...rest} />;
export const inExplore = (d: DeckBrief): d is ExploreDeck => 'saves' in d;

const FIRST_ROWS = 3;
/** The first rows of a long list and a button with the rest. What is open on the right stays in sight. */
export function Folded<T>({items, render, limited, now}: {items: T[]; render: (item: T) => ReactNode; limited: boolean; now?: (item: T) => boolean}) {
  const [all, setAll] = useState(false);
  // A button instead of one or two rows would save no room.
  if (!limited || items.length - FIRST_ROWS <= 2) return <>{items.map(render)}</>;
  const at = now ? items.findIndex(now) : -1, rows = all ? items : items.filter((_, i) => i < FIRST_ROWS || i === at), hidden = items.length - rows.length;
  return <>{rows.map(render)}<button type="button" className="deck-more" aria-expanded={all} onClick={() => setAll(!all)}>
    {all ? tr('Show less', 'Свернуть') : tr(`${hidden} more`, `Ещё ${hidden}`)}<Icon data={ChevronDown} size={16} /></button></>;
}
