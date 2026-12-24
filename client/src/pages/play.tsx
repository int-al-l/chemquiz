import {CardPicker, type Selection, deckKey} from './card-picker.tsx';
import {ZoomChoice, ZoomPic} from '../zoom.tsx';
import {tr, ruPlural, useI18n, currentLabels} from '../i18n.tsx';
import {useEffect, useEffectEvent, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ChevronRight, Xmark} from '../icons.ts';
import {startCountdown} from '../playTimer.ts';
import {clampInt, makeQuiz} from '../../../shared/quiz.ts';
import type {Mode, Question} from '../../../shared/quiz.ts';
import {api, beep, guestAvatar, later, store} from '../api.ts';
import type {DeckChoice, Card, DeckBrief, DeckFull, FolderBrief, FolderFull} from '../api.ts';
import {TestGame, TestPlaySetup} from './test-play.tsx';
import type {LibraryKind} from '../ui.tsx';
import {Ask, Avatar, CardInfo, DeckIcon, DeckTiles, Failed, FolderIcon, groupsOf, wholeFolder, IconButton, InfoButton, KindTabs, Main, Mark, Page, Panel, Pic, Pick, QuestionTimer, Second, Segments, Steps, Toggle, Waiting, cards, useDecks, useHush, useLoad, useSession, useWide} from '../ui.tsx';

interface Setup {decks: string[]; mode: Mode; count: number; timer: boolean; seconds: number}
export function useModes(signs: boolean): [Mode, string][] {
  const {t} = useI18n();
  if (signs) return [['mix', t('Mix', 'Оба типа')], ['name', t('Hazard', 'Опасность')], ['find', t('Pictogram', 'Знак')]];
  return [['mix', t('Mix', 'Оба типа')], ['name', t('Name it', 'Назвать')], ['find', t('Find it', 'Найти')]];
}
export function ModePicker({chosen, mode, onChange}: {chosen: DeckBrief[]; mode: Mode; onChange: (mode: Mode) => void}) {
  const {t} = useI18n();
  const signs = chosen.length === 1 && chosen[0].id === 'ghs';
  const modes = useModes(signs);
  const modeNote = signs ? {
    mix: t('Match pictograms and hazards', 'Сопоставьте знак и опасность'),
    name: t('Which hazard does the pictogram indicate?', 'Какую опасность обозначает знак?'),
    find: t('Choose the matching pictogram', 'Выберите знак для этой опасности'),
  } : {
    mix: t('Pictures and names, mixed', 'Вопросы двух типов в случайном порядке'),
    name: t('See the answer, choose the name', 'Выберите название по фото или описанию'),
    find: t('See the name, choose the answer', 'Выберите фото или описание по названию'),
  };
  return <section><h2>{t('Mode', 'Режим')}</h2><Segments label={t('Mode', 'Режим')} value={mode} options={modes} onChange={onChange} note={modeNote[mode]} /></section>;
}
/** How many cards the game can ask in this mode, and why not all of them. */
export function playCheck(chosen: DeckBrief[], mode: Mode) {
  const sum = (f: (d: DeckBrief) => number) => chosen.reduce((n, d) => n + f(d), 0);
  const total = sum((d) => d.total), can = sum((d) => d.play[mode]), noName = sum((d) => d.play.noName);
  return {total, can, noName, alone: total - can - noName};
}
type Check = ReturnType<typeof playCheck>;
export const PlayCount = ({c}: {c: Check}) => <small className={c.total && !c.can ? 'error' : ''}>{c.can === c.total ? cards(c.total)
  : c.can ? tr(`${c.can} of ${cards(c.total)} can be played`, `В игре ${c.can} из ${c.total} ${ruPlural(c.total, 'карточки', 'карточек', 'карточек')}`) : tr(`None of ${cards(c.total)} can be played`, `Для игры не подходит ни одна карточка из ${c.total}`)}</small>;
export function PlayNote({c}: {c: Check}) {
  if (c.can === c.total) return null;
  return <p className={`play-note ${c.can ? '' : 'none'}`} role="status">{[c.noName && tr(`${cards(c.noName)} ${c.noName === 1 ? 'has' : 'have'} no name.`, `Без названия: ${cards(c.noName)}.`),
    c.alone && tr(`${cards(c.alone)} ${c.alone === 1 ? 'has' : 'have'} no other cards to choose from.`, `Не из чего составить варианты: ${cards(c.alone)}.`)].filter(Boolean).join(' ')}</p>;
}
const ALL = 9999;

/** Cards or a quiz with its own questions: one game never has both. */
export function Play() {
  const [p] = useSearchParams();
  const quiz = p.get('quiz'), cards = p.get('decks') ?? p.get('folder');
  const [kind, setKind] = useState<LibraryKind>(() => (quiz ? 'tests' : cards ? 'decks' : store.get<LibraryKind>('play-kind', 'decks')));
  const tabs = <KindTabs value={kind} onChange={(k) => { setKind(k); store.set('play-kind', k); }} />;
  return kind === 'tests' ? <PlayTest tabs={tabs} asked={quiz} /> : <PlayCards tabs={tabs} />;
}
function PlayTest({tabs, asked}: {tabs: ReactNode; asked: string | null}) {
  const [s, setS] = useState(() => ({id: '', seconds: 0, ...store.get<{id?: string; seconds?: number}>('play-test', {}), ...(asked && {id: asked})}));
  const [on, setOn] = useState(false);
  const [quizCount, setQuizCount] = useState(0);
  if (on) return <TestGame count={quizCount} id={s.id} seconds={s.seconds} exit={() => setOn(false)} />;
  return <TestPlaySetup tabs={tabs} asked={asked} back={() => (history.length > 1 && asked ? history.back() : (location.href = '/'))} seconds={s.seconds} onSeconds={(seconds) => setS({...s, seconds})}
    chosen={s.id} onChoose={(id) => setS({...s, id})} start={(id, n) => { setQuizCount(n); store.set('play-test', {...s, id}); setS({...s, id}); setOn(true); }} />;
}

function PlayCards({tabs}: {tabs: ReactNode}) {
  const [p] = useSearchParams();
  const [s, setS] = useState<Setup>(() => {
    const old = store.get<Partial<Setup>>('play', {});
    return {decks: p.get('decks')?.split(',') ?? old.decks ?? [], mode: old.mode ?? 'mix', count: old.count ?? 10, timer: old.timer ?? false, seconds: old.seconds ?? 20};
  });
  const [selection, setSelection] = useState<Selection>();
  const [game, setGame] = useState<{round: number; q: Question[]; decks: DeckFull[]} | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const l = useDecks();
  const {online} = useSession();
  const wide = useWide();
  const asked = p.get('decks'), askedFolder = p.get('folder');
  // A deck or a folder opened by link is in neither list, so it is loaded on its own.
  const extra = useLoad(async (): Promise<{decks: DeckBrief[]; folder?: FolderBrief}> => {
    if (askedFolder) { const f = await api<FolderFull>(`/api/folders/${askedFolder}`).catch(() => null); return f ? {decks: f.decks, folder: {...f, group: f.group?.name, update: false, decks: f.decks.map((d) => d.id)}} : {decks: []}; }
    const d = asked ? await api<DeckFull>(`/api/decks/${asked.split(',')[0]}`).catch(() => null) : null;
    return {decks: d ? [d] : []};
  }, `${asked}/${askedFolder}/${currentLabels().lang}`);
  const data: DeckChoice | undefined = l.data && extra.data && (() => {
    const {decks, folder} = extra.data, base = l.data, known = [...base.mine, ...base.explore], has = [...base.folders, ...base.exploreFolders];
    return {...base, explore: [...decks.filter((d) => !known.some((k) => k.id === d.id)), ...base.explore], exploreFolders: folder && !has.some((f) => f.id === folder.id) ? [folder, ...base.exploreFolders] : base.exploreFolders};
  })();
  const all = data ? [...data.mine, ...data.explore] : [], folders = data ? [...data.folders, ...data.exploreFolders] : [];
  useEffect(() => { if (data) setS((x) => { const ok = (extra.data!.folder?.decks ?? x.decks).filter((id) => all.some((d) => d.id === id)); return {...x, decks: ok.length ? ok : all.slice(0, 1).map((d) => d.id)}; }); }, [l.data, extra.data]);
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const whole = wholeFolder(folders, chosen.map((d) => d.id));
  const title = chosen.length === 1 ? chosen[0].name : whole?.name ?? (chosen.length ? currentLabels().decks(chosen.length) : tr('No decks', 'Нет колод'));
  const icons = (size: number) => <span className="icons">{whole && chosen.length > 1 ? <FolderIcon icon={whole.icon} size={size} /> : chosen.slice(0, 3).map((d) => <DeckIcon key={d.id} icon={d.icon} size={size} />)}</span>;
  const key = deckKey(chosen);
  const subset = selection?.key === key ? selection : undefined;
  const picker = chosen.length > 0 && <CardPicker key={key} decks={chosen} value={subset} change={setSelection} />;
  const check = playCheck(subset?.briefs ?? chosen, s.mode), total = check.can;
  const start = async (only?: string[]) => {
    setBusy(true); setError('');
    try {
      const decks = game?.decks ?? await Promise.all(s.decks.map((id) => api<DeckFull>(`/api/decks/${id}`)));
      store.set('play', s);
      const q = makeQuiz(decks.map((d) => d.cards), s.mode, s.count === ALL ? total : clampInt(s.count, 1, total, 10), only ?? subset?.ids);
      if (!q.length) setError(currentLabels().errorText({message: 'No cards to play'}));
      else setGame({decks, round: (game?.round ?? 0) + 1, q});
    } catch (e) { setError(currentLabels().errorText(e as Error)); }
    setBusy(false);
  };
  if (game) return <Quiz key={game.round} q={game.q} title={title} decks={game.decks} seconds={s.timer ? s.seconds : 0} again={() => void start()} exit={() => setGame(null)} />;
  const back = () => (history.length > 1 && (asked || askedFolder) ? history.back() : (location.href = '/'));
  const counts = <Segments key={total} label={tr("Questions", "Вопросы")} value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, tr("All", "Все")] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} />;
  if (wide) return <Page wide title={tr("Play", "Играть")} back={back} className="setup">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !data ? <Waiting slow={l.slow} /> : <>
    <DeckTiles groups={groupsOf(data)} value={s.decks} onChange={(decks) => setS({...s, decks})} size={56} top={tabs} />
    <div className="opts-side"><div className="chosen-top">{icons(56)}<span><b>{title}</b><PlayCount c={check} /></span></div><PlayNote c={check} />{picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} /><section><h2>{tr("Questions", "Вопросы")}</h2>{counts}</section>
      <section><h2>{tr("Seconds per question", "Секунд на вопрос")}</h2><Segments label={tr("Seconds per question", "Секунд на вопрос")} value={s.timer ? s.seconds : 0} options={[[0, tr("Off", "Выкл.")], [10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(n) => setS({...s, timer: n > 0, seconds: n || s.seconds})} /></section>
      <div className="create">{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || busy || !online} onClick={() => void start()}>{tr("Start", "Начать")}</Main></div></div></>}</Page>;
  return <Page title={tr("Play", "Играть")} back={back} className="setup" foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || busy || !online} onClick={() => void start()}>{tr("Start", "Начать")}</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !data ? <Waiting slow={l.slow} /> : <>
      {tabs}<button type="button" className="chosen" onClick={() => { setDraft(s.decks); setOpen(true); }}>{icons(52)}<span className="grow"><b>{title}</b><PlayCount c={check} /></span><Icon data={ChevronRight} size={18} /></button><PlayNote c={check} />
      {picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} />
      <section><h2>{tr("Questions", "Вопросы")}</h2>{counts}</section>
      <section><h2 className="row"><span>{tr("Timer", "Таймер")}</span><Toggle label={tr("Timer", "Таймер")} checked={s.timer} onChange={(timer) => setS({...s, timer})} /></h2>{s.timer && <Segments label={tr("Timer", "Таймер")} value={s.seconds} options={[[10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(seconds) => setS({...s, seconds})} note={tr("Seconds per question", "Секунд на вопрос")} />}</section></>}
    <Panel tall open={open} title={tr("Decks", "Колоды")} onClose={() => setOpen(false)} foot={<Main disabled={!draft.length} onClick={() => { setS({...s, decks: draft}); setOpen(false); }}>{tr("Done", "Готово")}</Main>}><Pick label={tr("Search decks", "Поиск колод")} groups={data ? groupsOf(data) : []} value={draft} onChange={setDraft} note={(d) => cards(d.total)} /></Panel>
  </Page>;
}

export function PlayTimer({seconds, paused, onExpire}: {seconds: number; paused: boolean; onExpire: () => void}) {
  const [left, setLeft] = useState(seconds);
  const remaining = useRef(seconds * 1000);
  const expire = useEffectEvent(onExpire);
  useEffect(() => {
    if (paused) return;
    const stop = startCountdown(remaining.current, (n) => {
      if (n === 0) expire();
      else setLeft(n);
    });
    return () => { remaining.current = stop(); };
  }, [paused]);
  return <QuestionTimer left={left} seconds={seconds} />;
}

function Quiz({q, title, decks, seconds, again, exit}: {q: Question[]; title: string; decks: DeckFull[]; seconds: number; again: () => void; exit: () => void}) {
  const {user, refresh} = useSession();
  const [avatar] = useState(() => user?.avatar ?? guestAvatar());
  const go = useNavigate();
  const [i, setI] = useState(0);
  const [choice, setChoice] = useState<number | null>(null); // -1: the time is up
  const [wrong, setWrong] = useState<string[]>([]);
  const [info, setInfo] = useState<Card | null>(null);
  const [quit, setQuit] = useState(false);
  const find = (id: string) => decks.flatMap((d) => d.cards).find((c) => c.id === id)!;
  const x = q[i];
  const done = choice !== null;
  useHush(!!x);
  useEffect(() => { if (!x && user) void later(user.id, '/api/play/done', {total: q.length, right: q.length - wrong.length}).then(refresh); }, [!x]);
  const answer = (n: number) => {
    if (done) return;
    setChoice(n);
    const ok = n === x.correct;
    beep(ok ? 'ok' : 'no', user?.sound ?? true);
    if (!ok) { setWrong((w) => [...w, x.cardId]); if (user) void later(user.id, '/api/play/mistakes', {cards: [x.cardId]}); }
  };
  const next = () => { setChoice(null); setInfo(null); setI(i + 1); };
  useEffect(() => { for (const n of [q[i + 1]]) for (const s of [n?.prompt.image, ...(n?.options.map((o) => o.image) ?? [])]) if (s) new Image().src = s; }, [i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (quit || info || !x) return; const n = Number(e.key) - 1; if (!done && n >= 0 && n < x.options.length) answer(n); if (done && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button:not(.opt)')) { e.preventDefault(); next(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!x) {
    const list = wrong.map(find);
    return <div className={`page focus big res play-res ${list.length ? '' : 'alone'}`}><div className="col"><header className="head"><IconButton label={tr("Close", "Закрыть")} icon={Xmark} onClick={() => go('/')} /></header><main><div className="result"><Avatar n={avatar} size={84} mood={wrong.length * 2 <= q.length ? 'victory' : 'sad'} /><span>{title}</span><strong className="score">{q.length - wrong.length} / {q.length}</strong></div>
      {list.length > 0 && <div className="miss"><h2 className="sub">{tr("Mistakes", "Ошибки")}</h2><div className="box mistakes">{list.map((c) => <div className="line" key={c.id}>{c.images[0] && <span className="mini"><ZoomPic src={c.images[0]} alt={c.name} /></span>}<b className="grow">{c.name}</b>{c.description && <InfoButton onClick={() => setInfo(c)} />}</div>)}</div></div>}</main>
      <div className="foot stack">{list.length > 0 ? <><Main onClick={() => go('/study', {state: {local: {cards: list}}})}>{tr("Study mistakes", "Разобрать ошибки")}</Main><Second onClick={again}>{tr("Play again", "Сыграть ещё раз")}</Second></> : <Main onClick={again}>{tr("Play again", "Сыграть ещё раз")}</Main>}</div><CardInfo card={info} onClose={() => setInfo(null)} /></div></div>;
  }
  const {t} = currentLabels();
  const current = find(x.cardId);
  const nextButton = <Main onClick={next}>{t('Next', 'Далее')}</Main>;
  return <div className={`page focus quiz ${x.options.some((o) => o.image) ? 'mid' : 'big side'}`}><div className="col">
    <header className="head">
      <IconButton label={t('Quit quiz', 'Выйти из игры')} icon={Xmark} onClick={() => setQuit(true)} />
      {seconds > 0 && !done && <PlayTimer key={i} seconds={seconds} paused={quit} onExpire={() => answer(-1)} />}
      <Steps i={i + 1} n={q.length} /><span className="count">{i + 1}/{q.length}</span>
    </header>
    <NameInstruction q={x} answered={done} />
    <main><Asked key={i + "-" + done} q={x} /><div className="answers"><Options q={x} choice={choice} onPick={answer} onInfo={current.lesson?.wrong ? undefined : (id) => setInfo(find(id))} />
      <div className="foot keep">{done && (current.lesson
        ? <div className="two"><Second onClick={() => setInfo(current)}>{t('Explanation', 'Разбор')}</Second>{nextButton}</div>
        : nextButton)}</div></div></main>
    <Ask open={quit} title={t('Quit quiz?', 'Выйти из игры?')} yes={t('Quit', 'Выйти')} no={t('Stay', 'Остаться')} onYes={exit} onNo={() => setQuit(false)} /><CardInfo card={info} onClose={() => setInfo(null)} /></div></div>;
}
export function NameInstruction({q, answered = false}: {q: Pick2; answered?: boolean}) {
  if (q.kind !== 'name') return null;
  return <p className="name-instruction" aria-hidden={answered}>
    {tr('Choose the correct answer', 'Выберите правильный ответ')}
  </p>;
}

export function Asked({q}: {q: Pick2}) {
  const {t} = useI18n();
  return q.prompt.image ? <div className="asked"><ZoomPic src={q.prompt.image} alt={t('What is it?', 'Что это?')} /></div> : q.kind === 'find' && q.options.some((o) => o.image) ? <h1 className="asked-name">{q.prompt.text}</h1> : <div className="asked"><h1>{q.prompt.text}</h1></div>;
}
export type Pick2 = {kind: string; prompt: Question['prompt']; options: {text?: string; image?: string}[]};

function Options({q, choice, onPick, onInfo}: {q: Question; choice: number | null; onPick: (i: number) => void; onInfo?: (id: string) => void}) {
  const {t} = useI18n();
  const done = choice !== null;
  const pics = q.options.some((o) => o.image);
  return <div className={pics ? 'opts pics' : 'opts'}>{q.options.map((o, n) => {
    const st = !done ? '' : n === q.correct ? 'ok' : n === choice ? 'no' : 'rest';
    const alt = t('Picture', 'Изображение') + ' ' + (n + 1);
    const Image = done ? ZoomPic : Pic;
    const body = o.image ? <Image src={o.image} alt={alt} /> : <span className="grow">{o.text}</span>;
    return done ? <div key={o.cardId} className={`opt ${st}`}>{body}{(st === 'ok' || st === 'no') && <span className="mark" role="img" aria-label={st === 'ok' ? t('Right answer', 'Правильный ответ') : t('Your answer, wrong', 'Ваш ответ неверен')}><Mark ok={st === 'ok'} /></span>}{onInfo && <InfoButton onClick={() => onInfo(o.cardId)} />}</div>
      : <ZoomChoice key={o.cardId} src={o.image} alt={alt}>
        <button type="button" className="opt" onClick={() => onPick(n)}>{body}</button>
      </ZoomChoice>;
  })}</div>;
}
