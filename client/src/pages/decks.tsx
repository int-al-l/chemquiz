import {useEffect, useState} from 'react';
import {Link, Navigate, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Book, Bookmark, BookmarkFill, ChevronLeft, ChevronRight, CircleQuestion, Copy, Ellipsis, Layers, Plus, Xmark} from '@gravity-ui/icons';
import {api, matches} from '../api.ts';
import type {DeckBrief, DeckFull, Stats} from '../api.ts';
import {Ask, Bar, DeckIcon, Due, Failed, IconButton, Main, Page, Panel, Pic, Search, Second, Share, StatsLine, Toggle, TopBar, Waiting, cards, signIn, useDecks, useLoad, useSession} from '../ui.tsx';

const Mine = ({d}: {d: DeckBrief & Stats}) => <Link className="deck" to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{d.name}</b><Due n={d.due} /></span><span className="deck-bar"><Bar s={d} /><small>{d.learned} / {d.total}</small></span></span></Link>;
const Other = ({d}: {d: DeckBrief}) => <Link className="deck" to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><b>{d.name}</b><small>{cards(d.total)}</small></span></Link>;
const Head = ({t, to}: {t: string; to?: string}) => <h2 className="section">{to ? <Link to={to}>{t}<Icon data={ChevronRight} size={18} /></Link> : t}</h2>;

export function Decks({only}: {only?: 'mine' | 'explore'}) {
  const {user} = useSession();
  const [p, setP] = useSearchParams();
  const q = p.get('q') ?? '';
  const l = useDecks();
  const wideScreen = matchMedia('(min-width: 640px)').matches;
  const d = l.data;
  const idle = !q.trim();
  const find = (x: DeckBrief) => matches(x.name, q);
  const mine = only === 'explore' || !d ? [] : d.mine.filter(find);
  const expl = only === 'mine' || !d ? [] : d.explore.filter(find);
  const cut = idle && !only;
  const M = cut ? mine.slice(0, wideScreen ? 5 : 3) : mine, E = cut ? expl.slice(0, user ? (wideScreen ? 6 : 4) : 9) : expl;
  const create = user ? <Link className="deck create" to="/new"><Icon data={Plus} size={20} />Create a deck</Link>
    : <div className="deck create off"><span><Icon data={Plus} size={20} />Create a deck</span><button className="link" onClick={() => signIn('/new')}>Sign in</button></div>;
  if (only === 'mine' && !user) return <Navigate to="/decks" replace />;
  return <Page wide title={only === 'mine' ? 'My decks' : only === 'explore' ? 'Explore' : 'Decks'} back={only ? '/decks' : '/'} className="decks">
    <Search value={q} onChange={(v) => setP(v ? {q: v} : {}, {replace: true})} />
    {l.error && !d ? <Failed error={l.error} again={l.again} /> : !d ? <Waiting slow={l.slow} /> : <>
      {only !== 'explore' && (user ? (idle || mine.length > 0) && <>{!only && <Head t="My decks" to={idle ? '/decks/mine' : undefined} />}<div className="grid3">{idle && create}{M.map((x) => <Mine key={x.id} d={x} />)}</div></> : idle && create)}
      {expl.length > 0 && <>{!only && <Head t="Explore" to={idle ? '/decks/explore' : undefined} />}<div className="grid3">{E.map((x) => <Other key={x.id} d={x} />)}</div></>}
      {!mine.length && !expl.length && !idle && <div className="center"><h2>Nothing found</h2>{user ? <Second to="/new">Create a deck</Second> : <Second onClick={() => signIn('/new')}>Sign in</Second>}</div>}</>}
  </Page>;
}

const useDeck = () => { const {id} = useParams(); return useLoad(() => api<DeckFull>(`/api/decks/${id}`), id!); };

export function Deck() {
  const l = useDeck();
  const d = l.data;
  const {user, online} = useSession();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'share' | 'menu' | 'delete' | 'signin'>('');
  const [copied, setCopied] = useState(false);
  const [p, setP] = useSearchParams();
  const save = async (on: boolean) => { l.setData({...d!, saved: on}); try { await api(`/api/decks/${d!.id}/saved`, on ? 'PUT' : 'DELETE', {}); } finally { l.again(); } };
  // Back from the sign-in: the deck is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved) void save(true); } }, [user, d?.id]);
  if (!d) return <Page wide back="/decks" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const study = () => (user && (d.own || d.saved) ? go(`/study?decks=${d.id}`) : user ? save(true).then(() => go(`/study?decks=${d.id}`)) : setPanel('signin'));
  const pics = d.cards.some((c) => c.images.length);
  const link = `${location.origin}/d/${d.id}`;
  return <Page wide className="deck-page" back="/decks" title={<span className="deck-title"><DeckIcon icon={d.icon} size={64} /><span><span className="t">{d.name}</span>{d.stats ? <StatsLine s={d.stats} /> : <small>{cards(d.total)}{!d.own && ` · by ${d.author}`}</small>}</span></span>}
    right={d.own ? <span className="acts"><button className="link" onClick={() => setPanel('share')}><Icon data={Share} size={18} />Share</button><span className="menu-wrap"><IconButton label="More" icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><button type="button" className="veil" aria-label="Close menu" onClick={() => setPanel('')} /><nav className="menu" aria-label="Deck menu"><Link to={`/d/${d.id}/edit`}>Edit</Link><button type="button" className="danger" onClick={() => setPanel('delete')}>Delete</button></nav></>}</span></span>
      : <button className="link" disabled={!online} aria-label={d.saved ? 'Saved, remove from My decks' : 'Save'} onClick={() => (user ? void save(!d.saved) : setPanel('signin'))}><Icon data={d.saved ? BookmarkFill : Bookmark} size={18} />{d.saved ? 'Saved' : 'Save'}</button>}>
    <div className="deck-actions"><Main onClick={study}><Icon data={Book} size={20} />Study</Main><Second to={`/play?decks=${d.id}`} disabled={d.total < 2}><Icon data={CircleQuestion} size={18} />Quiz</Second><Second to={`/d/${d.id}/cards/1`}><Icon data={Layers} size={18} />Browse cards</Second></div>
    {pics ? <div className="cards">{d.cards.map((c, i) => <Link key={c.id} to={`/d/${d.id}/cards/${i + 1}`}><span>{c.images[0] ? <Pic src={c.images[0]} /> : <em>{c.description}</em>}</span><b>{c.name}</b></Link>)}</div>
      : <div className="words">{d.cards.map((c, i) => <Link key={c.id} to={`/d/${d.id}/cards/${i + 1}`}><b>{c.name}</b><span>{c.description}</span></Link>)}</div>}
    <Panel open={panel === 'share'} title="Share" onClose={() => setPanel('')}>
      <input className="field" readOnly aria-label="Link" value={link} onFocus={(e) => e.target.select()} />
      <Main onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the link can be copied by hand */ } }}><Icon data={Copy} size={18} />{copied ? 'Copied' : 'Copy link'}</Main>
      <div className="line top-line"><span><b>Show in Explore</b><small>{d.public ? 'Anyone can find it' : 'Only people with the link'}</small></span><Toggle label="Show in Explore" checked={d.public} onChange={async (v) => { l.setData({...d, public: v}); try { await api(`/api/decks/${d.id}/public`, 'PUT', {public: v}); } catch { l.again(); } }} /></div>
    </Panel>
    <Panel open={panel === 'signin'} title="Sign in to save" onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/d/${d.id}?save=1`)}>Continue with Odan</Main></Panel>
    <Ask open={panel === 'delete'} title="Delete deck?" note={cards(d.total)} yes="Delete" no="Cancel" onNo={() => setPanel('')} onYes={async () => { await api(`/api/decks/${d.id}`, 'DELETE', {}); go('/decks', {replace: true}); }} />
  </Page>;
}

export function Browse() {
  const l = useDeck();
  const {id, n} = useParams();
  const go = useNavigate();
  const from = useLocation();
  const d = l.data;
  const i = Number(n) - 1;
  const to = (k: number) => go(`/d/${id}/cards/${k + 1}`, {replace: true, state: from.state});
  const [shot, setShot] = useState(0);
  useEffect(() => setShot(0), [i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (!d) return; if (e.key === 'ArrowRight' && i < d.cards.length - 1) to(i + 1); if (e.key === 'ArrowLeft' && i > 0) to(i - 1); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!d) return <Page back={`/d/${id}`} title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const c = d.cards[i];
  if (!c) return <Navigate to={`/d/${id}`} replace />;
  return <div className="page focus"><TopBar /><div className="col"><header className="head"><IconButton label="Close" icon={Xmark} onClick={() => go(`/d/${id}`)} /><span className="count">{i + 1} / {d.cards.length}</span><span className="ghost" /></header>
    <main><article className="flash browse">{c.images.length > 0 && <button type="button" className="flash-pic" disabled={c.images.length < 2} aria-label="Next photo" onClick={() => setShot((shot + 1) % c.images.length)}><Pic src={c.images[shot] ?? c.images[0]} alt={c.name} /></button>}<div className={c.images.length ? 'flash-text' : 'flash-text solo'}><h1>{c.name}</h1>{c.description && <p>{c.description}</p>}</div></article></main>
    <div className="foot two"><Second disabled={i === 0} onClick={() => to(i - 1)}><Icon data={ChevronLeft} size={18} />Previous</Second><Second disabled={i === d.cards.length - 1} onClick={() => to(i + 1)}>Next<Icon data={ChevronRight} size={18} /></Second></div></div></div>;
}
