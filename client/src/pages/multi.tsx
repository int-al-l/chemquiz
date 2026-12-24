import {ZoomChoice} from '../zoom.tsx';
import {currentLabels, tr} from '../i18n.tsx';
import {useEffect, useRef, useState} from 'react';
import {useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, Check, ChevronRight, Display, Xmark} from '../icons.ts';
import {FREE_AVATARS} from '../../../shared/level.ts';
import {api, beep, guestAvatar, saveGuestAvatar, store} from '../api.ts';
import {place, useLeft, useLive} from '../live.ts';
import type {Live} from '../live.ts';
import {AVATARS, Ask, Avatar, Countdown, DeckIcon, Failed, IconButton, Main, OPTION, Page, Panel, Pic, Points, QuestionTimer, Second, Steps, Tile, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {Asked, NameInstruction} from './play.tsx';
import {OtherAnswers, QuestionReview} from './question-review.tsx';
import {POINTS_BETWEEN} from '../../../shared/proposals.ts';
import {TestQuestionView} from './test-play.tsx';
import {Wager} from './wager.tsx';
import {PlayerLobby} from './player-lobby.tsx';
import './multi-leaderboard.css';

const tokenKey = (pin: string) => `game-${pin}`;

/** The PIN field and the Join button: on the main page of a computer and on the Multiplayer page of a phone. */
export function JoinBox({wide, onEdit}: {wide: boolean; onEdit?: (editing: boolean) => void}) {
  const go = useNavigate();
  const {online} = useSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const join = async () => { try { const t = store.get(tokenKey(pin), ''); await api(`/api/live/${pin}${t ? `?token=${t}` : ''}`); go(`/join/${pin}`); } catch (e) { setError(currentLabels().errorText(e as Error)); } };
  const title = tr("Multiplayer", "Мультиплейер");
  const host = tr("Host a game", "Провести игру");
  const label = tr("Game PIN", "Код игры");
  return <>
    <section className={wide ? 'card-box join-box' : 'box'} aria-label={title}>
      <Tile kind="users" size={wide ? 88 : 56} />
      {wide && <h2>{title}</h2>}
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) void join(); }}>
        <input className={`field pin ${error ? 'bad' : ''}`} inputMode="numeric" autoComplete="off" aria-label={label} aria-invalid={!!error} placeholder={label}
          value={pin.length > 3 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
            setPin(digits);
            onEdit?.(!!digits);
            setError('');
          }} />
        {error && <p className="error" role="alert">{error}</p>}
        <Main disabled={pin.length < 6 || !online} onClick={() => void join()}>{tr("Join", "Присоединиться")}</Main>
      </form>
      {wide && <Second disabled={!online} onClick={() => go('/host')}><Icon data={Display} size={20} />{host}</Second>}
    </section>
    {!wide && <button type="button" className="box host" disabled={!online} onClick={() => go('/host')}><Tile kind="host" size={56} /><b>{host}</b></button>}
  </>;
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
  if (live.state && (hello || ended)) {
    const leave = () => { live.send({t: 'leave'}); store.del(tokenKey(pin)); go('/multiplayer', {replace: true}); };
    const props = {s: live.state, lost: live.line === 'lost', send: live.send, leave};
    return 'wager' in live.state ? <Wager room={props} /> : <Game {...props} />;
  }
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
  const wide = useWide();
  const [table, setTable] = useState(false);
  const me = s.me!;
  const over = s.phase === 'final' && !!s.revealed;
  const waitingForOthers = s.phase === 'question' && me.choice !== null;
  const playing = s.phase === 'question' && !waitingForOthers;
  const inGame = s.phase === 'countdown' || s.phase === 'question' || s.phase === 'result';
  const mobileResult = !wide && !lost && !s.paused && (waitingForOthers || s.phase === 'result');
  const canOpenTable = over || mobileResult;
  const tableOpen = table && canOpenTable;
  const leaderboard = tr("Leaderboard", "Рейтинг");
  useHush(!over);
  useEffect(() => { if (over && user) refresh(); }, [over]);
  useEffect(() => {
    if (!canOpenTable) setTable(false);
  }, [canOpenTable]);
  const left = useLeft(s);
  const [ask, setAsk] = useState(false);
  // Ticks of a question with several answers stay through a short loss of the connection.
  const [picked, setPicked] = useState<{i: number; list: number[]}>({i: -1, list: []});
  const picks = picked.i === s.i ? picked.list : [];
  const test = s.q?.kind === 'test' ? s.q : null;
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (!tableOpen) return;
    const timer = setTimeout(() => row.current?.scrollIntoView({block: 'center'}), 50);
    return () => clearTimeout(timer);
  }, [tableOpen, s.table?.length]);
  useEffect(() => { if (s.phase === 'result') beep(me.ok ? 'ok' : 'no', user?.sound ?? true); if (s.phase === 'final' && s.revealed) beep('end', user?.sound ?? true); }, [s.phase, s.revealed]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { const n = Number(e.key) - 1; if (playing && !test && !ask && !lost && !s.paused && n >= 0 && n < s.q!.options.length) send({t: 'answer', i: s.i, choice: n}); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const exit = <IconButton label={tr("Leave game", "Покинуть игру")} icon={Xmark} onClick={() => (s.phase === 'final' ? leave() : setAsk(true))} />;
  const dialog = <Ask open={ask} title={tr("Leave game?", "Покинуть игру?")} yes={tr("Leave", "Выйти")} no={tr("Stay", "Остаться")} onYes={leave} onNo={() => setAsk(false)} />;
  if (s.phase === 'lobby' && !lost && !s.paused) {
    return <div className="page focus quiz game big in-lobby"><div className="col"><PlayerLobby s={s} exit={exit} />{dialog}</div></div>;
  }
  const head = <header className="head">
    {exit}
    {s.phase === 'question' && !lost && <QuestionTimer left={Math.ceil(left / 1000)} seconds={s.seconds} />}
    {inGame && <><Steps i={s.i + 1} n={s.n} /><span className="count">{s.i + 1}/{s.n}</span></>}</header>;
  const header = mobileResult ? <div className="mobile-game-header">{head}
    <button type="button" className="mobile-leaderboard" aria-haspopup="dialog" aria-expanded={tableOpen} onClick={() => setTable(true)}>
      <span>{leaderboard}</span>
      <span className="mobile-game-score">
        {me.place > 0 && <span>{place(me.place)} {tr("place", "место")}</span>}
        <Points n={me.score} size={16} />
      </span>
      <Icon data={ChevronRight} size={16} />
    </button>
  </div> : head;
  let body: React.ReactNode, foot: React.ReactNode = null;
  if (lost || s.paused) body = <div className="center"><span className="round amber spin"><Icon data={AntennaSignal} size={34} /></span><h2 role="status">{tr("Reconnecting…", "Восстанавливаем связь…")}</h2>{POINTS_BETWEEN && <Points n={me.score} />}</div>;
  else if (s.phase === 'countdown') body = <div className="center"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></div>;
  else if (test && (playing || s.phase === 'result')) body = <TestQuestionView live key={s.i} q={test} picks={picks} onPicks={(list) => setPicked({i: s.i, list})} send={(choice) => { if (!ask) send({t: 'answer', i: s.i, choice}); }}
    result={s.phase === 'result' ? {correct: s.correct as number[], explanation: s.explanation ?? '', choice: me.choice as number[] | null} : undefined}>{s.phase === 'result' ? <p className="wait-host">{POINTS_BETWEEN && <><Points plus n={me.gained} size={20} /> · {place(me.place)} {tr("place", "место")} · </>}{tr("Waiting for host…", "Ждём ведущего…")}</p> : undefined}</TestQuestionView>;
  else if (playing) body = <><Asked q={s.q!} /><div className="answers">
    <div className={s.q!.options.some(o => o.image) ? 'opts pics live' : 'opts live'}>{s.q!.options.map((o, i) => {
      const label = o.text ?? tr('Picture ', 'Фото ') + (i + 1);
      return <ZoomChoice key={i} src={o.image} alt={label}>
        <button type="button" className={`opt ${OPTION[i][1]}`} aria-label={label} onClick={() => send({t: 'answer', i: s.i, choice: i})}>
          <i><Icon data={OPTION[i][0]} size={28} /></i>{o.image ? <Pic src={o.image} /> : <span className="grow">{o.text}</span>}
        </button>
      </ZoomChoice>;
    })}</div>
  </div></>;
  else if (waitingForOthers) body = <div className="center"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={72} mood="thinking" /><strong className="score">{s.answered} / {s.count}</strong><p className="note">{tr("Waiting for others…", "Ждём остальных…")}</p></div>;
  else if (s.phase === 'result') body = <><div className="hf player-result">
    <div className="center" role="status">
      <div className="answer-avatar">
        <Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={56} mood={me.ok ? 'victory' : 'sad'} />
        <span className={`round big ${me.ok ? 'green' : 'red'}`}><Icon data={me.ok ? Check : Xmark} size={24} /></span>
      </div>
      <div className="result-place">
        <b>{me.choice === null ? tr("Time’s up", "Время вышло") : me.ok ? tr("Correct!", "Верно!") : tr("Incorrect", "Неверно")}</b>
        {POINTS_BETWEEN && <p className="note">{place(me.place)} {tr("place", "место")}</p>}
      </div>
      {POINTS_BETWEEN && <strong className="score pts"><Points plus n={me.gained} size={32} /></strong>}
    </div>
    <QuestionReview key={s.i} s={s} compact={!wide}>
      {!!s.alternatives?.length && <OtherAnswers cards={s.alternatives} choice={me.choice as number | null} />}
    </QuestionReview>
  </div><p className="wait-host">{tr("Waiting for host…", "Ждём ведущего…")}</p></>;
  else if (!s.revealed) body = <div className="center"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={120} /><h2>{me.name}</h2></div>;
  else { body = <div className="center"><div className="sum"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={120} mood={me.right * 2 >= s.n ? 'victory' : 'sad'} /><b>{me.name}</b></div><div className="fin"><strong className="score place">{place(me.place)}</strong><Points n={me.score} size={24} /><p className="note"><Icon data={Check} size={16} /> {me.right} / {s.n}</p></div></div>;
    foot = <>{s.wrong!.length > 0 && <Main onClick={() => go('/study', {state: {local: {cards: s.wrong}}})}>{tr("Study mistakes", "Разобрать ошибки")}</Main>}<Second onClick={() => setTable(true)}>{leaderboard}</Second></>; }
  const size = s.phase === 'final' && s.revealed ? 'big res game-res' : !playing && s.phase !== 'countdown' ? 'big calm-game' : playing && s.q!.options.some((o) => o.image) ? 'mid' : playing ? 'big side' : 'big';
  const testView = test && !lost && !s.paused && (playing || s.phase === 'result');
  return <div className={`page focus ${testView ? 'test-game' : `quiz game ${lost || s.paused ? 'big calm-game' : size}`}`}><div className="col">{header}
    {!test && playing && !lost && !s.paused && <NameInstruction q={s.q!} />}
    <main>{body}</main>{foot && <div className="foot stack">{foot}</div>}
    {dialog}
    <Panel tall open={tableOpen} title={leaderboard} onClose={() => setTable(false)}>
      {s.table?.length ? <ol className="table">{s.table.map((p) => <li key={p.id} ref={p.id === me.id ? row : undefined} className={p.id === me.id ? 'me' : ''} aria-current={p.id === me.id ? 'true' : undefined}><span>{p.place}</span><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={34} /><b className="grow">{p.name}</b><Points n={p.score} size={16} /></li>)}</ol>
        : <p className="note">{tr("The leaderboard will appear after the first question.", "Рейтинг появится после первого вопроса.")}</p>}
    </Panel></div></div>;
}
