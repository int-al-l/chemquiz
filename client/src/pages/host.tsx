import {CardPicker, type Selection, deckKey} from './card-picker.tsx';
import {ZoomPic} from '../zoom.tsx';
import {currentLabels, tr, LanguageSwitch} from '../i18n.tsx';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {useLocation, useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, ChevronLeft, Persons, Xmark} from '../icons.ts';
import qrcode from 'qrcode-generator';
import type {Mode} from '../../../shared/quiz.ts';
import {api, beep, prepareSound, store} from '../api.ts';
import {WARNING_SECONDS} from '../playTimer.ts';
import {useLeft, useLive} from '../live.ts';
import type {Live, Row} from '../live.ts';
import {AnswerSymbol, Ask, Avatar, Countdown, DeckTiles, Failed, groupsOf, IconButton, KindTabs, Main, OPTION, Page, Points, QuestionTimer, Second, Segments, Stage, Steps, Tile, Waiting, useDecks, useHush, useSession} from '../ui.tsx';
import {BoardResult, optionsClass} from './board-result.tsx';
import {TestChoice, TestCount, TestSeconds, TestSetup, usePlayable} from './test-play.tsx';
import type {LibraryKind} from '../ui.tsx';
import {Wager} from './wager.tsx';
import {ModePicker, NameInstruction, PlayCount, PlayNote, playCheck} from './play.tsx';

const ALL = 9999;
export function Host() {
  const go = useNavigate();
  const {online} = useSession();
  const l = useDecks();
  const [selection, setSelection] = useState<Selection>();
  const [small, setSmall] = useState(() => innerWidth < 640);
  useEffect(() => { const f = () => setSmall(innerWidth < 640); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  const [s, setS] = useState(() => store.get<{decks: string[]; mode: Mode; count: number; seconds: number; kind?: LibraryKind; test?: string}>('host', {decks: [], mode: 'mix', count: 10, seconds: 20}));
  const tests = usePlayable(null);
  const [quizCount, setQuizCount] = useState(0);
  const [error, setError] = useState('');
  const title = tr("Host a game", "Создать игру");
  useEffect(() => { document.title = `${title} · OdanQuiz`; }, [title]);
  if (small) {
    const link = `${location.origin}/host`;
    return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><Tile kind="host" size={96} /><h2>{tr("Open on a big screen", "Откройте игру на большом экране")}</h2><input className="field" readOnly aria-label={tr("Link", "Ссылка")} value={link} onFocus={(e) => e.target.select()} />
      <Main onClick={async () => { try { if (navigator.share) await navigator.share({title: 'OdanQuiz', url: link}); else await navigator.clipboard.writeText(link); } catch { /* closed by the person */ } }}>{tr("Send link", "Отправить ссылку")}</Main></div></Page>;
  }
  const all = [...(l.data?.mine ?? []), ...(l.data?.explore ?? [])];
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const key = deckKey(chosen);
  const subset = selection?.key === key ? selection : undefined;
  const picker = chosen.length > 0 && <CardPicker key={key} decks={chosen} value={subset} change={setSelection} />;
  const check = playCheck(subset?.briefs ?? chosen, s.mode), total = check.can;
  const quizzes = tests.lists ? [...tests.lists.mine, ...tests.lists.groups, ...tests.lists.explore] : [];
  const test = s.kind === 'tests' ? quizzes.find((x) => x.id === s.test) ?? quizzes[0] : undefined;
  const create = async () => {
    try {
      store.set('host', s);
      const r = await api<{pin: string; key: string}>('/api/live', 'POST', test ? {test: test.id, count: quizCount || undefined, seconds: s.seconds} : {only: subset?.ids, decks: chosen.map((d) => d.id), mode: s.mode, count: s.count === ALL ? total : Math.min(s.count, total), seconds: s.seconds});
      store.set(`host-${r.pin}`, r.key); go(`/host/${r.pin}`);
    } catch (e) { setError(currentLabels().errorText(e as Error)); }
  };
  const tabs = <KindTabs value={s.kind ?? 'decks'} onChange={(kind) => { setError(''); setS({...s, kind}); }} />;
  const start = <div className="create">{error && <p className="error" role="alert">{error}</p>}<Main disabled={!(test ?? total) || !online} onClick={() => void create()}>{tr("Create game", "Создать игру")}</Main></div>;
  return <Stage className="host-setup" minZoom={1}><header><IconButton label={tr("Back", "Назад")} icon={ChevronLeft} size={28} onClick={() => go('/multiplayer')} /><h1>{tr("Host a game", "Провести игру")}</h1><LanguageSwitch /></header>{s.kind === 'tests' ? <main className="tests-host"><div className="decks-side">{tabs}<div className="decks-list">{tests.error && !tests.data ? <Failed error={tests.error} again={tests.again} /> : !tests.lists ? <Waiting slow={tests.slow} /> : <TestChoice lists={tests.lists} value={test} onChange={(id) => {setQuizCount(0); setS({...s, test: id});}} />}</div></div>
    {test && <TestSetup test={test}><TestCount test={test} value={quizCount} onChange={setQuizCount} /><TestSeconds value={s.seconds} onChange={(seconds) => setS({...s, seconds})} />{start}</TestSetup>}</main> : l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <main>
    <DeckTiles groups={groupsOf(l.data)} value={s.decks} onChange={(decks) => { setError(''); setS({...s, decks}); }} size={64} top={tabs} />
    <div className="setup"><div className="host-options">{check.can < check.total && <section className="host-check"><PlayCount c={check} /><PlayNote c={check} /></section>}{picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} />
      <section><h2>{tr("Questions", "Вопросы")}</h2><Segments key={total} label={tr("Questions", "Вопросы")} value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, tr("All", "Все")] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} /></section>
      <section><h2>{tr("Seconds per question", "Секунд на вопрос")}</h2><Segments label={tr("Seconds per question", "Секунд на вопрос")} value={s.seconds} options={[[10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(seconds) => setS({...s, seconds})} /></section>
    </div>
      {start}</div></main>}</Stage>;
}

export function Board() {
  const {user, refresh} = useSession();
  // The big screen is for everybody: the host sees a new avatar after leaving the game.
  useHush(true);
  useEffect(() => () => { if (user) refresh(); }, []);
  const pin = useParams().pin!;
  const go = useNavigate();
  const key = store.get(`host-${pin}`, '');
  const [gone, setGone] = useState('');
  const [ask, setAsk] = useState(false);
  const live = useLive({t: 'host', pin, key}, (m) => { if (m.t === 'moved') setGone(tr("This game is on another screen", "Игра открыта на другом экране")); if (m.t === 'error' || m.t === 'ended') setGone(tr("The game is over", "Игра окончена")); });
  const s = live.state;
  const route = useLocation();
  const wager = s ? 'wager' in s : !!route.state?.wager;
  const left = useLeft(wager ? null : s);
  const secondsLeft = Math.ceil(left / 1000);
  const sound = user?.sound ?? true;
  const lastTick = useRef(WARNING_SECONDS + 1);
  useEffect(() => {
    if (s?.phase !== 'question') {
      lastTick.current = WARNING_SECONDS + 1;
      return;
    }
    // A new server snapshot or reconnect can show the same second again.
    if (live.line !== 'open' || s.paused || secondsLeft < 1 || secondsLeft >= lastTick.current) return;
    lastTick.current = secondsLeft;
    beep('tick', sound);
  }, [s?.phase, s?.paused, live.line, secondsLeft, sound]);
  if (gone && wager) return <Page title={tr('All in', 'Ва-банк')} back="/settings"><div className="center"><h2>{gone}</h2><Main to="/settings">{tr('Back to settings', 'В настройки')}</Main></div></Page>;
  if (gone) return <Stage><div className="board-mid"><h1>{gone}</h1><Main to="/host">{tr("Host a game", "Провести игру")}</Main></div></Stage>;
  if (!s) return <Stage />;
  if ('wager' in s) {
    const leave = () => { live.send({t: 'leave'}); store.del(`host-${pin}`); go('/settings', {replace: true}); };
    return <Wager room={{s, lost: live.line === 'lost', send: live.send, leave, host: true}} />;
  }
  if (live.line === 'lost') return <Stage><div className="board-mid"><span className="round amber big spin"><Icon data={AntennaSignal} size={72} /></span><h1 role="status">{tr("Reconnecting…", "Восстанавливаем связь…")}</h1></div></Stage>;
  const leave = () => { live.send({t: 'leave'}); store.del(`host-${pin}`); go('/multiplayer', {replace: true}); };
  const dialog = <Ask open={ask} title={tr("Leave game?", "Покинуть игру?")} yes={tr("Leave", "Выйти")} no={tr("Stay", "Остаться")} onYes={leave} onNo={() => setAsk(false)} />;
  if (s.phase === 'lobby') return <><Lobby s={s} start={() => {
    if (sound) prepareSound();
    live.send({t: 'start'});
  }} close={() => (s.count ? setAsk(true) : leave())} />{dialog}</>;
  if (s.phase === 'final') return <Final s={s} again={() => live.send({t: 'again'})} close={leave} />;
  const head = (extra?: ReactNode) => <header>
    <IconButton className="cross plain" size={32} label={tr("Leave game", "Покинуть игру")} icon={Xmark} onClick={() => setAsk(true)} />
    {s.phase === 'question' && <QuestionTimer left={secondsLeft} seconds={s.seconds} iconSize={36} />}
    {extra}
    <Steps i={s.i + 1} n={s.n} /><span className="of">{s.i + 1}/{s.n}</span>
  </header>;
  if (s.phase === 'countdown') return <><Stage>{head()}<main className="board-count"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></main></Stage>{dialog}</>;
  const q = s.q!;
  if (s.phase === 'result') return <><Stage><BoardResult header={head} key={s.i} s={s} next={() => live.send({t: 'next', i: s.i})} /></Stage>{dialog}</>;
  const answered = <span aria-label={tr(`${s.answered} of ${s.count} answered`, `Ответили ${s.answered} из ${s.count}`)}><Icon data={Persons} size={36} /> {s.answered} / {s.count}</span>;
  if (q.kind === 'test') return <><Stage>{head()}<main className={`board-test ${q.options.some((o) => o.image) ? 'pics' : ''}`}>
    {q.prompt.text && <h1 className={q.prompt.text.length > 70 ? 'long' : ''}>{q.prompt.text}</h1>}
    <div className="res-main">{q.prompt.image && <div className="res-pic"><ZoomPic src={q.prompt.image} /></div>}
      <div className={optionsClass(q.options)}>{q.options.map((o, i) => <div key={i} className={`res-opt live-answer ${OPTION[i][1]}`}><AnswerSymbol index={i} size={44} />{o.image ? <ZoomPic src={o.image} alt={`${tr('Photo', 'Фото')} ${i + 1}`} /> : o.text}</div>)}</div></div>
    <footer><span>{q.multi && tr('Select all that apply', 'Выберите все верные варианты')}</span>{answered}</footer></main></Stage>{dialog}</>;
  return <><Stage>{head()}
    <NameInstruction q={q} />
      <div className={`board-q ${q.options.some((o) => o.image) ? 'pics' : ''}`}>{q.options.some((o) => o.image) ? <h1>{q.prompt.text}</h1> : <div className="asked">{q.prompt.image ? <ZoomPic src={q.prompt.image} /> : <h1>{q.prompt.text}</h1>}</div>}
        <div className="board-side"><div className="board-opts">{q.options.map((o, i) => <div key={i} className={`opt ${OPTION[i][1]}`}><i><Icon data={OPTION[i][0]} size={44} /></i>{o.image ? <ZoomPic src={o.image} /> : <span>{o.text}</span>}</div>)}</div><footer>{answered}</footer></div></div>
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
  return <span className="seat" style={{'--a': `${angle}deg`, '--t': t} as CSSProperties}><span className="level"><span className="face"><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={56} /></span><b>{p.name}</b></span></span>;
}
function Lobby({s, start, close}: {s: Live; start: () => void; close: () => void}) {
  const {user} = useSession();
  const [big, setBig] = useState(false);
  const url = `${location.origin}/join/${s.pin}`;
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({cellSize: 4, margin: 0, scalable: true}); }, [url]);
  const pin = `${s.pin!.slice(0, 3)} ${s.pin!.slice(3)}`;
  // The first places belong to those who came first; after 43 players new ones take the places in turn.
  const seats = useMemo(() => { const a: (Row | undefined)[] = []; s.players!.forEach((p, i) => { a[i % 43] = p; }); return a; }, [s.players]);
  let at = 0;
  return <Stage className="lobby-board"><div className="orbits" data-static={user?.avatarAnimations === false}>{RINGS.map(([n, r], k) => { const list = seats.slice(at, (at += n)); return list.length ? <Ring key={k} r={r}>{list.map((p, i) => p && <Seat key={p.id} p={p} angle={(360 / (k ? n : Math.max(list.length, 1))) * i} />)}</Ring> : null; })}</div>
    <header><button type="button" className="cross plain" aria-label={tr("Leave game", "Покинуть игру")} onClick={close}><Icon data={Xmark} size={28} /></button><span className="people" aria-label={tr(`${s.count} players`, `Игроков: ${s.count}`)}><Icon data={Persons} size={34} /> {s.count}</span></header>
    <button type="button" className="qr" aria-label={tr("Show the QR code full screen", "Показать QR-код на весь экран")} onClick={() => setBig(true)}><span dangerouslySetInnerHTML={{__html: svg}} /><small>{location.host}/join</small><b>{pin}</b></button>
    <div className="start"><Main disabled={!s.count} onClick={start}>{tr("Start", "Начать")}</Main></div>
    {big && <button type="button" className="qr-full" aria-label={tr("Close the QR code", "Закрыть QR-код")} onClick={() => setBig(false)}><span dangerouslySetInnerHTML={{__html: svg}} /><span><small>{location.host}/join</small><b>{pin}</b></span></button>}</Stage>;
}
function Final({s, again, close}: {s: Live; again: () => void; close: () => void}) {
  const {user} = useSession();
  const [table, setTable] = useState(false);
  const p = s.players!;
  const pod = [p[1], p[0], p[2]];
  return <Stage className="final"><header><button type="button" className="cross plain" aria-label={table ? tr("Back", "Назад") : tr("Leave game", "Покинуть игру")} onClick={() => (table ? setTable(false) : close())}><Icon data={Xmark} size={28} /></button><h1>{table && tr("Leaderboard", "Рейтинг")}</h1><span /></header>
    {table ? <ol className="full-table">{p.map((x) => <li key={x.id}><span>{x.place}</span><Avatar n={x.avatar} avatarNumber={x.avatarNumber} size={32} /><b>{x.name}</b><Points n={x.score} size={18} /></li>)}</ol>
      : <div className="final-split"><div data-static={user?.avatarAnimations === false} className={`podium ${s.revealed ? 'shown' : ''}`}>{pod.map((x, i) => x ? <div key={x.id} className={`step s${[2, 1, 3][i]}`}><Avatar n={x.avatar} avatarNumber={x.avatarNumber} mood="victory" size={i === 1 ? 120 : 92} /><b>{x.name}</b><Points n={x.score} size={24} /><span>{x.place}</span></div> : <div key={i} className="step none" />)}</div>
        <div className={`rest ${s.revealed ? 'on' : ''}`}><ol className="top5">{p.slice(3, 10).map((x) => <li key={x.id}><span>{x.place}</span><Avatar n={x.avatar} avatarNumber={x.avatarNumber} size={40} /><b>{x.name}</b><Points n={x.score} size={22} /></li>)}</ol>
          <div className="two">{p.length > 3 && <Second onClick={() => setTable(true)}>{tr("Leaderboard", "Рейтинг")}</Second>}<Main onClick={again}>{tr("Play again", "Сыграть ещё раз")}</Main></div></div></div>}</Stage>;
}
