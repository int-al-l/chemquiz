import {RecentCourse} from './course.tsx';
import {ruPlural, tr, LanguageSwitch} from '../i18n.tsx';
import {useState} from 'react';
import {Link, Navigate, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ArrowUpRight, Check, ChevronRight, Gear, Pencil} from '../icons.ts';
import {api, flush} from '../api.ts';
import type {Me, Study} from '../api.ts';
import {HelpMore, HelpRow} from '../help.tsx';
import {XP_FIRST, XP_LEARNED, levelOf} from '../../../shared/level.ts';
import {place} from '../live.ts';
import {lastPlace, retreat} from '../trail.ts';
import {BackToGame, JoinBox} from './multi.tsx';
import {AvatarPanel} from './avatars.tsx';
import {Ask, Avatar, Bar, Failed, IconButton, InfoButton, LevelProgress, Main, Page, Panel, Second, SignInFirst, Tile, Toggle, Waiting, cards, signIn, useFresh, useLoad, useSession, useWide, soft} from '../ui.tsx';

export function Home({multiplayer = false}: {multiplayer?: boolean}) {
  const {user} = useSession();
  const wide = useWide();
  // Keep the same input mounted when a player turns the phone while entering a PIN.
  const [joining, setJoining] = useState(false);
  const due = useFresh(useLoad(() => (user && (wide || !multiplayer) ? flush(user.id).then(() => api<Study>('/api/study')).then((r) => r.groups.reduce((n, g) => n + g.cards.length, 0)) : Promise.resolve(0)), `${wide}${user?.id}`));
  const T = [[tr("Multiplayer", "Мультиплейер"), 'users', '/multiplayer'], [tr("Play", "Играть"), 'play', '/play'], [tr("Study", "Учить"), 'book', '/study'], [tr("Library", "Библиотека"), 'decks', '/decks'], [tr("Groups", "Группы"), 'groups', '/groups']];
  if (wide || multiplayer || joining) return <Page wide={wide} className={wide ? 'home' : 'multi'}
    tab={multiplayer ? T[0][0] : undefined} title={wide ? undefined : T[0][0]} back={wide ? undefined : multiplayer ? '/' : () => setJoining(false)}>
    <div className="home-wide">
      <JoinBox wide={wide} onEdit={wide && !multiplayer ? setJoining : undefined} />
      {wide && <div className="home-links">{T.slice(1).map(([n, k, to]) => <Link key={n} to={to} className="card-box">
        <Tile kind={k} size={80} /><span className="home-label"><b>{n}</b>
          {k === 'book' && !!due.data && <span className="due">{due.data} {tr("due", "на сегодня")}</span>}
        </span>
      </Link>)}</div>}
    </div>{wide && <RecentCourse/>}
  </Page>;
  return <Page className="home"><BackToGame /><div className="tiles">{T.map(([n, k, to]) => <Link key={n} to={to} className="tile"><Tile kind={k} size={56} /><b>{n}</b>{k === 'book' && !!due.data && <span className="due">{due.data} {tr('due', 'на сегодня')}</span>}</Link>)}</div><RecentCourse/></Page>;
}

const local = (p: string | null) => (p && /^\/(?![/\\])/.test(p) ? p : '/');
export function SignInError() {
  const to = local(useSearchParams()[0].get('to'));
  return <Page wide className="calm" back={to} title="" foot={<Main onClick={() => signIn(to)}>{tr("Try again", "Попробовать ещё раз")}</Main>}><div className="center" role="alert"><span className="round red">!</span><h2>{tr("Couldn't sign in", "Не удалось войти")}</h2></div></Page>;
}

interface Games {games: number; wins: number; hosted: number; last: {title: string; place: number | null; players: number; at: number}[]}
export const many = (n: number, w: 'game' | 'win' | 'player') => {
  const word = {game: ruPlural(n, 'игра', 'игры', 'игр'), win: ruPlural(n, 'победа', 'победы', 'побед'), player: ruPlural(n, 'игрок', 'игрока', 'игроков')};
  return `${n} ${tr(w + (n === 1 ? '' : 's'), word[w])}`;
};
const when = (at: number) => { const d = new Date(at), now = new Date(); return d.toDateString() === now.toDateString() ? tr("Today", "Сегодня") : d.toLocaleDateString(tr('en-GB', 'ru-RU'), {day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : {year: 'numeric'})}); };
const History = ({g}: {g: Games}) => <div className="stat games"><h2 className="sub row"><span>{tr("Multiplayer", "Мультиплейер")}</span><small>{[(g.games > 0 || !g.hosted) && many(g.games, 'game'), g.games > 0 && many(g.wins, 'win'), g.hosted > 0 && tr(`${g.hosted} hosted`, `проведено ${g.hosted}`)].filter(Boolean).join(', ')}</small></h2>
  {g.last.length > 0 && <ul>{g.last.map((x) => <li key={x.at}><i className={x.place === 1 ? 'first' : ''}>{x.place ? place(x.place) : '–'}</i><span><b>{soft(x.title || tr("Game", "Игра"))}</b><small>{many(x.players, 'player')}</small></span><time dateTime={new Date(x.at).toISOString()}>{when(x.at)}</time></li>)}</ul>}
  <Link className="link" to={`/profile/games${!g.games && g.hosted ? '?host=1' : ''}`}>{tr('Game history', 'История игр')}<Icon data={ChevronRight} size={16} /></Link>
</div>;

// ---- short explanations behind the (i) buttons
const LevelInfo = ({open, onClose}: {open: boolean; onClose: () => void}) => <Panel open={open} title={tr("Levels", "Уровни")} kind="about" onClose={onClose}>
  <dl><div><dt className="blue">+{XP_FIRST} XP</dt><dd>{tr("First answer to a card in Study", "Первый ответ на карточку при обучении")}</dd></div><div><dt className="blue">+{XP_LEARNED} XP</dt><dd>{tr("The card is learned", "Карточка выучена")}</dd></div></dl>
  <p>{tr("Level 2 needs 20 XP, and every next level needs 20 XP more than the one before. XP is never taken away.", "Для второго уровня нужно 20 XP, а для каждого следующего — на 20 XP больше. Набранные очки сохраняются.")}</p><p>{tr("Study anyway is only practice, it brings no XP.", "За дополнительную тренировку очки не начисляются.")}</p><HelpMore topic="level" /></Panel>;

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

const WagerLink = () => <Link className="line" to="/settings/wager">
  <span>{tr('All in', 'Ва-банк')}<small>{tr('Quiz with wagers · Beta', 'Викторина со ставками · Бета')}</small></span>
  <Icon data={ChevronRight} size={20} />
</Link>;

export function Profile() {
  const {user, setUser} = useSession();
  const go = useNavigate();
  const d = useFresh(useLoad(() => api<{week: boolean[]; total: number; learned: number; learning: number; multiplayer: Games}>('/api/profile'), 'profile'));
  const [pick, setPick] = useState(false);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [out, setOut] = useState(false);
  const wide = useWide();
  if (!user) return <SignInFirst title={tr("Profile", "Профиль")} back="/">{tr("Sign in to see your progress", "Войдите, чтобы видеть свой прогресс")}</SignInFirst>;
  const p = d.data;
  const lv = levelOf(user.xp);
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page wide className="profile" title={tr("Profile", "Профиль")} back={() => retreat(go, lastPlace())} right={!wide && <IconButton label={tr("Settings", "Настройки")} icon={Gear} onClick={() => go('/settings')} />}>
    <div className="who-box"><button type="button" className="who" aria-label={tr("Change avatar", "Сменить аватар")} onClick={() => setPick(true)}><span><Avatar n={user.avatar} size={72} /><i><Icon data={Pencil} size={14} /></i></span>{wide && <b>{user.name}</b>}</button>
      <div className="lv">{!wide && <b>{user.name}</b>}<LevelProgress lv={lv}><InfoButton label={tr("About levels", "Об уровнях")} onClick={() => setLevelsOpen(true)} /></LevelProgress></div>
      {wide && <>{user.email && <span className="note">{user.email}</span>}<AccountSettingsLink className="link" /><Second danger onClick={() => setOut(true)}>{tr("Log out", "Выйти")}</Second></>}</div>
    <div className="stats-box">
    {d.error && !p ? <Failed error={d.error} again={d.again} /> : !p ? <Waiting slow={d.slow} /> : <>
      <div className="stat"><h2 className="sub">{tr("This week", "На этой неделе")}</h2>
      <div className="week">{[tr("Mon", "Пн"), tr("Tue", "Вт"), tr("Wed", "Ср"), tr("Thu", "Чт"), tr("Fri", "Пт"), tr("Sat", "Сб"), tr("Sun", "Вс")].map((n, i) => <span key={n}><i className={p.week[i] ? 'on' : ''} role="img" aria-label={p.week[i] ? tr("Studied", "Было занятие") : tr("Not studied", "Занятий не было")}>{p.week[i] && <Icon data={Check} size={16} />}</i>{n}</span>)}</div></div>
      <div className="stat"><h2 className="sub row"><span>{tr("Progress", "Прогресс")}</span><small>{p.total ? `${p.learned} / ` : ''}{cards(p.total)}</small></h2>
      <div className="big-bar"><Bar s={p} /></div>
      {p.total > 0 && <div className="legend"><span className="g">{p.learned} {tr("learned", "выучено")}</span><span className="y">{p.learning} {tr("learning", "в работе")}</span><span>{p.total - p.learned - p.learning} {tr("new", "новых")}</span></div>}</div><History g={p.multiplayer} /></>}
      {wide && <div className="stat sets"><PreferenceSwitches user={user} patch={patch} wide /><HelpRow /><WagerLink /></div>}</div>
    <LevelInfo open={levelsOpen} onClose={() => setLevelsOpen(false)} />
    <AvatarPanel open={pick} onClose={() => setPick(false)} /><LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
const LogOut = ({open, onClose}: {open: boolean; onClose: () => void}) => <Ask open={open} title={tr("Log out?", "Выйти из аккаунта?")} yes={tr("Log out", "Выйти")} no={tr("Stay", "Остаться")} onNo={onClose} onYes={async () => { await api('/auth/logout', 'POST', {}); location.href = '/'; }} />;
export function Settings() {
  const {user, setUser} = useSession();
  const [out, setOut] = useState(false);
  const wide = useWide();
  if (!user) return <SignInFirst title={tr("Profile", "Профиль")} back="/">{tr("Sign in to see your progress", "Войдите, чтобы видеть свой прогресс")}</SignInFirst>;
  // On a computer the profile holds the settings too.
  if (wide) return <Navigate to="/profile" replace />;
  const patch = async (b: object) => setUser((await api<{user: Me}>('/api/me', 'PATCH', b)).user);
  return <Page className="settings" title={tr("Settings", "Настройки")} back="/profile" foot={<Second danger onClick={() => setOut(true)}>{tr("Log out", "Выйти")}</Second>}>
    <div className="box">
      <div className="line"><span>{tr('Language', 'Язык')}</span><LanguageSwitch full /></div>
      <PreferenceSwitches user={user} patch={patch} /></div>
    <div className="box"><HelpRow /><WagerLink /></div>
    <div className="box"><div className="line"><span>{tr("Name", "Имя")}</span><em>{user.name}</em></div>{user.email && <div className="line"><span>{tr("Email", "Электронная почта")}</span><em>{user.email}</em></div>}
      <AccountSettingsLink className="line" /></div>
    <LogOut open={out} onClose={() => setOut(false)} />
  </Page>;
}
/** «site/123456»: the code of a game typed right after the address. */
const typedPin = () => /^\/(\d{3})(?:\s|%20|-)?(\d{3})\/?$/.exec(location.pathname)?.slice(1).join('');
export const NotFound = () => (typedPin() ? <Navigate to={`/join/${typedPin()}`} replace /> : <Page back="/" title="" tab={tr('Page not found', 'Страница не найдена')}><div className="center"><h2>{tr("Page not found", "Страница не найдена")}</h2><Main to="/">{tr("Main page", "На главную")}</Main></div></Page>);
