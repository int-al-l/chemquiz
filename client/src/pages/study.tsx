import {useGuide} from '../guide.tsx';
import {lastPlace, retreat} from '../trail.ts';
import {CircleInfo} from '../icons.ts';
import {currentLabels, tr, ruPlural} from '../i18n.tsx';
import {Fragment, useCallback, useEffect, useRef, useState} from 'react';
import type {RefObject} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Check, ChevronDown, Pencil, Undo, Xmark} from '../icons.ts';
import {KINDS, api, isDown, later, newId, release, takeBack} from '../api.ts';
import type {Card, Kind, Study as Data, StudyCard} from '../api.ts';
import {say} from '../toast.tsx';
import {CardPanel, nowAt, saveCard} from './one-card.tsx';
import {SidesButton, Toggle, useSides, Named, inStudy, LessonCard, CardLeft, CardRight, DeckIcon, Failed, Flip, IconButton, Main, Panel, Pick, Second, Segments, SignInFirst, Steps, Waiting, cards, decksN, useDecks, wholeFolder, useFresh, useHush, useLoad, useSession, useWide, soft} from '../ui.tsx';

const rateOptions = () => [[tr("Again", "Снова"), 'red'], [tr("Hard", "Трудно"), 'orange'], [tr("Good", "Хорошо"), 'green'], [tr("Easy", "Легко"), 'blue']] as const;
const dayCount = (n: number) => `${n} ${ruPlural(n, 'день', 'дня', 'дней')}`;
const days = (n: number) => n === 0 ? tr('today', 'сегодня') : n < 31 ? tr(n === 1 ? '1 day' : `${n} days`, dayCount(n))
  : n < 365 ? `${Math.round(n / 30.4)} ${tr('mo', 'мес.')}` : tr(`${+(n / 365).toFixed(1)} y`, `${+(n / 365).toFixed(1)} г.`);

/** Cards played with mistakes by someone who is not signed in are studied without a schedule. */
interface Local {cards: (Card & Pick<StudyCard, 'deckId' | 'edit'>)[]}

export function Study() {
  const {user} = useSession();
  const [p] = useSearchParams();
  const loc = useLocation();
  const local = (loc.state as {local?: Local} | null)?.local;
  const ids = p.get('decks'), folder = p.get('folder'), extra = p.get('extra') === '1', only = p.get('cards');
  // Left open since yesterday: the cards of today, unless the person is in the middle.
  const busy = useRef(false), [day, setDay] = useState(0);
  useFresh({again: useCallback(() => { if (!busy.current) setDay((n) => n + 1); }, [])});
  const key = `${loc.key}${p}${day || ''}`;
  const load = () => api<Data>(`/api/study?${new URLSearchParams({...(folder ? {folder} : ids ? {decks: ids} : {}), ...(extra ? {extra: '1'} : {}), ...(only ? {cards: only} : {})})}`);
  const l = useLoad<Data>(async () => {
    if (local) return {groups: [{deckId: '', name: tr("Mistakes", "Ошибки"), icon: 0, cards: local.cards.map((c) => ({...c, intervals: [], kind: 'review' as const}))}], fresh: 0, left: 0, hasDecks: true, inStudy: true, next: null};
    if (!user) return {groups: [], fresh: 0, left: 0, hasDecks: false, inStudy: false, next: null};
    return load();
  }, key);
  if (!user && !local) return <SignInFirst kind="book" title={tr('Study', 'Учить')} back="/">{tr('Sign in to study decks', 'Войдите, чтобы учить колоды')}</SignInFirst>;
  if (!l.data) return <Shell>{l.error ? <main><Failed list="/decks" error={l.error} again={l.again} /></main> : <main><Waiting slow={l.slow} /></main>}</Shell>;
  return <Session key={key} busy={busy} data={l.data} load={load} free={extra || !!only || !!local} ids={l.data.folder ? l.data.decks ?? [] : ids ? ids.split(',') : null} local={!!local} />;
}

function Shell({children, mid, count, right, tools, kind = ''}: {kind?: string; children: React.ReactNode; mid?: React.ReactNode; count?: string; right?: React.ReactNode; tools?: React.ReactNode}) {
  const go = useNavigate();
  return <div className={`page focus ${kind}`}><Named title={tr('Study', 'Учить')} /><div className="col"><header className="head"><IconButton label={tr("Close", "Закрыть")} icon={Xmark} onClick={() => retreat(go, lastPlace())} />{mid ?? <span />}{tools ? <span className="study-tools">{tools}</span> : <span className="count side">{right ?? count}</span>}</header>{children}</div></div>;
}
const names = (): Record<Kind, string> => ({forgot: tr('forgotten', 'забыто'), learn: tr('learning', 'в работе'), review: tr("to review", "на повторение"), new: tr('new', 'новых')});
/** Cards left today, in the colours and the order of the buttons. The one on the screen is underlined. */
function Left({queue}: {queue: StudyCard[]}) {
  const n = KINDS.map((k) => queue.filter((c) => c.kind === k).length);
  return <span className="left" role="img" aria-label={KINDS.map((k, i) => `${n[i]} ${names()[k]}`).join(', ')}>{KINDS.map((k, i) => <Fragment key={k}>{i > 0 && <i>+</i>}<b className={`${rateOptions()[i][1]} ${queue[0]?.kind === k ? 'on' : ''}`}>{n[i]}</b></Fragment>)}</span>;
}
const Tally = ({v}: {v: number[]}) => <div className="tally">{rateOptions().map(([n, c], i) => <span key={n} className={c}><b>{v.filter((r) => r === i + 1).length}</b>{n}</span>)}</div>;

function Session({data, load, free, ids, local, busy}: {busy: RefObject<boolean>; data: Data; load: () => Promise<Data>; free: boolean; ids: string[] | null; local: boolean}) {
  const {user, refresh} = useSession();
  const go = useNavigate();
  // All chosen decks go one after another, with no stops between them.
  const [params] = useSearchParams();
  const course = params.get('course');
  const review = course && /^\/[fd]\/[\w-]+$/.test(course) && params.has('cards') ? course : null;
  const all = () => {
    const cards = data.groups.flatMap((g) => g.cards.map((c) => ({...c, deck: g.name, deckId: c.deckId ?? g.deckId, edit: c.edit ?? (g.edit && !c.lesson), copies: g.copies})));
    if (review) for (let i=cards.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [cards[i],cards[j]] = [cards[j],cards[i]];
    }
    return cards;
  };

  const [queue, setQueue] = useState<StudyCard[]>(all);
  const [done, setDone] = useState<Map<string, number>>(new Map());
  const [shown, setShown] = useState(false);
  const wide = useWide();
  const [pick, setPick] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const t0 = useRef(Date.now());
  const [turned, setTurned] = useState(false); // on a phone an opened card can be turned back
  const [step, setStep] = useState(0);
  const showMs = useRef(0);
  const [back, setBack] = useSides();
  const card = queue[0];
  const total = data.groups.reduce((n, g) => n + g.cards.length, 0);
  busy.current = !!card && (step > 0 || shown);
  // The result is seen before a new avatar: its window waits until the person leaves.
  useHush(!!total);
  useEffect(() => { if (total && !card && user && !local) void release(user.id).then(refresh); }, [!card]);
  // Leaving in the middle: the level at the avatar is up to date as well.
  const answered = useRef(false);
  useEffect(() => () => { if (answered.current && user) void release(user.id).then(refresh); }, []);
  // The card as it was before the last answer. A wrong button can be taken back until the next answer.
  const [last, setLast] = useState<{queue: StudyCard[]; done: Map<string, number>} | null>(null);
  const reopen = useRef(false);
  const [edit, setEdit] = useState<StudyCard | null>(null);
  useEffect(() => { t0.current = Date.now(); setShown(reopen.current); setTurned(reopen.current); reopen.current = false; for (const c of queue.slice(1, 4)) if (c.images[0]) new Image().src = c.images[0]; }, [card]);
  const show = () => { if (!shown) { showMs.current = Date.now() - t0.current; setShown(true); setTurned(true); } };
  const rate = (r: number) => {
    if (!card || !shown) return;
    setLast(queue.length > 1 || r === 1 ? {queue, done} : null);
    if (!done.has(card.id)) setDone(new Map(done).set(card.id, r));
    answered.current = !local;
    if (user && !local) void later(user.id, '/api/study/answers', {answers: [{id: newId(), cardId: nowAt(card.id), rating: r, at: Date.now(), showMs: showMs.current, extra: (free && !review) || repeat}]}, true);
    // The next card starts closed, so its answer is never seen while it turns.
    setShown(false); setTurned(false); setStep(step + 1);
    // Again: the card comes back after about ten others, until another button is pressed.
    setQueue(([c, ...rest]) => (r === 1 ? [...rest.slice(0, 10), {...c, kind: c.kind === 'new' ? 'learn' : c.kind === 'review' ? 'forgot' : c.kind}, ...rest.slice(10)] : rest));
  };
  const undo = () => {
    if (!last) return;
    setLast(null);
    if (user && !local && !takeBack()) return say(tr('The answer is already saved', 'Ответ уже сохранён'));
    reopen.current = last.queue[0] !== card;
    setQueue(last.queue); setDone(last.done); setStep(step + 1);
    if (!reopen.current) { setShown(true); setTurned(true); }
  };
  const fix = async (c: Card) => {
    const text = {name: c.name.trim(), description: c.description.trim(), images: c.images}, put = (list: StudyCard[]) => list.map((x) => (x.id === c.id ? {...x, ...text} : x));
    try {
      // The copy takes the progress with it, so the last answer has to be there already. It cannot be taken back any more.
      if (edit!.copies && user && !local && nowAt(edit!.deckId!) === edit!.deckId) { await release(user.id); setLast(null); }
      await saveCard(edit!.deckId!, {...c, ...text});
    } catch (e) { return say(currentLabels().errorText(e as Error)); }
    // The window has shown the answer, so the card comes back open.
    if (!shown) showMs.current = Date.now() - t0.current;
    reopen.current = true;
    setQueue(put); setLast((x) => x && {...x, queue: put(x.queue)}); setEdit(null);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (pick || edit || (e.target as HTMLElement).closest('input,textarea,[role=dialog],.zoom-trigger,.zoom-photo')) return;
      if ((e.key === ' ' || e.key === 'Enter') && !shown && card) { e.preventDefault(); show(); }
      if (/^[1-4]$/.test(e.key)) rate(Number(e.key));
      if (last && (e.code === 'KeyZ' || e.key === 'Backspace')) { e.preventDefault(); undo(); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const g = useGuide();
  const choose = <button type="button" className="chooser" data-tour="chooser" onClick={() => setPick(true)}><span>{data.folder ?? (ids ? (ids.length === 1 ? data.name ?? data.groups[0]?.name ?? decksN(1) : decksN(ids.length)) : tr("All decks", "Все колоды"))}</span><Icon data={ChevronDown} size={16} /></button>;
  const chooser = user && !local ? <span className="chooser-row">{choose}<IconButton label={tr('How it works','Как это работает')} icon={CircleInfo} className="info" onClick={() => g.replayOf(['s-modal', 's-all'])} /></span> : choose;
  const picker = <Chooser back={back} onBack={setBack} open={pick} onClose={() => setPick(false)} ids={ids} onPick={(v, extra, folder) => { setPick(false); go(`/study?${new URLSearchParams({...(folder ? {folder} : {decks: v.join(',')}), ...(extra ? {extra: '1'} : {})})}`); }} />;

  if (!data.hasDecks && !(review && total)) return <Empty kind="A" />;
  if (!data.inStudy && !free) return <Empty kind="C" />;
  if (!card && (!free || !total)) return <End data={data} load={load} rates={[...done.values()]} one={ids?.length === 1} chooser={chooser} picker={picker} anyway={() => setPick(true)} />;
  if (!card) {
    // Practice without a schedule: the result and another round.
    const v = [...done.values()], one = data.groups.length === 1 ? data.groups[0] : null;
    return <Shell kind="big res study-res" mid={local ? <b>{tr("Mistakes", "Ошибки")}</b> : chooser} count={`${total}/${total}`}><Steps i={1} n={1} /><main><div className="center"><div className="sum"><DeckIcon icon={(one ?? data.groups[0]).icon} size={64} /><b>{soft(one?.name ?? decksN(data.groups.length))}</b><strong className="score">{v.filter((r) => r > 1).length} / {total}</strong></div>
      <Tally v={v} /></div></main>
      <div className="foot stack"><Main onClick={() => retreat(go, review ?? lastPlace(), {replace: true})}>{tr("Done", "Готово")}</Main><Second onClick={() => { setRepeat(true); setDone(new Map()); setQueue(all()); }}>{tr("Start over", "Начать заново")}</Second></div>{picker}</Shell>;
  }
  const at = Math.min(total, total - queue.length + 1);
  const count = free ? <span className="deck-count">{`${at} / ${total}`}</span> : <Left queue={queue} />;
  const tools = <>{local && !card.lesson && <SidesButton on={back} onChange={setBack} />}{card.edit && <IconButton label={tr('Edit card', 'Изменить карточку')} icon={Pencil} onClick={() => setEdit(card)} />}
    {last && <button type="button" className="icon-btn" aria-label={tr('Take back the last answer', 'Отменить последний ответ')} title={tr('Take back the last answer (Z)', 'Отменить последний ответ (Z)')} onClick={undo}><Icon data={Undo} size={22} /></button>}</>;
  // With one deck, or with mistakes, the name is at the top already.
  const named = !local && ids?.length !== 1;
  return <Shell kind="big study" mid={local ? <b>{tr("Mistakes", "Ошибки")}</b> : chooser} tools={tools}><div className="steps-row"><Steps i={total - queue.length} n={total} />{wide && count}</div>
    <main>{(!wide || named) && <span className="deck-name-small"><span>{named && card.deck}</span>{!wide && count}</span>}
      {card.lesson ? <LessonCard key={step} card={card} shown={shown} /> : wide ? <article className="hf" aria-live="polite"><CardLeft c={card} back={back} />{shown ? <CardRight c={card} back={back} /> : <button type="button" className="half" aria-label={tr("Show answer", "Показать ответ")} tabIndex={-1} onClick={show} />}</article>
        : <Flip key={step} on={turned} onTurn={() => (shown ? setTurned(!turned) : show())} card={card} back={back} />}
    <div className="foot">{shown ? <div className="rates">{rateOptions().map(([n, c], i) => <button type="button" key={n} className={c} title={tr(`Key ${i + 1}`, `Клавиша ${i + 1}`)} onClick={() => rate(i + 1)}><b>{n}</b>{(!free || review) && card.intervals.length > 0 && <span>{days(card.intervals[i])}</span>}</button>)}</div> : <Main onClick={show}>{tr("Show answer", "Показать ответ")}</Main>}</div></main>
    {edit && <CardPanel card={edit} mark={false} onClose={() => setEdit(null)} onAgain={(c) => setEdit(c as StudyCard)} onDone={(c) => void fix(c)} />}
    {picker}</Shell>;
}

/** Everything for today is done: what has been answered and more new cards over the daily number. */
function End({data, load, rates, one, chooser, picker, anyway}: {data: Data; load: () => Promise<Data>; rates: number[]; one: boolean; chooser: React.ReactNode; picker: React.ReactNode; anyway: () => void}) {
  const {user} = useSession();
  const go = useNavigate();
  const loc = useLocation();
  // After answers the server is asked again: how many new cards are left and when the next ones come.
  const l = useLoad<Data>(async () => { if (!rates.length) return data; await release(user!.id); return load(); }, 'end');
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const d = l.data, next = d?.next, rest = d?.left ?? 0, left = rest ? 0 : d?.fresh ?? 0, take = Math.min(n, left);
  const more = async () => {
    setBusy(true); setError('');
    try { await api('/api/study/more', 'POST', {count: take}); go(loc.pathname + loc.search, {replace: true}); }
    catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); }
  };
  // The chosen decks are done, but others still have cards for today: first those, new cards only after everything.
  if (rest) return <Shell kind="calm study-end" mid={chooser}><main><div className="center"><span className="round green"><Icon data={Check} size={34} /></span><h2 className="big-title">{one ? tr("Deck done", "Колода пройдена") : tr("Decks done", "Колоды пройдены")}</h2><p className="note">{cards(rest)} {tr("left today", "на сегодня")}</p>{rates.length > 0 && <Tally v={rates} />}</div></main>
    <div className="foot stack"><Main to="/study">{tr('Study ', 'Учить ') + cards(rest, true)}</Main><Second onClick={() => retreat(go, lastPlace())}>{tr("Close", "Закрыть")}</Second></div>{picker}</Shell>;
  return <Shell kind={`calm study-end ${left ? 'with-new' : ''}`} mid={chooser}><main><div className="center"><span className="round green"><Icon data={Check} size={34} /></span><h2 className="big-title">{tr("All done for today", "На сегодня всё")}</h2>{next && <p className="note">{tr("Next:", "Дальше")} {next.inDays === 1 ? tr('tomorrow', 'завтра') : tr(`in ${next.inDays} days`, `через ${dayCount(next.inDays)}`)}, {cards(next.cards)}</p>}{rates.length > 0 && <Tally v={rates} />}</div></main>
    {l.error ? <div className="foot stack"><p className="note" role="alert">{currentLabels().errorText(l.error)}{isDown(l.error) && rates.length > 0 && tr('. Your answers are kept and will be sent later', '. Ответы сохранены и отправятся позже')}</p><Second onClick={l.again}>{tr("Try again", "Попробовать ещё раз")}</Second></div>
      : !d ? null : !left ? <div className="foot stack"><Main onClick={anyway}>{tr("Study anyway", "Продолжить занятие")}</Main><Second onClick={() => retreat(go, lastPlace())}>{tr("Close", "Закрыть")}</Second></div>
      : <div className="foot new-more"><h2 className="sub">{tr("New cards", "Новые карточки")}</h2>{left > 1 && <Segments label={tr("New cards", "Новые карточки")} value={take} options={[...[5, 10, 20].filter((x) => x < left).map((x): [number, string] => [x, `+${x}`]), ...(left <= 20 ? [[left, `+${left}`] as [number, string]] : [])]} custom={{min: 1, max: Math.min(999, left)}} onChange={setN} />}
        {error && <p className="error" role="alert">{error}</p>}<Main disabled={busy} onClick={() => void more()}>{tr(`Study ${take} new ${take === 1 ? 'card' : 'cards'}`, `Учить ${take} ${ruPlural(take, 'новую карточку', 'новые карточки', 'новых карточек')}`)}</Main><Second onClick={() => retreat(go, lastPlace())}>{tr("Close", "Закрыть")}</Second></div>}{picker}</Shell>;
}

function Chooser({open, onClose, ids, onPick, back, onBack}: {back: boolean; onBack: (v: boolean) => void; open: boolean; onClose: () => void; ids: string[] | null; onPick: (v: string[], extra: boolean, folder?: string) => void}) {
  const d = useDecks();
  // Only decks in Study.
  const mine = (d.data?.mine ?? []).filter(inStudy), folders = (d.data?.folders ?? []).map((f) => ({...f, decks: f.decks.filter((x) => mine.some((y) => y.id === x))}));
  const dueOf = (ids: string[]) => mine.filter((x) => ids.includes(x.id)).reduce((n, x) => n + x.due, 0);
  const [v, setV] = useState<string[]>([]);
  useEffect(() => { if (open) { d.again(); setV(ids ?? mine.map((x) => x.id)); } }, [open]);
  const due = dueOf(v);
  return <Panel tall open={open} title={tr("Decks", "Колоды")} onClose={onClose} foot={<><label className="order-line"><span>{tr('Swap the sides of cards', 'Поменять стороны карточек')}</span><Toggle label={tr('Swap the sides of cards', 'Поменять стороны карточек')} checked={back} onChange={onBack} /></label><Main disabled={!v.length} onClick={() => onPick(v, due === 0, wholeFolder(folders, v)?.id)}>{v.length ? tr('Study ', 'Учить ') + decksN(v.length, true) : tr("Study", "Учить")}</Main></>}>
    <Pick all label={tr("Search decks", "Поиск колод")} groups={[{folders, decks: mine}]} value={v} onChange={setV} note={(x) => `${dueOf([x.id])} ${tr("due", "на сегодня")}`} folderNote={(f) => `${dueOf(f.decks)} ${tr("due", "на сегодня")}`} /></Panel>;
}
// ---- the screens before Study: A, no decks at all; C, decks but none in Study. Their buttons start the guide.
const Flask = ({size}: {size: number}) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#7A4A14" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M9 3h6M10 3v6.5L4.8 18.6A1.6 1.6 0 0 0 6.2 21h11.6a1.6 1.6 0 0 0 1.4-2.4L14 9.5V3M7.2 15h9.6" /></svg>;
function Empty({kind}: {kind: 'A' | 'C'}) {
  const g = useGuide();
  const go = useNavigate();
  const wide = useWide();
  const start = () => { g.start(kind, kind === 'A' ? 'a-decks' : 'c-decks'); go('/decks'); };
  const a = kind === 'A';
  return <Shell kind={`calm empty-study ${a ? 'ea' : 'ec'}`} right={<IconButton label={tr('How it works','Как это работает')} icon={CircleInfo} className="info" onClick={start} />}><main><div className="es">
    <span className="es-pic"><Flask size={a ? (wide ? 78 : 58) : wide ? 92 : 62} /></span>
    <h1>{a ? tr("No decks in Study yet", "Пока нет колод") : tr("Nothing to study yet", "Пока нечего учить")}</h1>
    <p>{a ? tr("Study is based on spaced repetition system: cards come back right before you'd forget them.", "В основе обучения лежит интервальное повторение. Карточка возвращается, когда вы уже готовы её забыть.") : tr("Choose a deck and how many new cards a day to learn.", "Выберите колоду и укажите, сколько новых карточек хотите учить каждый день.")}</p>
    {a && <ol className="es-steps">{[tr("Create a deck or save one from Explore", "Создайте колоду или сохраните её из каталога"), tr("Choose how many new cards a day to learn", "Выберите число новых карточек в день"), tr("Come back daily: Study builds one deck from all your decks", "Заходите каждый день за подборкой из всех ваших колод")].map((t, i) => <li key={t}><i>{i + 1}</i>{t}</li>)}</ol>}
    <button type="button" className="es-go" onClick={start}>{a ? tr('Decks','Колоды') : tr("Set up Study", "Настроить обучение")}</button></div></main></Shell>;
}
