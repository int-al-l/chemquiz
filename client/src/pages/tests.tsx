import {FileQuiz, filed} from './quiz-folders.tsx';
import {ShareWindow} from './folders.tsx';
import {CatalogRow, Facts, OnlyOurs, Sort, exploreTests, useChoice} from './catalog.tsx';
import type {TestItem} from './catalog.tsx';
// Quizzes with the author's own questions: the list in Library and the page of one quiz.
import {createContext, useContext, useEffect, useState} from 'react';
import {Link, Outlet, useMatch, useNavigate, useOutletContext, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import {Bookmark, BookmarkFill, Check, ChevronDown, ChevronLeft, ChevronRight, CircleQuestion, Ellipsis, Layers, Pencil, Plus, Share} from '../icons.ts';
import {ApiError, api, matches, newId} from '../api.ts';
import type {AllTests, ExploreTest, QuizFolder, TestBrief, TestFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {Named, Ask, DeckIcon, Failed, FolderIcon, IconButton, InFrame, InfoButton, KindTabs, Main, Page, Panel, Pic, Search, Second, TopBar, Veil, Waiting, signIn, useFresh, useLoad, useSession, useWide, soft} from '../ui.tsx';
import {libraryTips, useGuide} from '../guide.tsx';
import {above, before, retreat} from '../trail.ts';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {CopyLine, ExploreLine, OnlyAuthor, OwnerLines, TableLine, editedBy, takeOut, useBase, useGroupsChanged} from './group-parts.tsx';
import {usePresence} from '../sync.ts';
import {problemOf, testQuestion} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {problemText} from './test-problems.ts';
import './tests.css';

export const useTests = () => useFresh(useLoad(() => api<AllTests>('/api/tests'), 'tests' + useI18n().lang));
export const testName = (name: string) => name || tr('New quiz', 'Новый квиз');
export const questionsN = (n: number) => currentLabels().questions(n);
const by = (x: {author: string; group?: string}) => (x.group ? ` · ${x.group}` : ` · ${tr('by', 'автор')} ${x.author}`);
const Draft = () => <span className="draft">{tr('Draft', 'Черновик')}</span>;
const found = (list: TestBrief[], q: string) => list.filter((x) => matches(testName(x.name), q, x.folder));

const List = createContext<ReturnType<typeof useTests> | null>(null);
/** The quizzes of a ready folder. In a saved one the person's changed copy stands in the place of the original. */
export const insideOf = (f: QuizFolder, all: AllTests): TestItemIn[] => f.quizzes.flatMap((id) => (f.saved && all.mine.find((m) => m.source === id && !m.folder)) || all.explore.find((x) => x.id === id) || []);
type TestItemIn = TestBrief | ExploreTest;
/** My quizzes without the copies that are seen inside a saved folder. A search looks through all of them. */
export const ownQuizzes = (all: AllTests | undefined, q = '') => { const inside = new Set((all?.folders ?? []).filter((f) => f.saved).flatMap((f) => f.quizzes)); return found(all?.mine ?? [], q).filter((m) => q.trim() || m.folder || !m.source || !inside.has(m.source)); };
const savedFolders = (all: AllTests | undefined, q: string) => (all?.folders ?? []).filter((f) => f.saved && matches(f.name, q));
const catalogUrl = '/quizzes?view=catalog';
function Row({x, on, sub}: {x: TestBrief; on?: boolean; sub?: boolean}) {
  return <Link className={`side-deck ${on ? 'on' : ''} ${sub ? 'sub' : ''}`} aria-current={on ? 'page' : undefined} to={`/q/${x.id}`}>
    <DeckIcon icon={TEST_ICON} size={44} /><span className="grow"><b>{soft(testName(x.name))}</b><small>{questionsN(x.total)}{(!x.own || x.group) && by(x)}{!x.ready && <Draft />}</small></span>
  </Link>;
}

const ExploreRow = ({x, on, className, size = 44}: {x: ExploreTest; on?: boolean; className?: string; size?: number}) =>
  <CatalogRow to={`/q/${x.id}`} icon={<DeckIcon icon={TEST_ICON} size={size} />} name={testName(x.name)} count={questionsN(x.total)} m={x} on={on} className={className} />;
export const quizzesN = (n: number) => currentLabels().quizzes(n);
/** A ready folder of quizzes in a list: the row leads to its page, the arrow opens it in place. */
function ReadyFolder({f, all, mine, id, fid, opens}: {f: QuizFolder; all: AllTests; /** In My quizzes: without the number and the label. */ mine?: boolean; id?: string; fid?: string; opens?: boolean}) {
  const inside = insideOf(f, all), here = inside.some((x) => x.id === id) || fid === f.id;
  const [open, setOpen] = useState(here);
  useEffect(() => { if (here) setOpen(true); }, [here, id]);
  const on = fid === f.id && (mine || !f.saved), to = `/quizzes/f/${f.id}`, icon = <FolderIcon size={44} />;
  const end = opens && <IconButton label={tr('Quizzes of ', 'Квизы в папке ') + f.name} icon={open ? ChevronDown : ChevronRight} size={18} onClick={() => setOpen(!open)} />;
  return <div className="side-folder">{mine ? <div className={`side-deck ${on ? 'on' : ''}`}><Link to={to} aria-current={on ? 'page' : undefined}>{icon}<span className="grow"><b>{soft(f.name)}</b><small>{quizzesN(inside.length)}</small></span></Link>{end}</div>
    : <CatalogRow to={to} icon={icon} name={f.name} count={quizzesN(inside.length)} m={f} on={on} end={end} />}
    {opens && open && inside.map((x) => (mine || !('saves' in x) ? <Row key={x.id} x={x} on={x.id === id} sub /> : <ExploreRow key={x.id} x={x} on={x.id === id && !x.saved && !f.saved} className="side-deck sub" />))}</div>;
}
/** A folder of own and saved quizzes: the row leads to its page, the arrow opens it in place, as with decks. */
const myFolderUrl = (name: string) => `/quizzes/my/${encodeURIComponent(name)}`;
function MyFolder({name, list, id, now, opens}: {name: string; list: TestBrief[]; id?: string; now?: string; opens?: boolean}) {
  const here = list.some((x) => x.id === id) || now === name;
  const [open, setOpen] = useState(here);
  useEffect(() => { if (here) setOpen(true); }, [here, id]);
  const on = now === name;
  return <div className="side-folder"><div className={`side-deck ${on ? 'on' : ''}`}><Link to={myFolderUrl(name)} aria-current={on ? 'page' : undefined}><FolderIcon size={44} /><span className="grow"><b>{soft(name)}</b><small>{quizzesN(list.length)}</small></span></Link>
    {opens && <IconButton label={tr('Quizzes of ', 'Квизы в папке ') + name} icon={open ? ChevronDown : ChevronRight} size={18} onClick={() => setOpen(!open)} />}</div>
    {opens && open && list.map((x) => <Row key={x.id} x={x} on={x.id === id} sub />)}</div>;
}
const hasExplore = (all: AllTests | undefined, q: string, found: TestItem[], ours: boolean) => !!all && (!q.trim() || ours || found.length > 0);

/** On a computer the list stays on the left, as with decks. */
export function TestsFrame() { return useWide() ? <Frame /> : <Outlet />; }
function Frame() {
  const g = useGuide();
  const l = useTests();
  const {user} = useSession();
  const go = useNavigate();
  const id = useMatch('/q/:id')?.params.id, fid = useMatch('/quizzes/f/:id')?.params.id, own = useMatch('/quizzes/my/:name')?.params.name;
  const choice = useChoice();
  const [q, setQ] = useState('');
  const mine = filed(ownQuizzes(l.data, q)), shared = found(l.data?.groups ?? [], q), explore = l.data ? exploreTests(l.data, q, choice) : [], folders = savedFolders(l.data, q), shown = hasExplore(l.data, q, explore, choice.ours);
  const row = (x: TestBrief) => <Row key={x.id} x={x} on={x.id === id} />;
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label={tr('Quizzes', 'Квизы')}>
    <div className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={() => retreat(go, before('library'))} /><h1>{tr('Library', 'Библиотека')}</h1>{user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => { setQ(''); g.replayOf(libraryTips('tests', !!l.data?.explore.length)); }} />}</div>
    <KindTabs value="tests" onChange={() => go('/decks')} />
    <Search value={q} onChange={setQ} label={tr('Search quizzes', 'Поиск квизов')} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {user ? <><div className="side-title" data-tour="quizzes"><h2><Link to="/quizzes">{tr('My quizzes', 'Мои квизы')}</Link></h2><NewQuiz /></div>{folders.map((f) => <ReadyFolder key={f.id} f={f} all={l.data!} mine id={id} fid={fid} opens={!q.trim()} />)}{mine.folders.map(([name, list]) => <MyFolder key={name} name={name} list={list} id={id} now={own} opens />)}{mine.loose.map(row)}</> : <SignInRow />}
      {shared.length > 0 && <><div className="side-title"><h2><Link to="/groups">{tr('Groups', 'Группы')}</Link></h2></div>{shared.map(row)}</>}
      {shown && <><div className="side-title" data-tour="shared-quizzes"><h2><Link to={catalogUrl}>{tr('Explore', 'Каталог')}</Link></h2><Sort /></div><OnlyOurs />
        {explore.map((x) => ('f' in x ? <ReadyFolder key={x.f.id} f={x.f} all={l.data!} id={id} fid={fid} opens={!q.trim()} /> : <ExploreRow key={x.x.id} x={x.x} on={x.x.id === id && !x.x.saved} />))}
        {choice.ours && !explore.length && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>}
      {!!q.trim() && !shown && !(mine.folders.length + mine.loose.length + shared.length + folders.length) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>}</div></nav>
    <InFrame.Provider value><List.Provider value={l}><Outlet context={q} /></List.Provider></InFrame.Provider></div></div>;
}
/** A blank quiz or one made from decks. */
function NewQuiz({place = 'side'}: {place?: 'side' | 'page' | 'phone'}) {
  const [open, setOpen] = useState<'' | 'menu' | 'decks'>('');
  const title = place === 'side' ? tr('Create', 'Создать') : tr('Create quiz', 'Создать квиз');
  return <><span className={`menu-wrap new-quiz at-${place}`}><button type="button" className={{side: 'link', page: 'new-deck', phone: 'deck create'}[place]} aria-expanded={open === 'menu'} onClick={() => setOpen(open ? '' : 'menu')}><Icon data={Plus} size={place === 'phone' ? 20 : 18} />{title}</button>
    {open === 'menu' && <><Veil onClose={() => setOpen('')} />
      <nav className="menu" aria-label={title}><Link to="/quizzes/new"><Icon data={Plus} size={18} />{tr('Blank quiz', 'Пустой квиз')}</Link><button type="button" onClick={() => setOpen('decks')}><Icon data={Layers} size={18} />{tr('From decks', 'Из колод')}</button></nav></>}</span>
    {open === 'decks' && <QuizFromDecks onClose={() => setOpen('')} />}</>;
}
const SignInRow = () => <div className="side-title off"><span><Icon data={Plus} size={18} />{tr('Create quiz', 'Создать квиз')}</span><button className="link" onClick={() => signIn('/quizzes/new')}>{tr('Sign in', 'Войти')}</button></div>;

export function Tests() {
  return useContext(InFrame) ? <QuizOverview /> : <PhoneList />;
}

function QuizOverview() {
  const {user} = useSession();
  const [params] = useSearchParams();
  const q = useOutletContext<string>();
  const {data, error, slow, again} = useContext(List)!;
  const catalog = !user || params.get('view') === 'catalog';
  const choice = useChoice();
  const explore = catalog && data ? exploreTests(data, q, choice) : [], folders = catalog ? [] : savedFolders(data, q);
  const quizzes = filed(catalog ? [] : ownQuizzes(data, q)), shared = catalog ? [] : found(data?.groups ?? [], q);
  const tile = (x: TestBrief) => <Link className="deck-tile quiz-tile" key={x.id} to={`/q/${x.id}`}>
    <span className="tile-head">
      <DeckIcon icon={TEST_ICON} />
      {!x.ready && <Draft />}
      {x.ready && !x.own && !x.group && <small className="saved-mark"><Icon data={BookmarkFill} size={15} />{tr('Saved', 'Сохранено')}</small>}
    </span>
    <b>{soft(testName(x.name))}</b>
    <small>{questionsN(x.total)}{(!x.own || x.group) && by(x)}</small>
  </Link>;
  const browse = <Link className="deck-tile browse-tile" to={catalogUrl}><Icon data={Layers} size={28} />{tr('Browse catalog', 'Открыть каталог')}</Link>;
  const none = !!data && !catalog && !q.trim() && quizzes.folders.length + quizzes.loose.length + folders.length + shared.length === 0;
  return <section role="main" className="pane deck-overview quiz-overview"><Named title={catalog ? tr('Explore', 'Каталог') : tr('Quizzes', 'Квизы')} />
    <header>
      <h1>{catalog ? tr('Explore', 'Каталог') : tr('My quizzes', 'Мои квизы')}</h1>
      {!catalog && <NewQuiz place="page" />}
    </header>
    {!data ? (error ? <Failed error={error} again={again} /> : <Waiting slow={slow} />) : <>
      {none ? <div className="no-items"><h2>{tr('No quizzes yet', 'Здесь пока нет квизов')}</h2>{browse}</div> : <>
      {quizzes.folders.length + quizzes.loose.length + explore.length + folders.length === 0 && <p>{q.trim() ? tr('Nothing found', 'Ничего не найдено')
        : catalog ? (choice.ours ? tr('Nothing found', 'Ничего не найдено') : tr('The catalog is empty', 'Каталог пока пуст')) : tr('No quizzes yet', 'Здесь пока нет квизов')}</p>}
      <div className="deck-tiles">
        {explore.map((x) => ('f' in x ? <CatalogRow key={x.f.id} to={`/quizzes/f/${x.f.id}`} icon={<FolderIcon />} name={x.f.name} count={quizzesN(x.f.quizzes.length)} m={x.f} className="deck-tile quiz-tile cat-tile" />
          : <ExploreRow key={x.x.id} x={x.x} size={52} className="deck-tile quiz-tile cat-tile" />))}
        {folders.map((f) => <Link className="deck-tile quiz-tile" key={f.id} to={`/quizzes/f/${f.id}`}><span className="tile-head"><FolderIcon /><small className="saved-mark"><Icon data={BookmarkFill} size={15} />{tr('Saved', 'Сохранено')}</small></span><b>{soft(f.name)}</b><small>{quizzesN(f.quizzes.length)}</small></Link>)}
        {quizzes.folders.map(([name, list]) => <Link className="deck-tile quiz-tile" key={name} to={myFolderUrl(name)}><span className="tile-head"><FolderIcon /></span><b>{soft(name)}</b><small>{quizzesN(list.length)}</small></Link>)}
        {quizzes.loose.map(tile)}
        {!catalog && browse}
      </div></>}
      {shared.length > 0 && <><h2 className="section">{tr('Groups', 'Группы')}</h2><div className="deck-tiles">{shared.map(tile)}</div></>}
    </>}
  </section>;
}

function PhoneList() {
  const g = useGuide();
  const l = useTests();
  const {user} = useSession();
  const go = useNavigate();
  const [p, setP] = useSearchParams();
  const q = p.get('q') ?? '', choice = useChoice();
  const mine = filed(ownQuizzes(l.data, q)), shared = found(l.data?.groups ?? [], q), explore = l.data ? exploreTests(l.data, q, choice) : [], folders = savedFolders(l.data, q), shown = hasExplore(l.data, q, explore, choice.ours);
  const rows = (list: TestBrief[]) => <div className="test-rows">{list.map((x) => <Row key={x.id} x={x} />)}</div>, own = mine.folders.length + mine.loose.length + folders.length > 0;
  return <Page className="tests" title={tr('Library', 'Библиотека')} back={() => retreat(go, before('library'))} right={user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => { setP({}, {replace: true}); g.replayOf(libraryTips('tests', !!l.data?.explore.length)); }} />}>
    <KindTabs value="tests" onChange={() => go('/decks', {replace: true})} />
    <Search value={q} onChange={(v) => setP(v ? {q: v} : {}, {replace: true})} label={tr('Search quizzes', 'Поиск квизов')} />
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {!user && <SignInRow />}
      {user && (own || !q.trim()) && <h2 className="section" data-tour="quizzes">{tr('My quizzes', 'Мои квизы')}</h2>}
      {user && !q.trim() && <NewQuiz place="phone" />}
      {own && <div className="test-rows">{folders.map((f) => <ReadyFolder key={f.id} f={f} all={l.data!} mine />)}{mine.folders.map(([name, list]) => <MyFolder key={name} name={name} list={list} />)}{mine.loose.map((x) => <Row key={x.id} x={x} />)}</div>}
      {shared.length > 0 && <><h2 className="section">{tr('Groups', 'Группы')}</h2>{rows(shared)}</>}
      {shown && <><div className="explore-head" data-tour="shared-quizzes"><h2 className="section">{tr('Explore', 'Каталог')}</h2><Sort /></div><OnlyOurs />
        {explore.length ? <div className="test-rows">{explore.map((x) => ('f' in x ? <ReadyFolder key={x.f.id} f={x.f} all={l.data!} /> : <ExploreRow key={x.x.id} x={x.x} />))}</div>
          : <p className="nothing">{choice.ours ? tr('Nothing found', 'Ничего не найдено') : tr('No new quizzes in the catalog', 'В каталоге пока нет новых квизов')}</p>}</>}
      {!!q.trim() && !shown && !(mine.folders.length + mine.loose.length + shared.length + folders.length) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>}
  </Page>;
}

/** A ready folder of quizzes: it is saved as a whole and has its own number, the quizzes inside keep theirs. */
export function QuizFolderPage() { const l = useContext(List); return l ? <FolderOfQuizzes l={l} /> : <LoneFolder />; }
const LoneFolder = () => <FolderOfQuizzes l={useTests()} />;
function FolderOfQuizzes({l}: {l: ReturnType<typeof useTests>}) {
  const {id} = useParams();
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const [p, setP] = useSearchParams();
  const [asked, setAsked] = useState(false);
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const all = l.data, f = all?.folders.find((x) => x.id === id);
  const save = async (on: boolean) => {
    setBusy(true); setError('');
    l.setData({...all!, folders: all!.folders.map((x) => (x.id === id ? {...x, saved: on, saves: Math.max(0, x.saves + (on ? 1 : -1))} : x))});
    try { await api(`/api/quiz-folders/${id}/saved`, on ? 'PUT' : 'DELETE', {}); } catch (e) { l.setData(all!); setError(errorText(e as Error)); }
    l.again(); setBusy(false);
  };
  // Back from the sign-in: the folder is saved by itself.
  useEffect(() => { if (user && f && p.get('save')) { setP({}, {replace: true}); if (!f.saved) void save(true); } }, [user, f?.id]);
  if (!all) return <Page wide back="/quizzes" title="">{l.error ? <Failed list="/quizzes" error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (!f) return <Page wide back="/quizzes" title=""><Failed list="/quizzes" error={new ApiError(404, 'Folder not found')} again={l.again} /></Page>;
  return <Page wide className="test-page quiz-folder-page" back={() => retreat(go, above(location.pathname, '/quizzes'))} title={<span className="deck-title"><FolderIcon size={64} /><span><span className="t">{soft(f.name)}</span><Facts count={quizzesN(f.quizzes.length)} author={f.author} ours={f.ours} saves={f.saves} /></span></span>}>
    <div className="deck-actions"><SaveButton saved={f.saved} disabled={!online || busy} onClick={() => (user ? void save(!f.saved) : setAsked(true))} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="test-rows">{insideOf(f, all).map((x) => ('saves' in x ? <ExploreRow key={x.id} x={x} /> : <Row key={x.id} x={x} />))}</div>
    <Panel open={asked} title={tr('Sign in to save quizzes', 'Войдите, чтобы сохранять квизы')} onClose={() => setAsked(false)}><Main disabled={!online} onClick={() => signIn(`/quizzes/f/${f.id}?save=1`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></Panel>
  </Page>;
}
const SaveButton = ({saved, disabled, label, onClick}: {saved: boolean; disabled: boolean; label?: string; onClick: () => void}) => <Button className="second-btn deck-save" view="outlined" size="xl" width="max" disabled={disabled} selected={saved} title={label} onClick={onClick}>
  <Icon data={saved ? BookmarkFill : Bookmark} size={20} />{saved ? tr('Saved', 'Сохранено') : tr('Save', 'Сохранить')}</Button>;

/** A folder of the person's own: only a name that several quizzes share. */
export function MyQuizFolder() { const l = useContext(List); return l ? <FolderOfMine l={l} /> : <LoneMine />; }
const LoneMine = () => <FolderOfMine l={useTests()} />;
function FolderOfMine({l}: {l: ReturnType<typeof useTests>}) {
  const name = useParams().name!, all = l.data;
  const go = useNavigate();
  const {errorText} = useI18n();
  const {online} = useSession();
  const [panel, setPanel] = useState<'' | 'menu' | 'name' | 'delete'>('');
  const [text, setText] = useState(name);
  const [error, setError] = useState('');
  useEffect(() => { setPanel(''); setText(name); setError(''); }, [name]);
  if (!all) return <Page wide back="/quizzes" title="">{l.error ? <Failed list="/quizzes" error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const list = all.mine.filter((x) => x.folder === name);
  if (!list.length) return <Page wide back="/quizzes" title=""><Failed list="/quizzes" error={new ApiError(404, 'Folder not found')} again={l.again} /></Page>;
  const taken = text.trim() !== name && all.mine.some((x) => x.folder === text.trim());
  const rename = async (to: string) => {
    setError('');
    try { await api('/api/quiz-filing', 'PUT', {from: name, to}); l.again(); go(to ? myFolderUrl(to) : '/quizzes', {replace: true}); } catch (e) { setError(errorText(e as Error)); setPanel(''); }
  };
  return <Page wide className="test-page quiz-folder-page" back={() => retreat(go, above(location.pathname, '/quizzes'))} title={<span className="deck-title"><FolderIcon size={64} /><span><span className="t">{soft(name)}</span><Facts count={quizzesN(list.length)} /></span></span>}
    right={<span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className="menu" aria-label={tr('Folder menu', 'Меню папки')}><button type="button" onClick={() => setPanel('name')}>{tr('Rename', 'Переименовать')}</button><button type="button" className="danger" onClick={() => setPanel('delete')}>{tr('Delete', 'Удалить')}</button></nav></>}</span>}>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="test-rows">{list.map((x) => <Row key={x.id} x={x} />)}</div>
    <Panel open={panel === 'name'} title={tr('Rename folder', 'Переименовать папку')} onClose={() => setPanel('')}><form onSubmit={(e) => { e.preventDefault(); if (text.trim() && !taken) void rename(text.trim()); }}>
      <input className="field" data-first maxLength={80} aria-label={tr('Name', 'Название')} value={text} onChange={(e) => setText(e.target.value)} />{taken && <p className="error" role="alert">{tr('There is already a folder with this name', 'Папка с таким названием уже есть')}</p>}
      <Main disabled={!text.trim() || taken || !online} onClick={() => void rename(text.trim())}>{tr('Save', 'Сохранить')}</Main></form></Panel>
    <Ask open={panel === 'delete'} title={tr('Delete folder?', 'Удалить папку?')} note={tr('Quizzes will stay', 'Квизы сохранятся')} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => rename('')} />
  </Page>;
}

/** The list right after Save or Saved, before the server has answered. */
const withSave = (all: AllTests, id: string, on: boolean, copy: string | null): AllTests => ({...all, mine: on ? all.mine : all.mine.filter((x) => x.id !== copy),
  explore: all.explore.map((x) => (x.id === id && x.saved !== on ? {...x, saved: on, saves: Math.max(0, x.saves + (on ? 1 : -1))} : x))});
export function Test() {
  const {id} = useParams();
  const l = useFresh(useLoad(() => api<TestFull>(`/api/tests/${id}`), id! + useI18n().lang));
  const list = useContext(List);
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [p, setP] = useSearchParams();
  const [panel, setPanel] = useState<'' | 'menu' | 'delete' | 'remove' | 'signin' | 'file' | 'share'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const d = l.data;
  const base = useBase();
  const again = () => { l.again(); list?.again(); };
  usePresence('quiz', d?.id, !!d?.groups.length, undefined, (at) => { if (at < 0 || at > d!.at) again(); });
  useGroupsChanged(again);
  useEffect(() => { setPanel(''); setError(''); }, [id]);
  const run = async (what: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await what(); } catch (e) { setError(errorText(e as Error)); setPanel(''); }
    setBusy(false);
  };
  /** The page moves to the copy: it is what is played from now on. */
  const save = (on = true) => run(async () => {
    const was = d!, before = list?.data, source = was.source ?? was.id;
    // The button and the number change at once and go back if the server refuses.
    l.setData({...was, saved: on ? was.id : null, saves: was.public || was.source ? Math.max(0, was.saves + (on ? 1 : -1)) : was.saves});
    if (list && before) list.setData(withSave(before, source, on, was.saved));
    try {
      if (on) go(`/q/${(await api<{id: string}>(`/api/tests/${id}/saved`, 'PUT', {})).id}`, {replace: true});
      else { await api(`/api/tests/${id}/saved`, 'DELETE', {}); if (was.source) go(`/q/${was.source}`, {replace: true}); else l.again(); }
    } catch (e) { l.setData(was); if (list && before) list.setData(before); throw e; } finally { list?.again(); }
  });
  // Back from the sign-in: the quiz is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved && !d.groups.length) void save(); } }, [user, d?.id]);
  if (!d || l.error?.status === 404) return <Page wide back={base || '/quizzes'} title="">{l.error ? <Failed list={base ? '/groups' : '/quizzes'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const remove = (what: string) => run(async () => { await api(`/api/tests/${what}`, 'DELETE', {});
    // Remove the quiz from the current list while the fresh data loads.
    if (list?.data) list.setData({...list.data, mine: list.data.mine.filter((x) => x.id !== what)});
    list?.again(); go('/quizzes', {replace: true}); });
  const place = d.groups.find((g) => base.endsWith(`/${g.id}`)) ?? d.groups[0], here = !!place && place.role !== 'member', member = !d.own && !!place, home = base || '/quizzes';
  const gone = (text?: string) => { setPanel(''); void takeOut(place, 'quiz', d.id, () => { list?.again(); go(home, {replace: true}); }, text); };
  const about = place && (d.owned ? editedBy(d) : member ? `${tr('by', 'автор')} ${d.author}` : undefined);
  const copy = d.saved === d.id, filing = d.own || copy;
  const move = filing && <button type="button" onClick={() => setPanel('file')}>{tr('Move to folder', 'Переместить в папку')}</button>;
  const menu = (d.own || here || copy) && <span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
    {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className={`menu ${place ? 'wide-menu' : ''}`} aria-label={tr('Quiz menu', 'Меню квиза')}>{d.own || copy ? <>{move}{d.own && d.total > 0 && <CopyLine kind="quiz" name={d.name} body={{questions: d.questions.map((q) => testQuestion({...q, id: newId()}))}} onDone={() => { setPanel(''); list?.again(); }} />}{d.own && d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.quizRows(d.questions as TestQuestion[], ru)} onDone={() => setPanel('')} />}{d.own && d.groups.length > 0 && <OwnerLines kind="quiz" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} />}{d.own && <button type="button" className="danger" onClick={() => setPanel('delete')}>{tr('Delete', 'Удалить')}</button>}</>
      : d.owned ? <>{place.role === 'owner' && <ExploreLine url={`/api/tests/${d.id}`} on={d.public} disabled={!d.public && !d.ready} onChange={(v) => l.setData({...d, public: v})} again={l.again} />}{!!place && here && d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.quizRows(d.questions as TestQuestion[], ru)} onDone={() => setPanel('')} />}
          <button type="button" className="danger" onClick={() => gone(tr('Quiz deleted', 'Квиз удалён'))}>{tr('Delete', 'Удалить')}</button></>
        : <button type="button" className="danger" onClick={() => gone()}>{place.kind === 'class' ? tr('Remove from the class', 'Убрать из класса') : tr('Remove from the group', 'Убрать из группы')}</button>}</nav></>}</span>;
  return <Page wide className="test-page" back={() => retreat(go, above(location.pathname, home))} right={(d.own || menu) && <span className="acts">{d.own && <button type="button" className="link" title={tr('Share', 'Поделиться')} onClick={() => setPanel('share')}><Icon data={Share} size={18} /><span className="act-word">{tr('Share', 'Поделиться')}</span></button>}{menu}</span>}
    title={<span className="test-title"><span className="t">{soft(testName(d.name))}</span><Facts count={questionsN(d.total)} author={d.own || member ? undefined : d.author} ours={d.ours} saves={d.saves}>{!d.ready && <Draft />}</Facts>{about && <small className="about">{about}</small>}{d.best && <small className="about">{tr(`Best result ${d.best.right} / ${d.best.total}`, `Лучший результат ${d.best.right} / ${d.best.total}`)}</small>}</span>}>
    {panel === 'file' && <FileQuiz id={d.id} close={() => setPanel('')} done={() => {setPanel(''); list?.again();}} />}
    {(d.total > 0 || !d.edit) && <div className="deck-actions"><Main disabled={!d.ready} to={`/play?quiz=${d.id}`}><Icon data={CircleQuestion} size={20} />{tr('Play', 'Играть')}</Main>
      {(d.edit || d.saved) && <Second to={`${base}/q/${d.edit ? d.id : d.saved}/edit`}><Icon data={Pencil} size={20} />{tr('Edit', 'Изменить')}</Second>}
      {/* A copy that outlived its quiz cannot be saved again, so there the person is asked first. */}
      {!d.own && !d.owned && !member && <SaveButton saved={!!d.saved || d.inFolder} label={d.inFolder ? tr('Saved with the folder', 'Сохранено вместе с папкой') : undefined} disabled={!online || busy || d.inFolder} onClick={() => (!user ? setPanel('signin') : d.saved === d.id && !d.source ? setPanel('remove') : void save(!d.saved))} />}</div>}
    {d.own && d.total > 0 && !d.ready && <p className="note">{d.name.trim() ? tr('Finish at least one question to play', 'Чтобы играть, закончите хотя бы один вопрос') : tr('Add a name to play', 'Чтобы играть, добавьте название')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {here && member && !d.owned && <OnlyAuthor name={d.author} />}
    {!d.total && <div className="center"><h2>{tr('No questions yet', 'Пока нет вопросов')}</h2>{d.edit && <Main to={`${base}/q/${d.id}/edit`}>{tr('Add questions', 'Добавить вопросы')}</Main>}</div>}
    {d.total > 0 && <ol className="test-questions" tabIndex={0}>{d.questions.map((q, i) => <li key={q.id}><span>{i + 1}</span><div className="grow">{q.text ? <b>{soft(q.text)}</b> : !q.image && <span className="note">{tr('New question', 'Новый вопрос')}</span>}{(d.owned || d.own) && d.edit && problemOf(q as TestQuestion) && <small className="error">{problemText(problemOf(q as TestQuestion)!, q as TestQuestion)}{d.ready && `. ${tr('Skipped in games', 'В играх пропускается')}`}</small>}
      {q.photos ? <span className="ok-line">{q.answers?.filter((a) => a.ok && a.image).map((a) => <span className="mini" key={a.image}><Pic lazy src={a.image} alt={a.description} /></span>)}</span>
        : q.answers?.filter((a) => a.ok && a.text).map((a, n) => <span className="ok-line" key={n}><Icon data={Check} size={16} />{a.text}</span>)}</div>{q.image && <span className="mini"><Pic lazy src={q.image} /></span>}</li>)}</ol>}
    {d.own && <ShareWindow open={panel === 'share'} kind="quiz" ready={d.ready} path={`/q/${d.id}`} api={`/api/tests/${d.id}`} isPublic={d.public} onClose={() => setPanel('')} onChange={(v) => l.setData({...d, public: v})} again={again} />}
    <Ask open={panel === 'delete'} title={tr('Delete quiz?', 'Удалить квиз?')} note={questionsN(d.total)} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => remove(d.id)} />
    <Ask open={panel === 'remove'} title={tr('Remove from My quizzes?', 'Убрать из «Моих квизов»?')} yes={tr('Remove', 'Убрать')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => remove(d.saved!)} />
    <Panel open={panel === 'signin'} title={tr('Sign in to save quizzes', 'Войдите, чтобы сохранять квизы')} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/q/${d.id}?save=1`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></Panel>
  </Page>;
}
