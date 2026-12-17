import {createContext, useContext, useEffect, useState} from 'react';
import {Link, Navigate, Outlet, useLocation, useMatch, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Book, Bookmark, BookmarkFill, ChevronDown, ChevronLeft, Folder as FolderPic, Layers, ChevronRight, Cards as CardsIcon, CircleQuestion, Ellipsis, Plus, Share, Xmark} from '../icons.ts';
import {api, matches} from '../api.ts';
import type {DeckBrief, DeckFull, FolderBrief, Stats} from '../api.ts';
import {MoveDeck, NewFolder, ShareWindow} from './folders.tsx';
import {Ask, Bar, DeckIcon, Due, CardLeft, CardRight, Failed, FolderIcon, Flip, IconButton, InFrame, Main, Page, Panel, Pic, Search, Second, StatsLine, TopBar, Waiting, cardBack, cardFront, cards, decksN, loose, signIn, useDecks, useLoad, useSession, useWide} from '../ui.tsx';

const Tag = ({mark}: {mark?: 'new' | 'gone'}) => (mark ? <span className={`tag ${mark}`}>{mark === 'new' ? 'New' : 'Removed'}</span> : null);
export const Mine = ({d, mark}: {d: DeckBrief & Stats; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{d.name}</b>{mark ? <Tag mark={mark} /> : <Due n={d.due} />}</span><span className="deck-bar"><Bar s={d} /><small>{d.learned} / {d.total}</small></span></span></Link>;
export const Other = ({d, mark}: {d: DeckBrief; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{d.name}</b><Tag mark={mark} /></span><small>{cards(d.total)}</small></span></Link>;
const FolderRow = ({f}: {f: FolderBrief}) => <Link className="deck" to={`/f/${f.id}`}><FolderIcon /><span className="grow"><b>{f.name}</b><small>{decksN(f.decks.length)}</small></span>{f.update && <span className="update">Update</span>}<Icon data={ChevronRight} size={18} /></Link>;
const Head = ({t, to}: {t: string; to?: string}) => <h2 className="section">{to ? <Link to={to}>{t}<Icon data={ChevronRight} size={18} /></Link> : t}</h2>;

/** On a computer the list of decks stays on the left while decks and cards open on the right. */
export const List = createContext<ReturnType<typeof useDecks> | null>(null);
export function DecksFrame() { return useWide() ? <Frame /> : <Outlet />; }
function Frame() {
  const l = useDecks();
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
  const mine = (d ? (idle ? loose({folders: d.folders, decks: d.mine}) : d.mine) : []).filter((x) => matches(x.name, q)), expl = (d ? (idle ? loose({folders: d.exploreFolders, decks: d.explore}) : d.explore) : []).filter((x) => matches(x.name, q));
  const row = (x: DeckBrief, sub = false) => { const m = d!.mine.find((y) => y.id === x.id); return <Link key={x.id} className={`side-deck ${x.id === id ? 'on' : ''} ${sub ? 'sub' : ''}`} aria-current={x.id === id ? 'page' : undefined} to={`/d/${x.id}`}><DeckIcon icon={x.icon} size={sub ? 36 : 44} /><span className="grow"><b>{x.name}</b>
    {m ? <span className="deck-bar"><Bar s={m} /><small>{m.due ? `${m.due} due` : `${m.learned} / ${m.total}`}</small></span> : <small>{cards(x.total)}</small>}</span></Link>; };
  const folder = (f: FolderBrief) => { const on = open.includes(f.id) && idle; return <div key={f.id} className="side-folder"><div className={`side-deck ${f.id === fid ? 'on' : ''}`}><Link to={`/f/${f.id}`} aria-current={f.id === fid ? 'page' : undefined}><FolderIcon size={44} /><span className="grow"><b>{f.name}</b>{f.update ? <small className="upd">Update available</small> : <small>{decksN(f.decks.length)}</small>}</span></Link>
    {idle && f.decks.length > 0 && <IconButton label={`Decks of ${f.name}`} icon={on ? ChevronDown : ChevronRight} size={18} onClick={() => setOpen(on ? open.filter((x) => x !== f.id) : [...open, f.id])} />}</div>
    {on && f.decks.map((x) => [...d!.mine, ...d!.explore].find((y) => y.id === x)).map((x) => x && row(x, true))}</div>; };
  const myF = (d?.folders ?? []).filter((f) => matches(f.name, q)), exF = (d?.exploreFolders ?? []).filter((f) => matches(f.name, q));
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label="Decks">
    <div className="head"><IconButton label="Back" icon={ChevronLeft} onClick={() => go('/')} /><h1>Decks</h1></div><Search value={q} onChange={setQ} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      {user ? <><div className="side-title"><h2>My decks</h2><span className="menu-wrap"><button type="button" className="link" aria-expanded={menu} onClick={() => setMenu(true)}><Icon data={Plus} size={18} />Create</button>
        {menu && <><button type="button" className="veil" aria-label="Close menu" onClick={() => setMenu(false)} /><nav className="menu" aria-label="Create"><Link to="/new"><Icon data={Layers} size={20} />Deck</Link><button type="button" onClick={() => { setMenu(false); setNaming(true); }}><Icon data={FolderPic} size={20} />Folder</button></nav></>}</span></div>{myF.map(folder)}{mine.map((x) => row(x))}</>
        : <div className="side-title off"><span><Icon data={Plus} size={18} />Create a deck</span><button className="link" onClick={() => signIn('/new')}>Sign in</button></div>}
      {expl.length + exF.length > 0 && <><div className="side-title"><h2>Explore</h2></div>{exF.map(folder)}{expl.map((x) => row(x))}</>}
      {!idle && !(mine.length + expl.length + myF.length + exF.length) && <p className="nothing">Nothing found</p>}</>}</div></nav>
    <InFrame.Provider value><List.Provider value={l}><Outlet /></List.Provider></InFrame.Provider></div>{naming && <NewFolder onClose={() => setNaming(false)} onDone={(x) => { setNaming(false); l.again(); go(`/f/${x}`); }} />}</div>;
}

export function Decks(p: {only?: 'mine' | 'explore'}) {
  const l = useContext(List);
  if (!useContext(InFrame)) return <DeckList {...p} />;
  const x = l?.data;
  const first = x && [...x.folders.map((f) => `/f/${f.id}`), ...loose({folders: x.folders, decks: x.mine}).map((d) => `/d/${d.id}`), ...x.exploreFolders.map((f) => `/f/${f.id}`), ...loose({folders: x.exploreFolders, decks: x.explore}).map((d) => `/d/${d.id}`)][0];
  return first ? <Navigate to={first} replace /> : <section className="pane" />;
}
function DeckList({only}: {only?: 'mine' | 'explore'}) {
  const {user} = useSession();
  const [p, setP] = useSearchParams();
  const q = p.get('q') ?? '';
  const l = useDecks();
  const d = l.data;
  const idle = !q.trim();
  const find = (x: DeckBrief) => matches(x.name, q);
  const go = useNavigate();
  const [naming, setNaming] = useState(false);
  type Item = {f: FolderBrief} | {d: DeckBrief};
  const items = (folders: FolderBrief[], decks: DeckBrief[]): Item[] => [...folders.filter((f) => matches(f.name, q)).map((f) => ({f})), ...(idle ? loose({folders, decks}) : decks).filter(find).map((d) => ({d}))];
  const mine = only === 'explore' || !d ? [] : items(d.folders, d.mine);
  const expl = only === 'mine' || !d ? [] : items(d.exploreFolders, d.explore);
  const show = (x: Item) => ('f' in x ? <FolderRow key={x.f.id} f={x.f} /> : 'due' in x.d ? <Mine key={x.d.id} d={x.d as DeckBrief & Stats} /> : <Other key={x.d.id} d={x.d} />);
  const cut = idle && !only;
  const M = cut ? mine.slice(0, 3) : mine, E = cut ? expl.slice(0, user ? 4 : 9) : expl;
  const create = user ? <div className="creates"><Link className="deck create" to="/new"><Icon data={Plus} size={20} />Create a deck</Link><button type="button" className="deck create" aria-label="New folder" onClick={() => setNaming(true)}><Icon data={FolderPic} size={22} /><Icon data={Plus} size={16} /></button></div>
    : <div className="deck create off"><span><Icon data={Plus} size={20} />Create a deck</span><button className="link" onClick={() => signIn('/new')}>Sign in</button></div>;
  if (only === 'mine' && !user) return <Navigate to="/decks" replace />;
  return <Page wide title={only === 'mine' ? 'My decks' : only === 'explore' ? 'Explore' : 'Decks'} back={only ? '/decks' : '/'} className="decks">
    <Search value={q} onChange={(v) => setP(v ? {q: v} : {}, {replace: true})} />
    {l.error && !d ? <Failed error={l.error} again={l.again} /> : !d ? <Waiting slow={l.slow} /> : <>
      {only !== 'explore' && (user ? (idle || mine.length > 0) && <>{!only && <Head t="My decks" to={idle && mine.length > 0 ? '/decks/mine' : undefined} />}<div className="grid3">{idle && create}{M.map(show)}</div></> : idle && create)}
      {expl.length > 0 && <>{!only && <Head t="Explore" to={idle ? '/decks/explore' : undefined} />}<div className="grid3">{E.map(show)}</div></>}
      {!mine.length && !expl.length && !idle && <div className="center"><h2>Nothing found</h2>{user ? <Second to="/new">Create a deck</Second> : <Second onClick={() => signIn('/new')}>Sign in</Second>}</div>}</>}
    {naming && <NewFolder onClose={() => setNaming(false)} onDone={(x) => go(`/f/${x}`)} />}
  </Page>;
}

const useDeck = () => { const {id} = useParams(); return useLoad(() => api<DeckFull>(`/api/decks/${id}`), id!); };

export function Deck() {
  const l = useDeck();
  const list = useContext(List);
  const d = l.data;
  const {user, online} = useSession();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'share' | 'menu' | 'move' | 'delete' | 'signin'>('');
  const [p, setP] = useSearchParams();
  const save = async (on: boolean) => { l.setData({...d!, saved: on}); try { await api(`/api/decks/${d!.id}/saved`, on ? 'PUT' : 'DELETE', {}); } finally { l.again(); list?.again(); } };
  // Back from the sign-in: the deck is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved && !d.inFolder) void save(true); } }, [user, d?.id]);
  if (!d) return <Page wide back="/decks" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const study = () => (user && (d.own || d.saved || d.inFolder) ? go(`/study?decks=${d.id}`) : user ? save(true).then(() => go(`/study?decks=${d.id}`)) : setPanel('signin'));
  const pics = d.cards.some((c) => c.images.length);
  return <Page wide className="deck-page" back={d.folder ? `/f/${d.folder.id}` : '/decks'} title={<span className="deck-title"><DeckIcon icon={d.icon} size={64} /><span><span className="t">{d.name}</span>{d.own && d.stats ? <StatsLine s={d.stats} /> : <small>{cards(d.total)}{!d.own && ` · by ${d.author}`}</small>}</span></span>}
    right={d.own ? <span className="acts"><button className="link" onClick={() => setPanel('share')}><Icon data={Share} size={18} />Share</button><span className="menu-wrap"><IconButton label="More" icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><button type="button" className="veil" aria-label="Close menu" onClick={() => setPanel('')} /><nav className="menu" aria-label="Deck menu"><Link to={`/d/${d.id}/edit`}>Edit</Link><button type="button" onClick={() => setPanel('move')}>Move to folder</button><button type="button" className="danger" onClick={() => setPanel('delete')}>Delete</button></nav></>}</span></span>
      : d.inFolder ? undefined : <span className="acts">{d.saved && <IconButton label="Move to folder" icon={FolderPic} onClick={() => setPanel('move')} />}<button className="link" disabled={!online} aria-label={d.saved ? 'Saved, remove from My decks' : 'Save'} onClick={() => (user ? void save(!d.saved) : setPanel('signin'))}><Icon data={d.saved ? BookmarkFill : Bookmark} size={18} />{d.saved ? 'Saved' : 'Save'}</button></span>}>
    <div className="deck-actions"><Main onClick={study}><Icon data={Book} size={20} />Study</Main><Second to={`/play?decks=${d.id}`} disabled={d.total < 2}><Icon data={CircleQuestion} size={18} />Quiz</Second>{!list && <Second to={`/d/${d.id}/cards/1`}><Icon data={CardsIcon} size={18} />Browse cards</Second>}</div>
    {pics ? <div className="cards">{d.cards.map((c, i) => <Link key={c.id} to={`/d/${d.id}/cards/${i + 1}`}><span>{c.images[0] ? <Pic src={c.images[0]} /> : <em>{c.description}</em>}</span><b>{c.name}</b></Link>)}</div>
      : <div className="words">{d.cards.map((c, i) => <Link key={c.id} to={`/d/${d.id}/cards/${i + 1}`}><b>{c.name}</b><span>{c.description}</span></Link>)}</div>}
    <ShareWindow open={panel === 'share'} path={`/d/${d.id}`} api={`/api/decks/${d.id}`} isPublic={d.public} onClose={() => setPanel('')} onChange={(v) => l.setData({...d, public: v})} again={l.again} />
    {panel === 'move' && <MoveDeck deck={d.id} now={d.folder?.own ? d.folder.id : null} onClose={() => setPanel('')} onDone={() => { setPanel(''); l.again(); list?.again(); }} />}
    <Panel open={panel === 'signin'} title="Sign in to save decks" onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/d/${d.id}?save=1`)}>Continue with Odan</Main></Panel>
    <Ask open={panel === 'delete'} title="Delete deck?" note={cards(d.total)} yes="Delete" no="Cancel" onNo={() => setPanel('')} onYes={async () => { await api(`/api/decks/${d.id}`, 'DELETE', {}); list?.again(); go('/decks', {replace: true}); }} />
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
  const to = (k: number) => { setOpen(false); go(`/d/${id}/cards/${k + 1}`, {replace: true, state: from.state}); };
  useEffect(() => setOpen(false), [id, i]);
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
  const turn = <div className="foot two"><Second disabled={i === 0} onClick={() => to(i - 1)}><Icon data={ChevronLeft} size={18} />Previous</Second><Second disabled={i === d.cards.length - 1} onClick={() => to(i + 1)}>Next<Icon data={ChevronRight} size={18} /></Second></div>;
  if (inFrame) return <section className="pane one-card"><div className="one-head"><Link className="link" to={`/d/${id}`}><Icon data={ChevronLeft} size={20} />{d.name}</Link><span className="count">{i + 1} / {d.cards.length}</span></div>
    <article className="hf" key={c.id}><CardLeft c={c} />{open ? <CardRight c={c} /> : <button type="button" className="half show" onClick={() => setOpen(true)}><span>Show answer</span></button>}</article>{turn}</section>;
  return <div className="page focus cards-one"><div className="col"><header className="head"><IconButton label="Close" icon={Xmark} onClick={() => go(`/d/${id}`)} /><span className="count">{i + 1} / {d.cards.length}</span><span className="ghost" /></header>
    <main><Flip key={c.id} on={open} onTurn={() => setOpen(!open)} front={cardFront(c)} back={cardBack(c)} /></main>{turn}</div></div>;
}
