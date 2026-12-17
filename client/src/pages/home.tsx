import {ruPlural, tr, LanguageSwitch} from '../i18n.tsx';
import {useState} from 'react';
import {Link, Navigate, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ArrowUpRight, Check, ChevronRight, Gear, Pencil} from '../icons.ts';
import {api} from '../api.ts';
import type {Me, Study} from '../api.ts';
import {XP_FIRST, XP_LEARNED, levelOf} from '../../../shared/level.ts';
import {place} from '../live.ts';
import {JoinBox} from './multi.tsx';
import {AvatarPanel} from './avatars.tsx';
import {Ask, Avatar, Bar, Failed, IconButton, InfoButton, LevelProgress, Main, Page, Panel, Second, Segments, Tile, Toggle, Waiting, cards, signIn, useLoad, useHush, useSession, useWide} from '../ui.tsx';

export function Home() {
  const {user} = useSession();
  const wide = useWide();
  const due = useLoad(() => (wide && user ? api<Study>('/api/study').then((r) => r.groups.reduce((n, g) => n + g.cards.length, 0)) : Promise.resolve(0)), `${wide}${user?.id}`);
  const T = [[tr("Multiplayer", "Игра в классе"), 'users', '/multiplayer'], [tr("Play", "Играть"), 'play', '/play'], [tr("Study", "Учить"), 'book', '/study'], [tr("Decks", "Колоды"), 'decks', '/decks']];
  if (wide) return <Page wide className="home"><div className="home-wide"><JoinBox /><div className="home-links">{T.slice(1).map(([n, k, to]) => <Link key={n} to={to} className="card-box"><Tile kind={k} size={80} /><b>{n}</b>{k === 'book' && !!due.data && <span className="due">{due.data} {tr("due", "на сегодня")}</span>}</Link>)}</div></div></Page>;
  return <Page className="home"><div className="tiles">{T.map(([n, k, to]) => <Link key={n} to={to} className="tile"><Tile kind={k} size={56} /><b>{n}</b></Link>)}</div></Page>;
}

function NewCards({value, onChange}: {value: number; onChange: (n: number) => void}) {
  const std = [5, 10, 20];
  const [custom, setCustom] = useState(!std.includes(value));
  const [text, setText] = useState(String(value));
  return <div className="choices" role="radiogroup" aria-label={tr("New cards per day", "Новых карточек в день")}>
    {std.map((n) => <button type="button" role="radio" key={n} aria-checked={!custom && value === n} onClick={() => { setCustom(false); onChange(n); }}><b>{n}</b><span>{tr("about", "около")} {n} {tr("min a day", "мин в день")}</span></button>)}
    {custom ? <div className="choice-input"><input autoFocus inputMode="numeric" maxLength={3} aria-label={tr("New cards per day, custom", "Новых карточек в день, своё значение")} value={text}
      onChange={(e) => { const t = e.target.value.replace(/\D/g, ''); setText(t); if (+t) onChange(Math.min(999, +t)); }} onBlur={() => setText(String(value))} /><span>{tr("about", "около")} {value} {tr("min a day", "мин в день")}</span></div>
      : <button type="button" role="radio" aria-checked={false} onClick={() => { setCustom(true); setText(String(value)); }}><b>{tr("Custom", "Своё")}</b></button>}
  </div>;
}
const local = (p: string | null) => (p && /^\/(?![/\\])/.test(p) ? p : '/');

export function Welcome() {
  const {user, setUser} = useSession();
  useHush(true);
  const go = useNavigate();
  const to = local(useSearchParams()[0].get('to'));
  const [n, setN] = useState(10);
  const [busy, setBusy] = useState(false);
  if (!user) return <Navigate to="/" replace />;
  if (user.newPerDay !== null && !busy) return <Navigate to={to} replace />;
  const save = async () => { setBusy(true); try { const r = await api<{user: Me}>('/api/me', 'PATCH', {newPerDay: n}); go(to, {replace: true}); setUser(r.user); } catch { setBusy(false); } };
  return <Page wide className="calm first" foot={<Main disabled={busy} onClick={save}>{tr("Continue", "Продолжить")}</Main>}><div className="middle"><h1 className="big-title">{tr("New cards per day", "Новых карточек в день")}</h1><p className="note c">{tr("You can change this in Profile", "Лимит можно изменить в профиле")}<span className="phone-only"> {tr("→ Settings", "→ Настройки")}</span></p><NewCards value={n} onChange={setN} /></div></Page>;
}
export function SignInError() {
  const to = local(useSearchParams()[0].get('to'));
  return <Page wide className="calm" back={to} title="" foot={<Main onClick={() => signIn(to)}>{tr("Try again", "Попробовать ещё раз")}</Main>}><div className="center" role="alert"><span className="round red">!</span><h2>{tr("Couldn't sign in", "Не удалось войти")}</h2></div></Page>;
}

interface Games {games: number; wins: number; last: {title: string; place: number | null; players: number; at: number}[]}
const many = (n: number, w: 'game' | 'win' | 'player') => {
  const word = {game: ruPlural(n, 'игра', 'игры', 'игр'), win: ruPlural(n, 'победа', 'победы', 'побед'), player: ruPlural(n, 'игрок', 'игрока', 'игроков')};
  return `${n} ${tr(w + (n === 1 ? '' : 's'), word[w])}`;
};
const when = (at: number) => { const d = new Date(at), now = new Date(); return d.toDateString() === now.toDateString() ? tr("Today", "Сегодня") : d.toLocaleDateString(tr('en-GB', 'ru-RU'), {day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : {year: 'numeric'})}); };
const History = ({g}: {g: Games}) => <div className="stat games"><h2 className="sub row"><span>{tr("Multiplayer", "Игра в классе")}</span><small>{many(g.games, 'game')}{g.games > 0 && `, ${many(g.wins, 'win')}`}</small></h2>
  {g.last.length > 0 && <ul>{g.last.map((x) => <li key={x.at}><i className={x.place === 1 ? 'first' : ''}>{x.place ? place(x.place) : '–'}</i><span><b>{x.title || tr("Game", "Игра")}</b><small>{many(x.players, 'player')}</small></span><time dateTime={new Date(x.at).toISOString()}>{when(x.at)}</time></li>)}</ul>}</div>;

// ---- short explanations behind the (i) buttons
const StudyInfo = ({open, onClose}: {open: boolean; onClose: () => void}) => <Panel open={open} title={tr("How Study works", "Как устроено обучение")} kind="about" onClose={onClose}>
  <p>{tr("You see a card again just before you would forget it. The better you know it, the longer the break.", "Карточка возвращается к повторению незадолго до того, как вы её забудете. Чем лучше вы помните ответ, тем больше интервал.")}</p>
  <dl>{([[tr("Again", "Снова"), 'red', tr("Forgot it. The card comes back today", "Не вспомнили. Карточка вернётся сегодня")], [tr("Hard", "Трудно"), 'orange', tr("Remembered with effort. A short break", "Вспомнили с трудом. Короткий интервал")], [tr("Good", "Хорошо"), 'green', tr("Remembered. A normal break", "Вспомнили. Обычный интервал")], [tr("Easy", "Легко"), 'blue', tr("Very easy. A long break", "Вспомнили сразу. Долгий интервал")]] as const).map(([n, c, t]) => <div key={n}><dt className={c}>{n}</dt><dd>{t}</dd></div>)}</dl>
  <h3>{tr("Cards left today", "Осталось на сегодня")}</h3>
  <dl className="nums">{([[1, 'red', tr("forgotten today", "забыли сегодня")], [3, 'orange', tr("new, not remembered yet", "новые, ещё не запомнили")], [20, 'green', tr("to review", "на повторение")], [12, 'blue', tr('new', 'новые')]] as const).map(([n, c, t]) => <div key={t}><dt className={c}>{n}</dt><dd>{t}</dd></div>)}</dl>
  <p>{tr("A card is learned when its break is 21 days or longer.", "Карточка считается выученной, когда интервал достигает 21 дня.")}</p></Panel>;
const LevelInfo = ({open, onClose}: {open: boolean; onClose: () => void}) => <Panel open={open} title={tr("Levels", "Уровни")} kind="about" onClose={onClose}>
  <dl><div><dt className="blue">+{XP_FIRST} XP</dt><dd>{tr("First answer to a card in Study", "Первый ответ на карточку при обучении")}</dd></div><div><dt className="blue">+{XP_LEARNED} XP</dt><dd>{tr("The card is learned", "Карточка выучена")}</dd></div></dl>
  <p>{tr("Level 2 needs 20 XP, and every next level needs 20 XP more than the one before. XP is never taken away.", "Для второго уровня нужно 20 XP, а для каждого следующего — на 20 XP больше. Набранные очки сохраняются.")}</p><p>{tr("Study anyway is only practice, it brings no XP.", "За дополнительную тренировку очки не начисляются.")}</p></Panel>;

function AccountSettingsLink({className}: {className: string}) {
  const {profileUrl} = useSession();
  return <a className={className} href={profileUrl} target="_blank" rel="noreferrer">
    {tr("OdanChem account settings", "Настройки аккаунта в OdanChem")}<Icon data={ArrowUpRight} size={20} />
  </a>;
}

function PreferenceSwitches({user, patch, wide}: {user: Me; patch: (b: object) => Promise<void>; wide?: boolean}) {
  const Label = wide ? 'b' : 'span';
  const sound = tr("Sound", "Звук");
  const animations = tr("Avatar animations", "Анимация аватаров");
  return <>
    <div className={wide ? undefined : 'line'}><Label>{sound}</Label><Toggle label={sound} checked={user.sound} onChange={(sound) => void patch({sound})} /></div>
    <div className={wide ? undefined : 'line'}><Label>{animations}</Label><Toggle label={animations} checked={user.avatarAnimations} onChange={(avatarAnimations) => void patch({avatarAnimations})} /></div>
  </>;
}

export function Profile() {
  const {user, setUser} = useSession();
  const go = useNavigate();
  const d = useLoad(() => api<{week: boolean[]; total: number; learned: number; learning: number; multiplayer: Games}>('/api/profile'), 'profile');
  const [pick, setPick] = useState(false);
  const [info, setInfo] = useState<'' | 'study' | 'levels'>('');
  const [out, setOut] = useState(false);
  const wide = useWide();
  if (!user) return <Navigate to="/" replace />;
  const p = d.data;
  const lv = levelOf(user.xp);
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page wide className="profile" title={tr("Profile", "Профиль")} back="/" right={wide ? undefined : <IconButton label={tr("Settings", "Настройки")} icon={Gear} onClick={() => go('/settings')} />}>
    <div className="who-box"><button type="button" className="who" aria-label={tr("Change avatar", "Сменить аватар")} onClick={() => setPick(true)}><span><Avatar n={user.avatar} size={72} /><i><Icon data={Pencil} size={14} /></i></span>{wide && <b>{user.name}</b>}</button>
      <div className="lv">{!wide && <b>{user.name}</b>}<LevelProgress lv={lv}><InfoButton label={tr("About levels", "Об уровнях")} onClick={() => setInfo('levels')} /></LevelProgress></div>
      {wide && <>{user.email && <span className="note">{user.email}</span>}<AccountSettingsLink className="link" /><Second danger onClick={() => setOut(true)}>{tr("Log out", "Выйти")}</Second></>}</div>
    <div className="stats-box">
    {d.error && !p ? <Failed error={d.error} again={d.again} /> : !p ? <Waiting slow={d.slow} /> : <>
      <div className="stat"><h2 className="sub">{tr("This week", "На этой неделе")}</h2>
      <div className="week">{[tr("Mon", "Пн"), tr("Tue", "Вт"), tr("Wed", "Ср"), tr("Thu", "Чт"), tr("Fri", "Пт"), tr("Sat", "Сб"), tr("Sun", "Вс")].map((n, i) => <span key={n}><i className={p.week[i] ? 'on' : ''} role="img" aria-label={p.week[i] ? tr("Studied", "Было занятие") : tr("Not studied", "Занятий не было")}>{p.week[i] && <Icon data={Check} size={16} />}</i>{n}</span>)}</div></div>
      <div className="stat"><h2 className="sub row"><span className="with-info">{tr("Progress", "Прогресс")}<InfoButton label={tr("How Study works", "Как устроено обучение")} onClick={() => setInfo('study')} /></span><small>{p.total ? `${p.learned} / ` : ''}{cards(p.total)}</small></h2>
      <div className="big-bar"><Bar s={p} /></div>
      {p.total > 0 && <div className="legend"><span className="g">{p.learned} {tr("learned", "выучено")}</span><span className="y">{p.learning} {tr("learning", "в работе")}</span><span>{p.total - p.learned - p.learning} {tr("new", "новых")}</span></div>}</div><History g={p.multiplayer} /></>}
      {wide && <div className="stat sets"><div><b>{tr("New cards per day", "Новых карточек в день")}</b><Segments label={tr("New cards per day", "Новых карточек в день")} value={user.newPerDay ?? 10} options={[[5, '5'], [10, '10'], [20, '20']]} custom={{min: 1, max: 999}} onChange={(newPerDay) => void patch({newPerDay})} /></div><PreferenceSwitches user={user} patch={patch} wide /></div>}</div>
    <StudyInfo open={info === 'study'} onClose={() => setInfo('')} /><LevelInfo open={info === 'levels'} onClose={() => setInfo('')} />
    <AvatarPanel open={pick} onClose={() => setPick(false)} /><LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
const LogOut = ({open, onClose}: {open: boolean; onClose: () => void}) => <Ask open={open} title={tr("Log out?", "Выйти из аккаунта?")} yes={tr("Log out", "Выйти")} no={tr("Stay", "Остаться")} onNo={onClose} onYes={async () => { await api('/auth/logout', 'POST', {}); location.href = '/'; }} />;
export function Settings() {
  const {user, setUser} = useSession();
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(user?.newPerDay ?? 10);
  const [out, setOut] = useState(false);
  if (useWide()) return <Navigate to="/profile" replace />;
  if (!user) return <Navigate to="/" replace />;
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page className="settings" title={tr("Settings", "Настройки")} back="/profile" foot={<Second danger onClick={() => setOut(true)}>{tr("Log out", "Выйти")}</Second>}>
    <div className="box"><button type="button" className="line" onClick={() => { setN(user.newPerDay ?? 10); setOpen(true); }}><span>{tr("New cards per day", "Новых карточек в день")}</span><em>{user.newPerDay}<Icon data={ChevronRight} size={16} /></em></button>
      <div className="line"><span>{tr('Language', 'Язык')}</span><LanguageSwitch full /></div>
      <PreferenceSwitches user={user} patch={patch} /></div>
    <div className="box"><div className="line"><span>{tr("Name", "Имя")}</span><em>{user.name}</em></div>{user.email && <div className="line"><span>{tr("Email", "Электронная почта")}</span><em>{user.email}</em></div>}
      <AccountSettingsLink className="line" /></div>
    <Panel open={open} title={tr("New cards per day", "Новых карточек в день")} onClose={() => setOpen(false)} foot={<Main onClick={async () => { if (n !== user.newPerDay) await patch({newPerDay: n}); setOpen(false); }}>{tr("Done", "Готово")}</Main>}>{open && <NewCards value={n} onChange={setN} />}</Panel>
    <LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
export const NotFound = () => <Page back="/" title=""><div className="center"><h2>{tr("Page not found", "Страница не найдена")}</h2><Main to="/">{tr("Main page", "На главную")}</Main></div></Page>;
