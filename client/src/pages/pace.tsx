import {ZoomPic} from '../zoom.tsx';
import {useGot, useGuide} from '../guide.tsx';
import {HelpMore} from '../help.tsx';
// New cards per day: the explanation of Study, the choice of a number for a deck or a folder, and the decks of a folder one by one.
import {tr, ruPlural} from '../i18n.tsx';
import {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import {Navigate, useLocation, useNavigate, useParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ChevronLeft, ChevronRight} from '../icons.ts';
import {api} from '../api.ts';
import type {Card, FolderFull, FolderPace, Pace} from '../api.ts';
import {DeckIcon, Failed, IconButton, InfoButton, Main, Panel, Second, Steps, TopBar, Waiting, cards, useHush, useLoad, useSession, useWide, fmt, soft} from '../ui.tsx';

const days = (n: number) => `${fmt(n)}\u00a0${tr(n === 1 ? 'day' : 'days', ruPlural(n, 'день', 'дня', 'дней'))}`;
const aDay = (n: number) => tr(`${n} new ${n === 1 ? 'card' : 'cards'} a day`, `Новых карточек в день: ${fmt(n)}`);

// ---- How Study works, with the buttons to try
const keys = () => [[tr('Again', 'Снова'), 'r1', tr('Forgot it. The card comes back today', 'Не вспомнили. Карточка вернётся сегодня')], [tr('Hard', 'Трудно'), 'r2', tr('Remembered with effort. A short break', 'Вспомнили с трудом. Короткий перерыв')], [tr('Good', 'Хорошо'), 'r3', tr('Remembered. A normal break', 'Вспомнили. Обычный перерыв')], [tr('Easy', 'Легко'), 'r4', tr('Remembered at once. A long break', 'Вспомнили сразу. Долгий перерыв')]] as const;
const TOP = 180, at = (d: number) => (Math.log(1 + d) / Math.log(1 + TOP)) * 100;
const ticks = (): [number, string][] => [[0, tr('Today', 'Сегодня')], [7, tr('1 week', '1 нед.')], [30, tr('1 month', '1 мес.')], [TOP, tr('6 months', '6 мес.')]];
const many = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const back = (d: number) => {
  if (!d) return tr('Back today', 'Повтор сегодня');
  const w = Math.round(d / 7), m = Math.round(d / 30);
  const interval = d < 14 ? days(d) : d < 30 ? tr(many(w, 'week'), `${w} ${ruPlural(w, 'неделю', 'недели', 'недель')}`) : tr(many(m, 'month'), `${m} ${ruPlural(m, 'месяц', 'месяца', 'месяцев')}`);
  return tr(`Back in ${interval}`, `Повтор через ${interval}`);
};
export function How({sample}: {sample: Card | null}) {
  const [v, setV] = useState<number | null>(null);
  const n = v ?? 0;
  const press = (k: number) => setV(k === 0 ? 0 : Math.min(TOP, k === 1 ? (n ? Math.ceil(n * 1.2) : 2) : k === 2 ? (n ? Math.round(n * 2.5) : 3) : n ? Math.round(n * 3.5) : 8));
  return <><p>{tr('Study is a special deck. It is made every day from all the decks you are learning: new cards and cards you are about to forget.', 'Каждый день из ваших колод собирается подборка: новые карточки и те, которые пора повторить.')}</p>
    <div className="how"><div><p>{tr('After each card, choose how well you remembered it:', 'После каждой карточки оцените, насколько легко было вспомнить ответ.')}</p>
      <div className="keys">{keys().map(([t, c, note], k) => <div key={t}><button type="button" className={c} onClick={() => press(k)}>{t}</button><span>{note}</span></div>)}</div></div>
      <div><div className="demo">{sample?.images[0] ? <ZoomPic src={sample.images[0]} /> : sample && <b className="demo-word">{soft(sample.name)}</b>}<strong aria-live="polite">{v === null ? tr('Try the buttons', 'Попробуйте нажать на кнопки') : back(v)}</strong></div>
        <div className="track" aria-hidden="true"><i /><i style={{width: `${at(n)}%`}} />{ticks().map(([d, t]) => <span key={t} style={{left: `${at(d)}%`}}><b className={v !== null && d <= v ? 'on' : ''} />{t}</span>)}{v !== null && <span style={{left: `${at(v)}%`}}><b className="on now" /></span>}</div></div></div></>;
}

// ---- 5, 10, 20 or a number of one's own
const STD = [5, 10, 20];
const NEXT_TIME: [number, string][] = [[0, 'today'], [2, 'in 2 days'], [7, 'in 1 week'], [30, 'in 1 month']];
/** The two pages; `page` is 1 or 2. */
export function HowPages({page}: {page: 1 | 2}) {
  const [k, setK] = useState(2);
  if (page === 1) return <><div className="how-scheme" aria-hidden="true"><DeckIcon icon={0} size={56} /><span>+</span><DeckIcon icon={1} size={56} /><span>→</span><b>{tr("Study", "Обучение")}</b></div>
    <p>{tr("Study is a special deck. It is made every day from all the decks you are learning: new cards and cards you are about to forget.", "Каждый день из ваших колод собирается подборка: новые карточки и те, которые пора повторить.")}</p>
    <p>{tr("Each card comes back right before you'd forget it.", "Карточка возвращается незадолго до того, как вы её забудете.")}</p></>;
  return <><p>{tr("After each card, choose how well you remembered it:", "После каждой карточки оцените, насколько хорошо вы помнили ответ.")}</p>
    <div className="keys">{keys().map(([t, c, note], i) => <div key={t}><button type="button" className={`${c} ${k === i ? 'on' : ''}`} aria-pressed={k === i} onClick={() => setK(i)}>{t}</button><span>{note}</span></div>)}</div>
    <div className="track" aria-hidden="true"><i />{ticks().map(([d, t]) => <span key={t} style={{left: `${at(d)}%`}}>{t}</span>)}<b style={{left: `${at(NEXT_TIME[k][0])}%`}} /></div>
    <p className="next-time" aria-live="polite">{tr('Next time: ' + NEXT_TIME[k][1], 'Следующий повтор ' + ['сегодня', 'через 2 дня', 'через неделю', 'через месяц'][k])}</p>
    <p>{tr("The better you know a card, the less often you see it.", "Чем лучше вы знаете карточку, тем реже она появляется.")}</p><HelpMore topic="study" /></>;
}
const Dots = ({page}: {page: 1 | 2}) => <span className="dots" aria-hidden="true"><i className={page === 1 ? 'on' : ''} /><i className={page === 2 ? 'on' : ''} /></span>;
/** The window by itself, from an (i): Done on the second page closes it. */
export function HowWindow({open, onClose}: {open: boolean; onClose: () => void}) {
  const [page, setPage] = useState<1 | 2>(1);
  useEffect(() => { if (open) setPage(1); }, [open]);
  return <Panel open={open} title={tr('How Study works','Как устроено обучение')} kind="pace how-panel" onClose={onClose} aside={<span className="page-n">{page} / 2</span>}
    foot={<><Dots page={page} /><Main onClick={() => (page === 1 ? setPage(2) : onClose())}>{page === 1 ? tr('Next','Далее') : tr('Done','Готово')}</Main></>}><HowPages page={page} /></Panel>;
}
const offered = (total: number) => STD.filter((_, i) => !i || STD[i - 1] < total);
/** A small deck has fewer choices: the nearest of them is taken. */
const fit = (n: number, total: number) => (STD.includes(n) ? Math.min(n, Math.max(...offered(total))) : n);
export function Options({value, total, first, last, onChange}: {value: number; total: number; first?: ReactNode; last?: ReactNode; /** The second value is true while the field is empty: that is not a choice yet. */ onChange: (n: number, empty?: boolean) => void}) {
  const [custom, setCustom] = useState(value > 0 && !STD.includes(value));
  const seen = (n: number) => {
    const duration = days(Math.ceil(total / Math.max(1, n)));
    return tr(`all ${fmt(total)} seen in ${duration}`, `Все карточки за ${duration}`);
  };
  const zero = (t: ReactNode) => <button type="button" role="radio" className="zero" aria-checked={!custom && value === 0} onClick={() => { setCustom(false); onChange(0); }}>{t}</button>;
  return <div className="pace-opts" role="radiogroup" aria-label={tr('New cards per day', 'Новых карточек в день')}>{first && zero(first)}
    {offered(total).map((n) => <button type="button" role="radio" key={n} data-tour={n === 5 ? "opt5" : undefined} aria-checked={!custom && value === n} onClick={() => { setCustom(false); onChange(n); }}><b>{n}</b><span>{seen(n)}</span></button>)}
    {custom ? <div className="own-n"><input autoFocus inputMode="numeric" maxLength={3} aria-label={tr('Custom number', 'Своё количество')} value={value || ''} onFocus={(e) => e.target.select()} onChange={(e) => { const x = Number(e.target.value.replace(/\D/g, '')); onChange(x, !x); }} />{value > 0 && <span>{seen(value)}</span>}</div>
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setCustom(true); onChange(15); }}><b>{tr('Custom', 'Другое')}</b></button>}
    {last && zero(last)}</div>;
}
const Sum = ({n, where}: {n: number; where: string}) => <><div className="pace-sum"><span>{tr('In total from all your decks', 'Всего по всем колодам')}</span><b>{aDay(n)}</b></div><p className="note">{tr(`You can always change this on the ${where} page.`, `Это можно изменить на странице ${where === 'deck' ? 'колоды' : 'папки'}.`)}</p></>;

/** `how`: the explanation comes first. `then`: Study was pressed, it opens after the choice. */
export interface Ask {how: boolean; then?: boolean; only?: boolean; guided?: boolean}
export const askNow = (user: {studyGuideDone: boolean} | null, then = false): Ask => ({how: !!user && !user.studyGuideDone, then});
interface What {kind: 'deck' | 'folder' | 'own'; /** The number now, 0 if there is none. */ n: number; /** What the deck or folder brings a day now. */ brings: number; /** All decks together now. */ perDay: number; total: number; sum?: number; sample: Card | null}
export function PaceWindow({ask, what, onClose, onSave, onEach}: {ask: Ask; what: What; onClose: () => void; onSave: (n: number) => Promise<void>; onEach?: () => void}) {
  const g = useGuide();
  const guided = !!ask.guided && !!g.step && !g.replay;
  /** 1 and 2 are the pages of How Study works, 0 is the choice. */
  const [page, setPage] = useState<0 | 1 | 2>(ask.how || ask.only ? 1 : 0);

  const own = what.kind === 'own';
  const [n, setN] = useState(fit(guided ? 5 : own ? what.n : what.n || 10, what.total));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const {online} = useSession();
  useHush(true);
  const save = async (v: number) => { setBusy(true); setError(''); try { await onSave(v); } catch (e) { setError((e as Error).message); setBusy(false); } };
  useGot('total', () => { if (guided && online && !busy && !empty && n) void save(n); });
  const close = () => { if (guided || g.replay) g.end(); onClose(); };
  // Count the first automatic display even if the user closes it immediately.
  useEffect(() => { if (ask.how && !ask.only) g.done('study'); }, []);
  const restart = () => {
    if (guided) g.go('how');
    else g.replayOf(['how', 'pick', 'total']);
    setPage(1);
  };
  const next = () => {
    if (page === 1) return setPage(2);
    if (ask.only) return onClose();
    setPage(0);
    if (guided) g.go('pick');
    else if (g.replay) g.got();
  };
  if (page) return <Panel open title={tr('How Study works','Как устроено обучение')} kind="pace how-panel" onClose={close} aside={<span className="page-n">{page} / 2</span>}
    foot={<><Dots page={page} /><Main onClick={next}>{page === 2 && ask.only ? tr('Done','Готово') : tr('Next','Далее')}</Main></>}><HowPages key={page} page={page} /></Panel>;
  const where = what.kind === 'deck' ? 'deck' : 'folder', was = what.brings > 0;
  // In the guide Not now goes back to How Study works, or to the deck when the guide began there.
  const notNow = () => { if (!guided) return onClose(); if (ask.how) { setPage(2); g.go('how'); } else { g.go('c-row'); onClose(); } };
  return <Panel open title={tr('New cards per day', 'Новых карточек в день')} kind="pace" onClose={close} aside={<InfoButton label={tr("How Study works","Как устроено обучение")} onClick={restart} />} foot={<>{error && <p className="error" role="alert">{error}</p>}
    <Main disabled={busy || !online || empty || (!n && !own)} onClick={() => void save(n)}>{own || was ? tr('Done', 'Готово') : tr('Add to Study', 'Добавить в обучение')}</Main>
    {onEach && <Second onClick={onEach}>{tr('Set each deck separately', 'Настроить каждую колоду отдельно')}</Second>}
    {!own && (onEach ? <button type="button" className="link" onClick={() => (was ? void save(0) : notNow())}>{was ? tr('Remove from Study', 'Убрать из обучения') : tr('Not now', 'Не сейчас')}</button> : <Second onClick={() => (was ? void save(0) : notNow())}>{was ? tr('Remove from Study', 'Убрать из обучения') : tr('Not now', 'Не сейчас')}</Second>)}</>}>
    <p>{own ? tr('Keep the number set in each deck, or choose one number for the whole folder.', 'Сохраните настройки отдельных колод или задайте общее количество для всей папки.') : tr(`Every day, this many new cards from this ${where} will appear in Study.`, `Столько новых карточек из этой ${where === 'deck' ? 'колоды' : 'папки'} будет появляться в обучении каждый день.`)}</p>
    <Options value={n} total={what.total} first={own ? <><b>{tr('As set in decks', 'Как в колодах')}</b><span>{what.sum} {tr('a day', 'в день')}</span></> : undefined} onChange={(v, e) => { setEmpty(!!e); setN(v); if (g.step === "pick" && !e) g.go("total"); }} />
    <Sum n={what.perDay - what.brings + (own && !n ? what.sum! : n)} where={where} /></Panel>;
}

/** The line on the page of a deck or a folder. */
export const PaceLine = ({text, onInfo, onChange}: {text: string; onInfo: () => void; onChange: () => void}) => <div className="pace-line" data-tour="pace-line"><span>{tr('New per day', 'Новых в день')}</span><InfoButton label={tr('How Study works', 'Как устроено обучение')} onClick={onInfo} />
  <button type="button" aria-label={tr(`New cards per day: ${text}. Change`, `Новых карточек в день: ${text}. Изменить`)} onClick={onChange}><span className="value">{text}</span><Icon data={ChevronRight} size={18} /></button></div>;
export const deckPaceText = (p: Pace) => (p.folder ? tr(`${p.folder.n}, by folder`, `${p.folder.n}, по папке`) : p.n ? String(p.n) : tr('Not in Study', 'Вне обучения'));
export const folderPaceText = (p: FolderPace, own: boolean) => (p.n ? String(p.n) : own || p.sum ? tr(`${p.sum}, by deck`, `${p.sum}, по колодам`) : tr('Not in Study', 'Вне обучения'));

// ---- the decks of a saved folder one by one; everything is saved with the last one
export function EachDeck() {
  const {id} = useParams();
  const l = useLoad(() => api<FolderFull>(`/api/folders/${id}`), id!);
  const f = l.data;
  if (!f) return <div className="page wide"><TopBar /><div className="col"><main>{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</main></div></div>;
  return !f.saved || f.own || !f.decks.length || !f.pace ? <Navigate to={`/f/${id}`} replace /> : <Each f={f} pace={f.pace} />;
}
function Each({f, pace}: {f: FolderFull; pace: FolderPace}) {
  // The window with a new avatar waits until all decks are done.
  useHush(true);
  const go = useNavigate();
  const then = (useLocation().state as {then?: boolean} | null)?.then;
  const wide = useWide();
  const {online} = useSession();
  const set = !pace.n && pace.sum > 0;
  const [v, setV] = useState<(number | null)[]>(() => f.decks.map((d, i) => (set ? fit(d.stats!.pace, d.total) : i ? null : fit(10, d.total))));
  const [i, setI] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [empty, setEmpty] = useState(false);
  const d = f.decks[i], n = v[i]!, end = i === f.decks.length - 1;
  const put = (x: number) => setV(v.map((y, k) => (k === i ? x : y)));
  const to = (k: number) => { if (v[k] === null) setV(v.map((y, j) => (j === k ? fit(n, f.decks[k].total) : y))); setEmpty(false); setI(k); };
  const prev = () => (i ? to(i - 1) : go(`/f/${f.id}`, {replace: true, state: {ask: {how: false, then}}}));
  const next = async () => {
    if (!end) return to(i + 1);
    setBusy(true); setError('');
    try {
      await api(`/api/folders/${f.id}/pace`, 'PUT', {decks: f.decks.map((x, k) => ({id: x.id, n: v[k] ?? 0}))});
      go(then && v.some((x) => x) ? `/study?folder=${f.id}` : `/f/${f.id}`, {replace: true});
    } catch (e) { setError((e as Error).message); setBusy(false); }
  };
  const all = pace.perDay - (pace.n || pace.sum) + v.reduce<number>((a, x) => a + (x ?? 0), 0);
  const body = <><div className="each-deck"><DeckIcon icon={d.icon} size={64} /><span><b>{soft(d.name)}</b><small>{cards(d.total)}</small></span></div>
    <Options key={d.id} value={n} total={d.total} last={<b>{tr('Not in Study', 'Вне обучения')}</b>} onChange={(x, e) => { put(x); setEmpty(!!e); }} /><Sum n={all} where="folder" />{error && <p className="error" role="alert">{error}</p>}</>;
  const nextBtn = <Main disabled={busy || empty || (end && !online)} onClick={() => void next()}>{end ? tr('Done', 'Готово') : tr(tr('Next','Далее'), 'Далее')}</Main>;
  if (!wide) return <div className="page each"><TopBar /><div className="col"><header className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={prev} /><h1>{tr('New cards per day', 'Новых карточек в день')}</h1><span className="count">{`${i + 1} / ${f.decks.length}`}</span></header><Steps i={i + 1} n={f.decks.length} /><main>{body}</main><div className="foot">{nextBtn}</div></div></div>;
  return <div className="page frame each"><TopBar /><div className="split"><nav className="side-list" aria-label={f.name}><div className="head"><h1>{soft(f.name)}</h1></div>
    <div className="side-rows">{f.decks.map((x, k) => <button type="button" key={x.id} disabled={busy} onClick={() => { if (k !== i) to(k); }} ref={k === i ? (el) => { el?.scrollIntoView({block: 'nearest'}); } : undefined} className={`side-deck ${k === i ? 'on' : ''}`} aria-current={k === i ? 'step' : undefined}><DeckIcon icon={x.icon} size={44} /><span className="grow"><b>{soft(x.name)}</b><small>{cards(x.total)}</small></span><em>{v[k] === null ? '' : v[k] || tr('Not in Study', 'Вне обучения')}</em></button>)}</div></nav>
    <section className="pane"><header className="head"><h1>{tr('New cards per day', 'Новых карточек в день')}</h1><span className="count">{`${i + 1} / ${f.decks.length}`}</span></header><Steps i={i + 1} n={f.decks.length} /><main>{body}<div className="foot two"><Second onClick={prev}>{tr('Back', 'Назад')}</Second>{nextBtn}</div></main></section></div></div>;
}
