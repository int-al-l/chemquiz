import {GuideProvider} from './guide.tsx';
import {lazy, Suspense, useCallback, useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter, Navigate, Outlet, Route, Routes} from 'react-router-dom';
import {ThemeProvider} from '@gravity-ui/uikit';
import '@fontsource-variable/inter/index.css'; // served by the site itself, no requests to Google
import '@gravity-ui/uikit/styles/styles.css';
import './style.css';
import './long-questions.css';
import {api, flush} from './api.ts';
import type {Me} from './api.ts';
import type {AchievementKey} from '../../shared/achievements.ts';
import {Failed, SessionCtx, Waiting} from './ui.tsx';
import {EachDeck} from './pages/pace.tsx';
import {HistoryPage} from './pages/history.tsx';
import {Home, NotFound, Profile, Settings, SignInError} from './pages/home.tsx';
import {Browse, Deck, Decks, DecksFrame} from './pages/decks.tsx';
import {QuizFolderPage, Test, Tests, TestsFrame} from './pages/tests.tsx';
import {NewTest, TestEditor} from './pages/test-editor.tsx';
import {Changes, Folder} from './pages/folders.tsx';
import {Group, Groups, GroupsFrame, JoinPage} from './pages/groups.tsx';
import {Toast} from './toast.tsx';
import {BackInFrame} from './ui.tsx';
import {NewAvatar, NewLevel} from './pages/avatars.tsx';
import {Study} from './pages/study.tsx';
import {Play} from './pages/play.tsx';
import {Join} from './pages/multi.tsx';
import {Wager} from './pages/wager.tsx';
import {Board, Host} from './pages/host.tsx';
import {initLanguage, useI18n} from './i18n.tsx';

initLanguage();
const Editor = lazy(() => import('./pages/editor.tsx').then((m) => ({default: m.Editor})));
const editor = <Suspense fallback={<Waiting slow />}><Editor /></Suspense>;

interface Loaded {user: Me | null; demo: boolean; profileUrl: string; fresh: AchievementKey[]; newLevel: {level: number; from: number} | null}
function App() {
  const {t} = useI18n();
  const [s, setS] = useState<Loaded | null>(null);
  const [quiet, setQuiet] = useState(0);
  const [failed, setFailed] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const load = () => { setFailed(false); api<Loaded>('/api/me').then(setS, () => setFailed(true)); };
  useEffect(load, []);
  useEffect(() => {
    const f = () => setOnline(navigator.onLine);
    addEventListener('online', f); addEventListener('offline', f);
    return () => { removeEventListener('online', f); removeEventListener('offline', f); };
  }, []);
  const refresh = useCallback(() => void api<Loaded>('/api/me').then(setS, () => {}), []);
  const hush = useCallback((by: 1 | -1) => setQuiet((n) => n + by), []);
  const id = s?.user?.id;
  // Answers that waited for the connection go out as soon as it is back.
  useEffect(() => { if (!id || !online) return; void flush(id); const t = setInterval(() => void flush(id), 15_000); return () => clearInterval(t); }, [id, online]);
  if (failed) return <div className="page"><div className="col"><main><Failed again={load} /></main></div></div>;
  if (!s) return null;
  return <SessionCtx.Provider value={{...s, online, refresh, hush, setUser: (user) => setS((x) => ({...x!, user}))}}>
    {!online && <div className="offline" role="status">{t('No connection', 'Нет соединения')}</div>}
    <GuideProvider><Routes>
      <Route path="/" element={<Home />} /><Route path="/sign-in-error" element={<SignInError />} />
      <Route path="/profile/games/:id?" element={<HistoryPage />} />
      <Route path="/profile" element={<Profile />} /><Route path="/settings" element={<Settings />} />
      <Route path="/settings/wager" element={<Wager />} />
      <Route element={<DecksFrame />}><Route path="/decks" element={<Decks />} /><Route path="/decks/mine" element={<Decks only="mine" />} /><Route path="/decks/explore" element={<Decks only="explore" />} />
      <Route path="/d/:id" element={<Deck />} /><Route path="/d/:id/cards/:n" element={<Browse />} /><Route path="/f/:id" element={<Folder />} /><Route path="/f/:id/changes" element={<Changes />} /></Route>
      <Route element={<TestsFrame />}><Route path="/quizzes" element={<Tests />} /><Route path="/q/:id" element={<Test />} /><Route path="/quizzes/f/:id" element={<QuizFolderPage />} /></Route>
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
    </Routes></GuideProvider><Toast />
    {s.user && s.fresh.length > 0 && <NewAvatar keys={s.fresh} wait={quiet > 0 || !!s.newLevel} onClose={() => setS((x) => ({...x!, fresh: []}))} />}
    {s.user && !!s.newLevel && <NewLevel {...s.newLevel} wait={quiet > 0} onClose={() => setS((x) => ({...x!, newLevel: null}))} />}</SessionCtx.Provider>;
}
createRoot(document.getElementById('root')!).render(<ThemeProvider theme="light"><BrowserRouter><App /></BrowserRouter></ThemeProvider>);
