import {AiProvider} from './AiAssistant.tsx';
import {GuideProvider} from './guide.tsx';
import {useScrollPlace, useTrail, watchBack} from './trail.ts';
import {watchKeyboard} from './keyboard.ts';
import {keepPage} from './photo.tsx';
import {bearTranslation} from './translated.ts';
import {useCallback, useEffect, useRef, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, Navigate, Outlet, Route, Routes, useLocation} from 'react-router-dom';
import {ThemeProvider} from '@gravity-ui/uikit';
import '@fontsource-variable/inter/index.css'; // served by the site itself, no requests to Google
import '@gravity-ui/uikit/styles/styles.css';
import './style.css';
import './print.css';
import './long-questions.css';
import {api, flush, isDown} from './api.ts';
import type {ApiError, Me} from './api.ts';
import type {AchievementKey} from '../../shared/achievements.ts';
import {Failed, SessionCtx, SignedOut, Waiting} from './ui.tsx';
import {Net, onDemand} from './part.tsx';
import {EachDeck} from './pages/pace.tsx';
import {HistoryPage} from './pages/history.tsx';
import {Home, NotFound, Profile, Settings, SignInError} from './pages/home.tsx';
import {Catalog, Library, LibraryFrame, Mine, Moved} from './pages/library.tsx';
import {Browse, Deck} from './pages/decks.tsx';
import {QuizFolderPage, Test} from './pages/tests.tsx';
import {NewTest, TestEditor} from './pages/test-editor.tsx';
import {Changes, Folder} from './pages/folders.tsx';
import {Group, Groups, GroupsFrame, JoinPage} from './pages/groups.tsx';
import {FormulaHint} from './formula-hint.tsx';
import {Toast} from './toast.tsx';
import {BackInFrame} from './ui.tsx';
import {NewAvatar, NewLevel} from './pages/avatars.tsx';
import {Study} from './pages/study.tsx';
import {Play} from './pages/play.tsx';
import {Join} from './pages/multi.tsx';
import {Wager} from './pages/wager.tsx';
import {Board, Host} from './pages/host.tsx';
import {initLanguage, tr, useI18n} from './i18n.tsx';

initLanguage();
watchBack();
keepPage();
watchKeyboard();
bearTranslation();
const Editor = onDemand(() => import('./pages/editor.tsx').then((m) => m.Editor), {page: () => ({title: location.pathname === '/new' ? tr('New deck', 'Новая колода') : tr('Edit deck', 'Изменить колоду'), back: '/library'})});
const editor = <Editor />;

interface Loaded {aiModel?: string; user: Me | null; demo: boolean; profileUrl: string; fresh: AchievementKey[]; newLevel: {level: number; from: number} | null}
function App() {
  const {t} = useI18n();
  useTrail();
  useScrollPlace();
  const [s, setS] = useState<Loaded | null>(null);
  const [quiet, setQuiet] = useState(0);
  const [failed, setFailed] = useState<ApiError | null>(null);
  const [slow, setSlow] = useState(false);
  const {pathname} = useLocation();
  const [online, setOnline] = useState(navigator.onLine);
  const load = () => { void api<Loaded>('/api/me').then((x) => { setFailed(null); setS(x); }, setFailed); };
  useEffect(load, []);
  useEffect(() => { if (!isDown(failed)) return; const t = setInterval(load, 5000); return () => clearInterval(t); }, [failed]);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 600); return () => clearTimeout(t); }, []);
  useEffect(() => {
    const f = () => {
      setOnline(navigator.onLine);
      // Pictures that did not load without a connection.
      if (navigator.onLine) for (const i of document.images) if (i.complete && !i.naturalWidth && i.src) { const {src} = i; i.src = ''; i.src = src; }
    };
    addEventListener('online', f); addEventListener('offline', f);
    return () => { removeEventListener('online', f); removeEventListener('offline', f); };
  }, []);
  const refresh = useCallback(() => void api<Loaded>('/api/me').then(setS, () => {}), []);
  const hush = useCallback((by: 1 | -1) => setQuiet((n) => n + by), []);
  const id = s?.user?.id;
  // Every answer of the server says whose it is.
  const [lost, setLost] = useState<{other: boolean} | null>(null), asked = useRef(false);
  useEffect(() => {
    const f = (e: Event) => { const now = (e as CustomEvent<number>).detail; if (!s || now === (id ?? 0)) return; if (!id) refresh(); else if (!asked.current) setLost({other: now > 0}); };
    addEventListener('user', f); return () => removeEventListener('user', f);
  }, [s, id]);
  // Answers that waited for the connection go out as soon as it is back.
  useEffect(() => { if (!id || !online) return; void flush(id); const t = setInterval(() => void flush(id), 15_000); return () => clearInterval(t); }, [id, online]);
  if (failed) return <div className="page"><div className="col"><main><Failed error={failed} again={() => { setFailed(null); load(); }} /></main></div></div>;
  if (!s) return <div className="page"><div className="col"><main><Waiting slow={slow} /></main></div></div>;
  return <SessionCtx.Provider value={{...s, online, refresh, hush, setUser: (user) => setS((x) => ({...x!, user}))}}>
    {!online && <div className="offline" role="status">{t('No connection', 'Нет соединения')}</div>}
    <Net at={pathname}><AiProvider model={id ? s.aiModel : undefined}><GuideProvider><Routes>
      <Route path="/" element={<Home />} /><Route path="/sign-in-error" element={<SignInError />} />
      <Route path="/profile/games/:id?" element={<HistoryPage />} />
      <Route path="/profile" element={<Profile />} /><Route path="/settings" element={<Settings />} />
      <Route path="/settings/wager" element={<Wager />} />
      <Route element={<LibraryFrame />}><Route path="/library" element={<Library />} /><Route path="/library/mine" element={<Mine />} /><Route path="/library/catalog" element={<Catalog />} />
      <Route path="/d/:id" element={<Deck />} /><Route path="/d/:id/cards/:n" element={<Browse />} /><Route path="/f/:id" element={<Folder />} /><Route path="/f/:id/changes" element={<Changes />} />
        <Route path="/q/:id" element={<Test />} /><Route path="/quizzes/f/:id" element={<QuizFolderPage />} /></Route>
      <Route path="/decks" element={<Moved to="/library" />} /><Route path="/decks/mine" element={<Moved to="/library/mine" show="decks" />} /><Route path="/decks/explore" element={<Moved to="/library/catalog" show="decks" />} />
      <Route path="/quizzes" element={<Moved to="/library" show="quizzes" />} /><Route path="/quizzes/my/:name" element={<Moved to="/library/mine" show="quizzes" />} />
      <Route element={<GroupsFrame />}><Route path="/groups" element={<Groups />} /><Route path="/groups/:g" element={<Group />} />
        <Route element={<BackInFrame.Provider value><Outlet /></BackInFrame.Provider>}><Route path="/groups/:g/d/:id" element={<Deck />} /><Route path="/groups/:g/d/:id/cards/:n" element={<Browse />} /><Route path="/groups/:g/f/:id" element={<Folder />} /><Route path="/groups/:g/q/:id" element={<Test />} /></Route></Route>
      <Route path="/groups/:g/d/:id/edit" element={editor} /><Route path="/groups/:g/q/:id/edit" element={<TestEditor />} /><Route path="/g/:code" element={<JoinPage />} />
      <Route path="/quizzes/new" element={<NewTest />} /><Route path="/q/:id/edit" element={<TestEditor />} />
      <Route path="/f/:id/new-cards" element={<EachDeck />} /><Route path="/d/lab-glassware" element={<Navigate to="/f/lab-glassware" replace />} /><Route path="/d/:id/edit" element={editor} /><Route path="/new" element={editor} />
      <Route path="/study" element={<Study />} /><Route path="/play" element={<Play />} />
      <Route path="/d/element-names" element={<Navigate to="/q/element-names" replace />} />
      <Route path="/d/element-names/play/chgk" element={<Navigate to="/q/element-names" replace />} />
      <Route path="/multiplayer" element={<Home multiplayer />} /><Route path="/join" element={<Home multiplayer />} /><Route path="/join/:pin" element={<Join />} />
      <Route path="/host" element={<Host />} /><Route path="/host/:pin" element={<Board />} /><Route path="*" element={<NotFound />} />
    </Routes></GuideProvider></AiProvider></Net><Toast /><FormulaHint />
    {lost && <SignedOut other={lost.other} onGuest={() => { asked.current = lost.other; setLost(null); if (!lost.other) refresh(); }} />}
    {s.user && s.fresh.length > 0 && <NewAvatar keys={s.fresh} wait={quiet > 0 || !!s.newLevel} onClose={() => setS((x) => ({...x!, fresh: []}))} />}
    {s.user && !!s.newLevel && <NewLevel {...s.newLevel} wait={quiet > 0} onClose={() => setS((x) => ({...x!, newLevel: null}))} />}</SessionCtx.Provider>;
}
createRoot(document.getElementById('root')!).render(<ThemeProvider theme="light"><BrowserRouter><App /></BrowserRouter></ThemeProvider>);
