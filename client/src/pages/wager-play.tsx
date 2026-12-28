import {useEffect, useMemo, useState, type CSSProperties} from 'react';
import {useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {copyAndSay} from '../copy.ts';
import qrcode from 'qrcode-generator';
import type {WagerClue} from '../../../shared/wagerBoard.ts';
import {OPENING_SCORE, PICKS, STEP, WagerGame, wagerLimit} from '../../../shared/wagerGame.ts';
import type {Action, WagerView} from '../../../shared/wagerGame.ts';
import {api, beep, prepareSound, store} from '../api.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {Check, ChevronLeft, CircleQuestion, Copy, DiamondExclamation, Flag, Molecule, Persons, RoundFlask, ShieldCheck, Xmark} from '../icons.ts';
import {Ask, Avatar, Failed, IconButton, Main, OPTION, Page, Panel, Points, Second, Waiting, fmt, setTitle, useHush, useLoad, useSession, soft} from '../ui.tsx';
import {Asked} from './play.tsx';
import {QuestionReview} from './question-review.tsx';
import type {WagerRoom} from './wager.tsx';
import {useBackStep} from '../trail.ts';
import './wager.css';

const title = () => tr('All in', 'Ва-банк');
const waiting = () => tr('Waiting for the host…', 'Ждём ведущего…');
const nameOfRound = (i: number) => i === PICKS ? tr('Final', 'Финал') : tr(`Question ${i + 1} of ${PICKS}`, `Вопрос ${i + 1} из ${PICKS}`);
const delta = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n));
type Send = (action: Action) => void;

export default function Game({room}: {room?: WagerRoom}) {
  useHush(true);
  const [round, setRound] = useState(0);
  return room ? <Match room={room} view={room.s.wager} send={room.send} leave={room.leave} />
    : <Practice key={round} replay={() => setRound(round + 1)} />;
}

function Practice({replay}: {replay: () => void}) {
  const {user} = useSession();
  const go = useNavigate();
  const id = user!.id;
  const {data: game, slow, error, again} = useLoad(async () => {
    const {clues} = await api<{clues: WagerClue[]}>('/api/wager');
    return new WagerGame(clues, [user!]);
  }, String(id));
  const [view, setView] = useState<WagerView>();
  if (!game) return <Page title={title()} back="/settings">{error ? <Failed error={error} again={again} /> : <Waiting slow={slow} />}</Page>;
  const send: Send = action => {
    if (action.t === 'again') return replay();
    if (action.t === 'cancel') game.cancelPick();
    else game.act(action.t === 'next' ? 'host' : id, action, [id]);
    setView(game.snapshot(id));
  };
  return <Match view={view ?? game.snapshot(id)} send={send} leave={() => go('/settings', {replace: true})} />;
}

function Rules() {
  return <div className="stake-rules">
    <p>{tr(`Start with ${fmt(OPENING_SCORE)} points. Pick ${PICKS} questions, then play the final.`,
      `У вас ${fmt(OPENING_SCORE)} очков. Выберите на поле ${PICKS} вопросов, затем сыграйте финал.`)}</p>
    <p>{tr('The price is your minimum wager. Before you see the question, you can raise it up to your whole score. If you have less than the price, you can still play for that price.',
      'Минимальная ставка равна цене вопроса. Пока вопрос скрыт, можно поставить хоть все очки. Минимальная ставка доступна даже при отрицательном счёте.')}</p>
    <p>{tr('A correct answer wins your stake. A wrong or missing answer loses it. Your score can go below zero.',
      'Ответите верно — получите столько очков, сколько поставили. Ошибётесь или не ответите — потеряете ставку.')}</p>
    <p>{tr('In a room, everyone wagers in secret. The first player to answer correctly picks next. The host can also choose a question.',
      'В комнате все делают ставки втайне друг от друга. Следующий вопрос выбирает тот, кто первым ответил верно. Ведущий тоже может выбрать вопрос.')}</p>
  </div>;
}

/** The host's screen is read from the back rows: on a big window everything grows, as in the other games. */
function useScale(on: boolean) {
  const at = () => (on ? Math.min(3, Math.max(1, Math.min(innerWidth / 1280, innerHeight / 720))) : 1);
  const [z, setZ] = useState(at);
  useEffect(() => { const f = () => setZ(at()); f(); addEventListener('resize', f); return () => removeEventListener('resize', f); }, [on]);
  return z;
}

function Match({room, view: v, send, leave}: {room?: WagerRoom; view?: WagerView | null; send: Send; leave: () => void}) {
  const {user} = useSession();
  const [ask, setAsk] = useState(false);
  const [help, setHelp] = useState(false);
  const solo = !room, host = !!room?.host;
  const lost = room?.lost || room?.s.paused;
  const me = v?.me, phase = v?.phase;
  const start = solo && v?.i === 0 && phase === 'board';
  const sound = user?.sound ?? true;
  const act: Send = m => {
    if (sound && (m.t === 'pick' || m.t === 'bet')) prepareSound();
    send({...m, i: v?.i});
  };
  useEffect(() => { setTitle(title()); }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (phase === 'result' && me?.gained) beep(me.gained > 0 ? 'ok' : 'no', sound);
    if (phase === 'final') beep('end', sound);
  }, [phase, v?.i]);

  const rules = tr('How to play', 'Как играть');
  const exit = start || phase === 'final' || (host && !v && room.s.count === 0);
  useBackStep(!exit, () => setAsk(true));
  const z = useScale(host);
  return <div className="stakes" style={{'--z': z} as CSSProperties}>
    <header className="stake-bar">
      <IconButton icon={start ? ChevronLeft : Xmark} label={start ? tr('Back', 'Назад') : tr('Leave game', 'Выйти из игры')} onClick={() => exit ? leave() : setAsk(true)} />
      <h1>{title()}</h1>
      <button className="link" type="button" aria-label={rules} onClick={() => setHelp(true)}><Icon data={CircleQuestion} size={20} /><span>{rules}</span></button>
      {me && <div className="stake-score"><Points n={me.score} size={24} /><Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={36} /></div>}
      {room && !me && <span className="stake-score"><Icon data={Persons} size={22} />{room.s.count}</span>}
    </header>
    <main key={phase + '-' + v?.i} className="stake-stage">
      {lost ? <p role="status">{tr('Reconnecting…', 'Восстанавливаем связь…')}</p>
        : !v ? <Lobby room={room!} />
        : phase === 'board' ? <Board v={v} act={act} solo={solo} />
        : phase === 'bet' ? <Bet v={v} act={act} solo={solo} />
        : phase === 'question' ? <Question v={v} act={act} solo={solo} />
        : phase === 'result' ? <Result v={v} act={act} solo={solo} />
        : <Final v={v} act={act} solo={solo} leave={leave} />}
    </main>
    <Panel open={help} onClose={() => setHelp(false)} title={rules}><Rules /></Panel>
    <Ask open={ask} title={host ? tr('End the game for everyone?', 'Завершить игру для всех?') : tr('Leave the game?', 'Выйти из игры?')}
      yes={tr('Leave', 'Выйти')} no={tr('Stay', 'Остаться')} onYes={leave} onNo={() => setAsk(false)} />
  </div>;
}

function Lobby({room: {s, host, send}}: {room: WagerRoom}) {
  const url = `${location.origin}/join/${s.pin}`;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const qr = useMemo(() => {
    if (!host || local) return '';
    const q = qrcode(0, 'M');
    q.addData(url); q.make();
    return q.createSvgTag({cellSize: 4, margin: 0, scalable: true});
  }, [url, host, local]);
  if (!host) return <div className="stake-compact">
    <Avatar n={s.me!.avatar} avatarNumber={s.me!.avatarNumber} size={100} />
    <h2>{s.me!.name}</h2><p className="note">{waiting()}</p>
    <Rules />
  </div>;
  return <div className="stake-compact">
    {local ? <>
      <h2>{tr('Host screen', 'Экран ведущего')}</h2>
      <p className="note">{tr('This room runs on this computer. Use another tab for the player, or another browser to join as a guest.',
        'Для теста на этом компьютере войдите в игру в новой вкладке. Можно также ввести код в другом браузере.')}</p>
      <a href={url} target="_blank" rel="noopener" className="link">{tr('Play in a new tab', 'Войти игроком в новой вкладке')}</a>
    </> : <>
      <h2>{tr('Join on your phone', 'Подключайтесь с телефона')}</h2>
      <div className="stake-qr" dangerouslySetInnerHTML={{__html: qr}} />
      <button type="button" className="link" aria-label={tr('Copy the link to the game', 'Скопировать ссылку на игру')} title={tr('Copy the link to the game', 'Скопировать ссылку на игру')} onClick={() => void copyAndSay(url)}>{location.host}/join<Icon data={Copy} size={18} /></button>
    </>}
    <strong className="stake-amount">{s.pin!.slice(0, 3)} {s.pin!.slice(3)}</strong>
    <div className="stake-seats">{s.players!.map(p => <span key={p.id}><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={32} />{p.name}</span>)}</div>
    <Main disabled={!s.count} onClick={() => send({t: 'start'})}>{tr('Start game', 'Начать игру')}</Main>
  </div>;
}

function CreateRoom() {
  const go = useNavigate();
  const {online} = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function create() {
    setBusy(true);
    try {
      const {pin, key} = await api<{pin: string; key: string}>('/api/wager', 'POST', {});
      store.set(`host-${pin}`, key);
      go(`/host/${pin}`, {state: {wager: true}});
    } catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); }
  }
  return <div className="stake-create">
    <Second disabled={busy || !online} onClick={create}><Icon data={Persons} size={20} />{tr('Host a game', 'Создать комнату')}</Second>
    {error && <p className="error" role="alert">{error}</p>}
  </div>;
}

interface TurnProps {v: WagerView; act: Send; solo: boolean}
const topicIcons = [Molecule, RoundFlask, DiamondExclamation, ShieldCheck];

function Board({v, act, solo}: TurnProps) {
  const mine = v.me?.id === v.picker;
  const picker = v.standings.find(p => p.id === v.picker)!;
  return <div className="stake-board">
    <div className="stake-heading">
      <h2>{mine ? tr('Pick a topic and price', 'Выберите тему и цену') : tr(`${picker.name} picks next`, `Выбирает ${picker.name}`)}</h2>
      <span>{nameOfRound(v.i)} <Icon data={Flag} size={20} /></span>
    </div>
    <div className="stake-grid">
      {topicIcons.map((icon, row) => {
        const cells = v.board.slice(row * 5, row * 5 + 5);
        const topic = cells[0].topic;
        return <section key={topic} aria-label={topic}>
          <h3><Icon data={icon} size={32} /><span>{soft(topic)}</span></h3>
          {cells.map(({price, used}, col) => <button key={price} type="button" disabled={used || (!!v.me && !mine)}
            data-used={used} aria-label={topic + ', ' + price + (used ? tr(', played', ', сыграно') : '')}
            onClick={() => act({t: 'pick', cell: row * 5 + col})}>{used ? <Icon data={Check} size={24} /> : price}</button>)}
        </section>;
      })}
    </div>
    <div className="stake-below">
      <p>{solo ? tr('Your wager starts at the price. Raise it before you see the question.', 'Цена — минимальная ставка. Её можно повысить до открытия вопроса.')
        : !v.me ? tr('As host, you can also pick any available question.', 'Как ведущий вы тоже можете выбрать любой свободный вопрос.')
        : mine ? tr('Everyone wagers on the question you choose.', 'Все сделают ставки на выбранный вами вопрос.')
        : tr('Get ready to wager.', 'Приготовьтесь сделать ставку.')}</p>
      {solo && !v.i && <CreateRoom />}
    </div>
  </div>;
}

function Bet({v, act, solo}: TurnProps) {
  const {topic, price} = v.clue!;
  const {me} = v;
  const [amount, setAmount] = useState(price);
  const [confirm, setConfirm] = useState(false);
  const limit = wagerLimit(price, me?.score ?? 0);
  const final = v.i === PICKS;
  const betLabel = tr('Your wager', 'Ваша ставка');
  return <section className={me?.bet === null ? 'stake-compact stake-making' : 'stake-compact'}>
    <span className="stake-kicker">{nameOfRound(v.i)}</span>
    <h2>{topic}{!final && ' · ' + price}</h2>
    {!me || me.bet !== null ? <>
      {me && <p>{tr('Wager accepted', 'Ставка принята')} · <b>{fmt(me.bet!)}</b></p>}
      <p role="status">{`${tr('Bets placed', 'Сделали ставку')} · ${v.ready} / ${v.total}`}</p>
      {!me ? <>
        <p className="note">{tr('The question opens automatically when everyone has wagered.', 'Вопрос откроется, когда все сделают ставки.')}</p>
        <Second disabled={!v.ready} onClick={() => setConfirm(true)}>{tr('Open question now', 'Открыть вопрос сейчас')}</Second>
        <Ask open={confirm} title={tr('Close betting now?', 'Завершить приём ставок?')}
          note={tr('Players without a wager will sit this one out.', 'Игроки без ставки пропустят вопрос.')}
          yes={tr('Open', 'Открыть')} no={tr('Wait', 'Подождать')} onYes={() => act({t: 'open'})} onNo={() => setConfirm(false)} />
      </> : <p className="note">{tr('Waiting for the others…', 'Ждём остальных…')}</p>}
    </> : <>
      <div className="stake-bid">
        <b>{final && !solo ? tr('Secret wager', 'Тайная ставка') : betLabel}</b>
        <div className="stake-stepper">
          <button type="button" aria-label={tr('Decrease wager', 'Уменьшить ставку')} disabled={amount === price} onClick={() => setAmount(amount - STEP)}>−</button>
          <strong className="stake-amount" aria-live="polite">{fmt(amount)}</strong>
          <button type="button" aria-label={tr('Increase wager', 'Увеличить ставку')} disabled={amount === limit} onClick={() => setAmount(amount + STEP)}>+</button>
        </div>
        {limit > price ? <>
          <input type="range" min={price} max={limit} step={STEP} value={amount} aria-label={betLabel} onChange={e => setAmount(e.target.valueAsNumber)} />
          <div className="row">
            <button type="button" onClick={() => setAmount(price)}>{tr('Minimum', 'Минимум')} · {price}</button>
            <button type="button" onClick={() => setAmount(limit)}>{title()} · {fmt(limit)}</button>
          </div>
        </> : <p>{tr('Only the minimum wager is available.', 'Сейчас доступна только минимальная ставка.')}</p>}
      </div>
      <div className="stake-outcomes">
        <span>{tr('If correct', 'Если верно')}<b>{fmt(me.score + amount)}</b></span>
        <span>{tr('If wrong', 'Если неверно')}<b>{fmt(me.score - amount)}</b></span>
      </div>
      <Main onClick={() => act({t: 'bet', amount})}>{tr('Wager', 'Поставить')} {fmt(amount)}</Main>
      {solo && !final && <button className="link" type="button" onClick={() => act({t: 'cancel'})}>{tr('Change question', 'Выбрать другой вопрос')}</button>}
    </>}
  </section>;
}

function Question({v, act, solo}: TurnProps) {
  const {me, clue} = v, q = v.q!;
  const playing = me && me.bet !== null && me.choice === null;
  const [confirm, setConfirm] = useState(false);
  return <section className="stake-board">
    <div className="stake-heading">
      <h2>{clue!.topic}</h2>
      <span>{me?.bet ? tr('Wager', 'Ставка') + ' · ' + fmt(me.bet) : nameOfRound(v.i)}</span>
    </div>
    <div className="stake-split">
      <Asked q={q} />
      <div className="opts live">{q.options.map(({text}, choice) =>
        <button key={choice} type="button" className={`opt ${OPTION[choice][1]}`} disabled={!playing} data-mine={choice === me?.choice || undefined}
          onClick={() => act({t: 'answer', choice})}>
          <i><Icon data={OPTION[choice][0]} size={24} /></i>
          <span className="grow">{text}</span>
          {choice === me?.choice && <Icon data={Check} size={22} />}
        </button>)}</div>
    </div>
    {!solo && <div className="stake-below">
      <p role="status">{me?.bet === null ? tr('No wager this turn', 'Вы пропускаете вопрос')
        : me && !playing ? tr('Answer received', 'Ответ принят') : tr('Answered', 'Ответили')} · {v.ready} / {v.total}</p>
      {!me && <div className="stake-create">
        <Second onClick={() => setConfirm(true)}>{tr('Close answers', 'Завершить приём ответов')}</Second>
        <Ask open={confirm} title={tr('Reveal the answer now?', 'Открыть ответ сейчас?')}
          note={tr('Anyone who has not answered will lose their wager.', 'Кто не успел ответить, потеряет ставку.')}
          yes={tr('Reveal', 'Открыть')} no={tr('Wait', 'Подождать')} onYes={() => act({t: 'reveal'})} onNo={() => setConfirm(false)} />
      </div>}
    </div>}
  </section>;
}

function Scores({v}: {v: WagerView}) {
  return <ol className="stake-table" aria-label={tr('Standings', 'Рейтинг')}>
    {v.standings.map(p => <li key={p.id} className={p.id === v.me?.id ? 'mine' : ''}>
      <span>{p.place}</span><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={32} />
      <b className="grow">{p.name}</b>
      {v.phase === 'result' && <b className={p.gained > 0 ? 'gain' : p.gained < 0 ? 'loss' : ''}>{delta(p.gained)}</b>}
      <Points n={p.score} size={18} />
    </li>)}
  </ol>;
}

function Result({v, act, solo}: TurnProps) {
  const {me} = v;
  const next = v.i === PICKS ? tr('Show results', 'Показать итоги') : v.i === PICKS - 1 ? tr('Go to the final', 'Перейти к финалу') : tr('Back to the board', 'К игровому полю');
  return <div className="stake-split">
    <QuestionReview s={v} />
    <div className="stake-compact">
      {me && <>
        <Avatar n={me.avatar} avatarNumber={me.avatarNumber} size={solo ? 96 : 56} mood={me.gained > 0 ? 'victory' : me.gained < 0 ? 'sad' : undefined} />
        <h2 role="status">{me.bet === null ? tr('No wager', 'Без ставки') : me.choice === null ? tr('No answer', 'Нет ответа')
          : me.gained > 0 ? tr('Correct!', 'Верно!') : tr('Incorrect', 'Неверно')}</h2>
        {!!me.gained && <strong className={`stake-amount ${me.gained > 0 ? 'gain' : 'loss'}`}>{delta(me.gained)}</strong>}
        {me.choice !== null && me.gained < 0 && <p className="note">{tr('Your answer', 'Ваш ответ')} — {v.q!.options[me.choice].text}</p>}
      </>}
      {!me && <h2>{tr('Standings', 'Рейтинг')}</h2>}
      {!solo && <Scores v={v} />}
      {!me || solo ? <Main onClick={() => act({t: 'next'})}>{next}</Main> : <p className="note">{waiting()}</p>}
    </div>
  </div>;
}

function Final({v, act, solo, leave}: TurnProps & {leave: () => void}) {
  const best = v.standings[0], tie = v.standings[1]?.place === 1;
  return <section className="stake-compact">
    <span className="stake-kicker">{tr('Game over', 'Итоги игры')}</span>
    {!tie && <Avatar n={best.avatar} avatarNumber={best.avatarNumber} mood={solo && best.score < OPENING_SCORE ? 'sad' : 'victory'} size={120} />}
    {!solo && <h2>{tie ? tr('First place is shared', 'Ничья за первое место') : tr(`${best.name} wins!`, `Победитель — ${best.name}`)}</h2>}
    <strong className="stake-amount"><Points n={best.score} size={40} /></strong>
    {solo ? <p>{tr(`${best.right} of ${PICKS + 1} correct`, `Верных ответов: ${best.right} из ${PICKS + 1}`)}</p> : <Scores v={v} />}
    {(solo || !v.me) && <Main onClick={() => act({t: 'again'})}>{tr('Play again', 'Сыграть ещё раз')}</Main>}
    <Second onClick={leave}>{solo ? tr('Close', 'Закрыть') : tr('Leave room', 'Выйти из комнаты')}</Second>
  </section>;
}
