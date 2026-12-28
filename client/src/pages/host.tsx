import {copyAndSay} from '../copy.ts';
import {CardPicker, type Selection, deckKey} from './card-picker.tsx';
import {ZoomPic} from '../zoom.tsx';
import {currentLabels, tr, LanguageSwitch, quoted} from '../i18n.tsx';
import {useEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, ReactNode} from 'react';
import {useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {AntennaSignal, ChevronLeft, Copy, FullScreen, Persons, SmallScreen, Xmark} from '../icons.ts';
import qrcode from 'qrcode-generator';
import type {Mode} from '../../../shared/quiz.ts';
import {api, beep, playPlayerJoin, prepareSound, store} from '../api.ts';
import {WARNING_SECONDS} from '../playTimer.ts';
import {BLOCKED, BLOCKED_NOTE, HERE, MOVED, useLeft, useLive} from '../live.ts';
import type {Live, Row} from '../live.ts';
import {useFit} from '../fit.ts';
import {AnswerSymbol, byLength, langOf, soft, Ask, Avatar, Countdown, DeckTiles, Failed, groupsOf, IconButton, KindTabs, Main, OPTION, Page, Panel, QuestionTimer, Segments, setTitle, Stage, Steps, Tile, Waiting, useDecks, useHush, useSession, useWide} from '../ui.tsx';
import {BoardFinal} from './board-final.tsx';
import {RINGS, TURN_MS, hidden, seating} from './lobby-layout.ts';
import {BoardResult, optionsClass} from './board-result.tsx';
import {ChosenQuiz, LeftOut, QuizTiles, TestCount, TestOrder, TestSeconds, usePlayable} from './test-play.tsx';
import type {LibraryKind} from '../ui.tsx';
import {Wager} from './wager.tsx';
import {ChosenDecks, ModePicker, NameInstruction, PlayCount, PlayNote, playCheck} from './play.tsx';
import {useBackStep} from '../trail.ts';
import {Missing} from './missing.tsx';
import {QuestionPicker} from './question-choice.tsx';
import type {Chosen} from './question-choice.tsx';

const ALL = 9999;
export function Host() {
  const go = useNavigate();
  const {online, user} = useSession();
  const l = useDecks();
  const [selection, setSelection] = useState<Selection>();
  // Not innerWidth: Safari makes it smaller when the page is enlarged on a trackpad.
  const small = !useWide();
  // From Play: the deck or the quiz has been chosen there already.
  const [p] = useSearchParams(), quiz = p.get('quiz'), asked = p.get('decks')?.split(',').filter(Boolean);
  const [s, setS] = useState(() => ({...store.get<{decks: string[]; mode: Mode; count: number; seconds: number; kind?: LibraryKind; test?: string; mixed?: boolean}>('host', {decks: [], mode: 'mix', count: 10, seconds: 20}),
    ...(quiz ? {kind: 'tests' as const, test: quiz} : asked && {kind: 'decks' as const, decks: asked})}));
  const tests = usePlayable(quiz);
  const [busy, setBusy] = useState(false);
  const [quizCount, setQuizCount] = useState(0), [picked, setPicked] = useState<Chosen>();
  const [error, setError] = useState('');
  const title = tr("Host a game", "Провести игру");
  useEffect(() => { setTitle(title); }, [title]);
  if (small) {
    const link = `${location.origin}/host${location.search}`;
    return <Page title={tr("Multiplayer", "Мультиплейер")} back="/multiplayer"><div className="center"><Tile kind="host" size={96} /><h2>{tr("Open on a big screen", "Откройте игру на большом экране")}</h2><input className="field" readOnly aria-label={tr("Link", "Ссылка")} value={link} onFocus={(e) => e.target.select()} />
      <Main onClick={async () => { try { if (navigator.share) await navigator.share({title: 'OdanQuiz', url: link}); else await copyAndSay(link); } catch { /* closed by the person */ } }}>{tr("Send link", "Отправить ссылку")}</Main></div></Page>;
  }
  const all = [...(l.data?.mine ?? []), ...(l.data?.explore ?? [])];
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const key = deckKey(chosen);
  const subset = selection?.key === key ? selection : undefined;
  const picker = chosen.length > 0 && <CardPicker key={key} decks={chosen} value={subset} change={setSelection} />;
  const check = playCheck(subset?.briefs ?? chosen, s.mode), total = check.can;
  const quizzes = tests.lists ? [...tests.lists.mine, ...tests.lists.groups, ...tests.lists.explore] : [];
  const lost = tests.lost?.id === s.test ? tests.lost : undefined, test = s.kind === 'tests' ? quizzes.find((x) => x.id === s.test) ?? (lost ? undefined : quizzes[0]) : undefined;
  const only = test && picked?.test === test.id ? picked.ids : undefined;
  const create = async () => {
    if (user?.sound ?? true) prepareSound();
    setBusy(true);
    try {
      store.set('host', s);
      const r = await api<{pin: string; key: string}>('/api/live', 'POST', test ? {test: test.id, only, count: quizCount || undefined, mixed: !!s.mixed, seconds: s.seconds} : {only: subset?.ids, decks: chosen.map((d) => d.id), mode: s.mode, count: s.count === ALL ? total : Math.min(s.count, total), seconds: s.seconds});
      store.set(`host-${r.pin}`, r.key); go(`/host/${r.pin}`);
    } catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); }
  };
  const tabs = <KindTabs value={s.kind ?? 'decks'} onChange={(kind) => { setError(''); setS({...s, kind}); }} />;
  const start = <div className="create">{error ? <p className="error" role="alert">{error}</p> : s.kind !== 'tests' && !chosen.length && !!l.data && <p className="note">{tr('Choose at least one deck', 'Выберите хотя бы одну колоду')}</p>}<Main disabled={!(test ?? total) || !online || busy} onClick={() => void create()}>{tr("Create game", "Создать игру")}</Main></div>;
  return <Stage className="host-setup" minZoom={1}><header><IconButton label={tr("Back", "Назад")} icon={ChevronLeft} size={28} onClick={() => go('/multiplayer')} /><h1>{tr("Host a game", "Провести игру")}</h1><LanguageSwitch /></header>{s.kind === 'tests' ? <main><QuizTiles l={tests} value={test} onChange={(id) => { setQuizCount(0); setS({...s, test: id}); }} size={64} top={tabs} />
    {lost && <div className="setup"><Missing lost={lost} /></div>}{test && <div className="setup"><div className="host-options"><section className="host-check"><ChosenQuiz test={test} /><LeftOut test={test} /></section><QuestionPicker test={test} value={picked} onChange={(v) => { setPicked(v); setQuizCount(0); }} />{!only && <TestCount test={test} value={quizCount} onChange={setQuizCount} />}<TestOrder answers test={test} mixed={!!s.mixed} onChange={(mixed) => setS({...s, mixed})} /><TestSeconds value={s.seconds} onChange={(seconds) => setS({...s, seconds})} /></div>{start}</div>}</main> : l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <main>
    <DeckTiles groups={groupsOf(l.data)} value={s.decks} onChange={(decks) => { setError(''); setS({...s, decks}); }} size={64} top={tabs} />
    <div className="setup"><div className="host-options">{chosen.length > 0 && <section className="host-check"><ChosenDecks chosen={chosen} folders={[...l.data.folders, ...l.data.exploreFolders]}><PlayCount c={check} /></ChosenDecks><PlayNote c={check} /></section>}{picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} />
      <section><h2>{tr("Questions", "Вопросы")}</h2><Segments key={total} label={tr("Questions", "Вопросы")} value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, tr("All", "Все")] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} /></section>
      <section><h2>{tr("Seconds per question", "Секунд на вопрос")}</h2><Segments label={tr("Seconds per question", "Секунд на вопрос")} value={s.seconds} options={[[10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(seconds) => setS({...s, seconds})} /></section>
    </div>
      {start}</div></main>}</Stage>;
}

// How large the texts of a question may be on the board: the longest one decides for all answers.
const ANSWER_SIZES: [number, number][] = [[40, 40], [90, 32], [180, 27], [300, 22], [Infinity, 19]];
const NAME_SIZES: [number, number][] = [[34, 36], [60, 27], [100, 21], [Infinity, 17]];
const ABOUT_SIZES: [number, number][] = [[90, 44], [200, 34], [400, 27], [700, 21], [Infinity, 17]];
/** Up to four answers of a word or two and no photos: they are written large. */
/** The answers of a quiz are large while they are short; long ones have a size of their own in the styles. */
const quizSize = (q: NonNullable<Live['q']>) => {
  const n = Math.max(...q.options.map((o) => (o.text ?? '').length));
  return !shortAnswers(q) && !q.prompt.image && q.options.length <= 4 && n > 0 && n <= 90 ? {fontSize: n <= 40 ? 38 : 32} : undefined;
};
const shortAnswers = (q: NonNullable<Live['q']>) => (!q.prompt.image && q.options.length <= 4 && q.options.every((o) => o.text && o.text.length <= 14) ? 'short' : '');

export function Board() {
  const {user, refresh} = useSession(), narrow = !useWide();
  // The big screen is for everybody: the host sees a new avatar after leaving the game.
  useHush(true);
  useEffect(() => () => { if (user) refresh(); }, []);
  const pin = useParams().pin!;
  const go = useNavigate();
  const key = store.get(`host-${pin}`, '');
  const [gone, setGone] = useState('');
  const [ask, setAsk] = useState(false);
  const sound = user?.sound ?? true;
  const live = useLive({t: 'host', pin, key}, (m) => {
    if (m.t === 'player-joined' && sound) playPlayerJoin();
    if (m.t === 'moved') setGone(MOVED());
    if (m.t === 'error' || m.t === 'ended') setGone(tr("The game is over", "Игра окончена"));
  });
  const s = live.state;
  const route = useLocation();
  const wager = s ? 'wager' in s : !!route.state?.wager;
  useBackStep(!!s && !wager && !gone && s.phase !== 'final', () => setAsk(true));
  useEffect(() => () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); }, []);
  const left = useLeft(wager ? null : s);
  const secondsLeft = Math.ceil(left / 1000);
  // The tubes belong to a game that ended on this screen. After a reload the leaderboard opens at once.
  const played = useRef(false);
  if (s && s.phase !== 'final') played.current = s.phase !== 'lobby';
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
  if (gone && gone === MOVED()) { const here = <Main onClick={() => { setGone(''); live.here(); }}>{HERE()}</Main>;
    return wager ? <Page title={tr('All in', 'Ва-банк')} back="/settings"><div className="center"><h2>{gone}</h2>{here}</div></Page> : <Stage><div className="board-mid"><h1>{gone}</h1>{here}</div></Stage>; }
  if (gone && wager) return <Page title={tr('All in', 'Ва-банк')} back="/settings"><div className="center"><h2>{gone}</h2><Main to="/settings">{tr('Close', 'Закрыть')}</Main></div></Page>;
  // The board is drawn for a big screen: on a phone its only button would be as small as a word.
  if (gone && narrow) return <Page title={tr('Multiplayer', 'Мультиплейер')} back="/multiplayer"><div className="center"><h2>{gone}</h2><Main to="/multiplayer">{tr('Multiplayer', 'Мультиплейер')}</Main></div></Page>;
  if (gone) return <Stage><div className="board-mid"><h1>{gone}</h1><Main to="/host">{tr("Host a game", "Провести игру")}</Main></div></Stage>;
  const lost = live.line === 'lost', back = tr("Reconnecting…", "Восстанавливаем связь…");
  // A wager room shows a lost line itself once it has been drawn.
  if (!s && wager) return <Page title={tr('All in', 'Ва-банк')} back="/settings">{lost ? <div className="center"><span className="round amber spin"><Icon data={AntennaSignal} size={34} /></span><h2 role="status">{live.blocked ? BLOCKED() : back}</h2>{live.blocked && <p className="note">{BLOCKED_NOTE()}</p>}</div> : <Waiting />}</Page>;
  if (lost && !(s && 'wager' in s)) return <Stage><div className="board-mid"><span className="round amber big spin"><Icon data={AntennaSignal} size={72} /></span><h1 role="status">{live.blocked ? BLOCKED() : back}</h1>{live.blocked && <p>{BLOCKED_NOTE()}</p>}</div></Stage>;
  if (!s) return <Stage />;
  if ('wager' in s) {
    const leave = () => { live.send({t: 'leave'}); store.del(`host-${pin}`); go('/settings', {replace: true}); };
    return <Wager room={{s, lost: live.line === 'lost', send: live.send, leave, host: true}} />;
  }
  const leave = () => { live.send({t: 'leave'}); store.del(`host-${pin}`); go('/multiplayer', {replace: true}); };
  const dialog = <Ask open={ask} title={tr("Leave game?", "Выйти из игры?")} yes={tr("Leave", "Выйти")} no={tr("Stay", "Остаться")} onYes={leave} onNo={() => setAsk(false)}
    // There may be no time for the rest of the questions.
    other={s && !('wager' in s) && (s.phase === 'result' ? s.i + 1 < s.n : (s.phase === 'question' || s.phase === 'countdown') && s.i > 0) ? {text: tr('Finish and show the results', 'Завершить и показать итоги'), onClick: () => { setAsk(false); live.send({t: 'finish'}); }} : undefined} />;
  if (s.phase === 'lobby') return <><Lobby s={s} kick={(p) => live.send({t: 'kick', id: p.id})} start={() => {
    if (sound) prepareSound();
    live.send({t: 'start'});
  }} close={() => (s.count ? setAsk(true) : leave())} />{dialog}</>;
  if (s.phase === 'final') return <BoardFinal s={s} replay={played.current} onStart={() => { played.current = false; }} shown={() => live.send({t: 'shown'})} again={() => live.send({t: 'again'})} close={leave} />;
  const head = (extra?: ReactNode) => <header>
    <IconButton className="cross plain" size={32} label={tr("Leave game", "Выйти из игры")} icon={Xmark} onClick={() => setAsk(true)} />
    {s.phase === 'question' && <QuestionTimer left={secondsLeft} seconds={s.seconds} iconSize={36} />}
    {extra}
    <Steps i={s.i + 1} n={s.n} /><span className="of">{`${s.i + 1}/${s.n}`}</span>
  </header>;
  if (s.phase === 'countdown') return <><Stage>{head()}<main className="board-count"><Countdown left={left} total={s.totalMs} run={!s.paused} i={s.i + 1} /></main></Stage>{dialog}</>;
  const q = s.q!;
  if (s.phase === 'result') return <><Stage><BoardResult header={head} key={s.i} s={s} everybody={<PeopleButton s={s} kick={(p) => live.send({t: 'kick', id: p.id})} />} next={() => live.send({t: 'next', i: s.i})} /></Stage>{dialog}</>;
  // Somebody may have put the phone away: the host does not have to wait for the time to run out.
  const answered = <span className="answered"><button type="button" className="skip" onClick={() => live.send({t: 'skip', i: s.i})}>{tr('Show the answer', 'Показать ответ')}</button><span aria-label={tr(`${s.answered} of ${s.count} answered`, `Ответили ${s.answered} из ${s.count}`)}><Icon data={Persons} size={36} /> {`${s.answered} / ${s.count}`}</span></span>;
  if (q.kind === 'test') return <><Stage>{head()}<main className={`board-test ${q.options.some((o) => o.image) ? 'pics' : ''}`}>
    {q.prompt.text && <h1 className={q.prompt.text.length > 70 ? 'long' : ''}>{soft(q.prompt.text)}</h1>}
    <div className="res-main">{q.prompt.image && <div className="res-pic"><ZoomPic src={q.prompt.image} /></div>}
      <Tiles id={s.i} className={`${optionsClass(q.options)} ${shortAnswers(q)}`}>{q.options.map((o, i) => <div key={i} className={`res-opt live-answer ${OPTION[i][1]}`} style={quizSize(q)}><AnswerSymbol index={i} size={44} />{o.image ? <ZoomPic src={o.image} alt={`${tr('Photo', 'Фото')} ${i + 1}`} /> : <span lang={langOf(o.text ?? '')}>{soft(o.text)}</span>}</div>)}</Tiles></div>
    <footer><span>{q.multi && tr('Select all that apply', 'Выберите все верные варианты')}</span>{answered}</footer></main></Stage>{dialog}</>;
  const texts = q.options.map((o) => o.text ?? ''), longest = Math.max(...texts.map((t) => t.length)), pics = q.options.some((o) => o.image);
  // A name to be found among descriptions: the name is the heading, the descriptions are tiles, as in a quiz.
  if (q.kind === 'find' && !pics) {
    const fontSize = byLength(longest, ANSWER_SIZES);
    return <><Stage>{head()}<main className="board-test">
      <h1 className={(q.prompt.text?.length ?? 0) > 70 ? 'long' : ''}>{soft(q.prompt.text)}</h1>
      <div className="res-main"><Tiles id={s.i} className={`${optionsClass(q.options)} ${shortAnswers(q)}`}>{q.options.map((o, i) => <div key={i} className={`res-opt live-answer ${OPTION[i][1]}`} style={shortAnswers(q) ? undefined : {fontSize}}><AnswerSymbol index={i} size={44} /><span lang={langOf(o.text ?? '')} className={longest > 300 ? 'cut' : ''}>{soft(o.text)}</span></div>)}</Tiles></div>
      <footer><span />{answered}</footer></main></Stage>{dialog}</>;
  }
  return <><Stage>{head()}
    <NameInstruction q={q} />
      <div className={`board-q ${pics ? 'pics' : ''}`}>{pics ? <h1>{soft(q.prompt.text)}</h1> : <Tiles id={s.i} className="asked" size={q.prompt.image ? undefined : byLength(q.prompt.text!.length, ABOUT_SIZES)}>{q.prompt.image ? <ZoomPic src={q.prompt.image} /> : <h1 className={q.prompt.text!.length > 700 ? 'cut' : ''}>{soft(q.prompt.text)}</h1>}</Tiles>}
        <div className="board-side"><Tiles id={s.i} className="board-opts">{q.options.map((o, i) => <div key={i} className={`opt ${OPTION[i][1]}`} style={pics ? undefined : {fontSize: byLength(longest, NAME_SIZES)}}><i><Icon data={OPTION[i][0]} size={44} /></i>{o.image ? <ZoomPic src={o.image} /> : <span lang={langOf(o.text ?? '')}>{soft(o.text)}</span>}</div>)}</Tiles><footer>{answered}</footer></div></div>
    </Stage>{dialog}</>;
}

/** Answers, or the question, on the big screen: the text always fits. */
function Tiles({id, className, size, children}: {id: number; className: string; size?: number; children: ReactNode}) {
  return <div ref={useFit(id)} className={className} style={size ? {fontSize: size} : undefined}>{children}</div>;
}

// Rings and people start at different times, so each takes the place in the turn that matches the page's clock: names stay level.
const turnAt = () => `${-(performance.now() % TURN_MS)}ms`;
function Ring({r, children}: {r: number; children: ReactNode}) {
  const [t] = useState(turnAt);
  return <div className="ring" style={{'--r': `${r}px`, '--t': t} as CSSProperties}>{children}</div>;
}
const removeLabel = (p: Row) => tr(`Remove ${p.name} from the game`, `Удалить из игры: ${p.name}`);
function Seat({r, angle, w, h, still, children}: {r: number; angle: number; /** The board. */ w: number; h: number; still: boolean; children: ReactNode}) {
  const [t] = useState(turnAt);
  // The outer circles go on behind the edge of the screen: a face leaves before it touches something and comes back on the other side.
  const [away, setAway] = useState(() => !still && hidden(r, angle + performance.now() / TURN_MS * 360, w, h));
  useEffect(() => {
    if (still) return setAway(false);
    const look = () => setAway(hidden(r, angle + performance.now() / TURN_MS * 360, w, h));
    look();
    const n = setInterval(look, 250);
    return () => clearInterval(n);
  }, [r, angle, w, h, still]);
  return <span className="seat" data-away={away || undefined} style={{'--a': `${angle}deg`, '--t': t} as CSSProperties}><span className="level">{children}</span></span>;
}
/** All players, each with a cross. The lobby opens the question about one person from their place too. */
function Everybody({s, open, onClose, kick, out, setOut}: {s: Live; open: boolean; onClose: () => void; kick: (p: Row) => void; out: Row | null; setOut: (p: Row | null) => void}) {
  return <><Panel tall open={open} kind="everybody" title={tr(`Players: ${s.players!.length}`, `Игроков: ${s.players!.length}`)} onClose={onClose}>
    <ul className="everybody-list">{s.players!.map((p) => <li key={p.id}><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={40} /><b className="grow">{p.name}</b><IconButton label={removeLabel(p)} icon={Xmark} onClick={() => setOut(p)} /></li>)}</ul></Panel>
    <Ask open={!!out} title={tr(`Remove ${out?.name}?`, `Удалить игрока ${quoted(out?.name)}?`)} note={tr('This name cannot be used in this game again', 'Войти с этим именем снова не получится')} yes={tr('Remove', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setOut(null)} onYes={() => { kick(out!); setOut(null); }} /></>;
}
/** Between questions: how many people play, and the list to remove somebody from. */
function PeopleButton({s, kick}: {s: Live; kick: (p: Row) => void}) {
  const [open, setOpen] = useState(false), [out, setOut] = useState<Row | null>(null);
  return <><button type="button" className="people-btn" aria-label={tr(`${s.players!.length} players, show everybody`, `Игроков: ${s.players!.length}, показать всех`)} onClick={() => setOpen(true)}><Icon data={Persons} size={28} />{s.players!.length}</button>
    <Everybody s={s} open={open} onClose={() => setOpen(false)} kick={kick} out={out} setOut={setOut} /></>;
}
/** The board without the tabs of the browser. It stays so until the end of the game. */
function WholeScreen() {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => { const f = () => setOn(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  const name = on ? tr('Exit full screen', 'Выйти из полноэкранного режима') : tr('Full screen', 'На весь экран');
  return document.fullscreenEnabled ? <button type="button" className="cross plain" aria-label={name} title={name} onClick={() => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}><Icon data={on ? SmallScreen : FullScreen} size={26} /></button> : null;
}
function Lobby({s, start, close, kick}: {s: Live; start: () => void; close: () => void; kick: (p: Row) => void}) {
  const [out, setOut] = useState<Row | null>(null);
  const {user} = useSession();
  const [big, setBig] = useState(false), [everybody, setEverybody] = useState(false);
  useBackStep(big, () => setBig(false));
  const url = `${location.origin}/join/${s.pin}`;
  const svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({cellSize: 4, margin: 0, scalable: true}); }, [url]);
  const pin = `${s.pin!.slice(0, 3)} ${s.pin!.slice(3)}`;
  const still = user?.avatarAnimations === false || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The places belong to those who came first.
  const orbits = (w: number, h: number) => {
    const {seats, more, moreAt} = seating(s.players!.length, w, h, still);
    return <div className="orbits" data-static={still}>{RINGS.map(({r}, k) => (k < 2 || seats.some((x) => x.ring === k)) && <i key={k} className="orbit" style={{width: 2 * r, height: 2 * r, margin: -r}} />)}
      {RINGS.map(({r}, k) => <Ring key={k} r={r}>
        {seats.map((x, i) => { const p = s.players![i]; return x.ring === k && <Seat key={p.id} {...{r, w, h, still}} angle={x.angle}><button type="button" className="face" title={removeLabel(p)} aria-label={removeLabel(p)} onClick={() => setOut(p)}><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={56} /><b>{p.name}</b></button></Seat>; })}
        {moreAt?.ring === k && <Seat {...{r, w, h, still}} angle={moreAt.angle}><button type="button" className="face more" aria-label={tr(`${more} more, show everybody`, `Ещё ${more}, показать всех`)} onClick={() => setEverybody(true)}>+{more}</button></Seat>}</Ring>)}</div>;
  };
  return <Stage className="lobby-board">{(w: number, h: number) => <>{orbits(w, h)}
    <header><span className="corner"><button type="button" className="cross plain" aria-label={tr("Leave game", "Выйти из игры")} onClick={close}><Icon data={Xmark} size={28} /></button><WholeScreen /></span><button type="button" className="people" disabled={!s.count} aria-label={tr(`${s.count} players, show everybody`, `Игроков: ${s.count}, показать всех`)} onClick={() => setEverybody(true)}><Icon data={Persons} size={34} /> {s.count}</button></header>
    <div className="qr"><button type="button" className="qr-code" aria-label={tr("Show the QR code full screen", "Показать QR-код на весь экран")} title={tr("Show the QR code full screen", "Показать QR-код на весь экран")} onClick={() => setBig(true)}><span dangerouslySetInnerHTML={{__html: svg}} /></button>
      <button type="button" className="qr-link" aria-label={tr("Copy the link to the game", "Скопировать ссылку на игру")} title={tr("Copy the link to the game", "Скопировать ссылку на игру")} onClick={() => void copyAndSay(url)}><small>{location.host}/join<Icon data={Copy} size={18} /></small><b>{pin}</b></button></div>
    <div className="start"><Main disabled={!s.count} onClick={start}>{tr("Start", "Начать")}</Main></div>
    <Everybody s={s} open={everybody} onClose={() => setEverybody(false)} kick={kick} out={out} setOut={setOut} />
    {big && <button type="button" className="qr-full" aria-label={tr("Close the QR code", "Закрыть QR-код")} onClick={() => setBig(false)}><span dangerouslySetInnerHTML={{__html: svg}} /><span><small>{location.host}/join</small><b>{pin}</b></span></button>}</>}</Stage>;
}
