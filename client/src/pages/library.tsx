// Library: courses, the person's materials and the catalogue. Folders, decks and quizzes stand in one list; the switch and the filter narrow it.
import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import type {ReactNode} from 'react';
import {Link, Navigate, Outlet, useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Sparkles} from '@gravity-ui/icons';
import {Icon, Popover} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import type {Tag} from '../../../shared/tags.ts';
import {BookmarkFill, Cap, ChevronRight, CircleQuestion, Folder as FolderPic, Funnel, Layers, Plus, Xmark} from '../icons.ts';
import {meant} from '../api.ts';
import type {AllDecks, Stats} from '../api.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {libraryTips, useDeckHint, useGuide} from '../guide.tsx';
import {above, before, retreat} from '../trail.ts';
import {say} from '../toast.tsx';
import {BackInFrame, Bar, DeckIcon, Due, Failed, FolderIcon, IconButton, InFrame, InfoButton, Main, Page, Panel, Search, TopBar, Veil, Waiting, cards, inStudy, paceNote, signIn, soft, useAi, useLibrary, useSession, useWide} from '../ui.tsx';
import {CatalogRow, Sort, choose, useChoice, useTyped} from './catalog.tsx';
import {catalogItems, catalogTags, dueIn, groupItems, itemId, mineItems, mineTags, namesOf} from './library-items.ts';
import type {CatalogItem, MineItem, Show} from './library-items.ts';
import {Courses, Soon} from './courses.tsx';
import {MakeFolder} from './folders.tsx';
import {Inside, useInside} from './inside.tsx';
import {ListsCtx, useLists} from './lists.ts';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {tagName} from './tags.tsx';
import {inFolder, questionsN, quizzesN, testName, useTests} from './tests.tsx';
import './library.css';

const isList = (path: string) => /^\/library(\/|$)/.test(path);
/** The lists live here, over the pages of decks, folders and quizzes: on the way back they are there at once and are read again. */
export function LibraryFrame() {
  const wide = useWide(), listed = isList(useLocation().pathname), was = useRef(listed), [on, setOn] = useState(listed);
  const decks = useLibrary(on), tests = useTests(on), again = () => { decks.again(); tests.again(); };
  useEffect(() => { if (listed && !was.current) { if (on) again(); else setOn(true); } was.current = listed; }, [listed]);
  const page = <ListsCtx.Provider value={{decks, tests, again}}><Outlet /></ListsCtx.Provider>;
  return wide ? <div className="page frame solo"><TopBar /><div className="split"><InFrame.Provider value><BackInFrame.Provider value>{page}</BackInFrame.Provider></InFrame.Provider></div></div> : page;
}

// ---- what narrows a list
/** Kept in the address, so it is there on the way back. */
function useShow(): [Show, (v: Show) => void] {
  const [p, setP] = useSearchParams(), v = p.get('show');
  return [v === 'decks' || v === 'quizzes' ? v : 'all', (next) => setP((now) => { const x = new URLSearchParams(now); if (next === 'all') x.delete('show'); else x.set('show', next); return x; }, {replace: true})];
}
function Kinds({value, onChange}: {value: Show; onChange: (v: Show) => void}) {
  const one = (v: Show, name: string) => <button type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{name}</button>;
  return <div className="seg ly-kinds" role="radiogroup" aria-label={tr('What to show', 'Что показать')}>
    {one('all', tr('All', 'Всё'))}
    <button type="button" role="radio" aria-checked={false} aria-disabled onClick={() => say(tr('Courses are coming soon', 'Курсы скоро появятся'))}>{tr('Courses', 'Курсы')}</button>
    {one('decks', tr('Decks', 'Колоды'))}{one('quizzes', tr('Quizzes', 'Квизы'))}</div>;
}
/** The tags of My materials stay while the site is open, as those of the catalogue do. */
let mineOnly: Tag[] = [];
const listeners = new Set<() => void>(), setMineOnly = (v: Tag[]) => { mineOnly = v; listeners.forEach((f) => f()); };
const useMineOnly = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => mineOnly);

interface FilterProps {tags: [Tag, number][]; value: Tag[]; onChange: (v: Tag[]) => void; ours?: boolean; onOurs?: (v: boolean) => void; /** How many things are shown now. */ found: number}
/** A sign with the number of conditions; the conditions are in a list under it, in a window on a phone. */
function Filter({tags, value, onChange, ours = false, onOurs, found}: FilterProps) {
  const [open, setOpen] = useState(false), wide = useWide(), n = value.length + Number(ours), name = tr('Filter', 'Фильтр');
  if (!tags.length && !onOurs) return null;
  const line = (key: string, text: string, on: boolean, flip: () => void, count?: number) => <label key={key}><input type="checkbox" checked={on} onChange={flip} /><span>{text}</span>{count !== undefined && <small>{currentLabels().fmt(count)}</small>}</label>;
  const list = <div className="filter-list">{onOurs && line('ours', tr('From OdanQuiz', 'От OdanQuiz'), ours, () => onOurs(!ours))}
    {tags.length > 0 && <h3>{tr('Tags', 'Теги')}</h3>}{tags.map(([t, count]) => line(t, tagName(t), value.includes(t), () => onChange(value.includes(t) ? value.filter((x) => x !== t) : [...value, t]), count))}</div>;
  const foot = <div className="filter-foot"><button type="button" className="link" disabled={!n} onClick={() => { onChange([]); onOurs?.(false); }}>{tr('Clear', 'Сбросить')}</button><Main onClick={() => setOpen(false)}>{tr(`Show ${found}`, `Показать ${found}`)}</Main></div>;
  const button = <button type="button" className={`icon-btn filter-btn ${n ? 'on' : ''}`} data-tour="filter" aria-label={n ? `${name}: ${n}` : name} title={name} aria-haspopup="dialog" aria-expanded={open} onClick={wide ? undefined : () => setOpen(true)}><Icon data={Funnel} size={20} />{n > 0 && <i>{n}</i>}</button>;
  if (wide) return <Popover trigger="click" placement="bottom-start" open={open} onOpenChange={setOpen} aria-label={name} content={<div className="filter-pop">{list}{foot}</div>}>{button}</Popover>;
  return <>{button}<Panel open={open} title={name} onClose={() => setOpen(false)} foot={foot}>{list}</Panel></>;
}
/** What is picked is seen beside the filter and is taken off with a press. */
function Picked({value, onChange, ours, onOurs}: Pick<FilterProps, 'value' | 'onChange' | 'ours' | 'onOurs'>) {
  if (!value.length && !ours) return null;
  const chip = (key: string, name: string, off: () => void) => <button type="button" key={key} className="ly-chip" aria-label={tr(`${name}, remove`, `${name}, убрать`)} onClick={off}>{name}<Icon data={Xmark} size={14} /></button>;
  return <div className="ly-picked">{ours && onOurs && chip('ours', tr('From OdanQuiz', 'От OdanQuiz'), () => onOurs(false))}{value.map((t) => chip(t, tagName(t), () => onChange(value.filter((x) => x !== t))))}</div>;
}
const Tools = ({show, onShow, end, ...f}: FilterProps & {show: Show; onShow: (v: Show) => void; end?: ReactNode}) => <div className="ly-tools"><Kinds value={show} onChange={onShow} /><Filter {...f} /><Picked {...f} />{end}</div>;

// ---- one thing in a list
interface Look {to: string; icon: (size: number) => ReactNode; name: string; /** Under the name. */ note: string; bar?: ReactNode; num?: string; due: number; mark?: ReactNode; /** The mark says that it is not finished. */ draft?: boolean; off?: string}
const savedMark = () => <small className="saved-mark"><Icon data={BookmarkFill} size={15} />{tr('Saved', 'Сохранено')}</small>;
function look(i: MineItem, decks: AllDecks): Look {
  if (i.k === 'deck') {
    const {d} = i, on = inStudy(d);
    return {to: `/d/${d.id}`, icon: (size) => <DeckIcon icon={d.icon} size={size} />, name: d.name, note: [cards(d.total), i.in ?? d.group].filter(Boolean).join(' · '), due: d.due,
      ...(on ? {bar: <Bar s={d} />, num: `${d.learned} / ${d.total}`} : {off: paceNote(d)}), mark: (!d.own || d.copy) && !d.group ? savedMark() : undefined};
  }
  if (i.k === 'quiz') {
    const {x} = i, best = 'best' in x ? x.best : undefined, title = best && tr(`Best result ${best.right} / ${best.total}`, `Лучший результат ${best.right} / ${best.total}`);
    return {to: `/q/${x.id}`, icon: (size) => <DeckIcon icon={TEST_ICON} size={size} />, name: testName(x.name), note: [questionsN(x.total), i.in ?? x.group].filter(Boolean).join(' · '), due: 0,
      ...(best && {bar: <span className="bar" role="img" aria-label={title} title={title}><i style={{width: `${100 * best.right / best.total}%`}} /></span>, num: `${best.right} / ${best.total}`}),
      draft: !x.ready, mark: !x.ready ? <small className="draft">{tr('Draft', 'Черновик')}</small> : !x.own && !x.group ? savedMark() : undefined};
  }
  const {f} = i;
  if (i.k === 'ready') return {to: `/quizzes/f/${f.id}`, icon: (size) => <FolderIcon size={size} />, name: f.name, note: quizzesN(f.quizzes.length), due: 0, mark: savedMark()};
  const own = decks.mine.filter((d) => i.f.decks.includes(d.id)), sum = (k: keyof Pick<Stats, 'total' | 'learned' | 'learning'>) => own.reduce((n, d) => n + d[k], 0);
  return {to: `/f/${f.id}`, icon: (size) => <FolderIcon icon={i.f.icon} size={size} />, name: f.name, note: [inFolder(i.f.decks.length, f.quizzes.length), i.f.group].filter(Boolean).join(' · '), due: dueIn(i.f, decks),
    ...(own.some(inStudy) && {bar: <Bar s={{total: sum('total'), learned: sum('learned'), learning: sum('learning')}} />, num: `${sum('learned')} / ${sum('total')}`}),
    mark: i.f.update ? <small className="upd">{tr('Update available', 'Доступно обновление')}</small> : !i.f.own && !i.f.group ? savedMark() : undefined};
}
/** A row: on a phone, and on a computer in the short list of the Library. */
function MineRow({i, decks, short}: {i: MineItem; decks: AllDecks; short?: boolean}) {
  const x = look(i, decks);
  return <Link className="ly-row" to={x.to}>{x.icon(short ? 44 : 52)}<span className="grow"><b>{soft(x.name)}</b><small>{x.note}</small>{!short && x.bar && <span className="deck-bar">{x.bar}<small>{x.num}</small></span>}{!short && (x.due > 0 || x.mark) && <span className="ly-marks">{x.due > 0 && <Due n={x.due} />}{x.mark}</span>}</span>
    {short && (x.due > 0 ? <Due n={x.due} /> : x.draft && x.mark)}<Icon data={ChevronRight} size={18} /></Link>;
}
function MineTile({i, decks}: {i: MineItem; decks: AllDecks}) {
  const x = look(i, decks);
  return <Link className="deck-tile" to={x.to}><span className="tile-head">{x.icon(52)}{x.due > 0 ? <small className="due">{tr(`${x.due} due today`, `На сегодня: ${x.due}`)}</small> : x.mark}</span>
    <b>{soft(x.name)}</b><small>{x.note}</small>{x.bar ? <span className="deck-bar tile-bar">{x.bar}<small>{x.num}</small></span> : x.off && <small className="off-study">{x.off}</small>}</Link>;
}
function CatalogOne({i, tile}: {i: CatalogItem; tile: boolean}) {
  const looks = {className: tile ? 'deck-tile cat-tile' : 'ly-row'}, size = tile ? 52 : 48;
  if (i.k === 'deck') return <CatalogRow {...looks} to={`/d/${i.d.id}`} icon={<DeckIcon icon={i.d.icon} size={size} />} name={i.d.name} count={cards(i.d.total)} m={i.d} />;
  if (i.k === 'quiz') return <CatalogRow {...looks} to={`/q/${i.x.id}`} icon={<DeckIcon icon={TEST_ICON} size={size} />} name={testName(i.x.name)} count={questionsN(i.x.total)} m={i.x} />;
  if (i.k === 'ready') return <CatalogRow {...looks} to={`/quizzes/f/${i.f.id}`} icon={<FolderIcon size={size} />} name={i.f.name} count={quizzesN(i.f.quizzes.length)} m={i.f} />;
  return <CatalogRow {...looks} to={`/f/${i.f.id}`} icon={<FolderIcon icon={i.f.icon} size={size} />} name={i.f.name} count={inFolder(i.f.decks.length, i.f.quizzes.length)} m={i.f} />;
}
const Mines = ({list, decks}: {list: MineItem[]; decks: AllDecks}) => (useWide() ? <div className="deck-tiles">{list.map((i) => <MineTile key={itemId(i)} i={i} decks={decks} />)}</div> : <div className="ly-box">{list.map((i) => <MineRow key={itemId(i)} i={i} decks={decks} />)}</div>);
const CatalogList = ({list}: {list: CatalogItem[]}) => { const wide = useWide(); return <div className={wide ? 'deck-tiles' : 'ly-box'}>{list.map((i) => <CatalogOne key={itemId(i)} i={i} tile={wide} />)}</div>; };
const Nothing = () => <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>;

// ---- Create
function Create() {
  const ai = useAi();
  const [open, setOpen] = useState<'' | 'menu' | 'decks' | 'folder'>(''), wide = useWide(), go = useNavigate(), lists = useLists(), name = tr('Create', 'Создать'), close = () => setOpen('');
  return <><span className="menu-wrap" data-tour="create">{wide ? <button type="button" className="new-deck" aria-expanded={open === 'menu'} onClick={() => setOpen('menu')}><Icon data={Plus} size={19} />{name}</button> : <IconButton label={name} icon={Plus} onClick={() => setOpen('menu')} />}
    {open === 'menu' && <><Veil onClose={close} /><nav className="menu" aria-label={name}>
      <span className="menu-off"><Icon data={Cap} size={20} />{tr('Course', 'Курс')}<Soon /></span>
      <Link to="/new"><Icon data={Layers} size={20} />{tr('Deck', 'Колода')}</Link><Link to="/quizzes/new"><Icon data={CircleQuestion} size={20} />{tr('Quiz', 'Квиз')}</Link>
      {ai && <button type="button" onClick={() => { close(); ai.show('quiz'); }}><Icon data={Sparkles} size={20} />{tr('Quiz with AI', 'Квиз с ИИ')}</button>}
      <button type="button" onClick={() => setOpen('decks')}><Icon data={CircleQuestion} size={20} />{tr('Quiz from decks', 'Квиз из колод')}</button><button type="button" onClick={() => setOpen('folder')}><Icon data={FolderPic} size={20} />{tr('Folder', 'Папка')}</button></nav></>}</span>
    {open === 'decks' && <QuizFromDecks onClose={close} />}
    {open === 'folder' && <MakeFolder onClose={close} onDone={(id) => { close(); lists?.again(); go(`/f/${id}`); }} />}</>;
}

// ---- the three pages
/** Both lists, or what to show instead of them. */
function useBoth() {
  const {decks: d, tests: t, again} = useLists()!, error = (!d.data && d.error) || (!t.data && t.error);
  return {decks: d.data, tests: t.data, instead: d.data && t.data ? null : error ? <Failed error={error} again={again} /> : <Waiting slow={d.slow || t.slow} />};
}
const SignIn = () => <div className="ly-signin"><span>{tr('Your own and saved materials are here after you sign in', 'Свои и\u00a0сохранённые материалы видны после входа')}</span><button type="button" className="link" onClick={() => signIn('/library')}>{tr('Sign in', 'Войти')}</button></div>;
/** The search stands in the head of the page on a computer and under it on a phone. */
function Shell({title, back, typed, onType, near, children, foot, tips}: {title: string; back: () => void; typed: string; onType: (v: string) => void; near: boolean; children: ReactNode; foot?: ReactNode; tips: () => void}) {
  const wide = useWide(), {user} = useSession(), search = <Search value={typed} onChange={onType} label={tr('Search', 'Поиск')} near={near} />;
  return <Page wide className="ly decks" title={title} back={back} foot={foot} right={(wide || user) && <span className="ly-acts">{user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={tips} />}{wide && search}{user && <Create />}</span>}>{!wide && search}{children}</Page>;
}
const Title = ({to, children, end, tour}: {to: string; children: string; end?: ReactNode; tour?: string}) => <div className="ly-head" data-tour={tour}><h2 className="ly-title"><Link to={to}>{children}<Icon data={ChevronRight} size={18} /></Link></h2>{end}</div>;

export function Library() {
  const {decks, tests, instead} = useBoth(), {user} = useSession(), go = useNavigate(), g = useGuide(), hint = useDeckHint(), wide = useWide();
  const [typed, setTyped] = useTyped(), [show, setShow] = useShow(), choice = useChoice(), inside = useInside(typed);
  const q = meant(typed, () => (decks && tests ? namesOf(decks, tests) : [])), idle = !q.trim();
  const page = (body: ReactNode) => <Shell title={tr('Library', 'Библиотека')} back={() => retreat(go, before('library'))} typed={typed} onType={setTyped} near={q !== typed} foot={hint} tips={() => { setTyped(''); g.replayOf(libraryTips('all')); }}>{body}</Shell>;
  if (!decks || !tests) return page(<>{idle && <Courses />}{instead}</>);
  const mine = mineItems(decks, tests, {show: 'all', q, tags: []}), groups = groupItems(decks, tests, {show: 'all', q});
  const tags = catalogTags(decks, tests, show, q, choice.ours), on = {...choice, tags: choice.tags.filter((t) => tags.some(([x]) => x === t))}, all = catalogItems(decks, tests, show, q, on);
  const query = (x: Record<string, string>) => { const p = new URLSearchParams(x).toString(); return p && `?${p}`; };
  const whole = `/library/catalog${query(show === 'all' ? {} : {show})}`;
  const tools = <Tools show={show} onShow={setShow} tags={tags} value={on.tags} onChange={(v) => choose({tags: v})} ours={choice.ours} onOurs={(v) => choose({ours: v})} found={all.length} end={(wide || !idle) && <Sort />} />;
  if (!idle) {
    // A search looks everywhere at once.
    const some = mine.length + groups.length + all.length + inside.decks.length + inside.quizzes.length, narrow = show !== 'all' || on.ours || on.tags.length > 0;
    return page(<>{mine.length > 0 && <section className="ly-part"><h2 className="ly-title">{tr('My materials', 'Мои материалы')}</h2><Mines list={mine} decks={decks} /></section>}
      {groups.length > 0 && <section className="ly-part"><h2 className="ly-title">{tr('Groups', 'Группы')}</h2><Mines list={groups} decks={decks} /></section>}
      {all.length > 0 || narrow ? <section className="ly-part"><h2 className="ly-title">{tr('Explore', 'Каталог')}</h2>{tools}{all.length > 0 ? <CatalogList list={all} /> : <Nothing />}</section> : !some && <Nothing />}
      <Inside d={inside} /></>);
  }
  const first = mine.slice(0, wide ? 6 : 4), shown = all.slice(0, wide ? 8 : 6);
  return page(<><Courses />
    <section className="ly-part" data-tour="mine"><Title to="/library/mine">{tr('My materials', 'Мои материалы')}</Title>
      {!user ? <SignIn /> : first.length ? <div className="ly-box two-in-row">{first.map((i) => <MineRow key={itemId(i)} i={i} decks={decks} short />)}</div>
        : groups.length ? <div className="ly-box two-in-row">{groups.slice(0, wide ? 6 : 4).map((i) => <MineRow key={itemId(i)} i={i} decks={decks} short />)}</div> : <p className="ly-empty">{tr('Nothing here yet. Create a deck or save one from Explore.', 'Здесь пока пусто. Создайте колоду или сохраните готовую из каталога.')}</p>}</section>
    <section className="ly-part" data-tour="explore"><Title to={whole} end={!wide && <Sort />}>{tr('Explore', 'Каталог')}</Title>{tools}
      {shown.length ? <CatalogList list={shown} /> : <Nothing />}{all.length > shown.length && <Link className="link ly-more" to={whole}>{tr(`Show all ${all.length}`, `Показать все: ${all.length}`)}<Icon data={ChevronRight} size={16} /></Link>}</section></>);
}

export function Mine() {
  const {decks, tests, instead} = useBoth(), {user} = useSession(), go = useNavigate(), g = useGuide(), hint = useDeckHint();
  const [typed, setTyped] = useTyped(), [show, setShow] = useShow(), picked = useMineOnly();
  const q = meant(typed, () => (decks && tests ? namesOf(decks, tests) : []));
  if (!user) return <Navigate to="/library" replace />;
  const page = (body: ReactNode) => <Shell title={tr('My materials', 'Мои материалы')} back={() => retreat(go, above('/library/mine', '/library'))} typed={typed} onType={setTyped} near={q !== typed} foot={hint} tips={() => { setTyped(''); g.replayOf(libraryTips('mine')); }}>{body}</Shell>;
  if (!decks || !tests) return page(instead);
  const tags = mineTags(decks, tests, show, q), value = picked.filter((t) => tags.some(([x]) => x === t)), list = mineItems(decks, tests, {show, q, tags: value}), groups = value.length ? [] : groupItems(decks, tests, {show, q});
  const none = !list.length && !groups.length;
  return page(<><Tools show={show} onShow={setShow} tags={tags} value={value} onChange={setMineOnly} found={list.length} />
    {show !== 'quizzes' && !q.trim() && decks.perDay > 0 && <p className="per-day">{tr(`${decks.perDay} new a day in total`, `Всего новых карточек в день: ${decks.perDay}`)}</p>}
    {list.length > 0 && <div data-tour="mine"><Mines list={list} decks={decks} /></div>}
    {groups.length > 0 && <section className="ly-part"><h2 className="ly-title"><Link to="/groups">{tr('Groups', 'Группы')}<Icon data={ChevronRight} size={18} /></Link></h2><Mines list={groups} decks={decks} /></section>}
    {none && (q.trim() || value.length ? <Nothing /> : <div className="center"><h2>{show === 'decks' ? tr('No decks yet', 'Пока нет колод') : show === 'quizzes' ? tr('No quizzes yet', 'Пока нет квизов') : tr('Nothing here yet', 'Здесь пока пусто')}</h2><Main to={`/library/catalog${show === 'all' ? '' : `?show=${show}`}`}>{tr('Browse catalog', 'Открыть каталог')}</Main></div>)}</>);
}

export function Catalog() {
  const {decks, tests, instead} = useBoth(), go = useNavigate(), g = useGuide(), hint = useDeckHint();
  const [typed, setTyped] = useTyped(), [show, setShow] = useShow(), choice = useChoice();
  const q = meant(typed, () => (decks && tests ? namesOf(decks, tests) : []));
  const page = (body: ReactNode) => <Shell title={tr('Explore', 'Каталог')} back={() => retreat(go, above('/library/catalog', '/library'))} typed={typed} onType={setTyped} near={q !== typed} foot={hint} tips={() => { setTyped(''); g.replayOf(libraryTips('catalog')); }}>{body}</Shell>;
  if (!decks || !tests) return page(instead);
  const tags = catalogTags(decks, tests, show, q, choice.ours), value = choice.tags.filter((t) => tags.some(([x]) => x === t)), list = catalogItems(decks, tests, show, q, {...choice, tags: value});
  return page(<><Tools show={show} onShow={setShow} tags={tags} value={value} onChange={(v) => choose({tags: v})} ours={choice.ours} onOurs={(v) => choose({ours: v})} found={list.length} end={<Sort />} />
    {list.length ? <div data-tour="explore"><CatalogList list={list} /></div> : <Nothing />}</>);
}

/** Addresses from before: links that people have sent and pages kept in a browser. */
export function Moved({to, show}: {to: string; show?: Show}) {
  const {search, state} = useLocation(), p = new URLSearchParams(search), catalog = p.get('view') === 'catalog';
  p.delete('view'); if (show) p.set('show', show);
  return <Navigate replace state={state} to={{pathname: catalog ? '/library/catalog' : to, search: p.toString()}} />;
}
