import {ZoomChoice} from '../zoom.tsx';
import {currentLabels, tr} from '../i18n.tsx';
import {useEffect, useRef, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, Check, ChevronRight, Display, Persons, Xmark} from '../icons.ts';
import {FREE_AVATARS} from '../../../shared/level.ts';
import {latin, api, beep, guestAvatar, saveGuestAvatar, store} from '../api.ts';
import type {ApiError} from '../api.ts';
import {BLOCKED, BLOCKED_NOTE, HERE, MOVED, place, useLeft, useLive} from '../live.ts';
import type {Live} from '../live.ts';
import {AVATARS, Ask, langOf, soft, Avatar, Countdown, DeckIcon, Failed, IconButton, Main, OPTION, Page, Panel, Pic, Points, QuestionTimer, Second, Steps, Tile, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {Asked, NameInstruction} from './play.tsx';
import {OtherAnswers, QuestionReview} from './question-review.tsx';
import {POINTS_BETWEEN} from '../../../shared/proposals.ts';
import {TestQuestionView} from './test-play.tsx';
import {AnswerRows, quizRow} from './game-result.tsx';
import {Wager} from './wager.tsx';
import {PlayerLobby} from './player-lobby.tsx';
import {useBackStep} from '../trail.ts';
import './multi-leaderboard.css';

const tokenKey = (pin: string) => `game-${pin}`;

interface Running {pin: string; host: boolean; title: string}
/** A game this browser has left without the cross: a step back or a closed tab. Games that are over are forgotten. */
async function findRunning(): Promise<Running | null> {
  const games = [...store.keys('host-').map((k) => ({k, host: true})), ...store.keys('game-').map((k) => ({k, host: false}))].filter((x) => /^(host|game)-\d{6}$/.test(x.k));
  for (const {k, host} of games.slice(-8)) {
    const pin = k.slice(5);
    try {
      const g = await api<{title: string; over?: boolean}>(`/api/live/${pin}?${host ? 'key' : 'token'}=${encodeURIComponent(store.get(k, ''))}`);
      if (!g.over) return {pin, host, title: g.title};
    } catch (e) { if ((e as ApiError).status !== 404) continue; }
    store.del(k);
  }
  return null;
}
export function BackToGame() {
  const go = useNavigate();
  const l = useLoad(findRunning, 'running');
  const g = l.data;
  if (!g) return null;
  return <button type="button" className="back-to-game" onClick={() => go(`/${g.host ? 'host' : 'join'}/${g.pin}`)}><Tile kind={g.host ? 'host' : 'users'} size={44} />
    <span className="grow"><b>{tr('Back to the game', 'Вернуться в игру')}</b><small>{g.pin.slice(0, 3)} {g.pin.slice(3)}{g.title && ` · ${g.title}`}</small></span><Icon data={ChevronRight} size={20} /></button>;
}

/** The PIN field and the Join button: on the main page of a computer and on the Multiplayer page of a phone. */
export function JoinBox({wide, onEdit}: {wide: boolean; onEdit?: (editing: boolean) => void}) {
  const go = useNavigate();
  const {online} = useSession();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(''), [letters, setLetters] = useState(false);
  const join = async () => { try { const t = store.get(tokenKey(pin), ''); await api(`/api/live/${pin}${t ? `?token=${t}` : ''}`); go(`/join/${pin}`); } catch (e) { if ((e as ApiError).status === 409) go(`/join/${pin}`); else setError(currentLabels().errorText(e as Error)); } };
  const title = tr("Multiplayer", "Мультиплейер");
  const host = tr("Host a game", "Провести игру");
  const label = tr("Game PIN", "Код игры");
  return <>
    <section className={wide ? 'card-box join-box' : 'box'} aria-label={title}>
      <Tile kind="users" size={wide ? 88 : 56} />
      {wide && <h2>{title}</h2>}
      <BackToGame />
      <form className="join" onSubmit={(e) => { e.preventDefault(); if (pin.length === 6) void join(); }}>
        <input className={`field pin ${error ? 'bad' : ''}`} inputMode="numeric" autoComplete="off" aria-label={label} aria-invalid={!!error} placeholder={label}
          value={pin.length > 3 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin}
          onChange={(e) => {
            const typed = e.target.value.trim(), game = /\/join\/(\d{6})/.exec(typed), team = /\/g\/([a-z0-9]{6})/i.exec(typed)?.[1] ?? (/^[a-z0-9]{6}$/i.test(latin(typed)) && /\D/.test(typed) ? latin(typed) : undefined);
            // The code of a class has letters: a pasted one leads there, and for a typed one the way is told.
            if (team && !game) return void go(`/g/${team.toUpperCase()}`);
            const digits = (game?.[1] ?? typed.replace(/\D/g, '')).slice(0, 6);
            setLetters(/\p{L}/u.test(typed) && !game);
            setPin(digits);
            onEdit?.(!!digits);
            setError('');
          }} />
        {error && <p className="error" role="alert">{error}</p>}
        {letters && !error && <p className="note" role="status">{tr('A game PIN has six digits.', 'В коде игры шесть цифр.')} <Link to="/groups" state={{join: true}}>{tr('Enter a class code', 'Ввести код класса')}</Link></p>}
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
  const pin = useParams().pin!.replace(/[\s-]/g, '');
  const {user} = useSession();
  const wide = useWide();
  const go = useNavigate();
  const saved = store.get(tokenKey(pin), '');
  const l = useLoad(() => api<{title: string; icon: number | string}>(`/api/live/${pin}${saved ? `?token=${saved}` : ''}`), pin);
  const closed = l.error?.status === 409;
  useEffect(() => { if (!closed) return; const t = setInterval(() => { if (!document.hidden) l.again(); }, 3000); return () => clearInterval(t); }, [closed, l.again]);
  const first = user ? (user.name.length > 15 ? user.name.split(/\s+/)[0] : user.name).slice(0, 15) : '';
  const [name, setName] = useState(first);
  const [avatar, setAvatar] = useState(() => user ? undefined : guestAvatar());
  const [hello, setHello] = useState<object | null>(saved ? {t: 'join', pin, token: saved} : null);
  const [error, setError] = useState(''), [free, setFree] = useState('');
  const [ended, setEnded] = useState(false), [moved, setMoved] = useState(false);
  const live = useLive(hello, (m) => {
    if (m.t === 'joined') { store.set(tokenKey(pin), m.token); setHello({t: 'join', pin, token: m.token}); }
    // The phone was asleep while the host closed the game.
    if (m.t === 'error' && m.error === 'Game not found' && (live.state || saved)) { store.del(tokenKey(pin)); setEnded(true); return; }
    if (m.t === 'error') { store.del(tokenKey(pin)); setHello(null); setFree(m.free ?? ''); setError(currentLabels().errorText({message: m.error!})); if (['Game not found', 'Game is over', 'Game has started'].includes(m.error!)) l.again(); }
    if (m.t === 'kicked') { store.del(tokenKey(pin)); setHello(null); setName(''); setError(tr('The host has removed you. Choose another name', 'Ведущий удалил вас из игры. Выберите другое имя')); }
    if (m.t === 'ended') { store.del(tokenKey(pin)); setEnded(true); }
    if (m.t === 'moved') setMoved(true);
  });
  if (ended && live.state?.phase !== 'final') return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><h2>{tr("The game is over", "Игра окончена")}</h2><Main to="/multiplayer">{tr("Multiplayer", "Мультиплейер")}</Main></div></Page>;
  if (moved) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><h2>{MOVED()}</h2><Main onClick={() => { setMoved(false); live.here(); }}>{HERE()}</Main></div></Page>;
  if (live.state && (hello || ended)) {
    const leave = () => { live.send({t: 'leave'}); store.del(tokenKey(pin)); go('/multiplayer', {replace: true}); };
    const props = {s: live.state, lost: live.line === 'lost', send: live.send, leave};
    return 'wager' in live.state ? <Wager room={props} /> : <Game {...props} />;
  }
  // The host may play again with the same PIN: the page lets the person in as soon as that is possible.
  if (closed) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center" role="status"><span className="round amber"><Icon data={Persons} size={34} /></span><h2>{currentLabels().errorText(l.error!)}</h2>
    <p className="note">{tr('You can enter when the host starts a new one', 'Войти можно будет, когда ведущий начнёт новую')}</p><Second to="/multiplayer">{tr('Enter another code', 'Ввести другой код')}</Second></div></Page>;
  if (l.error) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><Failed error={l.error} again={l.again} title={l.error.status ? currentLabels().errorText(l.error) : undefined} way={l.error.status === 404 ? {to: '/multiplayer', text: tr('Enter another code', 'Ввести другой код')} : undefined} /></Page>;
  // The line broke before the first answer of the server.
  if (hello && live.line === 'lost') return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><span className="round amber spin"><Icon data={AntennaSignal} size={34} /></span><h2 role="status">{live.blocked ? BLOCKED() : tr("Reconnecting…", "Восстанавливаем связь…")}</h2>{live.blocked && <p className="note">{BLOCKED_NOTE()}</p>}</div></Page>;
  if (!l.data || hello) return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><Waiting slow={l.slow || !!hello} /></Page>;
  const ok = name.trim().length > 0;
  const enter = (as = name.trim()) => { if (as) { setError(''); setFree(''); setHello({t: 'join', pin, name: as, avatar}); } };
  return <Page wide title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer" className="nick"><form className="middle" onSubmit={(e) => { e.preventDefault(); enter(); }}><div className="sum"><DeckIcon icon={l.data.icon} size={72} /><b className="t">{soft(l.data.title)}</b></div>
    <div className="fields">
      {avatar !== undefined && <GuestAvatars value={avatar} onChange={id => { setAvatar(id); saveGuestAvatar(id); }} />}
      <input className={`field pin ${error ? 'bad' : ''}`} autoFocus={!!user || wide} maxLength={15} autoComplete="off" aria-label={tr("Nickname", "Имя в игре")} aria-invalid={!!error} placeholder={tr("Nickname", "Имя в игре")} value={name} onChange={(e) => { setName(e.target.value); setError(''); setFree(''); }} />
      {error && <p className="error" role="alert">{error}{free && <> <button type="button" className="link" onClick={() => { setName(free); enter(free); }}>{tr(`Take “${free}”`, `Взять «${free}»`)}</button></>}</p>}
      <Main disabled={!ok} onClick={() => enter()}>{tr("Enter game", "Войти в игру")}</Main>
    </div></form></Page>;
}

function Game({s, lost, send, leave}: {s: Live; lost: boolean; send: (m: object) => void; leave: () => void}) {
  const {user, refresh} = useSession();
  const go = useNavigate();
  const wide = useWide();
  const [table, setTable] = useState(false), [missedOpen, setMissed] = useState(false);
  const me = s.me!;
  const over = s.phase === 'final' && !!s.revealed;
  // A tap is seen at once, also on a slow network. What the server says next is what counts.
  const [sent, setSent] = useState(-1), sending = sent === s.at && me.choice === null;
  const answer = (choice: number | number[]) => { setSent(s.at); send({t: 'answer', i: s.i, choice}); };
  const waitingForOthers = s.phase === 'question' && (me.choice !== null || sending);
  const playing = s.phase === 'question' && !waitingForOthers;
  const inGame = s.phase === 'countdown' || s.phase === 'question' || s.phase === 'result';
  const mobileResult = !wide && !lost && !s.paused && (waitingForOthers || s.phase === 'result');
  const canOpenTable = over || mobileResult;
  const tableOpen = table && canOpenTable;
  const leaderboard = tr("Leaderboard", "Рейтинг");
  useHush(true);
  useEffect(() => { if (over && user) refresh(); }, [over]);
  useEffect(() => {
    if (!canOpenTable) setTable(false);
  }, [canOpenTable]);
  const left = useLeft(s);
  const [ask, setAsk] = useState(false);
  useBackStep(s.phase !== 'final', () => setAsk(true));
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
    const f = (e: KeyboardEvent) => { const n = Number(e.key) - 1; if (playing && !test && !ask && !lost && !s.paused && n >= 0 && n < s.q!.options.length) answer(n); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const exit = <IconButton label={tr("Leave game", "Выйти из игры")} icon={Xmark} onClick={() => (s.phase === 'final' ? leave() : setAsk(true))} />;
  const dialog = <Ask open={ask} title={tr("Leave game?", "Выйти из игры?")} yes={tr("Leave", "Выйти")} no={tr("Stay", "Остаться")} onYes={leave} onNo={() => setAsk(false)} />;
  if (s.phase === 'lobby' && !lost && !s.paused) {
    return <div className="page focus quiz game big in-lobby"><div className="col"><PlayerLobby s={s} exit={exit} />{dialog}</div></div>;
  }
  const head = <header className="head">
    {exit}
    {s.phase === 'question' && !lost && <QuestionTimer left={Math.ceil(left / 1000)} seconds={s.seconds} />}
    {inGame && <><Steps i={s.i + 1} n={s.n} /><span className="count">{`${s.i + 1}/${s.n}`}</span></>}</header>;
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
  else if (test && (playing || (s.phase === 'result' && !me.waits))) body = <TestQuestionView live key={s.i} q={test} picks={picks} onPicks={(list) => setPicked({i: s.i, list})} send={(choice) => { if (!ask) answer(choice); }}
    result={s.phase === 'result' ? {correct: s.correct as number[], explanation: s.explanation ?? '', choice: me.choice as number[] | null} : undefined}>{s.phase === 'result' ? <p className="wait-host">{POINTS_BETWEEN && <><Points plus n={me.gained} size={20} /> · {place(me.place)} {tr("place", "место")} · </>}{tr("Waiting for host…", "Ждём ведущего…")}</p> : undefined}</TestQuestionView>;
  else if (playing) body = <><Asked q={s.q!} /><div className="answers">
    <div className={s.q!.options.some(o => o.image) ? 'opts pics live' : 'opts live'}>{s.q!.options.map((o, i) => {
      const label = o.text ?? tr('Picture ', 'Фото ') + (i + 1);
      return <ZoomChoice key={i} src={o.image} alt={label}>
        <button type="button" className={`opt ${OPTION[i][1]}`} aria-label={label} onClick={() => answer(i)}>
          <i><Icon data={OPTION[i][0]} size={28} /></i>{o.image ? <Pic src={o.image} /> : <span className="grow" lang={langOf(o.text ?? '')}>{soft(o.text)}</span>}
        </button>
      </ZoomChoice>;
    })}</div>
  </div></>;
  else if (waitingForOthers) body = <div className="center"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={72} mood="thinking" /><strong className="score">{`${Math.min(s.count, s.answered + (sending ? 1 : 0))} / ${s.count}`}</strong><p className="note">{tr("Waiting for others…", "Ждём остальных…")}</p></div>;
  else if (s.phase === 'result' && me.waits) body = <div className="center"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={120} /><h2>{me.name}</h2><p className="note">{tr('Waiting for the next question…', 'Ждём следующий вопрос…')}</p></div>;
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
  else { body = <div className="center"><div className="sum"><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={120} mood={me.right * 2 >= s.n ? 'victory' : 'sad'} /><b>{me.name}</b></div><div className="fin"><strong className="score place">{place(me.place)}</strong>{!!s.table?.length && <p className="note">{tr(`place of ${s.table.length}`, `место из ${s.table.length}`)}</p>}<Points n={me.score} size={24} /><p className="note"><Icon data={Check} size={16} /> {`${me.right} / ${s.n}`}</p></div></div>;
    foot = <>{s.wrong!.length > 0 && <Main onClick={() => go('/study', {state: {local: {cards: s.wrong}}})}>{tr("Study mistakes", "Разобрать ошибки")}</Main>}{!!s.missed?.length && <Main onClick={() => setMissed(true)}>{tr("Review mistakes", "Разобрать ошибки")}</Main>}<Second onClick={() => setTable(true)}>{leaderboard}</Second></>; }
  const size = s.phase === 'final' && s.revealed ? 'big res game-res' : !playing && s.phase !== 'countdown' ? 'big calm-game' : playing && s.q!.options.some((o) => o.image) ? 'mid' : playing ? 'big side' : 'big';
  const testView = test && !lost && !s.paused && (playing || (s.phase === 'result' && !me.waits));
  return <div className={`page focus ${testView ? 'test-game' : `quiz game ${lost || s.paused ? 'big calm-game' : size}`}`}><div className="col">{header}
    {!test && playing && !lost && !s.paused && <NameInstruction q={s.q!} />}
    <main>{body}</main>{foot && <div className="foot stack">{foot}</div>}
    {dialog}
    {!!s.missed?.length && <Panel tall open={missedOpen} title={tr('Mistakes', 'Ошибки')} onClose={() => setMissed(false)}><AnswerRows rows={s.missed.map((x) => quizRow(x.i, x.q, x.q.correct, x.choice, false, x.q.explanation))} /></Panel>}
    <Panel tall open={tableOpen} title={leaderboard} onClose={() => setTable(false)}>
      {s.table?.length ? <ol className="table">{s.table.map((p) => <li key={p.id} ref={p.id === me.id ? row : undefined} className={p.id === me.id ? 'me' : ''} aria-current={p.id === me.id ? 'true' : undefined}><span>{p.place}</span><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={34} /><b className="grow">{p.name}</b><Points n={p.score} size={16} /></li>)}</ol>
        : <p className="note">{tr("The leaderboard will appear after the first question.", "Рейтинг появится после первого вопроса.")}</p>}
    </Panel></div></div>;
}
