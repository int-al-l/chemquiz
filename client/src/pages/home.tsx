import {useState} from 'react';
import {Link, Navigate, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ArrowUpRight, Check, ChevronRight, Gear, Pencil} from '../icons.ts';
import {api} from '../api.ts';
import type {Me, Study} from '../api.ts';
import {XP_FIRST, XP_LEARNED, levelOf} from '../../../shared/level.ts';
import {place} from '../live.ts';
import {JoinBox} from './multi.tsx';
import {AvatarPanel} from './avatars.tsx';
import {Ask, Avatar, Bar, Failed, IconButton, InfoButton, Main, Page, Panel, Second, Segments, Tile, Toggle, Waiting, cards, signIn, useLoad, useHush, useSession, useWide} from '../ui.tsx';

export function Home() {
  const {user} = useSession();
  const wide = useWide();
  const due = useLoad(() => (wide && user ? api<Study>('/api/study').then((r) => r.groups.reduce((n, g) => n + g.cards.length, 0)) : Promise.resolve(0)), `${wide}${user?.id}`);
  const T = [['Multiplayer', 'users', '/multiplayer'], ['Play', 'play', '/play'], ['Study', 'book', '/study'], ['Decks', 'decks', '/decks']];
  if (wide) return <Page wide className="home"><div className="home-wide"><JoinBox /><div className="home-links">{T.slice(1).map(([n, k, to]) => <Link key={n} to={to} className="card-box"><Tile kind={k} size={80} /><b>{n}</b>{k === 'book' && !!due.data && <span className="due">{due.data} due</span>}</Link>)}</div></div></Page>;
  return <Page className="home"><div className="tiles">{T.map(([n, k, to]) => <Link key={n} to={to} className="tile"><Tile kind={k} size={56} /><b>{n}</b></Link>)}</div></Page>;
}

function NewCards({value, onChange}: {value: number; onChange: (n: number) => void}) {
  const std = [5, 10, 20];
  const [custom, setCustom] = useState(!std.includes(value));
  const [text, setText] = useState(String(value));
  return <div className="choices" role="radiogroup" aria-label="New cards per day">
    {std.map((n) => <button type="button" role="radio" key={n} aria-checked={!custom && value === n} onClick={() => { setCustom(false); onChange(n); }}><b>{n}</b><span>about {n} min a day</span></button>)}
    {custom ? <div className="choice-input"><input autoFocus inputMode="numeric" maxLength={3} aria-label="New cards per day, custom" value={text}
      onChange={(e) => { const t = e.target.value.replace(/\D/g, ''); setText(t); if (+t) onChange(Math.min(999, +t)); }} onBlur={() => setText(String(value))} /><span>about {value} min a day</span></div>
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setCustom(true); setText(String(value)); }}><b>Custom</b></button>}
  </div>;
}
const local = (p: string | null) => (p && /^\/(?![/\\])/.test(p) ? p : '/');

export function Welcome() {
  const {user, setUser} = useSession();
  useHush(true);
  const go = useNavigate();
  const to = local(useSearchParams()[0].get('to'));
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  if (!user) return <Navigate to="/" replace />;
  if (user.newPerDay !== null && !busy) return <Navigate to={to} replace />;
  const save = async () => { setBusy(true); try { const r = await api<{user: Me}>('/api/me', 'PATCH', {newPerDay: n}); go(to, {replace: true}); setUser(r.user); } catch { setBusy(false); } };
  return <Page wide className="calm first" foot={<Main disabled={busy} onClick={save}>Continue</Main>}><div className="middle"><h1 className="big-title">New cards per day</h1><p className="note c">You can change this in Profile<span className="phone-only"> → Settings</span></p><NewCards value={n} onChange={setN} /></div></Page>;
}
export function SignInError() {
  const to = local(useSearchParams()[0].get('to'));
  return <Page wide className="calm" back={to} title="" foot={<Main onClick={() => signIn(to)}>Try again</Main>}><div className="center" role="alert"><span className="round red">!</span><h2>Couldn't sign in</h2></div></Page>;
}

interface Games {games: number; wins: number; last: {title: string; place: number | null; players: number; at: number}[]}
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const when = (at: number) => { const d = new Date(at), now = new Date(); return d.toDateString() === now.toDateString() ? 'Today' : d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : {year: 'numeric'})}); };
const History = ({g}: {g: Games}) => <div className="stat games"><h2 className="sub row"><span>Multiplayer</span><small>{many(g.games, 'game')}{g.games > 0 && `, ${many(g.wins, 'win')}`}</small></h2>
  {g.last.length > 0 && <ul>{g.last.map((x) => <li key={x.at}><i className={x.place === 1 ? 'first' : ''}>{x.place ? place(x.place) : '–'}</i><span><b>{x.title || 'Game'}</b><small>{many(x.players, 'player')}</small></span><time dateTime={new Date(x.at).toISOString()}>{when(x.at)}</time></li>)}</ul>}</div>;

// ---- short explanations behind the (i) buttons
const StudyInfo = ({open, onClose}: {open: boolean; onClose: () => void}) => <Panel open={open} title="How Study works" kind="about" onClose={onClose}>
  <p>You see a card again just before you would forget it. The better you know it, the longer the break.</p>
  <dl>{([['Again', 'red', 'Forgot it. The card comes back today'], ['Hard', 'orange', 'Remembered with effort. A short break'], ['Good', 'green', 'Remembered. A normal break'], ['Easy', 'blue', 'Very easy. A long break']] as const).map(([n, c, t]) => <div key={n}><dt className={c}>{n}</dt><dd>{t}</dd></div>)}</dl>
  <h3>Cards left today</h3>
  <dl className="nums">{([[1, 'red', 'forgotten today'], [3, 'orange', 'new, not remembered yet'], [20, 'green', 'to review'], [12, 'blue', 'new']] as const).map(([n, c, t]) => <div key={t}><dt className={c}>{n}</dt><dd>{t}</dd></div>)}</dl>
  <p>A card is learned when its break is 21 days or longer.</p></Panel>;
const LevelInfo = ({open, onClose}: {open: boolean; onClose: () => void}) => <Panel open={open} title="Levels" kind="about" onClose={onClose}>
  <dl><div><dt className="blue">+{XP_FIRST} XP</dt><dd>First answer to a card in Study</dd></div><div><dt className="blue">+{XP_LEARNED} XP</dt><dd>The card is learned</dd></div></dl>
  <p>Level 2 needs 20 XP, and every next level needs 20 XP more than the one before. XP is never taken away.</p><p>Study anyway is only practice, it brings no XP.</p></Panel>;

export function Profile() {
  const {user, setUser} = useSession();
  const go = useNavigate();
  const d = useLoad(() => api<{week: boolean[]; total: number; learned: number; learning: number; multiplayer: Games}>('/api/profile'), 'profile');
  const [pick, setPick] = useState(false);
  const [info, setInfo] = useState<'' | 'study' | 'levels'>('');
  const [out, setOut] = useState(false);
  const {profileUrl} = useSession();
  const wide = useWide();
  if (!user) return <Navigate to="/" replace />;
  const p = d.data;
  const lv = levelOf(user.xp);
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page wide className="profile" title="Profile" back="/" right={wide ? undefined : <IconButton label="Settings" icon={Gear} onClick={() => go('/settings')} />}>
    <div className="who-box"><button type="button" className="who" aria-label="Change avatar" onClick={() => setPick(true)}><span><Avatar n={user.avatar} size={72} /><i><Icon data={Pencil} size={14} /></i></span>{wide && <b>{user.name}</b>}</button>
      <div className="lv">{!wide && <b>{user.name}</b>}<span><strong>Level {lv.level}<InfoButton label="About levels" onClick={() => setInfo('levels')} /></strong><em>{lv.have} / {lv.need} XP</em></span><i><i style={{width: `${(100 * lv.have) / lv.need}%`}} /></i></div>
      {wide && <>{user.email && <span className="note">{user.email}</span>}<a className="link" href={profileUrl} target="_blank" rel="noreferrer">Edit in Odan<Icon data={ArrowUpRight} size={20} /></a><Second danger onClick={() => setOut(true)}>Log out</Second></>}</div>
    <div className="stats-box">
    {d.error && !p ? <Failed error={d.error} again={d.again} /> : !p ? <Waiting slow={d.slow} /> : <>
      <div className="stat"><h2 className="sub">This week</h2>
      <div className="week">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => <span key={n}><i className={p.week[i] ? 'on' : ''} role="img" aria-label={p.week[i] ? 'Studied' : 'Not studied'}>{p.week[i] && <Icon data={Check} size={16} />}</i>{n}</span>)}</div></div>
      <div className="stat"><h2 className="sub row"><span className="with-info">Progress<InfoButton label="How Study works" onClick={() => setInfo('study')} /></span><small>{p.total ? `${p.learned} / ` : ''}{cards(p.total)}</small></h2>
      <div className="big-bar"><Bar s={p} /></div>
      {p.total > 0 && <div className="legend"><span className="g">{p.learned} learned</span><span className="y">{p.learning} learning</span><span>{p.total - p.learned - p.learning} new</span></div>}</div><History g={p.multiplayer} /></>}
      {wide && <div className="stat sets"><div><b>New cards per day</b><Segments label="New cards per day" value={user.newPerDay ?? 10} options={[[5, '5'], [10, '10'], [20, '20']]} custom={{min: 1, max: 999}} onChange={(newPerDay) => void patch({newPerDay})} /></div><div><b>Sound</b><Toggle label="Sound" checked={user.sound} onChange={(sound) => void patch({sound})} /></div></div>}</div>
    <StudyInfo open={info === 'study'} onClose={() => setInfo('')} /><LevelInfo open={info === 'levels'} onClose={() => setInfo('')} />
    <AvatarPanel open={pick} onClose={() => setPick(false)} /><LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
const LogOut = ({open, onClose}: {open: boolean; onClose: () => void}) => <Ask open={open} title="Log out?" yes="Log out" no="Stay" onNo={onClose} onYes={async () => { await api('/auth/logout', 'POST', {}); location.href = '/'; }} />;
export function Settings() {
  const {user, setUser, profileUrl} = useSession();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(user?.newPerDay ?? 10);
  const [out, setOut] = useState(false);
  if (useWide()) return <Navigate to="/profile" replace />;
  if (!user) return <Navigate to="/" replace />;
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page className="settings" title="Settings" back="/profile" foot={<Second danger onClick={() => setOut(true)}>Log out</Second>}>
    <div className="box"><button type="button" className="line" onClick={() => { setN(user.newPerDay ?? 10); setOpen(true); }}><span>New cards per day</span><em>{user.newPerDay}<Icon data={ChevronRight} size={16} /></em></button>
      <div className="line"><span>Sound</span><Toggle label="Sound" checked={user.sound} onChange={(sound) => void patch({sound})} /></div></div>
    <div className="box"><div className="line"><span>Name</span><em>{user.name}</em></div>{user.email && <div className="line"><span>Email</span><em>{user.email}</em></div>}
      <a className="line" href={profileUrl} target="_blank" rel="noreferrer">Edit in Odan<Icon data={ArrowUpRight} size={20} /></a></div>
    <Panel open={open} title="New cards per day" onClose={() => setOpen(false)} foot={<Main onClick={async () => { if (n !== user.newPerDay) await patch({newPerDay: n}); setOpen(false); }}>Done</Main>}>{open && <NewCards value={n} onChange={setN} />}</Panel>
    <LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
export const NotFound = () => <Page back="/" title=""><div className="center"><h2>Page not found</h2><Main to="/">Main page</Main></div></Page>;
