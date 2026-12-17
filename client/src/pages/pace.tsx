// New cards per day: the explanation of Study, the choice of a number for a deck or a folder, and the decks of a folder one by one.
import {useState} from 'react';
import type {ReactNode} from 'react';
import {Navigate, useLocation, useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ChevronLeft, ChevronRight} from '../icons.ts';
import {api, store} from '../api.ts';
import type {Card, FolderFull, FolderPace, Pace} from '../api.ts';
import {DeckIcon, Failed, IconButton, InfoButton, Main, Panel, Pic, Second, Steps, TopBar, Waiting, cards, useHush, useLoad, useSession, useWide} from '../ui.tsx';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
const aDay = (n: number) => `${n} new ${n === 1 ? 'card' : 'cards'} a day`;

// ---- How Study works, with the buttons to try
const KEYS = [['Again', 'r1', 'Forgot it. The card comes back today'], ['Hard', 'r2', 'Remembered with effort. A short break'], ['Good', 'r3', 'Remembered. A normal break'], ['Easy', 'r4', 'Remembered at once. A long break']] as const;
const TOP = 180, at = (d: number) => (Math.log(1 + d) / Math.log(1 + TOP)) * 100;
const TICKS: [number, string][] = [[0, 'Today'], [7, '1 week'], [30, '1 month'], [TOP, '6 months']];
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const back = (d: number) => (d < 1 ? 'today' : `in ${d < 14 ? many(d, 'day') : d < 30 ? many(Math.round(d / 7), 'week') : many(Math.round(d / 30), 'month')}`);
function How({sample}: {sample: Card | null}) {
  const [v, setV] = useState<number | null>(null);
  const n = v ?? 0;
  const press = (k: number) => setV(k === 0 ? 0 : Math.min(TOP, k === 1 ? (n ? Math.ceil(n * 1.2) : 2) : k === 2 ? (n ? Math.round(n * 2.5) : 3) : n ? Math.round(n * 3.5) : 8));
  return <><p>Study is a special deck. It is made every day from all the decks you are learning: new cards and cards you are about to forget.</p>
    <div className="how"><div><p>After each card, choose how well you remembered it:</p>
      <div className="keys">{KEYS.map(([t, c, note], k) => <div key={t}><button type="button" className={c} onClick={() => press(k)}>{t}</button><span>{note}</span></div>)}</div></div>
      <div><div className="demo">{sample?.images[0] ? <Pic src={sample.images[0]} /> : sample && <b className="demo-word">{sample.name}</b>}<strong aria-live="polite">{v === null ? 'Try the buttons' : `Back ${back(v)}`}</strong></div>
        <div className="track" aria-hidden="true"><i /><i style={{width: `${at(n)}%`}} />{TICKS.map(([d, t]) => <span key={t} style={{left: `${at(d)}%`}}><b className={v !== null && d <= v ? 'on' : ''} />{t}</span>)}{v !== null && <span style={{left: `${at(v)}%`}}><b className="on now" /></span>}</div></div></div></>;
}

// ---- 5, 10, 20 or a number of one's own
const STD = [5, 10, 20];
const offered = (total: number) => STD.filter((_, i) => !i || STD[i - 1] < total);
/** A small deck has fewer choices: the nearest of them is taken. */
const fit = (n: number, total: number) => (STD.includes(n) ? Math.min(n, Math.max(...offered(total))) : n);
function Options({value, total, first, last, onChange}: {value: number; total: number; first?: ReactNode; last?: ReactNode; /** The second value is true while the field is empty: that is not a choice yet. */ onChange: (n: number, empty?: boolean) => void}) {
  const [custom, setCustom] = useState(value > 0 && !STD.includes(value));
  const seen = (n: number) => `all ${total} seen in ${days(Math.ceil(total / Math.max(1, n)))}`;
  const zero = (t: ReactNode) => <button type="button" role="radio" className="zero" aria-checked={!custom && value === 0} onClick={() => { setCustom(false); onChange(0); }}>{t}</button>;
  return <div className="pace-opts" role="radiogroup" aria-label="New cards per day">{first && zero(first)}
    {offered(total).map((n) => <button type="button" role="radio" key={n} aria-checked={!custom && value === n} onClick={() => { setCustom(false); onChange(n); }}><b>{n}</b><span>{seen(n)}</span></button>)}
    {custom ? <div className="own-n"><input autoFocus inputMode="numeric" maxLength={3} aria-label="Custom number" value={value || ''} onFocus={(e) => e.target.select()} onChange={(e) => { const x = Number(e.target.value.replace(/\D/g, '')); onChange(x, !x); }} />{value > 0 && <span>{seen(value)}</span>}</div>
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setCustom(true); onChange(15); }}><b>Custom</b></button>}
    {last && zero(last)}</div>;
}
const Sum = ({n, where}: {n: number; where: string}) => <><div className="pace-sum"><span>In total from all your decks</span><b>{aDay(n)}</b></div><p className="note">You can always change this on the {where} page.</p></>;

/** `how`: the explanation comes first. `then`: Study was pressed, it opens after the choice. */
export interface Ask {how: boolean; then?: boolean; only?: boolean}
export const askNow = (then = false): Ask => ({how: !store.get('how', false), then});
interface What {kind: 'deck' | 'folder' | 'own'; /** The number now, 0 if there is none. */ n: number; /** What the deck or folder brings a day now. */ brings: number; /** All decks together now. */ perDay: number; total: number; sum?: number; sample: Card | null}
export function PaceWindow({ask, what, onClose, onSave, onEach}: {ask: Ask; what: What; onClose: () => void; onSave: (n: number) => Promise<void>; onEach?: () => void}) {
  const [how, setHow] = useState(ask.how || !!ask.only);
  const own = what.kind === 'own';
  const [n, setN] = useState(fit(own ? what.n : what.n || 10, what.total));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const {online} = useSession();
  useHush(true);
  const save = async (v: number) => { setBusy(true); setError(''); try { await onSave(v); } catch (e) { setError((e as Error).message); setBusy(false); } };
  if (how) return <Panel open title="How Study works" kind="pace how-panel" onClose={onClose} foot={<Main onClick={() => { if (ask.only) onClose(); else { store.set('how', true); setHow(false); } }}>{ask.only ? 'Done' : 'Next'}</Main>}><How sample={what.sample} /></Panel>;
  const where = what.kind === 'deck' ? 'deck' : 'folder', was = what.brings > 0;
  return <Panel open title="New cards per day" kind="pace" onClose={onClose} foot={<>{error && <p className="error" role="alert">{error}</p>}
    <Main disabled={busy || !online || empty || (!n && !own)} onClick={() => void save(n)}>{own || was ? 'Done' : 'Add to Study'}</Main>
    {onEach && <Second onClick={onEach}>Set each deck separately</Second>}
    {!own && (onEach ? <button type="button" className="link" onClick={() => (was ? void save(0) : onClose())}>{was ? 'Remove from Study' : 'Not now'}</button> : <Second onClick={() => (was ? void save(0) : onClose())}>{was ? 'Remove from Study' : 'Not now'}</Second>)}</>}>
    <p>{own ? 'Keep the number set in each deck, or choose one number for the whole folder.' : `Every day, this many new cards from this ${where} will appear in Study.`}</p>
    <Options value={n} total={what.total} first={own ? <><b>As set in decks</b><span>{what.sum} a day</span></> : undefined} onChange={(v, e) => { setEmpty(!!e); setN(v); }} />
    <Sum n={what.perDay - what.brings + (own && !n ? what.sum! : n)} where={where} /></Panel>;
}

/** The line on the page of a deck or a folder. */
export const PaceLine = ({text, onInfo, onChange}: {text: string; onInfo: () => void; onChange: () => void}) => <div className="pace-line"><span>New cards per day</span><InfoButton label="How Study works" onClick={onInfo} />
  <button type="button" aria-label={`New cards per day: ${text}. Change`} onClick={onChange}>{text}<Icon data={ChevronRight} size={18} /></button></div>;
export const deckPaceText = (p: Pace) => (p.folder ? `${p.folder.name}, ${p.folder.n}` : p.n ? String(p.n) : 'Off');
export const folderPaceText = (p: FolderPace, own: boolean) => (p.n ? String(p.n) : own || p.sum ? `${p.sum}, by deck` : 'Off');

// ---- the decks of a saved folder one by one; everything is saved with the last one
export function EachDeck() {
  const {id} = useParams();
  const l = useLoad(() => api<FolderFull>(`/api/folders/${id}`), id!);
  const f = l.data;
  if (!f) return <div className="page wide"><TopBar /><div className="col"><main>{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</main></div></div>;
  return !f.saved || f.own || !f.decks.length || !f.pace ? <Navigate to={`/f/${id}`} replace /> : <Each f={f} pace={f.pace} />;
}
function Each({f, pace}: {f: FolderFull; pace: FolderPace}) {
  // The window with a new avatar waits until all decks are done.
  useHush(true);
  const go = useNavigate();
  const then = (useLocation().state as {then?: boolean} | null)?.then;
  const wide = useWide();
  const {online} = useSession();
  const set = !pace.n && pace.sum > 0;
  const [v, setV] = useState<(number | null)[]>(() => f.decks.map((d, i) => (set ? fit(d.stats!.pace, d.total) : i ? null : fit(10, d.total))));
  const [i, setI] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const d = f.decks[i], n = v[i]!, end = i === f.decks.length - 1;
  const put = (x: number) => setV(v.map((y, k) => (k === i ? x : y)));
  const to = (k: number) => { if (v[k] === null) setV(v.map((y, j) => (j === k ? fit(n, f.decks[k].total) : y))); setEmpty(false); setI(k); };
  const prev = () => (i ? to(i - 1) : go(`/f/${f.id}`, {replace: true, state: {ask: {how: false, then}}}));
  const next = async () => {
    if (!end) return to(i + 1);
    setBusy(true); setError('');
    try {
      await api(`/api/folders/${f.id}/pace`, 'PUT', {decks: f.decks.map((x, k) => ({id: x.id, n: v[k] ?? 0}))});
      go(then && v.some((x) => x) ? `/study?folder=${f.id}` : `/f/${f.id}`, {replace: true});
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const all = pace.perDay - (pace.n || pace.sum) + v.reduce<number>((a, x) => a + (x ?? 0), 0);
  const body = <><div className="each-deck"><DeckIcon icon={d.icon} size={64} /><span><b>{d.name}</b><small>{cards(d.total)}</small></span></div>
    <Options key={d.id} value={n} total={d.total} last={<b>Not in Study</b>} onChange={(x, e) => { put(x); setEmpty(!!e); }} /><Sum n={all} where="folder" />{error && <p className="error" role="alert">{error}</p>}</>;
  const nextBtn = <Main disabled={busy || empty || (end && !online)} onClick={() => void next()}>{end ? 'Done' : 'Next'}</Main>;
  if (!wide) return <div className="page each"><TopBar /><div className="col"><header className="head"><IconButton label="Back" icon={ChevronLeft} onClick={prev} /><h1>New cards per day</h1><span className="count">{i + 1} / {f.decks.length}</span></header><Steps i={i + 1} n={f.decks.length} /><main>{body}</main><div className="foot">{nextBtn}</div></div></div>;
  return <div className="page frame each"><TopBar /><div className="split"><nav className="side-list" aria-label={f.name}><div className="head"><h1>{f.name}</h1></div>
    <div className="side-rows">{f.decks.map((x, k) => <div key={x.id} ref={k === i ? (el) => { el?.scrollIntoView({block: 'nearest'}); } : undefined} className={`side-deck ${k === i ? 'on' : ''}`} aria-current={k === i ? 'step' : undefined}><DeckIcon icon={x.icon} size={44} /><span className="grow"><b>{x.name}</b><small>{cards(x.total)}</small></span><em>{v[k] === null ? '' : v[k] || 'Off'}</em></div>)}</div></nav>
    <section className="pane"><header className="head"><h1>New cards per day</h1><span className="count">{i + 1} / {f.decks.length}</span></header><Steps i={i + 1} n={f.decks.length} /><main>{body}<div className="foot two"><Second onClick={prev}>Back</Second>{nextBtn}</div></main></section></div></div>;
}
