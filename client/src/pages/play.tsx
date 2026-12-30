import {say} from '../toast.tsx';
import {CardPanel, nowAt, saveCard} from './one-card.tsx';
import {GameResult} from './game-result.tsx';
import type {AnswerRow} from './game-result.tsx';
import {Missing} from './missing.tsx';
import type {Lost} from './missing.tsx';
import {CardPicker, type Selection, deckKey} from './card-picker.tsx';
import {ZoomChoice, ZoomPic} from '../zoom.tsx';
import {tr, ruPlural, useI18n, currentLabels} from '../i18n.tsx';
import {useEffect, useEffectEvent, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ChevronRight, Display, Pencil, Xmark} from '../icons.ts';
import {startCountdown} from '../playTimer.ts';
import {lastPlace, retreat, useBackStep} from '../trail.ts';
import {clampInt, makeQuiz} from '../../../shared/quiz.ts';
import type {Mode, Question} from '../../../shared/quiz.ts';
import {api, beep, fetchPhotos, later, store} from '../api.ts';
import type {ApiError, DeckChoice, Card, DeckBrief, DeckFull, FolderBrief, FolderFull} from '../api.ts';
import {TestGame, TestPlaySetup, type HeldTest} from './test-play.tsx';
import {held, hold, letGo} from '../resume.ts';
import type {LibraryKind} from '../ui.tsx';
import {Ask, langOf, soft, CardInfo, DeckIcon, DeckTiles, Failed, FolderIcon, groupsOf, wholeFolder, IconButton, InfoButton, KindTabs, Main, Mark, Page, Panel, Pic, Pick, QuestionTimer, Second, Segments, Steps, TimeUp, Waiting, cards, useDecks, useHush, useLoad, useSession, useWide, fmt, wordSize, LessonNote, rich} from '../ui.tsx';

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
  : c.can ? tr(`${fmt(c.can)} of ${cards(c.total)} can be played`, `В игре ${fmt(c.can)} из ${fmt(c.total)} ${ruPlural(c.total, 'карточки', 'карточек', 'карточек')}`) : tr(`None of ${cards(c.total)} can be played`, `Для игры не подходит ни одна карточка из ${c.total}`)}</small>;
export function PlayNote({c}: {c: Check}) {
  if (c.can === c.total) return null;
  return <p className={`play-note ${c.can ? '' : 'none'}`} role="status">{[c.noName && tr(`${cards(c.noName)} ${c.noName === 1 ? 'has' : 'have'} no name.`, `Без названия: ${cards(c.noName)}.`),
    c.alone && tr(`${cards(c.alone)} ${c.alone === 1 ? 'has' : 'have'} no other cards to choose from.`, `Не из чего составить варианты: ${cards(c.alone)}.`)].filter(Boolean).join(' ')}</p>;
}
const ALL = 9999;

/** What is not there is null; with no connection the page waits for it. */
const absent = (e: ApiError) => { if (e.status !== 404) throw e; return null; };
/** Cards or a quiz with its own questions: one game never has both. */
export function Play() {
  const [p] = useSearchParams();
  const quiz = p.get('quiz'), cards = p.get('decks') ?? p.get('folder');
  const place = useLocation().key, {user} = useSession();
  const [kind, setKind] = useState<LibraryKind>(() => (held('test', place, user?.id) ? 'tests' : held('cards', place, user?.id) ? 'decks' : quiz ? 'tests' : cards ? 'decks' : store.get<LibraryKind>('play-kind', 'decks')));
  const tabs = <KindTabs value={kind} onChange={(k) => { setKind(k); store.set('play-kind', k); }} />;
  return kind === 'tests' ? <PlayTest tabs={tabs} asked={quiz} /> : <PlayCards tabs={tabs} />;
}
function PlayTest({tabs, asked}: {tabs: ReactNode; asked: string | null}) {
  const [s, setS] = useState(() => ({id: '', seconds: 0, mixed: false, ...store.get<{id?: string; seconds?: number; mixed?: boolean}>('play-test', {}), ...(asked && {id: asked})}));
  const place = useLocation().key, {user} = useSession();
  const [back] = useState(() => held<HeldTest>('test', place, user?.id));
  const [on, setOn] = useState(!!back);
  const [quizCount, setQuizCount] = useState(0), [only, setOnly] = useState<string[]>();
  const go = useNavigate();
  if (on) return <TestGame count={quizCount} only={only} mixed={s.mixed} id={s.id} seconds={back?.seconds ?? s.seconds} back={back ?? undefined} exit={() => { letGo(); setOn(false); }} />;
  return <TestPlaySetup tabs={tabs} asked={asked} back={() => retreat(go, lastPlace())} seconds={s.seconds} onSeconds={(seconds) => setS({...s, seconds})} mixed={s.mixed} onMixed={(mixed) => setS({...s, mixed})}
    chosen={s.id} onChoose={(id) => setS({...s, id})} start={(id, n, ids) => { setQuizCount(n); setOnly(ids); store.set('play-test', {...s, id}); setS({...s, id}); setOn(true); }} />;
}

function PlayCards({tabs}: {tabs: ReactNode}) {
  const [p] = useSearchParams();
  const [s, setS] = useState<Setup>(() => {
    const old = store.get<Partial<Setup>>('play', {});
    return {decks: p.get('decks')?.split(',') ?? old.decks ?? [], mode: old.mode ?? 'mix', count: old.count ?? 10, timer: old.timer ?? false, seconds: old.seconds ?? 20};
  });
  const [selection, setSelection] = useState<Selection>();
  const place = useLocation().key, {user} = useSession();
  const [game, setGame] = useState<{round: number; q: Question[]; decks: (DeckFull | PlayDeck)[]; /** From before a reload. */ back?: HeldCards} | null>(() => { const back = held<HeldCards>('cards', place, user?.id); return back && {round: 1, q: back.q, decks: back.decks, back}; });
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const l = useDecks();
  const {online} = useSession();
  const go = useNavigate();
  const wide = useWide();
  const asked = p.get('decks'), askedFolder = p.get('folder');
  // A deck or a folder opened by link is in neither list, so it is loaded on its own.
  const extra = useLoad(async (): Promise<{decks: DeckBrief[]; folder?: FolderBrief}> => {
    if (askedFolder) { const f = await api<FolderFull>(`/api/folders/${askedFolder}`).catch(absent); return f ? {decks: f.decks, folder: {...f, group: f.group?.name, update: false, decks: f.decks.map((d) => d.id), quizzes: f.quizzes.map((x) => x.id)}} : {decks: []}; }
    const d = asked ? await api<DeckFull>(`/api/decks/${asked.split(',')[0]}`).catch(absent) : null;
    return {decks: d ? [d] : []};
  }, `${asked}/${askedFolder}/${currentLabels().lang}`);
  const data: DeckChoice | undefined = l.data && (extra.data || extra.error) && (() => {
    const {decks, folder} = extra.data ?? {decks: []}, base = l.data, known = [...base.mine, ...base.explore], has = [...base.folders, ...base.exploreFolders];
    return {...base, explore: [...decks.filter((d) => !known.some((k) => k.id === d.id)), ...base.explore], exploreFolders: folder && !has.some((f) => f.id === folder.id) ? [folder, ...base.exploreFolders] : base.exploreFolders};
  })();
  const all = data ? [...data.mine, ...data.explore] : [], folders = data ? [...data.folders, ...data.exploreFolders] : [];
  useEffect(() => { if (data) setS((x) => { const ok = (extra.data?.folder?.decks ?? x.decks).filter((id) => all.some((d) => d.id === id)); return {...x, decks: ok.length || asked || askedFolder ? ok : all.filter((d) => d.total > 0).slice(0, 1).map((d) => d.id)}; }); }, [l.data, extra.data, extra.error]);
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const lost: Lost | undefined = data && !chosen.length && (asked || askedFolder) ? {id: '', what: 'deck', ...(!extra.data && {unsure: true})} : undefined;
  const whole = wholeFolder(folders, chosen.map((d) => d.id));
  const title = chosen.length === 1 ? chosen[0].name : whole?.name ?? (chosen.length ? currentLabels().decks(chosen.length) : lost ? tr('Choose a deck', 'Выбрать колоду') : tr('No decks', 'Нет колод'));
  const icons = (size: number) => <span className="icons">{whole && chosen.length > 1 ? <FolderIcon icon={whole.icon} size={size} /> : chosen.slice(0, 3).map((d) => <DeckIcon key={d.id} icon={d.icon} size={size} />)}</span>;
  const key = deckKey(chosen);
  const subset = selection?.key === key ? selection : undefined;
  const picker = chosen.length > 0 && <CardPicker alone key={key} decks={chosen} value={subset} change={setSelection} />;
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
  if (game) return <Quiz key={game.round} q={game.q} title={game.back?.title ?? title} decks={game.decks} seconds={game.back?.seconds ?? (s.timer ? s.seconds : 0)} back={game.back} again={() => void start()} exit={() => { letGo(); setGame(null); }} />;
  const back = () => retreat(go, lastPlace());
  const counts = <Segments key={total} label={tr("Questions", "Вопросы")} value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, tr("All", "Все")] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} />;
  const timer = <Segments label={tr("Seconds per question", "Секунд на вопрос")} value={s.timer ? s.seconds : 0} options={[[0, tr("Off", "Выкл.")], [10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(n) => setS({...s, timer: n > 0, seconds: n || s.seconds})} />;
  if (wide) return <Page wide title={tr("Play", "Играть")} back={back} className="setup">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !data ? <Waiting slow={l.slow} /> : <>
    <DeckTiles groups={groupsOf(data)} value={s.decks} onChange={(decks) => setS({...s, decks})} size={56} top={tabs} />
    {lost ? <div className="opts-side"><Missing lost={lost} /></div> : <div className="opts-side"><div className="chosen-top">{icons(56)}<span><b>{soft(title)}</b><PlayCount c={check} /></span></div><PlayNote c={check} />{picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} /><section><h2>{tr("Questions", "Вопросы")}</h2>{counts}</section>
      <section><h2>{tr("Seconds per question", "Секунд на вопрос")}</h2>{timer}</section>
      <div className="create">{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || busy || !online} onClick={() => void start()}>{tr("Start", "Начать")}</Main>{/* A game for a class takes decks of the Library, not any deck with a link. */}{chosen.length > 0 && chosen.every((d) => [...l.data!.mine, ...l.data!.explore].some((x) => x.id === d.id)) && <HostThis query={total ? `decks=${s.decks.join(',')}` : ''} />}</div></div>}</>}</Page>;
  return <Page title={tr("Play", "Играть")} back={back} className="setup" foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || busy || !online} onClick={() => void start()}>{tr("Start", "Начать")}</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !data ? <Waiting slow={l.slow} /> : <>
      {tabs}{lost && <Missing lost={lost} />}<button type="button" className="chosen" onClick={() => { setDraft(s.decks); setOpen(true); }}>{icons(52)}<span className="grow"><b>{soft(title)}</b>{!lost && <PlayCount c={check} />}</span><Icon data={ChevronRight} size={18} /></button>{!lost && <><PlayNote c={check} />
      {picker}<ModePicker chosen={chosen} mode={s.mode} onChange={(mode) => setS({...s, mode})} />
      <section><h2>{tr("Questions", "Вопросы")}</h2>{counts}</section>
      <section><h2>{tr("Seconds per question", "Секунд на вопрос")}</h2>{timer}</section></>}</>}
    <Panel tall open={open} title={tr("Decks", "Колоды")} onClose={() => setOpen(false)} foot={<Main disabled={!draft.length} onClick={() => { setS({...s, decks: draft}); setOpen(false); }}>{tr("Done", "Готово")}</Main>}><Pick label={tr("Search decks", "Поиск колод")} groups={data ? groupsOf(data) : []} value={draft} onChange={setDraft} note={(d) => cards(d.total)} /></Panel>
  </Page>;
}

/** What has been chosen: one deck, a whole folder or several decks. */
export function ChosenDecks({chosen, folders, children}: {chosen: DeckBrief[]; folders: Parameters<typeof wholeFolder>[0]; children: ReactNode}) {
  const whole = wholeFolder(folders, chosen.map((d) => d.id));
  return <div className="chosen-top"><span className="icons">{whole && chosen.length > 1 ? <FolderIcon icon={whole.icon} size={56} /> : chosen.slice(0, 3).map((d) => <DeckIcon key={d.id} icon={d.icon} size={56} />)}</span>
    <span><b>{soft(chosen.length === 1 ? chosen[0].name : whole?.name ?? currentLabels().decks(chosen.length))}</b>{children}</span></div>;
}
/** The same deck or quiz for a class: the settings of the game are on the next page. */
export function HostThis({query}: {query: string}) {
  const go = useNavigate(), {online} = useSession();
  return <Second disabled={!query || !online} onClick={() => go(`/host?${query}`)}><Icon data={Display} size={20} />{tr('Host a game', 'Провести игру')}</Second>;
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

type PlayDeck = Pick<DeckFull, 'id' | 'name' | 'cards'> & {/** Its cards can be changed by this person. */ mine?: boolean};
interface HeldCards {q: Question[]; decks: PlayDeck[]; title: string; seconds: number; i: number; choice: number | null; wrong: string[]; /** What was answered to every question. */ picks?: number[]}
function Quiz({q, title, decks: given, seconds, back, again, exit}: {q: Question[]; title: string; decks: (DeckFull | PlayDeck)[]; seconds: number; back?: HeldCards; again: () => void; exit: () => void}) {
  const {user, refresh} = useSession();
  const go = useNavigate();
  const [i, setI] = useState(back?.i ?? 0);
  const [choice, setChoice] = useState<number | null>(back?.choice ?? null); // -1: the time is up
  const [wrong, setWrong] = useState<string[]>(back?.wrong ?? []), [picks, setPicks] = useState<number[]>(back?.picks ?? []);
  const place = useLocation().key;
  const [info, setInfo] = useState<Card | null>(null);
  const [quit, setQuit] = useState(false), [edit, setEdit] = useState<Card | null>(null);
  // A card corrected in the middle of a game is new in the mistakes and in its description; the question on the screen stays.
  const [decks, setDecks] = useState<PlayDeck[]>(() => given.map((d) => ({id: d.id, name: d.name, cards: d.cards, mine: 'own' in d ? d.edit : d.mine})));
  const fix = async (c: Card) => {
    const deck = decks.find((d) => d.cards.some((x) => x.id === c.id))!, card = {...c, name: c.name.trim(), description: c.description.trim()};
    try { await saveCard(deck.id, card); } catch (e) { return say(currentLabels().errorText(e as Error)); }
    setDecks((all) => all.map((d) => ({...d, cards: d.cards.map((x) => (x.id === c.id ? {...x, ...card} : x))}))); setEdit(null); say(tr('Card saved', 'Карточка сохранена'));
  };
  /** The deck where this person can change the card. */
  const ownDeck = (id: string) => decks.find((d) => d.mine && d.cards.some((c) => c.id === id && !c.lesson));
  const find = (id: string) => decks.flatMap((d) => d.cards).find((c) => c.id === id)!;
  const x = q[i];
  const done = choice !== null;
  useBackStep(!!x, () => setQuit(true));
  useHush(true);
  useEffect(() => { if (x) hold('cards', place, user?.id, q, {q, decks, title, seconds}, {i, choice, wrong, picks} satisfies Partial<HeldCards>); else letGo(); }, [i, choice]);
  useEffect(() => { const n = q[i + 1]; if (n) fetchPhotos([n.prompt.image, ...n.options.map((o) => o.image)]); }, [i]);
  useEffect(() => { if (!x && user) void later(user.id, '/api/play/done', {total: q.length, right: q.length - wrong.length}).then(refresh); }, [!x]);
  const answer = (n: number) => {
    if (done) return;
    setChoice(n); setPicks((v) => { const all = [...v]; all[i] = n; return all; });
    const ok = n === x.correct;
    beep(ok ? 'ok' : 'no', user?.sound ?? true);
    if (!ok) { setWrong((w) => [...w, x.cardId]); if (user) void later(user.id, '/api/play/mistakes', {cards: [nowAt(x.cardId)]}); }
  };
  const next = () => { setChoice(null); setInfo(null); setI(i + 1); };
  // The right answer may stand below the edge of a small phone, under the button that has just appeared.
  useEffect(() => { if (done) requestAnimationFrame(() => document.querySelector('.opt.ok')?.scrollIntoView({block: 'nearest', behavior: 'smooth'})); }, [done]);
  useEffect(() => { for (const n of [q[i + 1]]) for (const s of [n?.prompt.image, ...(n?.options.map((o) => o.image) ?? [])]) if (s) new Image().src = s; }, [i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (quit || info || edit || !x) return; const n = Number(e.key) - 1; if (!done && n >= 0 && n < x.options.length) answer(n); if (done && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button:not(.opt)')) { e.preventDefault(); next(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!x) {
    const list = wrong.map(find), said = ({text, image, cardId}: Question['options'][number]) => ({text, image, name: image ? find(cardId)?.name : undefined});
    const rows: AnswerRow[] = q.map((y, k) => { const c = find(y.cardId), pick = picks[k] ?? -1, description = c.lesson?.wrong || y.options[y.correct].text === c.description ? '' : c.description;
      return {key: c.id, ok: !wrong.includes(c.id), image: c.images[0], text: c.name, mine: y.options[pick] ? [said(y.options[pick])] : [], right: [said(y.options[y.correct])],
        about: (description || c.lesson) && <>{description && <p>{rich(description)}</p>}{c.lesson && <LessonNote lesson={c.lesson} />}</>}; });
    return <GameResult title={title} rows={rows} onClose={() => retreat(go, lastPlace())} foot={list.length > 0 ? <><Main onClick={() => go('/study', {state: {local: {cards: list.map((c) => { const d = ownDeck(c.id); return {...c, ...(d && {deckId: d.id, edit: true})}; })}}})}>{tr("Study mistakes", "Разобрать ошибки")}</Main><Second onClick={again}>{tr("Play again", "Сыграть ещё раз")}</Second></> : <Main onClick={again}>{tr("Play again", "Сыграть ещё раз")}</Main>} />;
  }
  const {t} = currentLabels();
  const current = find(x.cardId);
  const nextButton = <Main onClick={next}>{t('Next', 'Далее')}</Main>;
  return <div className={`page focus quiz ${x.options.some((o) => o.image) ? 'mid' : 'big side'}`}><div className="col">
    <header className="head">
      <IconButton label={t('Quit quiz', 'Выйти из игры')} icon={Xmark} onClick={() => setQuit(true)} />
      {seconds > 0 && !done && <PlayTimer key={i} seconds={seconds} paused={quit} onExpire={() => answer(-1)} />}
      {choice === -1 && <TimeUp />}
      <Steps i={i + 1} n={q.length} /><span className="count">{`${i + 1}/${q.length}`}</span>
      {done && ownDeck(current.id) && <IconButton label={t('Edit card', 'Изменить карточку')} icon={Pencil} onClick={() => setEdit(current)} />}
    </header>
    <NameInstruction q={x} answered={!done ? '' : choice === -1 ? 'late' : choice === x.correct ? 'good' : 'bad'} />
    <main><Asked key={i + "-" + done} q={x} /><div className="answers"><Options q={x} choice={choice} onPick={answer} onInfo={current.lesson?.wrong ? undefined : (id) => setInfo(find(id))} />
      <div className="foot keep">{done && (current.lesson
        ? <div className="two"><Second onClick={() => setInfo(current)}>{t('Explanation', 'Разбор')}</Second>{nextButton}</div>
        : nextButton)}</div></div></main>
    <Ask open={quit} title={t('Quit quiz?', 'Выйти из игры?')} yes={t('Quit', 'Выйти')} no={t('Stay', 'Остаться')} onYes={exit} onNo={() => setQuit(false)} /><CardInfo card={info} onClose={() => setInfo(null)} />{edit && <CardPanel card={edit} mark={false} onClose={() => setEdit(null)} onAgain={setEdit} onDone={(c) => void fix(c)} />}</div></div>;
}
/** After an answer its place is taken by the verdict; when the time is up, the timer above says so. */
export function NameInstruction({q, answered = ''}: {q: Pick2; answered?: '' | 'late' | 'good' | 'bad'}) {
  // With photos to choose from, the name itself is the heading.
  if (q.kind !== 'name' && q.options.some((o) => o.image)) return null;
  return <p className={`name-instruction ${answered}`} aria-hidden={answered === 'late'} role={answered ? 'status' : undefined}>
    {answered === 'good' ? tr('Correct', 'Верно') : answered === 'bad' ? tr('Incorrect', 'Неверно') : tr('Choose the correct answer', 'Выберите верный ответ')}
  </p>;
}

export function Asked({q}: {q: Pick2}) {
  const {t} = useI18n(), text = q.prompt.text ?? '';
  return q.prompt.image ? <div className="asked"><ZoomPic src={q.prompt.image} alt={t('What is it?', 'Что это?')} /></div> : q.kind === 'find' && q.options.some((o) => o.image) ? <h1 className="asked-name">{soft(q.prompt.text)}</h1> : <div className="asked"><h1 className={text.length <= 20 ? 'z1' : text.length <= 60 ? 'z2' : undefined} style={wordSize(text)}>{soft(text)}</h1></div>;
}
export type Pick2 = {kind: string; prompt: Question['prompt']; options: {text?: string; image?: string}[]};

function Options({q, choice, onPick, onInfo}: {q: Question; choice: number | null; onPick: (i: number) => void; onInfo?: (id: string) => void}) {
  const {t} = useI18n();
  const done = choice !== null;
  const pics = q.options.some((o) => o.image);
  return <div className={pics ? 'opts pics' : 'opts'}>{q.options.map((o, n) => {
    const st = !done ? '' : n === q.correct ? 'ok' : n === choice ? 'no' : 'rest';
    const alt = t('Picture', 'Фото') + ' ' + (n + 1);
    const Image = done ? ZoomPic : Pic;
    const body = o.image ? <Image src={o.image} alt={alt} /> : <span className="grow" lang={langOf(o.text ?? '')}>{soft(o.text)}</span>;
    return done ? <div key={o.cardId} className={`opt ${st}`}>{body}{(st === 'ok' || st === 'no') && <span className="mark" role="img" aria-label={st === 'ok' ? t('Right answer', 'Верный ответ') : t('Your answer, wrong', 'Ваш ответ неверен')}><Mark ok={st === 'ok'} /></span>}{onInfo && <InfoButton onClick={() => onInfo(o.cardId)} />}</div>
      : <ZoomChoice key={o.cardId} src={o.image} alt={alt}>
        <button type="button" className="opt" onClick={() => onPick(n)}>{body}</button>
      </ZoomChoice>;
  })}</div>;
}
