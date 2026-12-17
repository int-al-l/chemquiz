import {useState} from 'react';
import {Link, Navigate, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ArrowUpRight, Check, ChevronRight, Gear, Pencil} from '../icons.ts';
import {api} from '../api.ts';
import type {Me, Study} from '../api.ts';
import {JoinBox} from './multi.tsx';
import {AVATARS, Ask, Avatar, Bar, Failed, IconButton, Main, Page, Panel, Second, Segments, Tile, Toggle, Waiting, cards, signIn, useLoad, useSession, useWide} from '../ui.tsx';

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

export function Profile() {
  const {user, setUser} = useSession();
  const go = useNavigate();
  const d = useLoad(() => api<{week: boolean[]; total: number; learned: number; learning: number}>('/api/profile'), 'profile');
  const [pick, setPick] = useState<number | null>(null);
  const [out, setOut] = useState(false);
  const {profileUrl} = useSession();
  const wide = useWide();
  if (!user) return <Navigate to="/" replace />;
  const p = d.data;
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page wide className="profile" title="Profile" back="/" right={wide ? undefined : <IconButton label="Settings" icon={Gear} onClick={() => go('/settings')} />}>
    <div className="who-box"><button type="button" className="who" aria-label="Change avatar" onClick={() => setPick(user.avatar)}><span><Avatar n={user.avatar} size={72} /><i><Icon data={Pencil} size={14} /></i></span><b>{user.name}</b></button>
      {wide && <>{user.email && <span className="note">{user.email}</span>}<a className="link" href={profileUrl} target="_blank" rel="noreferrer">Edit in Odan<Icon data={ArrowUpRight} size={20} /></a><Second danger onClick={() => setOut(true)}>Log out</Second></>}</div>
    <div className="stats-box">
    {d.error && !p ? <Failed error={d.error} again={d.again} /> : !p ? <Waiting slow={d.slow} /> : <>
      <div className="stat"><h2 className="sub">This week</h2>
      <div className="week">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((n, i) => <span key={n}><i className={p.week[i] ? 'on' : ''} role="img" aria-label={p.week[i] ? 'Studied' : 'Not studied'}>{p.week[i] && <Icon data={Check} size={16} />}</i>{n}</span>)}</div></div>
      <div className="stat"><h2 className="sub row"><span>Progress</span><small>{p.total ? `${p.learned} / ` : ''}{cards(p.total)}</small></h2>
      <div className="big-bar"><Bar s={p} /></div>
      {p.total > 0 && <div className="legend"><span className="g">{p.learned} learned</span><span className="y">{p.learning} learning</span><span>{p.total - p.learned - p.learning} new</span></div>}</div></>}
      {wide && <div className="stat sets"><div><b>New cards per day</b><Segments label="New cards per day" value={user.newPerDay ?? 10} options={[[5, '5'], [10, '10'], [20, '20']]} custom={{min: 1, max: 999}} onChange={(newPerDay) => void patch({newPerDay})} /></div><div><b>Sound</b><Toggle label="Sound" checked={user.sound} onChange={(sound) => void patch({sound})} /></div></div>}</div>
    <Panel open={pick !== null} title="Avatar" onClose={() => setPick(null)} foot={<Main onClick={async () => { const r = await api<{user: Me}>('/api/me', 'PATCH', {avatar: pick}); setUser(r.user); setPick(null); }}>Done</Main>}>
      <div className="avatars">{AVATARS.map((a, i) => <button type="button" key={a.label} aria-label={a.label} aria-pressed={pick === i} onClick={() => setPick(i)}><Avatar n={i} size={64} /></button>)}</div></Panel><LogOut open={out} onClose={() => setOut(false)} />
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
