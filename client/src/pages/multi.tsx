import {currentLabels, tr} from '../i18n.tsx';
import {useEffect, useRef, useState} from 'react';
import {Navigate, useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, Check, Display, Persons, Xmark} from '../icons.ts';
import {FREE_AVATARS} from '../../../shared/level.ts';
import {api, beep, guestAvatar, saveGuestAvatar, store} from '../api.ts';
import {place, useLeft, useLive} from '../live.ts';
import type {Live} from '../live.ts';
import {AVATARS, Ask, Avatar, Countdown, DeckIcon, Failed, IconButton, Main, Names, OPTION, Page, Panel, Pic, Points, QuestionTimer, Second, Steps, Tile, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {Asked} from './play.tsx';

const tokenKey = (pin: string) => `game-${pin}`;

/** The PIN field and the Join button: on the main page of a computer and on the Multiplayer page of a phone. */
function JoinForm() {
  const go = useNavigate();
  const {online} = useSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const join = async () => { try { const t = store.get(tokenKey(pin), ''); await api(`/api/live/${pin}${t ? `?token=${t}` : ''}`); go(`/join/${pin}`); } catch (e) { setError(currentLabels().errorText(e as Error)); } };
  return <form className="join" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) void join(); }}><input className={`field pin ${error ? 'bad' : ''}`} inputMode="numeric" autoComplete="off" aria-label={tr("Game PIN", "Код игры")} aria-invalid={!!error} placeholder={tr("Game PIN", "Код игры")} value={pin.length > 3 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin}
        onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(''); }} />{error && <p className="error" role="alert">{error}</p>}<Main disabled={pin.length < 6 || !online} onClick={() => void join()}>{tr("Join", "Присоединиться")}</Main></form>;
}
export function JoinBox() {
  const go = useNavigate();
  const {online} = useSession();
  return <section className="card-box join-box" aria-label={tr("Multiplayer", "Мультиплейер")}><Tile kind="users" size={88} /><h2>{tr("Multiplayer", "Мультиплейер")}</h2><JoinForm /><Second disabled={!online} onClick={() => go('/host')}><Icon data={Display} size={20} />{tr("Host a game", "Провести игру")}</Second></section>;
}
export function Multiplayer() {
  const go = useNavigate();
  const {online} = useSession();
  if (useWide()) return <Navigate to="/" replace />;
  return <Page title={tr("Multiplayer", "Мультиплейер")} back="/" className="multi"><div className="box"><Tile kind="users" size={56} /><JoinForm /></div>
    <button type="button" className="box host" disabled={!online} onClick={() => go('/host')}><Tile kind="host" size={56} /><b>{tr("Host a game", "Провести игру")}</b></button></Page>;
}

const guestAvatars = AVATARS.filter(a => FREE_AVATARS.includes(a.id));

function GuestAvatars({value, onChange}: {value: number; onChange: (id: number) => void}) {
  return <div className="guest-avatars" role="radiogroup" aria-label={tr('Choose an avatar', 'Выберите аватар')}>
    {guestAvatars.map(a => {
      const label = tr(a.label, a.ru);
      return <label key={a.id} title={label}>
        <input type="radio" name="avatar" value={a.id} aria-label={label} checked={value === a.id} onChange={() => onChange(a.id)} />
        <Avatar n={a.id} />
        {value === a.id && <i aria-hidden="true"><Icon data={Check} size={12} /></i>}
      </label>;
    })}
  </div>;
}

export function Join() {
  const pin = useParams().pin!;
  const {user} = useSession();
  const wide = useWide();
  const go = useNavigate();
  const saved = store.get(tokenKey(pin), '');
  const l = useLoad(() => api<{title: string; icon: number | string}>(`/api/live/${pin}${saved ? `?token=${saved}` : ''}`), pin);
  const first = user ? (user.name.length > 15 ? user.name.split(/\s+/)[0] : user.name).slice(0, 15) : '';
  const [name, setName] = useState(first);
  const [avatar, setAvatar] = useState(() => user ? undefined : guestAvatar());
  const [hello, setHello] = useState<object | null>(saved ? {t: 'join', pin, token: saved} : null);
  const [error, setError] = useState('');
  const [ended, setEnded] = useState(false);
  const live = useLive(hello, (m) => {
    if (m.t === 'joined') { store.set(tokenKey(pin), m.token); setHello({t: 'join', pin, token: m.token}); }
    if (m.t === 'error') { store.del(tokenKey(pin)); setHello(null); setError(currentLabels().errorText({message: m.error!})); if (m.error === 'Game not found') l.again(); }
    if (m.t === 'ended') { store.del(tokenKey(pin)); setEnded(true); }
  });
  if (ended && live.state?.phase !== 'final') return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><h2>{tr("The game is over", "Игра окончена")}</h2><Main to="/multiplayer">{tr("Multiplayer", "Мультиплейер")}</Main></div></Page>;
  if (live.state && (hello || ended)) return <Game s={live.state} lost={live.line === 'lost'} send={live.send} leave={() => { live.send({t: 'leave'}); store.del(tokenKey(pin)); go('/multiplayer', {replace: true}); }} />;
  if (l.error) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><Failed error={l.error} again={l.again} title={l.error.status ? currentLabels().errorText(l.error) : undefined} /></Page>;
  if (!l.data || hello) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><Waiting slow={l.slow} /></Page>;
  const ok = name.trim().length > 0;
  const enter = () => { if (ok) { setError(''); setHello({t: 'join', pin, name: name.trim(), avatar}); } };
  return <Page wide title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer" className="nick"><form className="middle" onSubmit={(e) => { e.preventDefault(); enter(); }}><div className="sum"><DeckIcon icon={l.data.icon} size={72} /><b className="t">{l.data.title}</b></div>
    <div className="fields">
      {avatar !== undefined && <GuestAvatars value={avatar} onChange={id => { setAvatar(id); saveGuestAvatar(id); }} />}
      <input className={`field pin ${error ? 'bad' : ''}`} autoFocus={!!user || wide} maxLength={15} autoComplete="off" aria-label={tr("Nickname", "Имя в игре")} aria-invalid={!!error} placeholder={tr("Nickname", "Имя в игре")} value={name} onChange={(e) => { setName(e.target.value); setError(''); }} />
      {error && <p className="error" role="alert">{error}</p>}
      <Main disabled={!ok} onClick={enter}>{tr("Enter game", "Войти в игру")}</Main>
    </div></form></Page>;
}

function Game({s, lost, send, leave}: {s: Live; lost: boolean; send: (m: object) => void; leave: () => void}) {
  const {user, refresh} = useSession();
  const go = useNavigate();
  const over = s.phase === 'final' && !!s.revealed;
  useHush(!over);
  useEffect(() => { if (over && user) refresh(); }, [over]);
  const me = s.me!;
  const left = useLeft(s);
  const [ask, setAsk] = useState(false);
  const [table, setTable] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => { if (table) setTimeout(() => row.current?.scrollIntoView({block: 'center'}), 50); }, [table]);
  useEffect(() => { if (s.phase === 'result') beep(me.ok ? 'ok' : 'no', user?.sound ?? true); if (s.phase === 'final' && s.revealed) beep('end', user?.sound ?? true); }, [s.phase, s.revealed]);
  const playing = s.phase === 'question' && me.choice === null;
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const n = Number(e.key) - 1; if (playing && !ask && !lost && !s.paused && n >= 0 && n < s.q!.options.length) send({t: 'answer', i: s.i, choice: n}); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const right = s.phase === 'result' && s.correct != null ? s.q!.options[s.correct] : null;
  const head = <header className="head">
    <IconButton label={tr("Leave game", "Покинуть игру")} icon={Xmark} onClick={() => (s.phase === 'final' ? leave() : setAsk(true))} />
    {s.phase === 'question' && !lost && <QuestionTimer left={Math.ceil(left / 1000)} seconds={s.seconds} />}
    {s.phase === 'countdown' || s.phase === 'question' || s.phase === 'result' ? <><Steps i={s.i + 1} n={s.n} /><span className="count">{s.i + 1}/{s.n}</span></> : s.phase === 'lobby' ? <span className="count here"><Icon data={Persons} size={18} /> {s.count}</span> : null}</header>;
  let body: React.ReactNode, foot: React.ReactNode = null;
  if (lost || s.paused) body = <div className="center"><span className="round amber spin"><Icon data={AntennaSignal} size={34} /></span><h2 role="status">{tr("Reconnecting…", "Восстанавливаем связь…")}</h2><Points n={me.score} /></div>;
  else if (s.phase === 'lobby') body = <div className="lobby"><div className="sum"><Avatar n={me.avatar} size={120} /><h2>{me.name}</h2><p className="note">{tr("Waiting for host…", "Ждём ведущего…")}</p></div><div className="others"><div className="total" aria-label={tr(`${s.count} players`, `Игроков: ${s.count}`)}><Icon data={Persons} size={52} />{s.count}</div><Names list={s.others!} total={s.count - 1} /></div></div>;
  else if (s.phase === 'countdown') body = <div className="center"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></div>;
  else if (playing) body = <><Asked q={s.q!} /><div className="answers"><div className={s.q!.options.some((o) => o.image) ? 'opts pics live' : 'opts live'}>{s.q!.options.map((o, i) => <button type="button" key={i} className={`opt ${OPTION[i][1]}`} aria-label={o.text ?? tr('Picture ', 'Фото ') + (i + 1)} onClick={() => send({t: 'answer', i: s.i, choice: i})}><i><Icon data={OPTION[i][0]} size={28} /></i>{o.image ? <Pic src={o.image} /> : <span className="grow">{o.text}</span>}</button>)}</div></div></>;
  else if (s.phase === 'question') body = <div className="center"><Avatar n={me.avatar} size={72} mood="thinking" /><strong className="score">{s.answered} / {s.count}</strong><p className="note">{tr("Waiting for others…", "Ждём остальных…")}</p></div>;
  else if (s.phase === 'result') body = <div className="center" role="status"><div className="answer-avatar"><Avatar n={me.avatar} size={84} mood={me.ok ? 'victory' : 'sad'} /><span className={`round big ${me.ok ? 'green' : 'red'}`}><Icon data={me.ok ? Check : Xmark} size={44} /></span></div><strong className="score pts"><Points plus n={me.gained} size={40} /></strong><p className="note t">{place(me.place)} {tr("place", "место")}</p></div>;
  else if (!s.revealed) body = <div className="center"><Avatar n={me.avatar} size={120} /><h2>{me.name}</h2></div>;
  else { body = <div className="center"><div className="sum"><Avatar n={me.avatar} size={120} mood={me.right * 2 >= s.n ? 'victory' : 'sad'} /><b>{me.name}</b></div><div className="fin"><strong className="score place">{place(me.place)}</strong><Points n={me.score} size={24} /><p className="note"><Icon data={Check} size={16} /> {me.right} / {s.n}</p></div></div>;
    foot = <>{s.wrong!.length > 0 && <Main onClick={() => go('/study', {state: {local: {cards: s.wrong}}})}>{tr("Study mistakes", "Разобрать ошибки")}</Main>}<Second onClick={() => setTable(true)}>{tr("Leaderboard", "Рейтинг")}</Second></>; }
  const shown = right && (s.q!.prompt.image ?? right.image), named = right && (right.text ?? s.q!.prompt.text);
  // A computer also shows the question with the right answer.
  if (right && body && !lost && !s.paused) body = <div className="hf">{body}<div className="right-half">{shown ? <div className="right-pic"><Pic src={shown} /></div> : <b>{s.q!.prompt.text}</b>}<div className="right-answer" role="img" aria-label={tr('Right answer: ', 'Правильный ответ — ') + named}><i className={OPTION[s.correct!][1]}><Icon data={OPTION[s.correct!][0]} size={30} /></i><span>{named}</span><Icon className="tick" data={Check} size={28} /></div></div></div>;
  const size = s.phase === 'lobby' ? 'big in-lobby' : s.phase === 'final' && s.revealed ? 'big res game-res' : !playing && s.phase !== 'countdown' ? 'big calm-game' : playing && s.q!.options.some((o) => o.image) ? 'mid' : playing ? 'big side' : 'big';
  return <div className={`page focus quiz game ${lost || s.paused ? 'big calm-game' : size}`}><div className="col">{head}<main>{body}</main>{foot && <div className="foot stack">{foot}</div>}
    <Ask open={ask} title={tr("Leave game?", "Покинуть игру?")} yes={tr("Leave", "Выйти")} no={tr("Stay", "Остаться")} onYes={leave} onNo={() => setAsk(false)} />
    <Panel tall open={table} title={tr("Leaderboard", "Рейтинг")} onClose={() => setTable(false)}><ol className="table">{s.table!.map((p) => <li key={p.id} ref={p.id === me.id ? row : undefined} className={p.id === me.id ? 'me' : ''}><span>{p.place}</span><Avatar n={p.avatar} size={34} /><b className="grow">{p.name}</b><Points n={p.score} size={16} /></li>)}</ol></Panel></div></div>;
}
