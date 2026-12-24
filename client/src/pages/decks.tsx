import {useDeckHint, useGuide} from '../guide.tsx';
import {PaceLine, PaceWindow, askNow, deckPaceText, folderPaceText} from './pace.tsx';
import type {Ask as Asking} from './pace.tsx';
import {tr, useI18n, LanguageSwitch} from '../i18n.tsx';
import {createContext, useContext, useEffect, useState} from 'react';
import {Link, Navigate, Outlet, useOutletContext, useLocation, useMatch, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {TrashBin} from '@gravity-ui/icons';
import {Book, Bookmark, BookmarkFill, ChevronDown, ChevronLeft, Folder as FolderPic, Layers, ChevronRight, Cards as CardsIcon, CircleQuestion, Ellipsis, Plus, Share, Xmark} from '../icons.ts';
import {api, matches} from '../api.ts';
import type {MyDeck, DeckBrief, DeckFull, FolderBrief, FolderFull, Stats} from '../api.ts';
import {MoveDeck, NewFolder, ShareWindow} from './folders.tsx';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {CardInfo, InfoButton, inStudy, paceNote, LessonCard, Ask, Bar, DeckIcon, Due, CardLeft, CardRight, Failed, FolderIcon, Flip, IconButton, InFrame, KindTabs, Main, Page, Panel, Pic, Search, Second, StatsLine, TopBar, Waiting, cards, decksN, loose, signIn, useDecks, useLoad, useSession, useWide} from '../ui.tsx';

const Tag = ({mark}: {mark?: 'new' | 'gone'}) => (mark ? <span className={`tag ${mark}`}>{mark === 'new' ? tr("New", "Новая") : tr("Removed", "Удалена")}</span> : null);
export const Mine = ({d, mark}: {d: DeckBrief & Stats; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{d.name}</b>{mark ? <Tag mark={mark} /> : <Due n={d.due} />}</span>{!mark && <small>{paceNote(d)}</small>}<span className="deck-bar"><Bar s={d} /><small>{d.learned} / {d.total}</small></span></span></Link>;
export const Other = ({d, mark}: {d: DeckBrief; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{d.name}</b><Tag mark={mark} /></span><small>{cards(d.total)}</small></span></Link>;
const FolderRow = ({f}: {f: FolderBrief}) => <Link className="deck" to={`/f/${f.id}`}><FolderIcon icon={f.icon} /><span className="grow"><b>{f.name}</b><small>{decksN(f.decks.length)}</small></span>{f.update && <span className="update">{tr("Update", "Обновить")}</span>}<Icon data={ChevronRight} size={18} /></Link>;
const Head = ({t, to, tour}: {t: string; to?: string; tour?: string}) => <h2 className="section" data-tour={tour}>{to ? <Link to={to}>{t}<Icon data={ChevronRight} size={18} /></Link> : t}</h2>;

/** On a computer the list of decks stays on the left while decks and cards open on the right. */
export const List = createContext<ReturnType<typeof useDecks> | null>(null);
const PREVIEW_ROWS = 2;

function DeckPreview<T>({items, render, limited}: {
  items: T[]; render: (item: T) => React.ReactNode; limited: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const hidden = items.length - PREVIEW_ROWS;
  if (!limited || hidden <= 0) return <>{items.map(render)}</>;
  return <>
    {(expanded ? items : items.slice(0, PREVIEW_ROWS)).map(render)}
    <button type="button" className="deck-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? tr('Show less', 'Свернуть') : tr(`${hidden} more`, `Ещё ${hidden}`)}
      <Icon data={ChevronDown} size={16} />
    </button>
  </>;
}

export function DecksFrame() { return useWide() ? <Frame /> : <Outlet />; }
function Frame() {
  const l = useDecks();
  const g = useGuide();
  const {user} = useSession();
  const go = useNavigate();
  const id = useMatch('/d/:id/*')?.params.id, fid = useMatch('/f/:id/*')?.params.id;
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const [naming, setNaming] = useState(false);
  const [open, setOpen] = useState<string[]>([]);
  const d = l.data, idle = !q.trim();
  // The folder in use is open in the list.
  const holder = d && (fid ?? [...d.folders, ...d.exploreFolders].find((f) => f.decks.includes(id ?? ''))?.id);
  useEffect(() => { if (holder) setOpen((x) => (x.includes(holder) ? x : [...x, holder])); }, [holder, id]);
  const mine = (d ? (idle ? loose({folders: d.folders, decks: d.mine}) : d.mine) : []).filter((x) => matches(x.name, q, x.otherName)), expl = (d ? (idle ? loose({folders: d.exploreFolders, decks: d.explore}) : d.explore) : []).filter((x) => matches(x.name, q, x.otherName));
  const row = (x: DeckBrief, sub = false) => { const m = d!.mine.find((y) => y.id === x.id); return <Link key={x.id} className={`side-deck ${x.id === id ? 'on' : ''} ${sub ? 'sub' : ''}`} aria-current={x.id === id ? 'page' : undefined} to={`/d/${x.id}`} onClick={() => { if (x.id === id && !g.replay) { if (g.step === "a-decks") g.go("a-save"); if (g.step === "c-decks") g.go("c-row"); } }}><DeckIcon icon={x.icon} size={sub ? 36 : 44} /><span className="grow"><b>{x.name}</b>
    {m && !inStudy(m) ? <small>{paceNote(m)} · {cards(m.total)}</small> : m ? <><small className="side-stats">
      {m.pace && !m.ruled ? tr(paceNote(m), `Новых в день: ${m.pace}`) : paceNote(m)}
      {' · '}<span>{m.due ? tr(`${m.due} due`, `На сегодня: ${m.due}`) : `${m.learned} / ${m.total}`}</span>
    </small><span className="deck-bar"><Bar s={m} /></span></> : <small>{cards(x.total)}</small>}</span></Link>; };
  const folder = (f: FolderBrief) => { const on = open.includes(f.id) && idle; return <div key={f.id} className="side-folder"><div className={`side-deck ${f.id === fid ? 'on' : ''}`}><Link to={`/f/${f.id}`} aria-current={f.id === fid ? 'page' : undefined}><FolderIcon icon={f.icon} size={44} /><span className="grow"><b>{f.name}</b>{f.update ? <small className="upd">{tr("Update available", "Доступно обновление")}</small> : <small>{decksN(f.decks.length)}</small>}</span></Link>
    {idle && f.decks.length > 0 && <IconButton label={tr('Decks of ', 'Колоды в папке ') + f.name} icon={on ? ChevronDown : ChevronRight} size={18} onClick={() => setOpen(on ? open.filter((x) => x !== f.id) : [...open, f.id])} />}</div>
    {on && f.decks.map((x) => [...d!.mine, ...d!.explore].find((y) => y.id === x)).map((x) => x && row(x, true))}</div>; };
  const myF = (d?.folders ?? []).filter((f) => matches(f.name, q, f.otherName)), exF = (d?.exploreFolders ?? []).filter((f) => matches(f.name, q, f.otherName));
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label={tr("Decks", "Колоды")}>
    <div className="head"><IconButton className="back-button" label={tr("Back", "Назад")} icon={ChevronLeft} onClick={() => go('/')} /><h1>{tr("Library", "Библиотека")}</h1>{user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => g.replayOf(['a-decks'])} />}</div><KindTabs value="decks" onChange={() => go('/quizzes')} /><Search value={q} onChange={setQ} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {user ? <><div className="side-title"><h2><Link to="/decks">{tr("My decks", "Мои колоды")}</Link></h2><span className="menu-wrap"><button type="button" className="link" aria-expanded={menu} onClick={() => setMenu(true)}><Icon data={Plus} size={18} />{tr("Create", "Создать")}</button>
        {menu && <><button type="button" className="veil" aria-label={tr("Close menu", "Закрыть меню")} onClick={() => setMenu(false)} /><nav className="menu" aria-label={tr("Create", "Создать")}><Link to="/new"><Icon data={Layers} size={20} />{tr("Deck", "Колода")}</Link><button type="button" onClick={() => { setMenu(false); setNaming(true); }}><Icon data={FolderPic} size={20} />{tr("Folder", "Папка")}</button></nav></>}</span></div>{d!.mine.length > 0 && <p className="per-day">{tr(`${d!.perDay} new a day in total`, `Всего новых карточек в день · ${d!.perDay}`)}</p>}<DeckPreview limited={idle} items={[...myF, ...mine]} render={(x) => 'decks' in x ? folder(x) : row(x)} /></>
        : <div className="side-title off"><span><Icon data={Plus} size={18} />{tr("Create a deck", "Создать колоду")}</span><button className="link" onClick={() => signIn('/new')}>{tr("Sign in", "Войти")}</button></div>}
      {expl.length + exF.length > 0 && <><div className="side-title"><h2><Link to="/decks/explore">{tr("Explore", "Каталог")}</Link></h2></div><DeckPreview limited={idle} items={[...exF, ...expl]} render={(x) => 'decks' in x ? folder(x) : row(x)} /></>}
      {!idle && !(mine.length + expl.length + myF.length + exF.length) && <p className="nothing">{tr("Nothing found", "Ничего не найдено")}</p>}</>}</div></nav>
    <InFrame.Provider value><List.Provider value={l}><Outlet context={{q, folders: exF, catalog: expl}} /></List.Provider></InFrame.Provider></div>{naming && <NewFolder onClose={() => setNaming(false)} onDone={(x) => { setNaming(false); l.again(); go(`/f/${x}`); }} />}</div>;
}

export function Decks(p: {only?: 'mine' | 'explore'}) {

  return useContext(InFrame) ? <DeckOverview {...p} /> : <DeckList {...p} />;
}

function DeckTile({deck}: {deck: MyDeck}) {
  const active = inStudy(deck);
  return <Link className="deck-tile" to={`/d/${deck.id}`}>
    <span className="tile-head">
      <DeckIcon icon={deck.icon} />
      {active ? deck.due > 0 && <small>{tr(`${deck.due} due today`, `На сегодня: ${deck.due}`)}</small>
        : <small className="saved-mark"><Icon data={BookmarkFill} size={15} />{tr('Saved', 'Сохранено')}</small>}
    </span>
    <b>{deck.name}</b>
    <small>{cards(deck.total)}</small>
    {active ? <>
      <span className="tile-progress"><small>{tr('Learned', 'Выучено')}</small><small>{deck.learned} / {deck.total}</small></span>
      <Bar s={deck} />
    </> : <small className="off-study">{paceNote(deck)}</small>}
  </Link>;
}

function DeckOverview({only}: {only?: 'mine' | 'explore'}) {
  const {user} = useSession();
  const {q, folders, catalog} = useOutletContext<{q: string; folders: FolderBrief[]; catalog: DeckBrief[]}>();
  const {data: d, error, again, slow} = useContext(List)!;
  if (!d) return <section className="pane">{error ? <Failed error={error} again={again} /> : <Waiting slow={slow} />}</section>;
  const explore = !user || only === 'explore';
  const mine = d.mine.filter(x => matches(x.name, q, x.otherName));
  const due = mine.reduce((sum, x) => sum + x.due, 0);
  return <section className="pane deck-overview">
    <header>
      <h1>{explore ? tr('Explore', 'Каталог') : tr('My decks', 'Мои колоды')}</h1>
      {!explore && <Link className="new-deck" to="/new"><Icon data={Plus} size={19} />{tr('Create deck', 'Создать колоду')}</Link>}
    </header>
    {explore ? <div className="grid3 deck-catalog">
      {folders.map(f => <FolderRow key={f.id} f={f} />)}
      {catalog.map(x => <Other key={x.id} d={x} />)}
      {!folders.length && !catalog.length && <p>{tr('Nothing found', 'Ничего не найдено')}</p>}
    </div> : <>
      {!!mine.length && <p>{decksN(mine.length)} · {tr('Due today', 'На сегодня')} {cards(due)}</p>}
      <div className="deck-tiles">
        {mine.map(x => <DeckTile key={x.id} deck={x} />)}
        {!mine.length && <p>{q.trim() ? tr('Nothing found', 'Ничего не найдено') : tr('No decks yet', 'Здесь пока нет колод')}</p>}
        <Link className="deck-tile browse-tile" to="/decks/explore"><Icon data={Layers} size={28} />{tr('Browse catalog', 'Открыть каталог')}</Link>
      </div>
    </>}
  </section>;
}
function DeckList({only}: {only?: 'mine' | 'explore'}) {
  const g = useGuide();
  const hint = useDeckHint();
  const {user} = useSession();
  const [p, setP] = useSearchParams();
  const q = p.get('q') ?? '';
  const l = useDecks();
  const d = l.data;
  const idle = !q.trim();
  const find = (x: DeckBrief) => matches(x.name, q, x.otherName);
  const go = useNavigate();
  const [naming, setNaming] = useState(false);
  type Item = {f: FolderBrief} | {d: DeckBrief};
  const items = (folders: FolderBrief[], decks: DeckBrief[]): Item[] => [...folders.filter((f) => matches(f.name, q, f.otherName)).map((f) => ({f})), ...(idle ? loose({folders, decks}) : decks).filter(find).map((d) => ({d}))];
  const mine = only === 'explore' || !d ? [] : items(d.folders, d.mine);
  const expl = only === 'mine' || !d ? [] : items(d.exploreFolders, d.explore);
  const show = (x: Item) => ('f' in x ? <FolderRow key={x.f.id} f={x.f} /> : 'due' in x.d ? <Mine key={x.d.id} d={x.d as DeckBrief & Stats} /> : <Other key={x.d.id} d={x.d} />);
  const cut = idle && !only;
  const create = user ? <div className="creates"><Link className="deck create" to="/new"><Icon data={Plus} size={20} />{tr("Create a deck", "Создать колоду")}</Link><button type="button" className="deck create" aria-label={tr("New folder", "Новая папка")} onClick={() => setNaming(true)}><Icon data={FolderPic} size={22} /><Icon data={Plus} size={16} /></button></div>
    : <div className="deck create off"><span><Icon data={Plus} size={20} />{tr("Create a deck", "Создать колоду")}</span><button className="link" onClick={() => signIn('/new')}>{tr("Sign in", "Войти")}</button></div>;
  if (only === 'mine' && !user) return <Navigate to="/decks" replace />;
  return <Page wide title={only === 'mine' ? tr("My decks", "Мои колоды") : only === 'explore' ? tr("Explore", "Каталог") : tr("Library", "Библиотека")} back={only ? '/decks' : '/'} className="decks" foot={hint} right={user && <InfoButton label={tr('How it works', 'Как это работает')} onClick={() => g.replayOf(['a-decks'])} />}>
    {!only && <KindTabs value="decks" onChange={() => go('/quizzes', {replace: true})} />}
    <Search value={q} onChange={(v) => setP(v ? {q: v} : {}, {replace: true})} />
    {l.error && !d ? <Failed error={l.error} again={l.again} /> : !d ? <Waiting slow={l.slow} /> : <>
      {only !== 'explore' && (user ? (idle || mine.length > 0) && <>{!only && <Head tour="mine-head" t={tr("My decks", "Мои колоды")} to={idle && mine.length > 0 ? '/decks/mine' : undefined} />}{idle && mine.length > 0 && <p className="per-day">{tr(`${d.perDay} new a day in total`, `Всего новых карточек в день · ${d.perDay}`)}</p>}<div className="grid3" data-tour="mine">{idle && create}<DeckPreview limited={cut} items={mine} render={show} /></div></> : idle && create)}
      {expl.length > 0 && <>{!only && <Head tour="explore-head" t={tr("Explore", "Каталог")} to={idle ? '/decks/explore' : undefined} />}<div className="grid3" data-tour="explore"><DeckPreview limited={cut} items={expl} render={show} /></div></>}
      {!mine.length && !expl.length && !idle && <div className="center"><h2>{tr("Nothing found", "Ничего не найдено")}</h2>{user ? <Second to="/new">{tr("Create a deck", "Создать колоду")}</Second> : <Second onClick={() => signIn('/new')}>{tr("Sign in", "Войти")}</Second>}</div>}</>}
    {naming && <NewFolder onClose={() => setNaming(false)} onDone={(x) => go(`/f/${x}`)} />}
  </Page>;
}

const useDeck = () => { const {id} = useParams(); const {lang} = useI18n(); return useLoad(() => api<DeckFull>(`/api/decks/${id}`), lang + id); };

function PictureCards({deck}: {deck: DeckFull}) {
  const [selected, setSelected] = useState<DeckFull['cards'][number] | null>(null);
  return <>
    <div className="cards">{deck.cards.map((c, i) => <div className="picture-card" key={c.id}>
      <Link to={`/d/${deck.id}/cards/${i + 1}`}>
        <span>{c.images[0] ? <Pic src={c.images[0]} /> : <em>{c.description}</em>}</span>
        <b>{c.name}</b>
      </Link>
      <InfoButton label={tr(`Description of ${c.name}`, `Описание карточки «${c.name}»`)} onClick={() => setSelected(c)} />
    </div>)}</div>
    <CardInfo card={selected} onClose={() => setSelected(null)} />
  </>;
}

function QuestionTopics({deck}: {deck: DeckFull}) {
  const {t} = useI18n();
  const topics = new Map<string, number[]>();
  deck.cards.forEach((card, i) => {
    const topic = card.topic || t('Other questions', 'Другие вопросы');
    if (!topics.has(topic)) topics.set(topic, []);
    topics.get(topic)!.push(i);
  });
  return <div className="question-topics">{[...topics].map(([topic, indices]) =>
    <section key={topic}>
      <h2>{topic}</h2>
      <ol>{indices.map((i) => <li key={deck.cards[i].id}>
        <Link to={`/d/${deck.id}/cards/${i + 1}`}><small>{i + 1}</small><span>{deck.cards[i].name}</span><Icon data={ChevronRight} size={16} /></Link>
      </li>)}</ol>
    </section>)}</div>;
}

/** A deck saved through a folder can only be removed with that folder. */
export function DeckActions({item, total, onPace, onInfo, onStudy, onSave, onSignIn, onDelete}: {
  item: DeckFull | FolderFull; total: number; onPace: () => void; onInfo: () => void; onStudy: () => void; onSave: (on: boolean) => Promise<void>; onSignIn: () => void; onDelete?: () => void;
}) {
  const {user, online} = useSession();
  const {t, errorText} = useI18n();
  const inFolder = 'inFolder' in item && item.inFolder;
  const saved = item.saved || inFolder;
  const quiz = 'decks' in item ? `/play?folder=${item.id}` : `/play?decks=${item.id}`;
  const label = inFolder ? t('Saved with the folder', 'Сохранено вместе с папкой')
    : saved ? t('Saved, remove from My decks', 'Сохранено, убрать из моих колод') : t('Save to My decks', 'Сохранить в мои колоды');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2200);
    return () => clearTimeout(timer);
  }, [message]);
  const toggle = async () => {
    if (!user) return onSignIn();
    setBusy(true);
    setMessage('');
    try {
      await onSave(!saved);
      setMessage(saved ? t('Removed from My decks', 'Убрано из «Моих колод»') : t('Saved to My decks', 'Сохранено в «Мои колоды»'));
    } catch (e) { setMessage(errorText(e as Error)); }
    finally { setBusy(false); }
  };
  const wide = useWide();
  const pace = item.pace;
  const daily = pace && ('folder' in pace ? pace.folder?.n ?? pace.n : pace.n || pace.sum);
  const detail = pace && ('folder' in pace ? deckPaceText(pace) : folderPaceText(pace, item.own));
  const paceLabel = t(`New cards per day: ${detail}. Change`, `Новых карточек в день · ${detail}. Изменить`);
  const study = <Main onClick={onStudy} disabled={!total}><Icon data={Book} size={20} />{t('Study', 'Учить')}</Main>;
  return <><div className="deck-actions">
    {wide && pace ? <div className="study-split">
      {study}
      <button type="button" className="study-rate" data-tour="pace-line" onClick={onPace} aria-label={paceLabel} title={paceLabel}>
        {daily ? t(`${daily}/day`, `${daily}/день`) : t('Set pace', 'Настроить')}
        <Icon data={ChevronDown} size={14} />
      </button>
    </div> : study}
    <Second to={quiz} disabled={total < 2}><Icon data={CircleQuestion} size={20} />{t('Play', 'Играть')}</Second>
    {item.own && onDelete && <Button className="second-btn" view="outlined-danger" size="xl" width="max" disabled={!online} onClick={onDelete}>
      <Icon data={TrashBin} size={20} />{t('Delete', 'Удалить')}
    </Button>}
    {!item.own && <Button data-tour={saved ? undefined : "save-deck"} className="second-btn deck-save" view="outlined" size="xl" width="max" selected={saved}
      disabled={!online || inFolder || busy} aria-label={label} title={label} onClick={toggle}>
      <Icon data={saved ? BookmarkFill : Bookmark} size={20} />{saved ? t('Saved', 'Сохранено') : t('Save', 'Сохранить')}
    </Button>}
    <span className="deck-message" role="status">{message}</span>
  </div>
  {!wide && detail && <PaceLine text={detail} onInfo={onInfo} onChange={onPace} />}</>;
}

export function Deck() {
  const l = useDeck();
  const list = useContext(List);
  const d = l.data;
  const {user, online} = useSession();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'share' | 'menu' | 'move' | 'quiz' | 'delete' | 'signin'>('');
  const [p, setP] = useSearchParams();
  const g = useGuide();
  const [ask, setAsk] = useState<Asking | null>(null);
  const loc = useLocation();
  const afterSave = (firstDeck: boolean, then = false) => {
    if (firstDeck) g.start('save', 'how');
    else g.end();
    setAsk({how: firstDeck, guided: firstDeck, then});
  };
  const change = () => { if (g.step === 'c-row' && !g.replay) { g.go('pick'); setAsk({how: false, guided: true}); } else setAsk({how: false}); };
  // Consume the creation result once, so refreshing the deck won't reopen the guide.
  useEffect(() => {
    const firstDeck = (loc.state as {firstDeck?: boolean} | null)?.firstDeck;
    if (typeof firstDeck !== 'boolean') return;
    afterSave(firstDeck);
    go(loc.pathname + loc.search, {replace: true, state: null});
  }, [loc.state]);
  const save = async (on: boolean, then = false) => {
    const path = `/api/decks/${d!.id}/saved`;
    l.setData({...d!, saved: on});
    try {
      if (on) {
        const {firstDeck} = await api<{firstDeck: boolean}>(path, 'PUT', {});
        afterSave(firstDeck, then);
      } else await api(path, 'DELETE', {});
    } finally { l.again(); list?.again(); }
  };
  // Back from the sign-in: the deck is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved && !d.inFolder) void save(true); } }, [user, d?.id]);
  if (!d) return <Page wide back="/decks" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const study = () => (!user ? setPanel('signin') : !d.pace ? void save(true, true) : d.pace.folder || d.pace.n ? go(`/study?decks=${d.id}`) : setAsk(askNow(user, true)));
  const pace = async (n: number) => { await api(`/api/decks/${d.id}/pace`, 'PUT', {n}); if (ask?.guided && n && g.step && !g.replay) { g.go('s-modal'); return void go('/study'); } if (ask?.then && n) return void go(`/study?decks=${d.id}`); setAsk(null); l.again(); list?.again(); };
  const pics = d.cards.some((c) => c.images.length);
  return <Page wide className="deck-page" back={d.folder ? `/f/${d.folder.id}` : '/decks'} title={<span className="deck-title"><DeckIcon icon={d.icon} size={64} /><span><span className="t">{d.name}</span>{d.own && d.stats ? <StatsLine s={d.stats} /> : <small>{cards(d.total)}{!d.own && ` · ${tr('by', 'автор')} ${d.author}`}</small>}</span></span>}
    right={d.own ? <span className="acts"><button className="link" onClick={() => setPanel('share')}><Icon data={Share} size={18} />{tr("Share", "Поделиться")}</button><span className="menu-wrap"><IconButton label={tr("More", "Ещё")} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><button type="button" className="veil" aria-label={tr("Close menu", "Закрыть меню")} onClick={() => setPanel('')} /><nav className="menu" aria-label={tr("Deck menu", "Меню колоды")}><Link to={`/d/${d.id}/edit`}>{tr("Edit", "Редактировать")}</Link><button type="button" onClick={() => setPanel('move')}>{tr("Move to folder", "Переместить в папку")}</button><button type="button" onClick={() => setPanel('quiz')}>{tr('Create a quiz', 'Создать квиз')}</button><button type="button" className="danger" onClick={() => setPanel('delete')}>{tr("Delete", "Удалить")}</button></nav></>}</span></span>
      : <span className="acts deck-move">{d.saved && <IconButton label={tr("Move to folder", "Переместить в папку")} icon={FolderPic} onClick={() => setPanel('move')} />}</span>}>
    <DeckActions key={d.id} item={d} total={d.total} onDelete={() => setPanel('delete')} onStudy={study} onSave={save} onSignIn={() => setPanel('signin')}
      onInfo={() => setAsk({how: true, only: true})} onPace={() => d.pace?.folder ? go(`/f/${d.pace.folder.id}`, {state: {ask: {how: false}}}) : change()} />
    {!list && <div className="row browse-row"><h2 className="section">{tr("Cards", "Карточки")}</h2>
      <Link className="link" to={`/d/${d.id}/cards/1`}><Icon data={CardsIcon} size={18} />{tr("Browse cards", "Листать")}</Link>
    </div>}
    {d.id === 'ghs' && <p className="note">{tr('Before handling a chemical, check the label and read its safety data sheet.', 'Перед работой с веществом проверьте этикетку и прочитайте паспорт безопасности химической продукции.')}</p>}
    {d.cards[0]?.lesson?.wrong ? <QuestionTopics deck={d} /> : pics ? <PictureCards key={d.id} deck={d} />
      : <div className="words">{d.cards.map((c, i) => <Link key={c.id} to={`/d/${d.id}/cards/${i + 1}`}><b>{c.name}</b><span>{c.description}</span></Link>)}</div>}
    <ShareWindow open={panel === 'share'} path={`/d/${d.id}`} api={`/api/decks/${d.id}`} isPublic={d.public} onClose={() => setPanel('')} onChange={(v) => l.setData({...d, public: v})} again={l.again} />
    {ask && d.pace && <PaceWindow key={String(ask.only)} ask={ask} what={{kind: 'deck', n: d.pace.n, brings: d.pace.folder ? 0 : d.pace.n, perDay: d.pace.perDay, total: d.total, sample: d.cards[0] ?? null}} onClose={() => setAsk(null)} onSave={pace} />}
    {panel === 'quiz' && <QuizFromDecks start={[d.id]} onClose={() => setPanel('')} />}
    {panel === 'move' && <MoveDeck deck={d.id} now={d.folder?.own ? d.folder.id : null} onClose={() => setPanel('')} onDone={() => { setPanel(''); l.again(); list?.again(); }} />}
    <Panel open={panel === 'signin'} title={tr("Sign in to save decks", "Войдите, чтобы сохранять колоды")} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/d/${d.id}?save=1`)}>{tr("Continue with Odan", "Войти через Odan")}</Main></Panel>
    <Ask open={panel === 'delete'} title={tr("Delete deck?", "Удалить колоду?")} note={cards(d.total)} yes={tr("Delete", "Удалить")} no={tr("Cancel", "Отмена")} onNo={() => setPanel('')} onYes={async () => { await api(`/api/decks/${d.id}`, 'DELETE', {}); list?.again(); go('/decks', {replace: true}); }} />
  </Page>;
}

export function Browse() {
  const l = useDeck();
  const {id, n} = useParams();
  const go = useNavigate();
  const from = useLocation();
  const inFrame = useContext(InFrame);
  const d = l.data;
  const i = Number(n) - 1;
  const [open, setOpen] = useState(false);
  const [shot, setShot] = useState(0);
  const to = (k: number) => { setOpen(false); go(`/d/${id}/cards/${k + 1}`, {replace: true, state: from.state}); };
  useEffect(() => { setOpen(false); setShot(0); }, [id, i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!d || (e.target as HTMLElement).closest('input,textarea')) return;
      if (e.key === 'ArrowRight' && i < d.cards.length - 1) to(i + 1);
      if (e.key === 'ArrowLeft' && i > 0) to(i - 1);
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button,a')) { e.preventDefault(); setOpen((x) => !x); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!d) return <Page back={`/d/${id}`} title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const c = d.cards[i];
  if (!c) return <Navigate to={`/d/${id}`} replace />;
  const nextPhoto = c.images.length > 1 && <button type="button" className="link next-photo" aria-label={tr('Next photo', 'Следующее фото')} onClick={() => setShot((shot + 1) % c.images.length)}>
    {tr('Photo', 'Фото')} {(shot % c.images.length) + 1}/{c.images.length}
  </button>;
  const turn = <div className="foot two"><Second disabled={i === 0} onClick={() => to(i - 1)}><Icon data={ChevronLeft} size={18} />{tr("Previous", "Назад")}</Second><Second disabled={i === d.cards.length - 1} onClick={() => to(i + 1)}>{tr("Next", "Далее")}<Icon data={ChevronRight} size={18} /></Second></div>;
  if (inFrame) return <section className="pane one-card"><div className="one-head"><Link className="link" to={`/d/${id}`}><Icon data={ChevronLeft} size={20} />{d.name}</Link>{nextPhoto}<span className="count">{i + 1} / {d.cards.length}</span></div>
    {c.lesson ? <LessonCard key={c.id} card={c} shown /> : <article className="hf" key={c.id}><CardLeft c={c} shot={shot} />{open ? <CardRight c={c} /> : <button type="button" className="half show" onClick={() => setOpen(true)}><span>{tr("Show answer", "Показать ответ")}</span></button>}</article>}{turn}</section>;
  return <div className="page focus cards-one"><div className="col"><header className="head"><IconButton label={tr("Close", "Закрыть")} icon={Xmark} onClick={() => go(`/d/${id}`)} />{nextPhoto}<span className="count">{i + 1} / {d.cards.length}</span><div className="mobile-lang"><LanguageSwitch /></div><span className="ghost" /></header>
    <main>{c.lesson ? <LessonCard key={c.id} card={c} shown /> : <Flip key={c.id} on={open} onTurn={() => setOpen(!open)} card={c} shot={shot} />}</main>{turn}</div></div>;
}
