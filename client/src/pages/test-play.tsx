import {QuizExplanation} from './quiz-explanation.tsx';
import {QuizFolders} from './quiz-folders.tsx';
// Playing a quiz alone. Questions come without answers; the server checks every answer and only then sends the explanation.
import {useEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {TEST_ICON, includes, isRight} from '../../../shared/test.ts';
import type {TestAsked, TestKey} from '../../../shared/test.ts';
import {Check, ChevronLeft, Xmark} from '../icons.ts';
import {api, beep, guestAvatar} from '../api.ts';
import type {TestBrief} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {AnswerSymbol, OPTION, Ask, Avatar, DeckIcon, Failed, IconButton, Main, Page, Pic, Segments, Steps, TopBar, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {PlayTimer} from './play.tsx';
import {questionsN, testName, useTests} from './tests.tsx';
import './tests.css';

type Shown = Pick<TestAsked, 'prompt' | 'options'> & {multi?: boolean};
/** A question on the screen of the person who answers: in Play, in Preview and on the phone in Multiplayer. */
export function TestQuestionView({live, q, picks, onPicks, send, busy, result, children}: {
  live?: boolean; q: Shown; picks: number[]; onPicks: (v: number[]) => void; send: (choice: number[]) => void; busy?: boolean;
  result?: TestKey & {choice: number[] | null}; children?: ReactNode;
}) {
  const toggle = (n: number) => {
    if (busy) return;
    if (!q.multi) { onPicks([n]); send([n]); } else onPicks(picks.includes(n) ? picks.filter((x) => x !== n) : [...picks, n].sort((a, b) => a - b));
  };
  const ref = useRef(toggle);
  ref.current = toggle;
  useEffect(() => {
    if (result) return;
    const f = (e: KeyboardEvent) => { const n = Number(e.key) - 1; if (n >= 0 && n < q.options.length && !document.querySelector('.g-modal_open')) ref.current(n); };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, [!!result, q.options.length]);
  // Mounted anew for every question: a phone may have been scrolled down to the last answers.
  useEffect(() => { scrollTo(0, 0); }, []);
  const dense = (q.prompt.text?.length ?? 0) > 110 || q.options.some((o) => (o.text?.length ?? 0) > 45);
  const photos = q.options.some((o) => o.image);
  const option = ({text, image}: Shown['options'][number], i: number) => {
    const name = `${tr('Photo', 'Фото')} ${i + 1}`;
    if (!result) return <button type="button" key={i} className={`test-opt ${live ? `live-answer ${OPTION[i][1]}` : ''} ${picks.includes(i) ? 'on' : ''}`} aria-pressed={q.multi || busy ? picks.includes(i) : undefined} disabled={busy} aria-label={image && name} onClick={() => toggle(i)}>
      {live && <AnswerSymbol index={i} size={28} />}
      {q.multi && <i>{picks.includes(i) && <Icon data={Check} size={15} />}</i>}{image ? <Pic src={image} /> : <span className="grow">{text}</span>}</button>;
    const ok = includes(result.correct, i), chosen = includes(result.choice, i);
    // With one right answer there is nothing to miss: it is simply shown.
    const kind = ok ? (chosen || !q.multi ? 'ok' : 'missed') : chosen ? 'no' : 'rest';
    const mark = kind !== 'rest' && <Icon data={ok ? Check : Xmark} size={22} />, word = {ok: tr('Correct', 'Верно'), missed: tr('Missed', 'Пропущено'), no: tr('Wrong', 'Неверно'), rest: ''}[kind];
    if (image) return <div key={i} role="img" aria-label={word ? `${name}, ${word}` : name} className={`test-opt ${kind}`}><Pic src={image} /><i>{mark}</i></div>;
    return <div key={i} className={`test-opt ${kind}`}><i>{mark}</i><span className="grow">{text}</span><small>{word}</small></div>;
  };
  return <div className={`test-q ${q.prompt.image ? 'with-pic' : ''} ${q.options.length > 4 ? 'many' : ''} ${dense ? 'dense' : ''} ${photos ? 'photos' : ''}`}>
    {q.prompt.image && <div className="test-pic"><Pic src={q.prompt.image} alt={q.prompt.text ? '' : tr('Question photo', 'Фото к вопросу')} /></div>}
    <div className="test-side">
      {(q.prompt.text || (q.multi && !result)) && <div className="test-ask">{q.prompt.text && <h1>{q.prompt.text}</h1>}{q.multi && !result && <p>{tr('Select all that apply', 'Выберите все верные варианты')}</p>}</div>}
      <div className="test-opts">{q.options.map((o, i) => option(o, i))}</div>
      {result?.explanation && <p className="test-explain"><QuizExplanation text={result.explanation} /></p>}
      {(children || (q.multi && !result)) && <div className="test-foot">{children ?? <Main disabled={busy || !picks.length} onClick={() => send(picks)}>{tr('Submit', 'Ответить')}</Main>}</div>}
    </div>
  </div>;
}

interface Started {id: string; name: string; questions: TestAsked[]}
type Answered = TestKey & {choice: number[]};
export function TestGame({id, count, seconds, preview = false, exit}: {id: string; count?: number; seconds: number; preview?: boolean; exit: () => void}) {
  const {errorText} = useI18n();
  const [round, setRound] = useState(0);
  const l = useLoad(() => api<Started>(`/api/tests/${id}/play`, 'POST', {preview, count: count || undefined}), `${id}/${round}`);
  if (!l.data) return <Page back={exit} title="">{l.error ? <Failed error={l.error} title={l.error.status === 400 ? errorText(l.error) : undefined} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  return <Game key={l.data.id} g={l.data} seconds={seconds} preview={preview} exit={exit} again={() => setRound(round + 1)} />;
}

function Game({g, seconds, preview, exit, again}: {g: Started; seconds: number; preview: boolean; exit: () => void; again: () => void}) {
  const {user, refresh} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [avatar] = useState(() => user?.avatar ?? guestAvatar());
  const [i, setI] = useState(0);
  const [picks, setPicks] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Answered[]>([]);
  const [waiting, setWaiting] = useState<number[] | null>(null);
  const [error, setError] = useState('');
  const [quit, setQuit] = useState(false);
  const x = g.questions[i], done = answers[i], n = g.questions.length;
  useHush(!!x);
  useEffect(() => { if (!x && user && !preview) refresh(); }, [!x]);
  useEffect(() => { const next = g.questions[i + 1]; for (const src of [next?.prompt.image, ...next?.options.map((o) => o.image) ?? []]) if (src) new Image().src = src; }, [i]);
  const send = async (choice: number[]) => {
    if (done || (waiting && !error)) return;
    setWaiting(choice); setError('');
    try {
      const r = await api<Answered>(`/api/test-plays/${g.id}`, 'POST', {i, choice});
      setAnswers((a) => [...a, r]); setWaiting(null);
      beep(isRight(r.correct, r.choice) ? 'ok' : 'no', user?.sound ?? true);
    } catch (e) { setError(errorText(e as Error)); }
  };
  const next = () => { setPicks([]); setI(i + 1); };
  useEffect(() => {
    if (!done) return;
    const f = (e: KeyboardEvent) => { if (!quit && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button:not(.test-opt)')) { e.preventDefault(); next(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!x) {
    const missed = g.questions.flatMap((q, k) => (isRight(answers[k].correct, answers[k].choice) ? [] : [{q, k}]));
    return <div className={`page focus big res play-res ${missed.length ? '' : 'alone'}`}><div className="col"><header className="head"><IconButton label={tr('Close', 'Закрыть')} icon={Xmark} onClick={() => (preview ? exit() : go('/'))} /></header>
      <main><div className="result"><Avatar n={avatar} size={84} mood={missed.length * 2 <= n ? 'victory' : 'sad'} /><span>{testName(g.name)}</span><strong className="score">{n - missed.length} / {n}</strong></div>
        {missed.length > 0 && <div className="miss"><h2 className="sub">{tr('Mistakes', 'Ошибки')}</h2><div className="box mistakes">{missed.map(({q, k}) => <div className="line" key={k}>{q.prompt.image && <span className="mini"><Pic src={q.prompt.image} /></span>}<span className="grow">{q.prompt.text && <b>{q.prompt.text}</b>}
          {answers[k].correct.map((c) => <span className="right" key={c}><Icon data={Check} size={16} />{q.options[c].image ? <span className="mini"><Pic src={q.options[c].image} alt={`${tr('Photo', 'Фото')} ${c + 1}`} /></span> : q.options[c].text}</span>)}</span></div>)}</div></div>}</main>
      <div className="foot stack"><Main onClick={preview ? exit : again}>{preview ? tr('Back to editing', 'Вернуться в редактор') : tr('Play again', 'Сыграть ещё раз')}</Main></div></div></div>;
  }
  return <div className="page focus test-game"><div className="col">
    <header className="head"><IconButton label={preview ? tr('Close', 'Закрыть') : tr('Quit quiz', 'Выйти из игры')} icon={Xmark} onClick={() => (preview ? exit() : setQuit(true))} />
      {seconds > 0 && !done && <PlayTimer key={i} seconds={seconds} paused={quit || !!waiting} onExpire={() => void send([])} />}
      <Steps i={i + 1} n={n} /><span className="count">{i + 1}/{n}</span></header>
    <main><TestQuestionView key={i} q={x} picks={picks} onPicks={setPicks} send={(c) => void send(c)} busy={!!waiting} result={done}>
      {done ? <Main onClick={next}>{tr('Next', 'Далее')}</Main> : error ? <><p className="error" role="alert">{error}</p><Main onClick={() => void send(waiting!)}>{tr('Try again', 'Попробовать ещё раз')}</Main></> : undefined}</TestQuestionView></main>
    <Ask open={quit} title={tr('Quit quiz?', 'Выйти из игры?')} yes={tr('Quit', 'Выйти')} no={tr('Stay', 'Остаться')} onYes={exit} onNo={() => setQuit(false)} /></div></div>;
}

// ---- choosing a quiz: the same in Play and in Host a game
type Lists = Record<'mine' | 'groups' | 'explore', TestBrief[]>;
/** Quizzes that can be played: the person's own and saved ones, then Explore. `extra` was opened by its link. */
export function usePlayable(extra: string | null) {
  const l = useTests();
  const more = useLoad(() => (extra ? api<TestBrief>(`/api/tests/${extra}`).catch(() => null) : Promise.resolve(null)), String(extra) + useI18n().lang);
  const loaded = l.data && more.data !== undefined;
  const mine = (l.data?.mine ?? []).filter((x) => x.ready), groups = (l.data?.groups ?? []).filter((x) => x.ready), explore: TestBrief[] = (l.data?.explore ?? []).filter((x) => !x.saved || x.folder);
  const x = more.data;
  if (x && x.ready && ![...mine, ...groups, ...explore].some((y) => y.id === x.id)) explore.unshift(x);
  const lists: Lists | undefined = loaded ? {mine, groups, explore} : undefined;
  return {...l, lists};
}
export function TestChoice({lists, value, onChange}: {lists: Lists; value?: TestBrief; onChange: (id: string) => void}) {
  const row = (x: TestBrief) => <button type="button" role="radio" aria-checked={x.id === value?.id} key={x.id} onClick={() => onChange(x.id)}>
    <DeckIcon icon={TEST_ICON} size={48} /><span className="grow"><b>{testName(x.name)}</b><small>{questionsN(x.total)}{!x.own && (x.group ? ` · ${x.group}` : ` · ${tr('by', 'автор')} ${x.author}`)}</small></span><i /></button>;
  if (!lists.mine.length && !lists.groups.length && !lists.explore.length) return <p className="nothing">{tr('No quizzes yet', 'Пока нет квизов')}</p>;
  return <div className="test-choice" role="radiogroup" aria-label={tr('Quizzes', 'Квизы')}><QuizFolders items={lists.mine} row={row} active={value?.id} />
    {lists.groups.length > 0 && <h2>{tr('Groups', 'Группы')}</h2>}{lists.groups.map(row)}
    {lists.explore.length > 0 && <h2>{tr('Explore', 'Каталог')}</h2>}<QuizFolders items={lists.explore} row={row} active={value?.id} /></div>;
}
export function TestCount({test, value, onChange}: {test: TestBrief; value: number; onChange: (n: number) => void}) {
  const total = test.available ?? test.total;
  if (total < 2) return null;
  const label = tr('Questions', 'Вопросы');
  const choices = [5, 10, 15].filter(n => n < total).map((n): [number, string] => [n, String(n)]);
  return <section className="test-seconds"><h2>{label}</h2>
    <Segments<number> key={test.id} label={label} value={value >= total ? 0 : value}
      options={[...choices, [0, tr('All', 'Все')]]} custom={{min: 1, max: total}} onChange={onChange} /></section>;
}
export function TestSeconds({value, onChange, off}: {value: number; onChange: (n: number) => void; off?: boolean}) {
  const label = tr('Seconds per question', 'Секунд на вопрос');
  return <section className="test-seconds"><h2>{label}</h2><Segments label={label} value={value} options={[...(off ? [[0, tr('Off', 'Выкл.')] as [number, string]] : []), [10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={onChange} /></section>;
}
/** The right side on a big window: the chosen quiz, seconds and the button. */
export const TestSetup = ({test, children}: {test?: TestBrief; children: ReactNode}) => <div className="test-setup"><div>
  {test && <><DeckIcon icon={TEST_ICON} size={160} /><h1>{testName(test.name)}</h1><small>{questionsN(test.total)}</small></>}{children}</div></div>;

export function TestPlaySetup({tabs, asked, back, seconds, onSeconds, chosen, onChoose, start}: {
  tabs: ReactNode; asked: string | null; back: () => void; seconds: number; onSeconds: (n: number) => void; chosen: string; onChoose: (id: string) => void; start: (id: string, count: number) => void;
}) {
  const [count, setCount] = useState(0);
  const l = usePlayable(asked);
  const {online} = useSession();
  const wide = useWide();
  const all = l.lists ? [...l.lists.mine, ...l.lists.groups, ...l.lists.explore] : [];
  const test = all.find((x) => x.id === chosen) ?? all[0];
  const title = tr('Play', 'Играть');
  useEffect(() => { document.title = `${title} · OdanQuiz`; }, [title]);
  const list = l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.lists ? <Waiting slow={l.slow} /> : <TestChoice lists={l.lists} value={test} onChange={id => {setCount(0); onChoose(id);}} />;
  const pick = test && <><TestCount test={test} value={count} onChange={setCount} /><TestSeconds off value={seconds} onChange={onSeconds} /></>;
  const go = <Main disabled={!test || !online} onClick={() => start(test!.id, count)}>{tr('Start', 'Начать')}</Main>;
  if (!wide) return <Page className="tests-setup" title={title} back={back} foot={go}>{tabs}{list}{test && pick}</Page>;
  return <div className="page frame tests-setup"><TopBar /><div className="split"><nav className="side-list" aria-label={tr('Quizzes', 'Квизы')}>
    <div className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={back} /><h1>{title}</h1></div>{tabs}<div className="side-rows">{list}</div></nav>
    {test && <TestSetup test={test}>{pick}{go}</TestSetup>}</div></div>;
}
