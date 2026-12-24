import {FileQuiz, QuizFolders} from './quiz-folders.tsx';
import {Folder as FolderSymbol} from '../icons.ts';
// Quizzes with the author's own questions: the list in Library and the page of one quiz.
import {createContext, useContext, useEffect, useState} from 'react';
import {Link, Outlet, useMatch, useNavigate, useOutletContext, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import {Bookmark, BookmarkFill, Check, ChevronLeft, Ellipsis, Layers, Plus} from '../icons.ts';
import {api, matches} from '../api.ts';
import type {AllTests, TestBrief, TestFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {Ask, DeckIcon, Failed, IconButton, InFrame, InfoButton, KindTabs, Main, Page, Panel, Pic, Search, Second, TopBar, Waiting, signIn, useLoad, useSession, useWide} from '../ui.tsx';
import {libraryTips, useGuide} from '../guide.tsx';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {ExploreLine, OnlyAuthor, OwnerLines, editedBy, takeOut, useBase, useGroupsChanged} from './group-parts.tsx';
import {usePresence} from '../sync.ts';
import {problemOf} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {problemText} from './test-problems.ts';
import './tests.css';

export const useTests = () => useLoad(() => api<AllTests>('/api/tests'), 'tests' + useI18n().lang);
export const testName = (name: string) => name || tr('New quiz', 'Новый квиз');
export const questionsN = (n: number) => currentLabels().questions(n);
const by = (x: {author: string; group?: string}) => (x.group ? ` · ${x.group}` : ` · ${tr('by', 'автор')} ${x.author}`);
const Draft = () => <span className="draft">{tr('Draft', 'Черновик')}</span>;
const found = (list: TestBrief[], q: string) => list.filter((x) => matches(testName(x.name), q, x.folder));

const List = createContext<ReturnType<typeof useTests> | null>(null);
const catalogUrl = '/quizzes?view=catalog';
function Row({x, on}: {x: TestBrief; on?: boolean}) {
  return <Link className={`side-deck ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} to={`/q/${x.id}`}>
    <DeckIcon icon={TEST_ICON} size={44} /><span className="grow"><b>{testName(x.name)}</b><small>{questionsN(x.total)}{(!x.own || x.group) && by(x)}</small></span>{!x.ready && <Draft />}
  </Link>;
}

/** On a computer the list stays on the left, as with decks. */
export function TestsFrame() { return useWide() ? <Frame /> : <Outlet />; }
function Frame() {
  const g = useGuide();
  const l = useTests();
  const {user} = useSession();
  const go = useNavigate();
  const id = useMatch('/q/:id')?.params.id;
  const [q, setQ] = useState('');
  const mine = found(l.data?.mine ?? [], q), shared = found(l.data?.groups ?? [], q), explore = found(l.data?.explore ?? [], q);
  const row = (x: TestBrief) => <Row key={x.id} x={x} on={x.id === id} />;
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label={tr('Quizzes', 'Квизы')}>
    <div className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={() => go('/')} /><h1>{tr('Library', 'Библиотека')}</h1>{user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => { setQ(''); g.replayOf(libraryTips('tests', !!l.data?.explore.length)); }} />}</div>
    <KindTabs value="tests" onChange={() => go('/decks')} />
    <Search value={q} onChange={setQ} label={tr('Search quizzes', 'Поиск квизов')} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {user ? <><div className="side-title" data-tour="quizzes"><h2><Link to="/quizzes">{tr('My quizzes', 'Мои квизы')}</Link></h2><NewQuiz /></div><QuizFolders items={mine} row={row} active={id} expand={!!q} /></> : <SignInRow />}
      {shared.length > 0 && <><div className="side-title"><h2><Link to="/groups">{tr('Groups', 'Группы')}</Link></h2></div>{shared.map(row)}</>}
      {(!q.trim() || explore.length > 0) && <><div className="side-title" data-tour="shared-quizzes"><h2><Link to={catalogUrl}>{tr('Explore', 'Каталог')}</Link></h2></div><QuizFolders items={explore} row={row} active={id} expand={!!q} /></>}
      {!!q.trim() && !(mine.length + shared.length + explore.length) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>}</div></nav>
    <InFrame.Provider value><List.Provider value={l}><Outlet context={q} /></List.Provider></InFrame.Provider></div></div>;
}
/** A blank quiz or one made from decks. */
function NewQuiz({phone, primary}: {phone?: boolean; primary?: boolean}) {
  const [open, setOpen] = useState<'' | 'menu' | 'decks'>('');
  const title = tr('New quiz', 'Новый квиз');
  const toggle = () => setOpen(open ? '' : 'menu');
  return <><span data-tour={phone && 'quizzes'} className={`menu-wrap new-quiz ${phone ? 'up' : ''}`}>{phone ? <Main onClick={toggle}>{title}</Main> : <button type="button" className={primary ? 'new-deck' : 'link'} aria-expanded={open === 'menu'} onClick={toggle}><Icon data={Plus} size={18} />{title}</button>}
    {open === 'menu' && <><button type="button" className="veil" aria-label={tr('Close menu', 'Закрыть меню')} onClick={() => setOpen('')} />
      <nav className="menu" aria-label={title}><Link to="/quizzes/new"><Icon data={Plus} size={18} />{tr('Blank quiz', 'Пустой квиз')}</Link><button type="button" onClick={() => setOpen('decks')}><Icon data={Layers} size={18} />{tr('From decks', 'Из колод')}</button></nav></>}</span>
    {open === 'decks' && <QuizFromDecks onClose={() => setOpen('')} />}</>;
}
const SignInRow = () => <div className="side-title off"><span><Icon data={Plus} size={18} />{tr('New quiz', 'Новый квиз')}</span><button className="link" onClick={() => signIn('/quizzes/new')}>{tr('Sign in', 'Войти')}</button></div>;

export function Tests() {
  return useContext(InFrame) ? <QuizOverview /> : <PhoneList />;
}

function QuizOverview() {
  const {user} = useSession();
  const [params] = useSearchParams();
  const q = useOutletContext<string>();
  const {data, error, slow, again} = useContext(List)!;
  const catalog = !user || params.get('view') === 'catalog';
  const quizzes = found((catalog ? data?.explore : data?.mine) ?? [], q), shared = catalog ? [] : found(data?.groups ?? [], q);
  const tile = (x: TestBrief) => <Link className="deck-tile quiz-tile" key={x.id} to={`/q/${x.id}`}>
    <span className="tile-head">
      <DeckIcon icon={TEST_ICON} />
      {!x.ready && <Draft />}
      {x.ready && !catalog && !x.own && !x.group && <small className="saved-mark"><Icon data={BookmarkFill} size={15} />{tr('Saved', 'Сохранено')}</small>}
    </span>
    <b>{testName(x.name)}</b>
    <small>{questionsN(x.total)}{(!x.own || x.group) && by(x)}</small>
  </Link>;
  return <section className="pane deck-overview quiz-overview">
    <header>
      <h1>{catalog ? tr('Explore', 'Каталог') : tr('My quizzes', 'Мои квизы')}</h1>
      {!catalog && <NewQuiz primary />}
    </header>
    {!data ? (error ? <Failed error={error} again={again} /> : <Waiting slow={slow} />) : <>
      {quizzes.length === 0 && <p>{q.trim() ? tr('Nothing found', 'Ничего не найдено')
        : catalog ? tr('The catalog is empty', 'Каталог пока пуст') : tr('No quizzes yet', 'Здесь пока нет квизов')}</p>}
      <div className="deck-tiles">
        <QuizFolders items={quizzes} row={tile} expand={!!q} tiles />
        {!catalog && <Link className="deck-tile browse-tile" to={catalogUrl}><Icon data={Layers} size={28} />{tr('Browse catalog', 'Открыть каталог')}</Link>}
      </div>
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
  const q = p.get('q') ?? '';
  const mine = found(l.data?.mine ?? [], q), shared = found(l.data?.groups ?? [], q), explore = found(l.data?.explore ?? [], q);
  const rows = (list: TestBrief[]) => <div className="test-rows"><QuizFolders items={list} row={x => <Row key={x.id} x={x} />} expand={!!q} /></div>;
  return <Page className="tests" title={tr('Library', 'Библиотека')} back="/" foot={user && <NewQuiz phone />} right={user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => { setP({}, {replace: true}); g.replayOf(libraryTips('tests', !!l.data?.explore.length)); }} />}>
    <KindTabs value="tests" onChange={() => go('/decks', {replace: true})} />
    <Search value={q} onChange={(v) => setP(v ? {q: v} : {}, {replace: true})} label={tr('Search quizzes', 'Поиск квизов')} />
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {!user && <SignInRow />}
      {mine.length > 0 && rows(mine)}
      {shared.length > 0 && <><h2 className="section">{tr('Groups', 'Группы')}</h2>{rows(shared)}</>}
      {(!q.trim() || explore.length > 0) && <><h2 className="section" data-tour="shared-quizzes">{tr('Explore', 'Каталог')}</h2>{explore.length ? rows(explore) : <p className="nothing">{tr('No new quizzes in the catalog', 'В каталоге пока нет новых квизов')}</p>}</>}
      {!!q.trim() && !(mine.length + shared.length + explore.length) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>}
  </Page>;
}

export function Test() {
  const {id} = useParams();
  const l = useLoad(() => api<TestFull>(`/api/tests/${id}`), id! + useI18n().lang);
  const list = useContext(List);
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [p, setP] = useSearchParams();
  const [panel, setPanel] = useState<'' | 'menu' | 'delete' | 'remove' | 'signin' | 'file'>('');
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
  const save = () => run(async () => { const copy = await api<{id: string}>(`/api/tests/${id}/saved`, 'PUT', {}); list?.again(); go(`/q/${copy.id}`, {replace: true}); });
  // Back from the sign-in: the quiz is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved && !d.groups.length) void save(); } }, [user, d?.id]);
  if (!d || l.error?.status === 404) return <Page wide back={base || '/quizzes'} title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const remove = (what: string) => run(async () => { await api(`/api/tests/${what}`, 'DELETE', {});
    // Remove the quiz from the current list while the fresh data loads.
    if (list?.data) list.setData({...list.data, mine: list.data.mine.filter((x) => x.id !== what)});
    list?.again(); go('/quizzes', {replace: true}); });
  const place = d.groups.find((g) => base.endsWith(`/${g.id}`)) ?? d.groups[0], here = !!place && place.role !== 'member', member = !d.own && !!place, home = base || '/quizzes';
  const gone = (text?: string) => { setPanel(''); void takeOut(place, 'quiz', d.id, () => { list?.again(); go(home, {replace: true}); }, text); };
  const about = place && (d.owned ? editedBy(d) : member ? `${tr('by', 'автор')} ${d.author}` : undefined);
  const menu = (d.own || here) && <span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
    {panel === 'menu' && <><button type="button" className="veil" aria-label={tr('Close menu', 'Закрыть меню')} onClick={() => setPanel('')} /><nav className={`menu ${place ? 'wide-menu' : ''}`} aria-label={tr('Quiz menu', 'Меню квиза')}>{d.own ? <>{d.groups.length > 0 && <OwnerLines kind="quiz" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} />}<button type="button" className="danger" onClick={() => setPanel('delete')}>{tr('Delete', 'Удалить')}</button></>
      : d.owned ? <>{place.role === 'owner' && <ExploreLine url={`/api/tests/${d.id}`} on={d.public} disabled={!d.public && (!d.total || (d.questions as TestQuestion[]).some((q) => problemOf(q)))} onChange={(v) => l.setData({...d, public: v})} again={l.again} />}
          <button type="button" className="danger" onClick={() => gone(tr('Quiz deleted', 'Квиз удалён'))}>{tr('Delete', 'Удалить')}</button></>
        : <button type="button" className="danger" onClick={() => gone()}>{place.kind === 'class' ? tr('Remove from the class', 'Убрать из класса') : tr('Remove from the group', 'Убрать из группы')}</button>}</nav></>}</span>;
  return <Page wide className="test-page" back={home} right={<>{(d.own || d.saved === d.id) && <IconButton icon={FolderSymbol} label={tr('Move to folder', 'Переместить в папку')} onClick={() => setPanel('file')} />}{menu}</>}
    title={<span className="test-title"><span className="t">{testName(d.name)}</span><small>{questionsN(d.total)}{!d.own && !member && by(d)}{!d.ready && <Draft />}</small>{about && <small className="about">{about}</small>}</span>}>
    {panel === 'file' && <FileQuiz id={d.id} close={() => setPanel('')} done={() => {setPanel(''); list?.again();}} />}
    <div className="test-actions"><Main disabled={!d.ready} to={`/play?quiz=${d.id}`}>{tr('Play', 'Играть')}</Main>
      {d.edit ? <Second to={`${base}/q/${d.id}/edit`}>{tr('Edit', 'Редактировать')}</Second>
        : !member && <Button className="second-btn" view="outlined" size="xl" width="max" disabled={!online || busy} selected={!!d.saved} onClick={() => (!user ? setPanel('signin') : d.saved ? setPanel('remove') : void save())}>
          <Icon data={d.saved ? BookmarkFill : Bookmark} size={20} />{d.saved ? tr('Saved', 'Сохранено') : tr('Save', 'Сохранить')}</Button>}</div>
    {error && <p className="error" role="alert">{error}</p>}
    {here && member && !d.owned && <OnlyAuthor name={d.author} />}
    <ol className="test-questions">{d.questions.map((q, i) => <li key={q.id}><span>{i + 1}</span><div className="grow">{q.text && <b>{q.text}</b>}{d.owned && d.edit && problemOf(q as TestQuestion) && <small className="error">{problemText(problemOf(q as TestQuestion)!, q as TestQuestion)}. {tr('Skipped in games', 'В играх пропускается')}</small>}
      {q.photos ? <span className="right">{q.answers?.filter((a) => a.ok && a.image).map((a) => <span className="mini" key={a.image}><Pic src={a.image} alt={a.description} /></span>)}</span>
        : q.answers?.filter((a) => a.ok && a.text).map((a, n) => <span className="right" key={n}><Icon data={Check} size={16} />{a.text}</span>)}</div>{q.image && <span className="mini"><Pic src={q.image} /></span>}</li>)}</ol>
    <Ask open={panel === 'delete'} title={tr('Delete quiz?', 'Удалить квиз?')} note={questionsN(d.total)} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => void remove(d.id)} />
    <Ask open={panel === 'remove'} title={tr('Remove from My quizzes?', 'Убрать из «Моих квизов»?')} yes={tr('Remove', 'Убрать')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => void remove(d.saved!)} />
    <Panel open={panel === 'signin'} title={tr('Sign in to save quizzes', 'Войдите, чтобы сохранять квизы')} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/q/${d.id}?save=1`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></Panel>
  </Page>;
}
