import {createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Button, Checkbox, Icon, Modal, Switch, TextInput} from '@gravity-ui/uikit';
import {ArrowUpFromSquare as _Share, Book, Check, ChevronLeft, CircleInfo, Display, Droplet, Flag, Flask, Font, Globe, Heart, Layers, Magnifier, Molecule, Persons, Play, Star, Thunderbolt, Bulb, Tray, Xmark} from '@gravity-ui/icons';
import type {IconData} from '@gravity-ui/uikit';
import avatars from './avatars.json';
import {api, matches} from './api.ts';
import type {ApiError, Card, DeckBrief, Me, Stats} from './api.ts';

export const Share = _Share;
export interface Session {user: Me | null; demo: boolean; profileUrl: string; online: boolean; setUser: (u: Me | null) => void}
export const SessionCtx = createContext<Session>(null!);
export const useSession = () => useContext(SessionCtx);
export const signIn = (to = location.pathname + location.search) => { location.href = `/auth/login?to=${encodeURIComponent(to)}`; };

// ---- pictures and icons
const DECK: [IconData, string, string][] = [
  [Flask, '#fff0da', '#7a4300'], [Font, '#e0effd', '#0758a8'], [Globe, '#dcf3e7', '#146b41'], [Molecule, '#ffe9d6', '#a84300'],
  [Flag, '#e0effd', '#0758a8'], [Heart, '#ffe9d6', '#a84300'], [Tray, '#dcf3e7', '#146b41'], [Star, '#fff0da', '#7a4300'],
];
export function DeckIcon({icon, size = 52}: {icon: number; size?: number}) {
  const [d, bg, color] = DECK[icon % DECK.length];
  return <span className="deck-icon" style={{width: size, height: size, background: bg, color}}><Icon data={d} size={Math.round(size * 0.5)} /></span>;
}
export const TILES: Record<string, [IconData, string, string]> = {
  users: [Persons, '#dcf3e7', '#146b41'], play: [Play, '#ffe9d6', '#a84300'], book: [Book, '#fff0da', '#7a4300'], decks: [Layers, '#e0effd', '#0758a8'], host: [Display, '#e0effd', '#0758a8'],
};
export function Tile({kind, size = 64}: {kind: string; size?: number}) {
  const [d, bg, color] = TILES[kind];
  return <span className="deck-icon" style={{width: size, height: size, background: bg, color, borderRadius: 14}}><Icon data={d} size={Math.round(size * 0.52)} /></span>;
}
export const AVATARS = avatars as {label: string; src?: string; bg?: string; svg?: string}[];
export function Avatar({n, size = 44}: {n: number; size?: number}) {
  const a = AVATARS[n] ?? AVATARS[0];
  return <span className="avatar" style={{width: size, height: size, background: a.bg}}>{a.src ? <img src={a.src} alt="" /> : <span dangerouslySetInnerHTML={{__html: a.svg!}} />}</span>;
}
export const Pic = ({src, alt = ''}: {src: string; alt?: string}) => <img className="pic" src={src} alt={alt} draggable={false} />;
export const OPTION: [IconData, string][] = [[Droplet, 'blue'], [Thunderbolt, 'amber'], [Star, 'orange'], [Bulb, 'green']];

// ---- page frame
export function Page({title, back, right, wide, children, className = '', foot, bare}: {
  title?: ReactNode; back?: string | (() => void); right?: ReactNode; wide?: boolean; children: ReactNode; className?: string; foot?: ReactNode; bare?: boolean;
}) {
  const go = useNavigate();
  useEffect(() => { if (typeof title === 'string') document.title = `${title} · ChemQuiz`; else document.title = 'ChemQuiz'; }, [title]);
  return (
    <div className={`page ${wide ? 'wide' : ''} ${bare ? 'bare' : ''} ${className}`}>
      <TopBar />
      <div className="col">
        {(title !== undefined || back || right) && <header className="head">
          {back && <IconButton label="Back" icon={ChevronLeft} onClick={() => (typeof back === 'string' ? go(back) : back())} />}
          <h1>{title}</h1>{right}
        </header>}
        <main>{children}</main>
        {foot && <div className="foot">{foot}</div>}
      </div>
    </div>
  );
}
export function TopBar() {
  const {user, online} = useSession();
  return <div className="top"><Link to="/" className="logo"><span>Q</span>ChemQuiz</Link>
    {user ? <Link to="/profile" aria-label="Your profile"><Avatar n={user.avatar} /></Link> : <button className="link" disabled={!online} onClick={() => signIn()}>Sign in</button>}</div>;
}
export const IconButton = ({label, icon, onClick, className = '', size = 20}: {label: string; icon: IconData; onClick?: () => void; className?: string; size?: number}) =>
  <button type="button" className={`icon-btn ${className}`} aria-label={label} onClick={onClick}><Icon data={icon} size={size} /></button>;
export const Main = ({children, onClick, disabled, to}: {children: ReactNode; onClick?: () => void; disabled?: boolean; to?: string}) => {
  const go = useNavigate();
  return <Button className="main-btn" view="action" size="xl" width="max" disabled={disabled} onClick={onClick ?? (() => to && go(to))}>{children}</Button>;
};
export const Second = ({children, onClick, disabled, to, danger}: {children: ReactNode; onClick?: () => void; disabled?: boolean; to?: string; danger?: boolean}) => {
  const go = useNavigate();
  return <Button className="second-btn" view={danger ? 'outlined-danger' : 'outlined'} size="xl" width="max" disabled={disabled} onClick={onClick ?? (() => to && go(to))}>{children}</Button>;
};

// ---- windows: from the bottom on a phone, in the middle on a computer
export function Panel({open, title, onClose, children, foot, tall}: {open: boolean; title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; tall?: boolean}) {
  return <Modal open={open} onOpenChange={(o) => { if (!o) onClose(); }} className="panel-modal" contentClassName={`panel ${tall ? 'tall' : ''}`} aria-label={title}>
    <div className="panel-head"><h2>{title}</h2><IconButton label="Close" icon={Xmark} onClick={onClose} /></div>
    <div className="panel-body">{children}</div>{foot && <div className="panel-foot">{foot}</div>}
  </Modal>;
}
/** The safe button is yellow and on the right. A tap outside does nothing. */
export function Ask({open, title, note, yes, no, onYes, onNo}: {open: boolean; title: string; note?: string; yes: string; no: string; onYes: () => void; onNo: () => void}) {
  return <Modal open={open} onOpenChange={(o) => { if (!o) onNo(); }} disableOutsideClick contentClassName="ask" aria-label={title}>
    <h2>{title}</h2>{note && <p>{note}</p>}
    <div className="two"><Second danger onClick={onYes}>{yes}</Second><Main onClick={onNo}>{no}</Main></div>
  </Modal>;
}
export function CardInfo({card, onClose}: {card: Card | null; onClose: () => void}) {
  const last = useRef(card);
  if (card) last.current = card;
  const c = last.current;
  return <Panel open={!!card} title={c?.name ?? ''} onClose={onClose}>{c && <>{c.images[0] && <div className="info-pic"><Pic src={c.images[0]} alt={c.name} /></div>}<p className="info-text">{c.description}</p></>}</Panel>;
}
export const InfoButton = ({onClick, label = 'Description'}: {onClick: () => void; label?: string}) => <IconButton label={label} icon={CircleInfo} className="info" onClick={onClick} />;

// ---- small parts
export function Search({value, onChange, label = 'Search decks', end}: {value: string; onChange: (v: string) => void; label?: string; end?: ReactNode}) {
  return <TextInput className="search" size="xl" value={value} onUpdate={onChange} placeholder="Search" controlProps={{'aria-label': label}} hasClear
    startContent={<span className="search-icon"><Icon data={Magnifier} size={18} /></span>} endContent={end} />;
}
export function Segments<T extends string | number>({label, value, options, onChange, note, custom}: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void; note?: string; custom?: {min: number; max: number};
}) {
  const known = options.some(([v]) => v === value);
  const [open, setOpen] = useState(!known);
  const [text, setText] = useState(String(value));
  const id = useId();
  useEffect(() => { if (!known) setOpen(true); }, [known]);
  const fix = () => {
    const n = Number(text.replace(/\D/g, ''));
    const v = Math.min(custom!.max, Math.max(custom!.min, n || custom!.min));
    setText(String(v)); onChange(v as T);
  };
  return <div className="seg-wrap"><div className="seg" role="radiogroup" aria-label={label}>
    {options.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={!open && v === value} onClick={() => { setOpen(false); onChange(v); }}>{t}</button>)}
    {custom && (open ? <input id={id} autoFocus={known} inputMode="numeric" maxLength={4} aria-label={`${label}, custom`} value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
      onBlur={fix} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setText(String(value)); setOpen(true); }}>Custom</button>)}
  </div>{note && <p className="note">{note}</p>}</div>;
}
export const Toggle = ({label, checked, onChange}: {label: string; checked: boolean; onChange: (v: boolean) => void}) =>
  <Switch size="l" checked={checked} onUpdate={onChange} controlProps={{'aria-label': label}} />;
export const Bar = ({s}: {s: {total: number; learned: number; learning: number}}) => {
  const w = (n: number) => `${s.total ? (n / s.total) * 100 : 0}%`;
  return <span className="bar" role="img" aria-label={`${s.learned} learned, ${s.learning} learning, ${s.total - s.learned - s.learning} new`}><i style={{width: w(s.learned)}} /><b style={{width: w(s.learning)}} /></span>;
};
export const Due = ({n}: {n: number}) => (n ? <span className="due">{n} due</span> : null);
export const StatsLine = ({s}: {s: Stats}) => <span className="stats"><Bar s={s} /><span>{s.learned} / {s.total}</span><Due n={s.due} /></span>;
export const cards = (n: number) => `${n} ${n === 1 ? 'card' : 'cards'}`;
export const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
// Gravity's "cup" is a coffee cup, so the trophy is drawn here in the same line style.
const Trophy = ({size}: {size: number}) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3.5 3.5 0 0 0 3.3 3.5M17 6h3v1a3.5 3.5 0 0 1-3.3 3.5" /><path d="M12 14v3.5M8.5 20h7M9.5 20c0-1.6 1-2.5 2.5-2.5s2.5.9 2.5 2.5" /></svg>;
export const Points = ({n, size = 20, plus}: {n: number; size?: number; plus?: boolean}) => <span className="points"><Trophy size={size} />{plus && '+'}{fmt(n)}</span>;
export const Steps = ({i, n}: {i: number; n: number}) => <div className="steps" role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={n} aria-valuenow={i}><i style={{width: `${(i / n) * 100}%`}} /></div>;
/** The cross with the time ring. Without a timer there is only the cross. */
export function TimerCross({label, left, total, run, onClick, size = 44}: {label: string; left: number | null; total: number; run: boolean; onClick: () => void; size?: number}) {
  const k = left === null ? 0 : Math.max(0, left / total);
  return <button type="button" className="cross" style={{width: size, height: size}} aria-label={label} onClick={onClick}>
    {left !== null && left > 0 && <svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19" stroke="rgba(0,0,0,.1)" />
      <circle key={`${run}-${total}-${Math.round(left)}`} className={run ? 'run' : ''} cx="22" cy="22" r="19" stroke="#ffbe5c" pathLength={100} strokeDasharray="100" style={{strokeDashoffset: -100 * (1 - k), '--from': -100 * (1 - k), animationDuration: `${left}ms`} as CSSProperties} /></svg>}
    <Icon data={Xmark} size={Math.round(size * 0.42)} /></button>;
}
/** 3, 2, 1 before a question. Server time, so the board and the phones show the same number. */
export function Countdown({left, total, run, i}: {left: number; total: number; run: boolean; i: number}) {
  const k = Math.max(0, left / total);
  return <div className="countdown" role="timer" aria-label={`Question ${i} starts in ${Math.ceil(left / 1000)} seconds`}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46.5" stroke="rgba(0,0,0,.08)" />
      <circle key={`${run}-${Math.round(left)}`} className={run ? 'run' : ''} cx="50" cy="50" r="46.5" stroke="#ffbe5c" pathLength={100} strokeDasharray="100" style={{strokeDashoffset: -100 * (1 - k), '--from': -100 * (1 - k), animationDuration: `${left}ms`} as CSSProperties} /></svg>
    <b>{Math.min(3, Math.max(1, Math.ceil(left / 1000)))}</b></div>;
}
/** The board is laid out for 1280 × 720 and grows or shrinks with the window; the spare side becomes part of the picture. */
export function Stage({className = '', children}: {className?: string; children?: ReactNode}) {
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState(() => ({w: innerWidth, h: innerHeight}));
  useLayoutEffect(() => {
    const el = box.current!;
    const f = () => { if (el.clientWidth && el.clientHeight) setV((x) => (x.w === el.clientWidth && x.h === el.clientHeight ? x : {w: el.clientWidth, h: el.clientHeight})); };
    f();
    const o = new ResizeObserver(f);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const z = Math.min(v.w / 1280, v.h / 720);
  // Windows with a question stand outside the board, so they get the same scale.
  useEffect(() => { const s = document.documentElement.style; s.setProperty('--board', String(Math.max(z, .75))); return () => { s.removeProperty('--board'); }; }, [z]);
  return <div className="board-box" ref={box}><div className={`board ${className}`} style={{zoom: z, width: v.w / z, height: v.h / z}}>{children}</div></div>;
}
export const Mark = ({ok}: {ok: boolean}) => <Icon data={ok ? Check : Xmark} size={20} />;

export function Pick({label, decks, value, onChange, note, all = true}: {label: string; decks: DeckBrief[]; value: string[]; onChange: (v: string[]) => void; note: (d: DeckBrief) => string; all?: boolean}) {
  const [q, setQ] = useState('');
  const list = decks.filter((d) => matches(d.name, q));
  const on = new Set(value), full = decks.length > 0 && decks.every((d) => on.has(d.id));
  return <div className="pick"><Search value={q} onChange={setQ} label={label} />
    {all && !q.trim() && <label className="pick-row all"><span>All decks</span><Checkbox size="l" checked={full} onUpdate={() => onChange(full ? [] : decks.map((d) => d.id))} /></label>}
    <div className="rows">{list.map((d) => <label className="pick-row" key={d.id}><DeckIcon icon={d.icon} /><span className="grow"><b>{d.name}</b><small>{note(d)}</small></span>
      <Checkbox size="l" checked={on.has(d.id)} onUpdate={(v) => onChange(v ? [...value, d.id] : value.filter((x) => x !== d.id))} /></label>)}</div>
    {!list.length && <p className="nothing">Nothing found</p>}</div>;
}

// ---- loading
/** Loads data; the grey blocks appear only after 0.3 s, otherwise the screen blinks. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [s, set] = useState<{data?: T; error?: ApiError; slow?: boolean}>({});
  const run = useRef(0);
  const fn = useRef(load);
  fn.current = load;
  const again = useCallback(() => {
    const n = ++run.current;
    const t = setTimeout(() => { if (run.current === n) set((x) => (x.data ? x : {slow: true})); }, 300);
    fn.current().then((data) => { if (run.current === n) set({data}); }, (error) => { if (run.current === n) set((x) => ({data: x.data, error})); }).finally(() => clearTimeout(t));
  }, []);
  useEffect(() => { set({}); again(); return () => { run.current++; }; }, [key, again]);
  return {...s, again, setData: (data: T) => set({data})};
}
export const Waiting = ({slow}: {slow?: boolean}) => (slow ? <div className="skeleton" aria-label="Loading">{[70, 50, 62, 45, 66].map((w, i) => <div key={i}><i /><span><b style={{width: `${w}%`}} /><b /></span></div>)}</div> : null);
export function Failed({error, again, title}: {error?: ApiError; again: () => void; title?: string}) {
  return <div className="center" role="alert"><span className="round red">!</span><h2>{title ?? (error?.status === 404 ? error.message : error?.status === 0 ? 'No connection' : 'Something went wrong')}</h2>{error?.status !== 404 && <Main onClick={again}>Try again</Main>}</div>;
}
export const useDecks = () => useLoad(() => api<{mine: (DeckBrief & Stats & {own: boolean})[]; explore: DeckBrief[]}>('/api/decks'), 'decks');
