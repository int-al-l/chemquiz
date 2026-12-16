import {useEffect, useRef, useState} from 'react';
import {useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, Check, Persons, Xmark} from '@gravity-ui/icons';
import {api, beep, store} from '../api.ts';
import {place, useLeft, useLive} from '../live.ts';
import type {Live} from '../live.ts';
import {Ask, Avatar, Countdown, DeckIcon, Failed, Main, OPTION, Page, Panel, Pic, Points, Second, Steps, Tile, TimerCross, Waiting, useLoad, useSession} from '../ui.tsx';
import {Asked} from './play.tsx';

const tokenKey = (pin: string) => `game-${pin}`;

export function Multiplayer() {
  const go = useNavigate();
  const {online} = useSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const join = async () => { try { const t = store.get(tokenKey(pin), ''); await api(`/api/live/${pin}${t ? `?token=${t}` : ''}`); go(`/join/${pin}`); } catch (e) { setError((e as Error).message); } };
  return <Page title="Multiplayer" back="/" className="multi">
    <form className="box join" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) void join(); }}><Tile kind="users" size={56} />
      <input className={`field pin ${error ? 'bad' : ''}`} inputMode="numeric" autoComplete="off" aria-label="Game PIN" aria-invalid={!!error} placeholder="Game PIN" value={pin.length > 3 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin}
        onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} />{error && <p className="error" role="alert">{error}</p>}<Main disabled={pin.length < 6 || !online} onClick={() => void join()}>Join</Main></form>
    <button type="button" className="box host" disabled={!online} onClick={() => go('/host')}><Tile kind="host" size={56} /><b>Host a game</b></button></Page>;
}

export function Join() {
  const pin = useParams().pin!;
  const {user} = useSession();
  const go = useNavigate();
  const saved = store.get(tokenKey(pin), '');
  const l = useLoad(() => api<{title: string; icon: number}>(`/api/live/${pin}${saved ? `?token=${saved}` : ''}`), pin);
  const first = user ? (user.name.length > 15 ? user.name.split(/\s+/)[0] : user.name).slice(0, 15) : '';
  const [name, setName] = useState(first);
  const [hello, setHello] = useState<object | null>(saved ? {t: 'join', pin, token: saved} : null);
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false);
  const live = useLive(hello, (m) => {
    if (m.t === 'joined') { store.set(tokenKey(pin), m.token); setHello({t: 'join', pin, token: m.token}); }
    if (m.t === 'error') { store.del(tokenKey(pin)); setHello(null); setError(m.error!); if (m.error === 'Game not found') l.again(); }
    if (m.t === 'ended') { store.del(tokenKey(pin)); setEnded(true); }
  });
  if (ended && live.state?.phase !== 'final') return <Page title="Multiplayer" back="/multiplayer"><div className="center"><h2>The game is over</h2><Main to="/multiplayer">Multiplayer</Main></div></Page>;
  if (live.state && (hello || ended)) return <Game s={live.state} lost={live.line === 'lost'} send={live.send} leave={() => { live.send({t: 'leave'}); store.del(tokenKey(pin)); go('/multiplayer', {replace: true}); }} />;
  if (l.error) return <Page title="Multiplayer" back="/multiplayer"><Failed error={l.error} again={l.again} title={l.error.status ? l.error.message : undefined} /></Page>;
  if (!l.data || hello) return <Page title="Multiplayer" back="/multiplayer"><Waiting slow={l.slow} /></Page>;
  const ok = name.trim().length > 0;
  const enter = () => { if (ok) { setError(''); setHello({t: 'join', pin, name: name.trim()}); } };
  return <Page title="Multiplayer" back="/multiplayer" className="nick"><form className="middle" onSubmit={(e) => { e.preventDefault(); enter(); }}><DeckIcon icon={l.data.icon} size={64} /><b className="t">{l.data.title}</b>
    <input className={`field pin ${error ? 'bad' : ''}`} autoFocus maxLength={15} autoComplete="off" aria-label="Nickname" aria-invalid={!!error} placeholder="Nickname" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />{error && <p className="error" role="alert">{error}</p>}<Main disabled={!ok} onClick={enter}>Enter game</Main></form></Page>;
}

function Game({s, lost, send, leave}: {s: Live; lost: boolean; send: (m: object) => void; leave: () => void}) {
  const {user} = useSession();
  const go = useNavigate();
  const me = s.me!;
  const left = useLeft(s);
  const [ask, setAsk] = useState(false);
  const [table, setTable] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (table) setTimeout(() => row.current?.scrollIntoView({block: 'center'}), 50); }, [table]);
  useEffect(() => { if (s.phase === 'result') beep(me.ok ? 'ok' : 'no', user?.sound ?? true); if (s.phase === 'final' && s.revealed) beep('end', user?.sound ?? true); }, [s.phase, s.revealed]);
  const playing = s.phase === 'question' && me.choice === null;
  const timed = s.phase === 'question';
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const n = Number(e.key) - 1; if (playing && !ask && !lost && !s.paused && n >= 0 && n < s.q!.options.length) send({t: 'answer', i: s.i, choice: n}); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const right = s.phase === 'result' && s.correct != null ? s.q!.options[s.correct] : null;
  const head = <header className="head"><TimerCross label="Leave game" left={timed ? left : null} total={s.totalMs} run={!s.paused && !lost} onClick={() => (s.phase === 'final' ? leave() : setAsk(true))} />
    {s.phase === 'countdown' || s.phase === 'question' || s.phase === 'result' ? <><Steps i={s.i + 1} n={s.n} /><span className="count">{s.i + 1}/{s.n}</span></> : s.phase === 'lobby' ? <span className="count"><Icon data={Persons} size={16} /> {s.count}</span> : null}</header>;
  let body: React.ReactNode, foot: React.ReactNode = null;
  if (lost || s.paused) body = <div className="center"><span className="round amber spin"><Icon data={AntennaSignal} size={34} /></span><h2 role="status">Reconnecting…</h2><Points n={me.score} /></div>;
  else if (s.phase === 'lobby') body = <div className="center lobby"><Avatar n={me.avatar} size={120} /><h2>{me.name}</h2><p className="note">Waiting for host…</p><div className="names">{s.others!.map((n, i) => <span key={i}>{n}</span>)}{s.count - 1 > s.others!.length && <span>+{s.count - 1 - s.others!.length}</span>}</div></div>;
  else if (s.phase === 'countdown') body = <div className="center"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></div>;
  else if (playing) body = <><Asked q={s.q!} /><div className="answers"><div className={s.q!.options.some((o) => o.image) ? 'opts pics live' : 'opts live'}>{s.q!.options.map((o, i) => <button type="button" key={i} className={`opt ${OPTION[i][1]}`} aria-label={o.text ?? `Picture ${i + 1}`} onClick={() => send({t: 'answer', i: s.i, choice: i})}><i><Icon data={OPTION[i][0]} size={22} /></i>{o.image ? <Pic src={o.image} /> : <span className="grow">{o.text}</span>}</button>)}</div></div></>;
  else if (s.phase === 'question') body = <div className="center"><Tile kind="users" size={72} /><strong className="score">{s.answered} / {s.count}</strong><p className="note">Waiting for others…</p></div>;
  else if (s.phase === 'result') body = <div className="center" role="status"><span className={`round big ${me.ok ? 'green' : 'red'}`}><Icon data={me.ok ? Check : Xmark} size={44} /></span><strong className="score pts"><Points plus n={me.gained} size={40} /></strong><p className="note t">{place(me.place)} place</p>{right && <div className={`right-answer ${right.image ? 'pic-answer' : ''}`} role="img" aria-label={`Right answer: ${right.text ?? `picture ${s.correct! + 1}`}`}><i className={OPTION[s.correct!][1]}><Icon data={OPTION[s.correct!][0]} size={26} /></i>{right.image ? <Pic src={right.image} /> : <span>{right.text}</span>}<Icon className="tick" data={Check} size={22} /></div>}</div>;
  else if (!s.revealed) body = <div className="center"><Avatar n={me.avatar} size={120} /><h2>{me.name}</h2></div>;
  else { body = <div className="center"><Avatar n={me.avatar} size={120} /><b>{me.name}</b><strong className="score place">{place(me.place)}</strong><Points n={me.score} size={24} /><p className="note"><Icon data={Check} size={16} /> {me.right} / {s.n}</p></div>;
    foot = <>{s.wrong!.length > 0 && <Main onClick={() => go('/study', {state: {local: {cards: s.wrong}}})}>Study mistakes</Main>}<Second onClick={() => setTable(true)}>Leaderboard</Second></>; }
  const size = !playing && s.phase !== 'countdown' ? 'small' : playing && s.q!.options.some((o) => o.image) ? 'mid' : playing ? 'big side' : 'big';
  return <div className={`page focus quiz game ${lost || s.paused ? 'small' : size}`}><div className="col">{head}<main>{body}</main>{foot && <div className="foot stack">{foot}</div>}
    <Ask open={ask} title="Leave game?" yes="Leave" no="Stay" onYes={leave} onNo={() => setAsk(false)} />
    <Panel tall open={table} title="Leaderboard" onClose={() => setTable(false)}><ol className="table">{s.table!.map((p) => <li key={p.id} ref={p.id === me.id ? row : undefined} className={p.id === me.id ? 'me' : ''}><span>{p.place}</span><Avatar n={p.avatar} size={34} /><b className="grow">{p.name}</b><Points n={p.score} size={16} /></li>)}</ol></Panel></div></div>;
}
