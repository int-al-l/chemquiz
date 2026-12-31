import {Sparkles, GraduationCap, BookOpen, Books, Pencil, Calculator, ScalesBalanced, Magnet, ChartPie, ChartLine, Puzzle, Globe, Compass, MapPin, Plane, Rocket, Sun, Moon, Cloud, Snowflake, Binoculars, Cpu, Code, Keyboard, Bug, Camera, Palette, MusicNote, Headphones, Medal, Target} from '@gravity-ui/icons';
import {ZoomButton, ZoomPic} from './zoom.tsx';
import {Fragment, createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {CSSProperties, ReactNode, TouchEvent} from 'react';
import {Link, useNavigate} from 'react-router-dom';
import {Button, Checkbox, Icon, Modal, Popup, Switch, TextInput} from '@gravity-ui/uikit';
import {Sides, Share as ShareIcon, Folder as FolderPic, Sheet, ChevronDown, ChevronRight, Bank, ArrowUpRight, Book, Check, Clock, ChevronLeft, CircleInfo, DiamondExclamation, Display, Droplet, Flag, Flask, Font, Heart, Layers, Magnifier, Molecule, Persons, Planet, Play, ShieldCheck, Star, Thunderbolt, Bulb, Xmark, RoundFlask, Condenser, FilterFunnel, Adapter, Gauge, Column, Stopper, TestTube, Cylinder, Flame, Shield, Spectrum} from './icons.ts';
import type {IconData} from '@gravity-ui/uikit';
import {currentLabels, tr, LanguageSwitch, ruPlural, useI18n} from './i18n.tsx';
import {fmt} from './language.ts';
import {WARNING_SECONDS} from './playTimer.ts';
import avatars from '../../shared/avatars.json';
import {AvatarArt, type Mood} from './AvatarArt.tsx';
import {levelOf} from '../../shared/level.ts';
import {HelpTop} from './help.tsx';
import {store, api, away, flush, isDown, loginUrl, matches, meant} from './api.ts';
import type {AllDecks, ApiError, Card, DeckBrief, DeckChoice, FolderBrief, Me, Stats} from './api.ts';
import {retreat, useBackStep} from './trail.ts';
import {Photo, PhotoScale} from './photo.tsx';

export interface Session {user: Me | null; demo: boolean; profileUrl: string; online: boolean; setUser: (u: Me | null) => void;
  /** Asks the server for new achievements. */ refresh: () => void; hush: (by: 1 | -1) => void}
export const AiContext = createContext<{model: string; show: (mode: 'chat' | 'quiz', prompt?: string) => void} | null>(null);
export const useAi = () => useContext(AiContext);
export const SessionCtx = createContext<Session>(null!);
export const useSession = () => useContext(SessionCtx);
/** While questions or cards are on the screen, the window with a new avatar waits. */
export function useHush(on: boolean) {
  const {hush} = useSession();
  useLayoutEffect(() => { if (!on) return; hush(1); return () => hush(-1); }, [on]);
}
export const signIn = (to = location.pathname + location.search) => { away.on = true; location.href = loginUrl(document.documentElement.lang, to); };

// ---- pictures and icons
const AMBER = ['#ffe9c6', '#7a4300'] as const, BLUE = ['#e1effd', '#0a6ed1'] as const, ORANGE = ['#ffeacd', '#b53d00'] as const, GREEN = ['#d6f1e4', '#146b41'] as const;
const drawing = (path: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${path}"/></svg>`;
const DECK: [IconData, string, string][] = [
  [Flask, ...AMBER], [Font, ...BLUE], [Bank, ...GREEN], [Molecule, ...ORANGE], [Flag, ...BLUE], [Heart, ...ORANGE], [Planet, ...GREEN], [Star, ...AMBER],
  [RoundFlask, ...AMBER], [Condenser, ...BLUE], [FilterFunnel, ...GREEN], [Adapter, ...ORANGE], [Droplet, ...BLUE], [Gauge, ...ORANGE], [Column, ...GREEN], [Stopper, ...AMBER], [TestTube, ...BLUE], [Cylinder, ...GREEN], [Flame, ...ORANGE], [Shield, ...AMBER], [Spectrum, ...BLUE],
  [ShieldCheck, '#dcf3e7', '#146b41'], [DiamondExclamation, '#ffeef2', '#b0002a'],
  [drawing('M12 2l9 5v10l-9 5-9-5V7z M7 9v6m4 3 6-3m0-6-5-3'), ...GREEN],
  [drawing('M5 3c0 9 14 9 14 18M19 3c0 9-14 9-14 18M6 6h12M6 18h12M9 9h6M9 15h6'), ...BLUE],
  [drawing('M3 3h16v16q0 2-2 2H7q-2 0-2-2V6z M5 12q4-2 7 0t7 0M15 7h4m-3 3h3m-4 6h4'), ...AMBER],
  [drawing('M4 20 17 7M6 18C0 5 15 6 21 3c-1 10-2 18-15 15Z'), ...GREEN],
  [drawing('M10 14V4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0ZM12 17v-6m6-6h2m-2 4h1'), ...ORANGE],
  [drawing('M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5m-9 5v10M8 5l9 5'), ...BLUE],
  [FolderPic, 'rgba(0,0,0,.06)', 'rgba(0,0,0,.7)'],
  [Sheet, ...AMBER], // TEST_ICON
  [GraduationCap, ...BLUE],  [BookOpen, ...GREEN],  [Books, ...AMBER],  [Pencil, ...ORANGE],  [Calculator, ...BLUE],
  [ScalesBalanced, ...GREEN],  [Magnet, ...AMBER],  [ChartPie, ...ORANGE],  [ChartLine, ...BLUE],  [Puzzle, ...GREEN],
  [Globe, ...AMBER],  [Compass, ...ORANGE],  [MapPin, ...BLUE],  [Plane, ...GREEN],  [Rocket, ...AMBER],
  [Sun, ...ORANGE],  [Moon, ...BLUE],  [Cloud, ...GREEN],  [Snowflake, ...AMBER],  [Binoculars, ...ORANGE],
  [Cpu, ...BLUE],  [Code, ...GREEN],  [Keyboard, ...AMBER],  [Bug, ...ORANGE],  [Camera, ...BLUE],
  [Palette, ...GREEN],  [MusicNote, ...AMBER],  [Headphones, ...ORANGE],  [Medal, ...BLUE],  [Target, ...GREEN],
];
export function DeckIcon({icon, size = 52}: {icon: number | string; size?: number}) {
  if (typeof icon === "string") return <img className="deck-icon" style={{width: size, height: size, objectFit: "cover"}} src={icon} alt="" />;
  const [d, bg, color] = DECK[icon % DECK.length];
  return <span className="deck-icon" style={{width: size, height: size, background: bg, color}}><Icon data={d} size={Math.round(size * (String(d).includes('0 0 64 64') ? 0.62 : 0.5))} /></span>;
}
export const FolderIcon = ({icon = 29, size = 52}: {icon?: number | string; size?: number}) => icon !== 29 ? <DeckIcon icon={icon} size={size} /> : <span className="deck-icon folder" style={{width: size, height: size}}><Icon data={FolderPic} size={Math.round(size * 0.54)} /></span>;
export const TILES: Record<string, [IconData, string, string]> = {
  users: [Persons, ...GREEN], groups: [Persons, ...BLUE], play: [Play, ...ORANGE], book: [Book, ...AMBER], decks: [Layers, ...BLUE], host: [Display, ...BLUE],
};
export function Tile({kind, size = 64}: {kind: string; size?: number}) {
  const [d, bg, color] = TILES[kind];
  return <span className="deck-icon kind" style={{width: size, height: size, background: bg, color, borderRadius: 12}}><Icon data={d} size={Math.round(size * 0.54)} /></span>;
}
export const AVATARS = avatars;
export function Avatar({n, size = 44, mood, avatarNumber}: {n: number; size?: number; mood?: Mood; avatarNumber?: number}) {
  const {user} = useSession();
  const a = AVATARS.find((x) => x.id === n) ?? AVATARS[0];
  return <span className="avatar" style={{width: size, height: size}}>
    <AvatarArt avatar={a} mood={mood} animate={user?.avatarAnimations !== false} />
    {avatarNumber && <i className="avatar-number">{avatarNumber}</i>}
  </span>;
}
/** `lazy`: in long lists a picture loads when it is near the screen. */
export const Pic = ({src, alt = '', lazy}: {src: string; alt?: string; lazy?: boolean}) => <Photo className="pic" src={src} alt={alt} loading={lazy ? 'lazy' : undefined} />;
export const OPTION: [IconData, string][] = [[Droplet, 'blue'], [Thunderbolt, 'amber'], [Star, 'orange'], [Bulb, 'green'], [Heart, 'red'], [Planet, 'violet']];
export function AnswerSymbol({index, size}: {index: number; size: number}) {
  return <span aria-hidden="true" className="answer-symbol"><Icon data={OPTION[index][0]} size={size} /></span>;
}

// ---- page frame
/** True inside the list of decks on a computer: a page there is only its right part. */
export const InFrame = createContext(false);
/** The list on the left does not lead to this page, so it has its own way back. */
export const BackInFrame = createContext(false);
/** The name of the page in the tab of the browser and in its history. */
let titling = 0;
export function setTitle(name?: string | null) {
  // Not on every letter of a name being typed: a new title makes the browser check the styles of the whole page again.
  clearTimeout(titling);
  titling = window.setTimeout(() => { const next = name ? `${name} · OdanQuiz` : 'OdanQuiz'; if (document.title !== next) document.title = next; }, 250);
}
/** The same for a page without <Page>. */
export function Named({title}: {title: string}) { useEffect(() => setTitle(title), [title]); return null; }
export function Page({title, tab, back, right, wide, children, className = '', foot, bare}: {
  title?: ReactNode; /** The name in the tab of the browser when it is not the title. */ tab?: string; back?: string | (() => void); right?: ReactNode; wide?: boolean; children: ReactNode; className?: string; foot?: ReactNode; bare?: boolean;
}) {
  const {t} = useI18n();
  const go = useNavigate();
  // A title with a picture and numbers has its name in `.t`.
  const h1 = useRef<HTMLHeadingElement>(null), framed = useContext(InFrame);
  useEffect(() => { const name = tab ?? (typeof title === 'string' ? title : h1.current?.querySelector('.t')?.textContent); if (name || !framed) setTitle(name); });
  const inside = useContext(BackInFrame);
  // Those who are signed in have the language on the main page and in Settings; a guest may come by a link straight here.
  const {user} = useSession();
  if (framed) return <section className={`pane ${className}`}>{(title || right) && <header className="head">{inside && back && <IconButton className="frame-back" label={t('Back', 'Назад')} icon={ChevronLeft} onClick={() => (typeof back === 'string' ? retreat(go, back) : back())} />}<h1 ref={h1}>{title}</h1>{right}</header>}<main>{children}</main></section>;
  return (
    <div className={`page ${wide ? 'wide' : ''} ${bare ? 'bare' : ''} ${className}`}>
      <TopBar />
      <div className="col">
        {(title !== undefined || back || right) && <header className="head">
          {back && <IconButton className="back-button" label={t('Back', 'Назад')} icon={ChevronLeft} onClick={() => (typeof back === 'string' ? retreat(go, back) : back())} />}
          <h1 ref={h1}>{title}</h1>
          {!user && (!right || className.split(' ').includes('deck-page') || className === 'editor') && className !== 'settings' && <div className="mobile-lang"><LanguageSwitch /></div>}
          {right}
        </header>}
        <main>{children}</main>
        {foot && <div className="foot">{foot}</div>}
      </div>
    </div>
  );
}
export function LevelProgress({lv, children}: {lv: ReturnType<typeof levelOf>; children?: ReactNode}) {
  const {t} = useI18n();
  const label = t(`Level ${lv.level}`, `Уровень ${lv.level}`);
  return <>
    <span><strong>{label}{children}</strong><em>{`${lv.have} / ${lv.need} XP`}</em></span>
    <i role="progressbar" aria-label={label} aria-valuenow={lv.have} aria-valuemax={lv.need}>
      <i style={{width: `${100 * lv.have / lv.need}%`}} />
    </i>
  </>;
}

function PlayerSummary({user}: {user: Me}) {
  const {t} = useI18n();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useBackStep(open, () => setOpen(false));
  const lv = levelOf(user.xp);
  const left = lv.need - lv.have;
  return <div className="top-player">
    <div className="player-details">
      <Link to="/profile" className="player-name" dir="auto" title={user.name}>{user.name}</Link>
      <button ref={button} type="button" className="level-toggle" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        {t('Level', 'Уровень')} {lv.level}<Icon data={ChevronDown} size={14} />
      </button>
    </div>
    <Link to="/profile" className="me-link" aria-label={t('Your profile', 'Профиль')}><Avatar n={user.avatar} /></Link>
    <Popup open={open} anchorElement={button.current} onOpenChange={setOpen} placement="bottom-end" hasArrow offset={12}
      role="dialog" initialFocus={0} aria-label={t('Level progress', 'Прогресс уровня')} className="level-popup">
      <div className="lv">
        <LevelProgress lv={lv} />
        <small>{t(`${left} XP to level ${lv.level + 1}`, `До уровня ${lv.level + 1} осталось ${left} XP`)}</small>
      </div>
    </Popup>
  </div>;
}

export function TopBar() {
  const ai = useAi();
  const {t} = useI18n();
  const {user, online} = useSession();
  return <div className="top">
    <Link to="/" className="logo" aria-label="OdanQuiz">
      <img src="/odanquiz.svg" alt="" width={28} height={28} />
      <b>OdanQuiz</b>
    </Link>
    <div className="top-actions">
      {/* Signed in, Help is in the profile. */}
      {!user && <HelpTop />}
      {ai && <button type="button" className="ai-launch" aria-haspopup="dialog" aria-label={t('AI assistant', 'ИИ-ассистент')}
        title={t('AI assistant', 'ИИ-ассистент')} onClick={() => ai.show('chat')}><Icon data={Sparkles} size={20} /><span>{t('AI assistant', 'ИИ-ассистент')}</span></button>}
      <LanguageSwitch />
      {user ? <PlayerSummary user={user} /> : <button className="link" disabled={!online} onClick={() => signIn()}>{t('Sign in', 'Войти')}</button>}
    </div>
  </div>;
}
export const IconButton = ({label, icon, onClick, className = '', size = 22, disabled}: {label: string; icon: IconData; onClick?: () => void; className?: string; size?: number; disabled?: boolean}) =>
  <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} disabled={disabled} onClick={onClick}><Icon data={icon} size={size} /></button>;
export const Main = ({children, onClick, disabled, to}: {children: ReactNode; onClick?: () => void; disabled?: boolean; to?: string}) => {
  const go = useNavigate();
  return <Button className="main-btn" view="action" size="xl" width="max" disabled={disabled} onClick={onClick ?? (() => to && go(to))}>{children}</Button>;
};
export const Second = ({children, onClick, disabled, to, danger}: {children: ReactNode; onClick?: () => void; disabled?: boolean; to?: string; danger?: boolean}) => {
  const go = useNavigate();
  return <Button className="second-btn" view={danger ? 'outlined-danger' : 'outlined'} size="xl" width="max" disabled={disabled} onClick={onClick ?? (() => to && go(to))}>{children}</Button>;
};

/** The menu "⋯" closes by a tap outside and by Escape. A new avatar waits until it is closed. */
export function Veil({onClose}: {onClose: () => void}) {
  const {t} = useI18n();
  const close = useRef(onClose);
  close.current = onClose;
  useHush(true);
  useBackStep(true, onClose);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  // The button that opened the menu gets the focus back, also after a window opened from the menu.
  useLayoutEffect(() => { const from = document.activeElement; return () => { if (from instanceof HTMLElement && from !== document.body && from.isConnected && !document.activeElement?.matches('input, textarea')) from.focus({preventScroll: true}); }; }, []);
  return <button type="button" className="veil" aria-label={t('Close menu', 'Закрыть меню')} onClick={onClose} />;
}
/** A page that needs an account, opened by a guest. */
export function SignInFirst({title, back, kind = 'users', children}: {title: string; back: string; kind?: string; children: ReactNode}) {
  const {t} = useI18n();
  const {online} = useSession();
  return <Page title={title} back={back}><div className="center"><Tile kind={kind} size={96} /><h2>{children}</h2><Main disabled={!online} onClick={() => signIn()}>{t('Continue with Odan', 'Войти через Odan')}</Main></div></Page>;
}

// ---- windows: from the bottom on a phone, in the middle on a computer
/** A window takes the focus when it opens, so autoFocus does not work there. The field to begin with has data-first. */
const firstField = {get current() { return document.querySelector<HTMLElement>('.panel [data-first]'); }};
export function Panel({open, title, onClose, children, foot, tall, aside, kind = ''}: {open: boolean; title: string; onClose: () => void; children: ReactNode; foot?: ReactNode; tall?: boolean; aside?: ReactNode; kind?: string}) {
  const {t} = useI18n();
  useHush(open);
  useBackStep(open, onClose);
  return <Modal open={open} initialFocus={firstField} onOpenChange={(o) => { if (!o) onClose(); }} className="panel-modal" contentClassName={`panel ${tall ? 'tall' : ''} ${kind}`} aria-label={title}>
    <div className="panel-head"><h2>{soft(title)}</h2>{aside}<IconButton label={t('Close', 'Закрыть')} icon={Xmark} onClick={onClose} /></div>
    <div className="panel-body">{children}</div>{foot && <div className="panel-foot">{foot}</div>}
  </Modal>;
}
/** The window of the phone itself: from there a link goes straight to a chat. */
export function SendLink({url, disabled}: {url: string; disabled?: boolean}) {
  const {t} = useI18n();
  if (!navigator.share || !matchMedia('(pointer: coarse)').matches) return null;
  return <Second disabled={disabled} onClick={() => void navigator.share({title: 'OdanQuiz', url}).catch(() => {})}><Icon data={ShareIcon} size={18} />{t('Send', 'Отправить')}</Second>;
}
/** The safe button is yellow and on the right. A tap outside does nothing. */
export function Ask({open, title, note, yes, no, other, onYes, onNo}: {open: boolean; title: string; note?: string; yes: string; no: string; /** One more way. */ other?: {text: string; onClick: () => void}; onYes: () => unknown; onNo: () => void}) {
  // The second tap of a double one does nothing.
  const [busy, setBusy] = useState(false);
  const agree = async () => { if (busy) return; setBusy(true); try { await onYes(); } finally { setBusy(false); } };
  useHush(open);
  useBackStep(open, onNo);
  return <Modal open={open} onOpenChange={(o) => { if (!o) onNo(); }} disableOutsideClick className="ask-modal" contentClassName="ask" aria-label={title}>
    <h2>{soft(title)}</h2>{note && <p>{note}</p>}
    {other && <Second onClick={other.onClick}>{other.text}</Second>}
    <div className="two"><Second danger onClick={() => void agree()}>{yes}</Second><Main onClick={onNo}>{no}</Main></div>
  </Modal>;
}
/** The sign-in is over, or another account is open in the next tab. Nothing on the page is lost: it opens again after the sign-in. */
export function SignedOut({other, onGuest}: {other: boolean; onGuest: () => void}) {
  const {t} = useI18n(), title = other ? t('Another account is open', 'Открыт другой аккаунт') : t('You are signed out', 'Вы вышли из аккаунта');
  return <Modal open onOpenChange={() => {}} disableOutsideClick disableEscapeKeyDown className="ask-modal" contentClassName="ask" aria-label={title}>
    <h2>{title}</h2><p>{other ? t('You have signed in with it in another tab', 'Вы вошли в него в другой вкладке') : t('Sign in again to go on from here', 'Войдите снова, чтобы продолжить с этого места')}</p>
    <div className="two"><Second onClick={onGuest}>{other ? t('Not now', 'Позже') : t('As a guest', 'Без входа')}</Second><Main onClick={() => { if (other) location.reload(); else signIn(); }}>{other ? t('Reload', 'Обновить') : t('Sign in', 'Войти')}</Main></div>
  </Modal>;
}
/** The deck or the quiz was deleted, or the person may no longer change it. What is on the screen can be kept as their own. */
export function Shut({status, quiz, busy, onKeep, onLeave}: {status: number; quiz?: boolean; busy?: boolean; onKeep: () => void; onLeave: () => void}) {
  const {t} = useI18n(), open = status === 403 || status === 404;
  useHush(open);
  useBackStep(open, () => {});
  const title = status === 403 ? quiz ? t('You can no longer edit this quiz', 'Вы больше не можете менять этот квиз') : t('You can no longer edit this deck', 'Вы больше не можете менять эту колоду')
    : quiz ? t('This quiz is no longer available', 'Квиз больше недоступен') : t('This deck is no longer available', 'Колода больше недоступна');
  return <Modal open={open} onOpenChange={() => {}} disableOutsideClick disableEscapeKeyDown className="ask-modal" contentClassName="ask" aria-label={title}>
    <h2>{title}</h2><p>{quiz ? t('You can save your version as a new quiz', 'Свою версию можно сохранить как новый квиз') : t('You can save your version as a new deck', 'Свою версию можно сохранить как новую колоду')}</p>
    <div className="two"><Second danger onClick={onLeave}>{t('Leave', 'Выйти')}</Second><Main disabled={busy} onClick={onKeep}>{t('Save as new', 'Сохранить')}</Main></div>
  </Modal>;
}
export function LessonNote({lesson}: {lesson: NonNullable<Card['lesson']>}) {
  const {t} = useI18n();
  return <div className="lesson-note">
    <p>{lesson.note}</p>
    {lesson.url && lesson.ref && <a href={lesson.url} target="_blank" rel="noreferrer" aria-label={t(`Source: ${lesson.ref} (opens in a new tab)`, `Источник — ${lesson.ref} (откроется в новой вкладке)`)}>
      {lesson.ref} <Icon data={ArrowUpRight} size={14} />
    </a>}
  </div>;
}
export function LessonCard({card, shown}: {card: Card; shown: boolean}) {
  const {t} = useI18n();
  const pic = card.images[0];
  return <article className="flash lesson-card" aria-live="polite">
    <div className="lesson-body">
      {card.topic && !pic && <small>{card.topic}</small>}
      {pic && <ZoomPic src={pic} alt={shown ? card.name : t('Identify this hazard pictogram', 'Что означает этот знак опасности?')} />}
      {(!pic || shown) && <h1>{soft(card.name)}</h1>}
      {shown && <>
        <p className="lesson-answer">{card.description}</p>
        {card.lesson && <LessonNote lesson={card.lesson} />}
      </>}
    </div>
  </article>;
}
export function CardInfo({card, onClose}: {card: Card | null; onClose: () => void}) {
  const last = useRef(card);
  if (card) last.current = card;
  const c = last.current;
  return <Panel open={!!card} title={c?.name ?? ''} onClose={onClose}>{c && <>{c.images[0] && <div className="info-pic"><CardPhotos key={c.id} c={c} alt={c.name} /></div>}<p className="info-text">{rich(c.description)}</p>{c.lesson && <LessonNote lesson={c.lesson} />}</>}</Panel>;
}
export function InfoButton({onClick, label}: {onClick: () => void; label?: string}) {
  const {t} = useI18n();
  return <IconButton label={label ?? t('Description', 'Описание')} icon={CircleInfo} className="info" onClick={onClick} />;
}

// ---- small parts
// React copies the text into the element as its default value, and every such change makes the browser look through the styles of the whole page.
const PLAIN = import.meta.env.PROD ? {defaultValue: ''} : {};
const GROWS = typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content');
// Browsers without field-sizing: the height is set by hand, and once more when the width or the font changes. All fields are measured together: one by one it is slow.
const fitFields = (list: Iterable<HTMLTextAreaElement>) => {
  const all = [...list].filter((el) => el.offsetParent);
  for (const el of all) el.style.height = 'auto';
  const sizes = all.map((el) => el.scrollHeight + 2);
  all.forEach((el, i) => { el.style.height = `${sizes[i]}px`; });
};
if (!GROWS && typeof window !== 'undefined') {
  let t = 0;
  const all = () => { clearTimeout(t); t = window.setTimeout(() => fitFields(document.querySelectorAll<HTMLTextAreaElement>('textarea.growing')), 120); };
  addEventListener('resize', all); void document.fonts?.ready.then(all);
}
/** The numbers of a list take one width, so all its lines begin at the same place. */
export const numbered = (of: number) => ({'--n': String(of).length}) as CSSProperties;
/** A field that grows with its text. With onEnter, Enter is left to the form: a new line can be pasted, not typed by accident. A name or an answer is oneLine: it wraps, but holds no line breaks. */
export function GrowingField({value, onChange, className = '', invalid, onEnter, onLines, oneLine, ...rest}: {value: string; invalid?: boolean; oneLine?: boolean; /** Several lines or cells are pasted: true when they have been taken as a list. */ onLines?: (text: string, whole: boolean) => boolean; onEnter?: (el: HTMLElement) => void; onChange: (v: string) => void; className?: string; placeholder?: string; 'aria-label'?: string; maxLength?: number; autoFocus?: boolean}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { if (!GROWS && ref.current) fitFields([ref.current]); }, [value]);
  return <textarea {...rest} {...PLAIN} aria-invalid={invalid} ref={ref} rows={1} className={`growing ${className}`} value={value} onPaste={(e) => { const text = e.clipboardData.getData('text/plain'), el = e.currentTarget; if (onLines && /[\n\t]/.test(text.trim()) && onLines(text, el.selectionStart === 0 && el.selectionEnd === el.value.length)) e.preventDefault(); }} onChange={(e) => onChange(oneLine ? e.target.value.replace(/\s*\n\s*/g, ' ') : e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (oneLine || (onEnter && !e.shiftKey))) { e.preventDefault(); if (!e.nativeEvent.isComposing) onEnter?.(e.currentTarget); } }} />;
}
/** A list of cards longer than this has a search of its own. */
export const SEARCH_FROM = 20;
/** `near`: nothing has these words, so the lists show what is close to them (`meant`). */
export function Search({value, onChange, label, end, near}: {value: string; onChange: (v: string) => void; label?: string; end?: ReactNode; near?: boolean}) {
  const {t} = useI18n();
  return <><TextInput className="search" size="xl" value={value} onUpdate={onChange} placeholder={t('Search', 'Поиск')} controlProps={{'aria-label': label ?? t('Search decks', 'Поиск колод')}} hasClear
    startContent={<span className="search-icon"><Icon data={Magnifier} size={18} /></span>} endContent={end} />
    {near && <p className="near-note" role="status">{t('No exact match. Similar:', 'Точного совпадения нет. Похожее:')}</p>}</>;
}
/** What the lists of decks are searched by. */
export const deckNames = (...lists: {name: string; otherName?: string; author?: string}[][]) => lists.flat().flatMap((x) => [x.name, x.otherName, x.author]);
export function Segments<T extends string | number>({label, value, options, onChange, note, custom}: {
  label: string; value: T; options: [T, string][]; onChange: (v: T) => void; note?: string; custom?: {min: number; max: number};
}) {
  const {t} = useI18n();
  const known = options.some(([v]) => v === value);
  const [open, setOpen] = useState(!known);
  const [text, setText] = useState(String(value));
  const id = useId();
  useEffect(() => { if (!known) setOpen(true); }, [known]);
  const fix = () => {
    const n = Number(text.replace(/\D/g, ''));
    const v = Math.min(custom!.max, Math.max(custom!.min, n || custom!.min));
    setText(String(v)); onChange(v as T);
  };
  return <div className="seg-wrap"><div className="seg" role="radiogroup" aria-label={label}>
    {options.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={!open && v === value} onClick={() => { setOpen(false); onChange(v); }}>{t}</button>)}
    {custom && (open ? <input id={id} autoFocus={known} inputMode="numeric" maxLength={4} aria-label={t(`${label}, custom`, `${label}, своё значение`)} value={text} onFocus={(e) => e.currentTarget.select()} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
      onBlur={fix} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setText(String(Math.min(custom.max, Math.max(custom.min, Number(value))))); setOpen(true); }}>{t('Custom', 'Другое')}</button>)}
  </div>{note && <p className="note">{note}</p>}</div>;
}
/** Decks | Quizzes: in Library, Play and Host a game. */
export type LibraryKind = 'decks' | 'tests';
export function KindTabs({value, onChange}: {value: LibraryKind; onChange: (v: LibraryKind) => void}) {
  const {t} = useI18n();
  return <div className="seg kind-tabs" role="radiogroup" aria-label={t('Library', 'Библиотека')}>
    {([['decks', t('Decks', 'Колоды')], ['tests', t('Quizzes', 'Квизы')]] as const).map(([v, name]) =>
      <button type="button" key={v} role="radio" aria-checked={v === value} onClick={() => { if (v !== value) onChange(v); }}>{name}</button>)}
  </div>;
}
export const Toggle = ({label, checked, onChange, disabled}: {label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean}) =>
  <Switch size="l" disabled={disabled} checked={checked} onUpdate={onChange} controlProps={{'aria-label': label}} />;
export const Bar = ({s}: {s: {total: number; learned: number; learning: number}}) => {
  const {t} = useI18n();
  const w = (n: number) => `${s.total ? (n / s.total) * 100 : 0}%`;
  return <span className="bar" role="img" aria-label={t(`${s.learned} learned, ${s.learning} learning, ${s.total - s.learned - s.learning} new`, `Выучено ${s.learned}, в работе ${s.learning}, новых ${s.total - s.learned - s.learning}`)}><i style={{width: w(s.learned)}} /><b style={{width: w(s.learning)}} /></span>;
};
export const Due = ({n}: {n: number}) => {
  const {t} = useI18n();
  return n ? <span className="due">{t(`${n} due`, `На сегодня: ${n}`)}</span> : null;
};
type Pick4 = {total: number; learned: number; learning: number; due: number};
export const inStudy = (s: Stats) => s.ruled || s.pace > 0;
export const paceNote = (s: Stats) => (s.ruled ? tr('set by folder', 'По настройкам папки') : s.pace ? tr(`${s.pace} new a day`, `Новых в день: ${s.pace}`) : tr('not in Study', 'Вне обучения'));
/** The bar in words. Parts that are zero are left out; a deck nobody has started is just its cards. */
export const StatsLine = ({s}: {s: Pick4}) => {
  const fresh = s.total - s.learned - s.learning, words: [number, string, string][] = [[s.learned, 'g', tr('learned', 'выучено')], [s.learning, 'y', tr('learning', 'в работе')], [fresh, '', tr('new', ruPlural(fresh, 'новая', 'новые', 'новых'))]];
  return <><span className="stats"><Bar s={s} /><Due n={s.due} /></span>
    <span className="stat-words">{s.learned + s.learning ? words.filter(([n]) => n > 0).map(([n, c, text]) => <span key={text} className={c}>{n} {text}</span>) : cards(s.total)}</span></>;
};
/** 1 of 2 decks: after «из» the word stands in another case. */
const partOf = (n: number, all: number) => tr(`${n} of ${decksN(all)}`, `${n} из ${fmt(all)}\u00a0${ruPlural(all, 'колоды', 'колод', 'колод')}`);
export const decksN = (n: number, acc = false) => currentLabels().decks(n, acc);
export const cards = (n: number, acc = false) => currentLabels().cards(n, acc);
export {fmt};
// Gravity's "cup" is a coffee cup, so the trophy is drawn here in the same line style.
const Trophy = ({size}: {size: number}) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4v1a3.5 3.5 0 0 0 3.3 3.5M17 6h3v1a3.5 3.5 0 0 1-3.3 3.5" /><path d="M12 14v3.5M8.5 20h7M9.5 20c0-1.6 1-2.5 2.5-2.5s2.5.9 2.5 2.5" /></svg>;
export const Points = ({n, size = 20, plus}: {n: number; size?: number; plus?: boolean}) => <span className="points"><Trophy size={size} />{plus && '+'}{fmt(n)}</span>;
export const Steps = ({i, n}: {i: number; n: number}) => {
  const {t} = useI18n();
  return <div className="steps" role="progressbar" aria-label={t('Progress', 'Прогресс')} aria-valuemin={0} aria-valuemax={n} aria-valuenow={i}><i style={{width: `${(i / n) * 100}%`}} /></div>;
};
export function QuestionTimer({left, seconds, iconSize = 19}: {left: number; seconds: number; iconSize?: number}) {
  const {t} = useI18n();
  const label = t(`${left} ${left === 1 ? 'second' : 'seconds'} left`, `До конца вопроса ${left} ${ruPlural(left, 'секунда', 'секунды', 'секунд')}`);
  return <span role="timer" aria-label={label} className={`play-timer${left <= WARNING_SECONDS ? ' urgent' : ''}${seconds >= 100 ? ' long' : ''}`}>
    <Icon data={Clock} size={iconSize} /><span>{left}<span className="unit"> {t('s', 'с')}</span></span>
  </span>;
}
/** Stands in place of the timer once it has run out without an answer. */
export const TimeUp = () => <span className="play-timer urgent"><Icon data={Clock} size={19} /><span>{tr("Time’s up", "Время вышло")}</span></span>;
export function CountdownRing({left, total, run}: {left: number; total: number; run: boolean}) {
  const k = Math.max(0, left / total);
  return <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46.5" stroke="rgba(0,0,0,.08)" />
    <circle key={`${run}-${Math.round(left)}`} className={run ? 'run' : ''} cx="50" cy="50" r="46.5" stroke="#ffbe5c" pathLength={100} strokeDasharray="100" style={{strokeDashoffset: -100 * (1 - k), '--from': -100 * (1 - k), animationDuration: `${left}ms`} as CSSProperties} /></svg>;
}
/** 3, 2, 1 before a question. Server time, so the board and the phones show the same number. */
export function Countdown({left, total, run, i}: {left: number; total: number; run: boolean; i: number}) {
  const {t} = useI18n();
  return <div className="countdown" role="timer" aria-label={t(`Question ${i} starts in ${Math.ceil(left / 1000)} seconds`, `До вопроса № ${i} осталось ${Math.ceil(left / 1000)} с`)}>
    <CountdownRing left={left} total={total} run={run} />
    <b>{Math.min(3, Math.max(1, Math.ceil(left / 1000)))}</b></div>;
}
/** The board is laid out for 1280 × 720 and grows or shrinks with the window; the spare side becomes part of the picture. */
export function Stage({className = '', children, minZoom = 0}: {className?: string; children?: ReactNode | ((width: number, height: number) => ReactNode); minZoom?: number}) {
  const box = useRef<HTMLDivElement>(null);
  const [v, setV] = useState(() => ({w: innerWidth, h: innerHeight}));
  useLayoutEffect(() => {
    const el = box.current!;
    const f = () => { if (el.clientWidth && el.clientHeight) setV((x) => (x.w === el.clientWidth && x.h === el.clientHeight ? x : {w: el.clientWidth, h: el.clientHeight})); };
    f();
    const o = new ResizeObserver(f);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const z = Math.max(minZoom, Math.min(v.w / 1280, v.h / 720));
  // Windows with a question stand outside the board, so they get the same scale.
  useEffect(() => { const s = document.documentElement.style; s.setProperty('--board', String(Math.max(z, .75))); return () => { s.removeProperty('--board'); }; }, [z]);
  return <PhotoScale value={z}><div className="board-box" ref={box}><div className={`board ${className}`} style={{zoom: z, width: v.w / z, height: v.h / z}}>{typeof children === 'function' ? children(v.w / z, v.h / z) : children}</div></div></PhotoScale>;
}
/** The other photos of a card, small, above the one that is shown. */
const Shots = ({images, shot, onShot}: {images: string[]; shot: number; onShot: (i: number) => void}) => images.length > 1 && <span className="shots" role="group" aria-label={tr('Photos', 'Фото')}>{images.map((src, i) =>
  <button type="button" key={src} aria-pressed={i === shot} aria-label={tr(`Photo ${i + 1} of ${images.length}`, `Фото ${i + 1} из ${images.length}`)} onClick={() => onShot(i)}><Pic src={src} /></button>)}</span>;
/** The photo of a card with the way to its other photos. */
export function CardPhotos({c, alt}: {c: Pick<Card, 'images'>; alt?: string}) {
  const [shot, setShot] = useState(0);
  return <span className={`card-photos ${c.images.length > 1 ? 'several' : ''}`}><Shots images={c.images} shot={shot} onShot={setShot} /><ZoomPic src={c.images[shot] ?? c.images[0]} alt={alt} /></span>;
}
/** How many photos a card has besides the one on its tile. */
export const MoreShots = ({n}: {n: number}) => n > 1 && <small className="more-shots" title={tr(`${n} photos`, `Фото: ${n}`)}>+{n - 1}</small>;
/** A card on a phone: a tap turns it over. */
export function Flip({on, onTurn, card: given, back}: {on: boolean; onTurn: () => void; card: Card; /** The answer first. */ back?: boolean}) {
  const card = back ? otherWay(given) : given;
  const {t} = useI18n();
  const [shot, setShot] = useState(0);
  const label = t('Turn the card', 'Перевернуть карточку');
  // A single photo stays in place. Only text cards have two different faces.
  if (card.images.length && back && !on && card.name.trim()) return <button type="button" className="flip" aria-label={label} onClick={onTurn}><span className="flip-in"><span className="face-a"><b lang={langOf(card.name)} className={`word ${sizeClass(card.name)}`} style={wordSize(card.name)}>{soft(card.name)}</b></span></span></button>;
  if (card.images.length) return <div className={`flip study-photo ${card.images.length > 1 ? 'several' : ''}`}>
    <button className="face-a" type="button" aria-label={label} aria-pressed={on} onClick={onTurn}>
      <span className="flip-pic"><Pic src={card.images[shot] ?? card.images[0]} /></span>
      <span lang={langOf(card.name + card.description)} className={`photo-caption ${rows(card.name, 24) + rows(card.description, 40) > 4 ? 'tall' : ''} ${leftward(card.description)}`} style={{visibility: on ? 'visible' : 'hidden'}}>
        <b className={card.name.length > 40 ? 'long' : ''}>{soft(card.name)}</b>{card.description && <span className="descr">{rich(card.description, true)}</span>}
      </span>
    </button>
    <Shots images={card.images} shot={shot} onShot={setShot} />
    <ZoomButton src={card.images[shot] ?? card.images[0]} />
  </div>;
  return <button type="button" className={`flip ${on ? 'on' : ''}`} aria-label={label} onClick={onTurn}>
    <span className="flip-in"><span className="face-a" aria-hidden={on}><b lang={langOf(card.name)} className={`word ${sizeClass(card.name)} ${back ? 'pre' : ''}`} style={wordSize(card.name)}>{soft(card.name)}</b></span>
      <span className={`face-a back ${back && card.name.length > 60 ? 'answer-first' : ''}`} aria-hidden={!on}><span lang={langOf(card.name)} className={`word-small ${leftward(back ? card.name : card.description)} ${back ? 'pre' : ''}`}>{soft(card.name)}</span>
        <b lang={langOf(card.description)} className={`${card.description.length > 120 ? 'long' : 'word'} ${sizeClass(card.description)}`}>{rich(card.description, true)}</b>
      </span>
    </span>
  </button>;
}
/** A swipe to the side turns pages. The edges of the screen belong to the browser, and two fingers to zoom. */
export function useSwipe(turn: (by: 1 | -1) => void) {
  const from = useRef<{x: number; y: number} | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => { const t = e.touches[0]; from.current = e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && (visualViewport?.scale ?? 1) < 1.05 ? {x: t.clientX, y: t.clientY} : null; },
    onTouchEnd: (e: TouchEvent) => {
      const a = from.current, b = e.changedTouches[0]; from.current = null;
      if (a && Math.abs(b.clientX - a.x) > 60 && Math.abs(b.clientX - a.x) > 2 * Math.abs(b.clientY - a.y)) turn(b.clientX < a.x ? 1 : -1);
    },
  };
}
/** Two-way learning: the word comes first and its photo is the answer; a card without a photo changes its sides. Kept in this browser, the same for Study and for looking through a deck. */
export function useSides(): [boolean, (v: boolean) => void] {
  const [back, setBack] = useState(() => store.get<boolean>('sides', false));
  return [back, (v) => { store.set('sides', v); setBack(v); }];
}
export const SidesButton = ({on, onChange}: {on: boolean; onChange: (v: boolean) => void}) => {
  const label = tr('Swap the sides of cards', 'Поменять стороны карточек');
  return <button type="button" className={`icon-btn sides ${on ? 'on' : ''}`} aria-pressed={on} aria-label={label} title={label} onClick={() => onChange(!on)}><Icon data={Sides} size={22} /></button>;
};
const otherWay = (c: Card): Card => (c.images[0] ? (c.name.trim() ? c : {...c, name: c.description, description: ''}) : c.description.trim() ? {...c, name: c.description, description: c.name} : c);
/** The same card on a computer: the picture or the word on the left, the answer on the right. */
export const CardLeft = ({c: x, back}: {c: Card; back?: boolean}) => { const c = back ? otherWay(x) : x; return c.images[0] && !back ? <div className="half"><CardPhotos key={c.id} c={c} /></div> : <div lang={langOf(c.name)} className={`half word ${sizeClass(c.name)} ${back ? 'pre' : ''}`} style={wordSize(c.name)}><span>{soft(c.name)}</span></div>; };
export const CardRight = ({c: x, back}: {c: Card; back?: boolean}) => { const c = back ? otherWay(x) : x; return back && c.images[0] ? <div className="half photo-answer"><CardPhotos key={c.id} c={c} />{c.description && <p lang={langOf(c.description)} className={leftward(c.description)}>{rich(c.description)}</p>}</div> : <div lang={langOf(c.name + c.description)} className={`half right ${c.description.length > 400 ? 'long' : ''}`}>{c.images[0] ? <div className={leftward(c.description)}><h1 className={c.name.length > 40 ? 'long' : ''} style={wordSize(c.name)}>{soft(c.name)}</h1>{c.description && <p>{rich(c.description)}</p>}</div> : <div className={`${c.description.length > 120 ? '' : 'word'} ${sizeClass(c.description)}`}>{rich(c.description)}</div>}</div>; };
/** Words are not divided: one that does not fit goes to the next line as a whole. A long name such as 5-(гидроксиметил)оксолан-2-ол may go on after a bracket, a comma or a hyphen. Copied text stays as it was. */
export const soft = (raw?: string): ReactNode => { const text = raw && together(raw); return !text || !/\S{14}/.test(text) ? text : /https?:/.test(text) ? text.replace(ADDRESS, readable) : <Whole text={text} />; };
/** «10 %», «25 °C» and «200 г» stay in one line. */
const together = (text: string) => (/\d /.test(text) ? text.replace(UNIT, '$1\u00a0') : text);
const UNIT = /(\d) (?=(?:[%‰°℃]|(?:[мкМ]?(?:моль|г|л|м|Дж|Па|В|А|Вт|Гц)|[мck]?(?:mol|g|L|m|J|Pa|V|W|Hz)|kg|kJ|kPa|ml|mL|см|мм|км|нм|nm|атм|эВ|eV|К|K|M|н|с|мин|ч|s|min|h)(?![\p{L}\d]))[²³]?)/gu;
const ADDRESS = /https?:\/\/[^\s<>«»"]+/g;
/** «%D0%92%D0%BE%D0%B4%D0%B0» of a copied address is «Вода». */
const readable = (url: string) => { try { const x = decodeURI(url); return /[\s\p{C}<>"]/u.test(x) ? url : x; } catch { return url; } };
/** Pixels. */
const SMALLEST = 11, onceMore = new Set<() => void>(), again = () => onceMore.forEach((f) => f());
addEventListener('resize', again);
const lines = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; };
/** A word wider than its line makes the text smaller. When it would be too small to read, the word is divided by syllables instead. */
function Whole({text}: {text: string}) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = box.current!, words = [...el.children] as HTMLElement[];
    const fit = () => {
      if (el.style.fontSize) el.removeAttribute('style');
      // In a row that ends with an ellipsis words are cut anyway.
      const style = getComputedStyle(el);
      if (style.whiteSpace === 'nowrap') return el.classList.add('cut');
      const wide = words.filter((w) => lines(w) > 1), room = wide.map((w) => w.clientWidth);
      if (!wide.length) return;
      el.classList.add('measure');
      const k = Math.min(...wide.map((w, i) => room[i] / w.scrollWidth));
      el.classList.remove('measure');
      const size = Math.floor(k * 100 - 1) / 100, line = parseFloat(style.lineHeight) / parseFloat(style.fontSize);
      if (size <= .5 || size * parseFloat(style.fontSize) < SMALLEST) return;
      el.style.fontSize = `${size}em`;
      // The lines come closer together with the letters. A text cut after some lines has to stay a part of them.
      const cut = getComputedStyle(el.parentElement!).webkitLineClamp;
      if (line && (!cut || cut === 'none')) Object.assign(el.style, {display: 'inline-block', verticalAlign: 'top', lineHeight: String(+line.toFixed(3))});
    };
    fit(); onceMore.add(fit);
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; onceMore.delete(fit); };
  }, [text]);
  const parts = text.replace(/([)\]},;:/-]+)(?=[^\s)\]},;:/-])/g, '$1\u200b').replace(/([^\s\u200b([{])(?=[([{])/g, '$1\u200b').split(/(\s+|\u200b)/);
  return <bdi ref={box} className="whole" lang={langOf(text)}>{parts.map((x, i) => (x === '\u200b' ? <wbr key={i} /> : x.length < 14 ? x : <bdi key={i}>{x}</bdi>))}</bdi>;
}
/** Addresses in an explanation open in a new tab. Only the start of a long one is written. */
const URLS = /(https?:\/\/[^\s<>«»"]+)/;
/** The address without the end of the sentence, and how it is shown. A bracket opened in it is a part of it. */
const address = (x: string) => {
  let to = x;
  while (/[.,;:!?)\]]$/.test(to) && !(to.endsWith(')') && to.split('(').length >= to.split(')').length)) to = to.slice(0, -1);
  const short = readable(to).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  return {to, short: short.length > 34 ? `${short.slice(0, 32)}…` : short};
};
/** `inside`: the text stands in a button, where a real link is not allowed. */
export const links = (text: string, inside = false): ReactNode => text.split(URLS).map((x, i) => {
  if (!(i % 2)) return x;
  const {to, short} = address(x);
  return <Fragment key={i}>{inside ? <span className="url" title={to} onClick={(e) => { e.stopPropagation(); open(to, '_blank', 'noreferrer'); }}>{short}</span>
    : <a className="url" href={to} target="_blank" rel="noreferrer" title={to} onClick={(e) => e.stopPropagation()}>{short}</a>}{x.slice(to.length)}</Fragment>;
});
/** A description: long words are divided, addresses are links. */
export const rich = (text: string, inside = false): ReactNode => (URLS.test(text) ? links(text, inside) : soft(text));
/** In a list, where the whole row is a link: addresses are only made short. */
export const plainUrls = (text: string) => (URLS.test(text) ? text.split(URLS).map((x, i) => (i % 2 ? address(x).short + x.slice(address(x).to.length) : x)).join('') : text);
/** The language of a text, not of the site: long words are divided by its rules. */
export const langOf = (text: string) => (/[а-яё]/i.test(text) ? 'ru' : 'en');
/** The longer the text, the smaller the type: the first step it fits into, else the last one. */
export const byLength = <T,>(n: number, steps: [number, T][]) => (steps.find(([max]) => n <= max) ?? steps.at(-1)!)[1];
/** About how many rows a text takes when a row holds `n` characters. */
const rows = (text: string, n: number) => text.split('\n').reduce((sum, row) => sum + Math.ceil(row.length / n), 0);
/** A list keeps its rows, and rows are read from the left edge; so are long texts. */
const leftward = (text: string) => text.length > 120 || /^\s*(\d+[.)]|[-–—•*])\s/m.test(text) ? 'leftward' : '';
const sizeClass = (text: string) => `${byLength(text.length, [[20, 'z1'], [60, 'z2'], [200, 'z3'], [450, 'z4'], [Infinity, 'z5']])} ${leftward(text)}`;
/** The width of the longest word, in heights of the type: in a narrow half a name gets smaller, so that its words stay whole. */
export const wordSize = (text: string) => {
  const wide = text.split(/[\s\-–(),[\]]+/).map((w) => (/[а-яё]/i.test(w) ? w.length * .66 : w.length * .57));
  return {'--word': Math.max(3, ...wide)} as CSSProperties;
};
export const Mark = ({ok}: {ok: boolean}) => <Icon data={ok ? Check : Xmark} size={20} />;

/** True on a computer: there the same page is laid out across the window. */
export function useWide() {
  const [on, set] = useState(() => matchMedia('(min-width: 640px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 640px)'), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return on;
}
/** Decks to choose from: folders first, then the decks outside them. A search looks through all decks. */
export interface Group {title?: string; folders: FolderBrief[]; decks: DeckBrief[]}
/** Own and saved decks, and those of groups; an own deck shown to a group stays with the own ones. */
export const splitMine = (d: DeckChoice) => ({own: {folders: d.folders.filter((f) => !f.group), decks: d.mine.filter((x) => x.own || !x.group)}, groups: {folders: d.folders.filter((f) => f.group), decks: d.mine.filter((x) => !x.own && x.group)}});
/** Decks to choose from for a game or a quiz: empty ones have nothing to ask. */
export const groupsOf = (d: DeckChoice): Group[] => {
  const groups = [{title: tr('My decks', 'Мои колоды'), ...splitMine(d).own}, {title: tr('Groups', 'Группы'), ...splitMine(d).groups}, {title: tr('Explore', 'Каталог'), folders: d.exploreFolders, decks: d.explore}];
  const empty = new Set([...d.mine, ...d.explore].filter((x) => !x.total).map((x) => x.id));
  return groups.map((g) => ({...g, decks: g.decks.filter((x) => !empty.has(x.id)), folders: g.folders.map((f) => ({...f, decks: f.decks.filter((x) => !empty.has(x))})).filter((f) => f.decks.length)}));
};
export const loose = <T extends DeckBrief>(g: {folders: FolderBrief[]; decks: T[]}) => { const inside = new Set(g.folders.flatMap((f) => f.decks)); return g.decks.filter((d) => !inside.has(d.id)); };
const part = (f: FolderBrief, value: string[]) => f.decks.filter((id) => value.includes(id)).length;
/** The folder whose decks are exactly the chosen ones. */
export const wholeFolder = (folders: FolderBrief[], value: string[]) => folders.find((f) => f.decks.length > 0 && f.decks.length === value.length && part(f, value) === f.decks.length);
function useChoice(groups: Group[], value: string[], onChange: (v: string[]) => void) {
  const [typed, setQ] = useState('');
  const [inside, setInside] = useState('');
  const q = meant(typed, () => deckNames(...groups.flatMap((g) => [g.folders, g.decks])));
  const idle = !q.trim();
  const all = groups.flatMap((g) => g.decks);
  const open = idle ? groups.flatMap((g) => g.folders).find((f) => f.id === inside) : undefined;
  const shown = open ? [{title: undefined, folders: [], decks: open.decks.flatMap((id) => all.find((d) => d.id === id) ?? [])}]
    : groups.map((g) => ({title: g.title, folders: g.folders.filter((f) => f.decks.length > 0 && matches(f.name, q, f.otherName)), decks: (idle ? loose(g) : g.decks).filter((d) => matches(d.name, q, d.otherName))})).filter((g) => g.folders.length + g.decks.length > 0);
  const flip = (ids: string[]) => onChange(ids.every((id) => value.includes(id)) ? value.filter((id) => !ids.includes(id)) : [...new Set([...value, ...ids])]);
  return {typed, near: q !== typed, setQ, idle, all, open, shown, flip, enter: setInside, back: () => setInside('')};
}
export const FolderBack = ({name, onClick}: {name: string; onClick: () => void}) => <button type="button" className="folder-back" onClick={onClick}><Icon data={ChevronLeft} size={20} />{name}</button>;
/** Decks as tiles, several can be chosen: Play on a computer and Host a game. */
export function DeckTiles({groups, value, onChange, size, top}: {groups: Group[]; value: string[]; onChange: (v: string[]) => void; size: number; top?: ReactNode}) {
  const c = useChoice(groups, value, onChange);
  const tick = <Icon className="tick" data={Check} size={22} />;
  return <div className="decks-side">{top}<Search value={c.typed} onChange={c.setQ} near={c.near} /><div className="decks-list">{c.shown.map((g, i) => <section key={g.title ?? i}><h2>{c.open ? <FolderBack name={c.open.name} onClick={c.back} /> : g.title}</h2><div className="pick-tiles">
    {g.folders.map((f) => { const n = part(f, value), on = n === f.decks.length; return <div key={f.id}><button type="button" aria-pressed={on} className={n ? 'some' : ''} onClick={() => c.flip(f.decks)}><FolderIcon icon={f.icon} size={size} /><span><b>{soft(f.name)}</b><small>{n && !on ? partOf(n, f.decks.length) : decksN(f.decks.length)}</small></span>{on && tick}</button><IconButton label={tr('Open ', 'Открыть ') + f.name} icon={ChevronRight} size={20} onClick={() => c.enter(f.id)} /></div>; })}
    {g.decks.map((d) => { const on = value.includes(d.id); return <div key={d.id}><button type="button" aria-pressed={on} onClick={() => c.flip([d.id])}><DeckIcon icon={d.icon} size={size} /><span><b>{soft(d.name)}</b><small>{cards(d.total)}</small></span>{on && tick}</button></div>; })}</div></section>)}
    {!c.shown.length && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</div></div>;
}
/** Names of the players; those that do not fit become one "+n". */
export function Names({list, total}: {list: string[]; total: number}) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => {
      const all = [...el.children] as HTMLElement[], more = all.pop()!;
      let n = all.length;
      const show = () => { all.forEach((x, i) => { x.style.display = i < n ? '' : 'none'; }); more.style.display = total > n ? '' : 'none'; more.textContent = `+${total - n}`; };
      show();
      while (n > 0 && el.scrollHeight > el.clientHeight + 1) { n--; show(); }
    };
    fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit);
  }, [list.join('\n'), total]);
  return <div className="names" ref={box}>{list.map((n, i) => <span key={i}>{n}</span>)}<span /></div>;
}

/** The same choice as a list with ticks, for windows. */
export function Pick({label, groups, value, onChange, note, folderNote = (f) => decksN(f.decks.length), all = false}: {label: string; groups: Group[]; value: string[]; onChange: (v: string[]) => void; note?: (d: DeckBrief) => string; folderNote?: (f: FolderBrief) => string; all?: boolean}) {
  const c = useChoice(groups, value, onChange);
  const full = c.all.length > 0 && c.all.every((d) => value.includes(d.id));
  return <div className="pick"><Search value={c.typed} onChange={c.setQ} label={label} near={c.near} />
    {c.open ? <FolderBack name={c.open.name} onClick={c.back} /> : all && c.idle && <label className="pick-row all"><span>{tr('All decks', 'Все колоды')}</span><Checkbox size="l" controlProps={{'aria-label': tr('All decks', 'Все колоды')}} checked={full} onUpdate={() => onChange(full ? [] : c.all.map((d) => d.id))} /></label>}
    {c.shown.map((g, i) => <div className="rows" key={g.title ?? i}>{g.title && <h3>{g.title}</h3>}
      {g.folders.map((f) => { const n = part(f, value), on = n === f.decks.length; return <div className="pick-row" key={f.id}><button type="button" className="grow open" aria-label={tr('Open ', 'Открыть ') + f.name} onClick={() => c.enter(f.id)}><FolderIcon icon={f.icon} /><span className="grow"><b>{soft(f.name)}</b><small>{n && !on ? partOf(n, f.decks.length) : folderNote(f)}</small></span><Icon data={ChevronRight} size={18} /></button>
        <Checkbox size="l" checked={on} indeterminate={n > 0 && !on} onUpdate={() => c.flip(f.decks)} controlProps={{'aria-label': tr(`${f.name}, the whole folder`, `${f.name}, вся папка`)}} /></div>; })}
      {g.decks.map((d) => <label className="pick-row" key={d.id}><DeckIcon icon={d.icon} /><span className="grow"><b>{soft(d.name)}</b>{note && <small>{note(d)}</small>}</span><Checkbox size="l" controlProps={{'aria-label': d.name}} checked={value.includes(d.id)} onUpdate={() => c.flip([d.id])} /></label>)}</div>)}
    {!c.shown.length && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</div>;
}

// ---- loading
/** Loads data; the grey blocks appear only after 0.3 s, otherwise the screen blinks. */
export function useLoad<T>(load: () => Promise<T>, key: string) {
  const [s, set] = useState<{data?: T; error?: ApiError; slow?: boolean}>({});
  const run = useRef(0), asking = useRef(0);
  const fn = useRef(load);
  fn.current = load;
  // quiet: nobody has asked for it, so "No connection" stays until there is something to show.
  const read = useCallback((quiet: boolean) => {
    const n = asking.current = ++run.current;
    const t = setTimeout(() => { if (run.current === n) set((x) => (x.data || (quiet && x.error) ? x : {slow: true})); }, 300);
    fn.current().then((data) => { if (run.current === n) set({data}); }, (error) => { if (run.current === n) set((x) => ({data: x.data, error})); }).finally(() => { clearTimeout(t); if (asking.current === n) asking.current = 0; });
  }, []);
  const again = useCallback(() => read(false), [read]);
  useEffect(() => { set({}); again(); return () => { run.current++; }; }, [key, again]);
  const cut = isDown(s.error);
  useEffect(() => {
    if (!cut) return;
    const t = setInterval(() => { if (navigator.onLine && !document.hidden && !asking.current) read(true); }, 5000);
    addEventListener('online', again);
    return () => { clearInterval(t); removeEventListener('online', again); };
  }, [cut, again, read]);
  return {...s, again, setData: (data: T) => set({data})};
}
const AWAY = 5 * 60_000;
/** A tab opened yesterday: what is on the page is read again when the person comes back to it. */
export function useFresh<T extends {again: () => void}>(l: T): T {
  const {again} = l;
  useEffect(() => {
    let left = document.hidden ? Date.now() : 0;
    const f = () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > AWAY) { left = 0; again(); } };
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [again]);
  return l;
}
export const Waiting = ({slow}: {slow?: boolean}) => {
  const {t} = useI18n();
  return slow ? <div className="skeleton" aria-label={t('Loading', 'Загрузка')}>{[70, 50, 62, 45, 66].map((w, i) => <div key={i}><i /><span><b style={{width: `${w}%`}} /><b /></span></div>)}</div> : null;
};
export function Failed({error, again, title, way, list}: {error?: ApiError; again: () => void; title?: string; /** Where to go when trying again cannot help. */ way?: {to: string; text: string}; /** The list to return to when the thing itself is not there. */ list?: '/library' | '/groups'}) {
  const {t, errorText} = useI18n(), /* Before the first answer of the site there is no session. */ session = useSession() as Session | null, gone = !!list && error?.status === 404;
  // The list on the left may still show the group that is not there.
  useEffect(() => { if (gone && list === '/groups') dispatchEvent(new Event('groups-changed')); }, [gone, list]);
  if (gone) way ??= {to: list, text: list === '/groups' ? t('All groups', 'Все группы') : t('Open Library', 'В библиотеку')};
  return <div className="center" role="alert"><span className="round red">!</span><h2>{title ?? (error?.status === 404 || isDown(error) ? errorText(error!) : t('Something went wrong', 'Что-то пошло не так'))}</h2>{gone && session && !session.user && list !== '/groups' ? <><p className="note">{t('Your own decks and quizzes are seen after you sign in', 'Свои колоды и\u00a0квизы видны после входа')}</p><Main disabled={!session.online} onClick={() => signIn()}>{t('Continue with Odan', 'Войти через Odan')}</Main><Second to={way!.to}>{way!.text}</Second></>
    : way ? <Main to={way.to}>{way.text}</Main> : error?.status !== 404 && <Main onClick={again}>{t('Try again', 'Попробовать ещё раз')}</Main>}</div>;
}
/** Pages with numbers for today: answers that wait on the device go out first, so the numbers are right. */
export function useProgress<T>(path: string, key: string, on = true) {
  const {user} = useSession();
  return useFresh(useLoad(async () => { if (!on) return NEVER as Promise<T>; if (user) await flush(user.id); return api<T>(path); }, key + on));
}
/** For a list that nobody has asked for yet. */
export const NEVER = new Promise<never>(() => {});
/** Everything in Library: what is saved is both in My decks and in Explore. */
export function useLibrary(on = true) {
  const {lang} = useI18n();
  return useRestored(useProgress<AllDecks>('/api/decks', lang, on));
}
/** A deleted thing has come back by Undo: the open list asks for itself again. */
export function useRestored<T extends {again: () => void}>(l: T) {
  useEffect(() => { addEventListener('groups-changed', l.again); return () => removeEventListener('groups-changed', l.again); });
  return l;
}
/** The same for choosing decks: a saved one is there once. */
export function useDecks() {
  const l = useLibrary(), all = l.data;
  const data = useMemo((): DeckChoice | undefined => all && {...all, explore: all.explore.filter((d) => !d.saved || !all.mine.some((m) => m.id === d.id)), exploreFolders: all.exploreFolders.filter((f) => !f.saved)}, [all]);
  return {...l, data};
}
