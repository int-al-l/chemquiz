import {useEffect, useMemo, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, Check, ChevronLeft, Clock, Persons, Xmark} from '@gravity-ui/icons';
import qrcode from 'qrcode-generator';
import type {Mode} from '../../../shared/quiz.ts';
import {api, matches, store} from '../api.ts';
import type {DeckBrief} from '../api.ts';
import {useLeft, useLive} from '../live.ts';
import type {Live, Row} from '../live.ts';
import {Ask, Avatar, Countdown, DeckIcon, Failed, IconButton, Main, OPTION, Page, Pic, Points, Search, Second, Segments, Stage, Steps, Tile, TimerCross, Waiting, cards, fmt, useDecks, useSession} from '../ui.tsx';
import {MODES} from './play.tsx';

const ALL = 9999;
export function Host() {
  const go = useNavigate();
  const {user, online} = useSession();
  const l = useDecks();
  const [small, setSmall] = useState(() => innerWidth < 640);
  useEffect(() => { const f = () => setSmall(innerWidth < 640); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const [s, setS] = useState(() => store.get<{decks: string[]; mode: Mode; count: number; seconds: number}>('host', {decks: [], mode: 'mix', count: 10, seconds: 20}));
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { document.title = 'Host a game · ChemQuiz'; }, []);
  if (small) {
    const link = `${location.origin}/host`;
    return <Page title="Multiplayer" back="/multiplayer"><div className="center"><Tile kind="host" size={96} /><h2>Open on a big screen</h2><input className="field" readOnly aria-label="Link" value={link} onFocus={(e) => e.target.select()} />
      <Main onClick={async () => { try { if (navigator.share) await navigator.share({title: 'ChemQuiz', url: link}); else await navigator.clipboard.writeText(link); } catch { /* closed by the person */ } }}>Send link</Main></div></Page>;
  }
  const mine = l.data?.mine ?? [], explore = l.data?.explore ?? [];
  const all = [...mine, ...explore];
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const total = chosen.reduce((n, d) => n + d.total, 0);
  const create = async () => {
    try {
      store.set('host', s);
      const r = await api<{pin: string; key: string}>('/api/live', 'POST', {decks: chosen.map((d) => d.id), mode: s.mode, count: s.count === ALL ? total : Math.min(s.count, total), seconds: s.seconds});
      store.set(`host-${r.pin}`, r.key); go(`/host/${r.pin}`);
    } catch (e) { setError((e as Error).message); }
  };
  const toggle = (id: string) => setS({...s, decks: s.decks.includes(id) ? s.decks.filter((x) => x !== id) : [...s.decks, id]});
  const group = (title: string, decks: DeckBrief[]) => { const list = decks.filter((d) => matches(d.name, q)); return list.length > 0 && <section><h2>{title}</h2><div className="pick-tiles">{list.map((d) =>
    <button type="button" key={d.id} aria-pressed={s.decks.includes(d.id)} onClick={() => toggle(d.id)}><DeckIcon icon={d.icon} size={64} /><span><b>{d.name}</b><small>{cards(d.total)}</small></span>{s.decks.includes(d.id) && <Icon className="tick" data={Check} size={22} />}</button>)}</div></section>; };
  return <Stage className="host-setup"><header><IconButton label="Back" icon={ChevronLeft} size={26} onClick={() => go('/multiplayer')} /><h1>Host a game</h1></header>{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <main>
    <div className="decks-side"><Search value={q} onChange={setQ} /><div className="decks-list">{user && group('My decks', mine)}{group('Explore', explore)}{!all.some((d) => matches(d.name, q)) && <p className="nothing">Nothing found</p>}</div></div>
    <div className="setup"><section><h2>Mode</h2><Segments label="Mode" value={s.mode} options={MODES} onChange={(mode) => setS({...s, mode})} /></section>
      <section><h2>Questions</h2><Segments key={total} label="Questions" value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, 'All'] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} /></section>
      <section><h2>Seconds per question</h2><Segments label="Seconds per question" value={s.seconds} options={[[10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(seconds) => setS({...s, seconds})} /></section>
      <div className="create">{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || !online} onClick={() => void create()}>Create game</Main></div></div></main>}</Stage>;
}

export function Board() {
  const pin = useParams().pin!;
  const go = useNavigate();
  const key = store.get(`host-${pin}`, '');
  const [gone, setGone] = useState('');
  const [ask, setAsk] = useState(false);
  const live = useLive({t: 'host', pin, key}, (m) => { if (m.t === 'moved') setGone('This game is on another screen'); if (m.t === 'error' || m.t === 'ended') setGone('The game is over'); });
  const s = live.state;
  const left = useLeft(s);
  if (gone) return <Stage><div className="board-mid"><h1>{gone}</h1><Main to="/host">Host a game</Main></div></Stage>;
  if (!s) return <Stage />;
  if (live.line === 'lost') return <Stage><div className="board-mid"><span className="round amber big spin"><Icon data={AntennaSignal} size={72} /></span><h1 role="status">Reconnecting…</h1></div></Stage>;
  const leave = () => { live.send({t: 'leave'}); store.del(`host-${pin}`); go('/multiplayer', {replace: true}); };
  const dialog = <Ask open={ask} title="Leave game?" yes="Leave" no="Stay" onYes={leave} onNo={() => setAsk(false)} />;
  if (s.phase === 'lobby') return <><Lobby s={s} start={() => live.send({t: 'start'})} close={() => (s.count ? setAsk(true) : leave())} />{dialog}</>;
  if (s.phase === 'final') return <Final s={s} again={() => live.send({t: 'again'})} close={leave} />;
  const head = (ring: boolean) => <header><TimerCross size={64} label="Leave game" left={ring ? left : null} total={s.totalMs} run={!s.paused} onClick={() => setAsk(true)} /><Steps i={s.i + 1} n={s.n} /><span className="of">{s.i + 1}/{s.n}</span></header>;
  if (s.phase === 'countdown') return <><Stage>{head(false)}<main className="board-count"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></main></Stage>{dialog}</>;
  const q = s.q!;
  const res = s.phase === 'result';
  const c = s.correct ?? 0;
  return <><Stage>{head(true)}
    {res ? <div className="board-result"><div className="right-side">{q.kind === 'find' && <h1>{q.prompt.text}</h1>}{q.kind === 'name' && (q.prompt.image ? <div className="asked"><Pic src={q.prompt.image} /></div> : <div className="asked"><h1>{q.prompt.text}</h1></div>)}
        <div className={`right-one ${q.options[c].image ? 'pic-one' : ''}`}><i className={OPTION[c][1]}><Icon data={OPTION[c][0]} size={36} /></i>{q.options[c].image ? <Pic src={q.options[c].image!} /> : <b>{q.options[c].text}</b>}<Icon className="tick" data={Check} size={36} /></div>
        <p><Icon data={Persons} size={34} /> {s.right} / {s.count}</p></div>
      <ol className="top5">{s.players!.map((p) => <li key={p.id}><span>{p.place}</span><Avatar n={p.avatar} size={48} /><b>{p.name}</b><em className={p.gained ? '' : 'none'}>+{fmt(p.gained)}</em><Points n={p.score} size={24} /></li>)}</ol></div>
      : <div className={`board-q ${q.options.some((o) => o.image) ? 'pics' : ''}`}>{q.options.some((o) => o.image) ? <h1>{q.prompt.text}</h1> : <div className="asked">{q.prompt.image ? <Pic src={q.prompt.image} /> : <h1>{q.prompt.text}</h1>}</div>}
        <div className="board-side"><div className="board-opts">{q.options.map((o, i) => <div key={i} className={`opt ${OPTION[i][1]}`}><i><Icon data={OPTION[i][0]} size={44} /></i>{o.image ? <Pic src={o.image} /> : <span>{o.text}</span>}</div>)}</div><footer><span aria-label="Seconds left"><Icon data={Clock} size={36} /> {Math.ceil(left / 1000)}</span><span aria-label={`${s.answered} of ${s.count} answered`}><Icon data={Persons} size={36} /> {s.answered} / {s.count}</span></footer></div></div>}
    </Stage>{dialog}</>;
}

const RINGS: [number, number][] = [[10, 234], [15, 350], [18, 467]]; // avatars, radius
// Rings and people start at different times, so each takes the place in the turn that matches the page's clock: names stay level.
const turnAt = () => `${-(performance.now() % 240_000)}ms`;
function Ring({r, children}: {r: number; children: ReactNode}) {
  const [t] = useState(turnAt);
  return <div className="ring" style={{'--r': `${r}px`, '--t': t} as CSSProperties}>{children}</div>;
}
function Seat({p, angle}: {p: Row; angle: number}) {
  const [t] = useState(turnAt);
  return <span className="seat" style={{'--a': `${angle}deg`, '--t': t} as CSSProperties}><span className="level"><span className="face"><Avatar n={p.avatar} size={56} /></span><b>{p.name}</b></span></span>;
}
function Lobby({s, start, close}: {s: Live; start: () => void; close: () => void}) {
  const [big, setBig] = useState(false);
  const url = `${location.origin}/join/${s.pin}`;
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({cellSize: 4, margin: 0, scalable: true}); }, [url]);
  const pin = `${s.pin!.slice(0, 3)} ${s.pin!.slice(3)}`;
  // The first places belong to those who came first; after 43 players new ones take the places in turn.
  const seats = useMemo(() => { const a: (Row | undefined)[] = []; s.players!.forEach((p, i) => { a[i % 43] = p; }); return a; }, [s.players]);
  let at = 0;
  return <Stage className="lobby-board"><div className="orbits">{RINGS.map(([n, r], k) => { const list = seats.slice(at, (at += n)); return list.length ? <Ring key={k} r={r}>{list.map((p, i) => p && <Seat key={p.id} p={p} angle={(360 / (k ? n : Math.max(list.length, 1))) * i} />)}</Ring> : null; })}</div>
    <header><button type="button" className="cross plain" aria-label="Leave game" onClick={close}><Icon data={Xmark} size={26} /></button><span className="people" aria-label={`${s.count} players`}><Icon data={Persons} size={34} /> {s.count}</span></header>
    <button type="button" className="qr" aria-label="Show the QR code full screen" onClick={() => setBig(true)}><span dangerouslySetInnerHTML={{__html: svg}} /><small>{location.host}/join</small><b>{pin}</b></button>
    <div className="start"><Main disabled={!s.count} onClick={start}>Start</Main></div>
    {big && <button type="button" className="qr-full" aria-label="Close the QR code" onClick={() => setBig(false)}><span dangerouslySetInnerHTML={{__html: svg}} /><span><small>{location.host}/join</small><b>{pin}</b></span></button>}</Stage>;
}
function Final({s, again, close}: {s: Live; again: () => void; close: () => void}) {
  const [table, setTable] = useState(false);
  const p = s.players!;
  const pod = [p[1], p[0], p[2]];
  return <Stage className="final"><header><button type="button" className="cross plain" aria-label={table ? 'Back' : 'Leave game'} onClick={() => (table ? setTable(false) : close())}><Icon data={Xmark} size={26} /></button><h1>{table && 'Leaderboard'}</h1><span /></header>
    {table ? <ol className="full-table">{p.map((x) => <li key={x.id}><span>{x.place}</span><Avatar n={x.avatar} size={32} /><b>{x.name}</b><Points n={x.score} size={18} /></li>)}</ol>
      : <div className="final-split"><div className={`podium ${s.revealed ? 'shown' : ''}`}>{pod.map((x, i) => x ? <div key={x.id} className={`step s${[2, 1, 3][i]}`}><Avatar n={x.avatar} size={i === 1 ? 120 : 92} /><b>{x.name}</b><Points n={x.score} size={24} /><span>{x.place}</span></div> : <div key={i} className="step none" />)}</div>
        <div className={`rest ${s.revealed ? 'on' : ''}`}><ol className="top5">{p.slice(3, 10).map((x) => <li key={x.id}><span>{x.place}</span><Avatar n={x.avatar} size={40} /><b>{x.name}</b><Points n={x.score} size={22} /></li>)}</ol>
          <div className="two">{p.length > 3 && <Second onClick={() => setTable(true)}>Leaderboard</Second>}<Main onClick={again}>Play again</Main></div></div></div>}</Stage>;
}
