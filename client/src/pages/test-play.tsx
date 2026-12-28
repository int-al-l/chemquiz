import {QuizExplanation} from './quiz-explanation.tsx';
import {QuizFolders, filed} from './quiz-folders.tsx';
// Playing a quiz alone. Questions come without answers; the server checks every answer and only then sends the explanation.
import {useEffect, useRef, useState} from 'react';
import type {ApiError} from '../api.ts';
import type {ReactNode} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {TEST_ICON, includes, isRight} from '../../../shared/test.ts';
import type {TestAsked, TestKey} from '../../../shared/test.ts';
import {Check, ChevronRight, Pencil, Xmark} from '../icons.ts';
import {api, beep, fetchPhotos, guestAvatar, isDown, matches, meant} from '../api.ts';
import type {TestBrief} from '../api.ts';
import {ruPlural, tr, useI18n} from '../i18n.tsx';
import {Toggle, AnswerSymbol, OPTION, langOf, soft, Ask, Avatar, DeckIcon, Failed, FolderBack, FolderIcon, IconButton, Main, Page, Panel, Pic, Search, Second, Segments, Steps, TimeUp, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {HostThis, PlayTimer} from './play.tsx';
import {insideOf, ownQuizzes, questionsN, quizzesN, testName, useTests} from './tests.tsx';
import {lastPlace, retreat, useBackStep} from '../trail.ts';
import {hold, letGo} from '../resume.ts';
import {Missing} from './missing.tsx';
import type {Lost} from './missing.tsx';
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
  const submit = () => { if (q.multi && picks.length && !busy) send(picks); };
  const ref = useRef({toggle, submit});
  ref.current = {toggle, submit};
  useEffect(() => {
    if (result) return;
    const f = (e: KeyboardEvent) => {
      if (document.querySelector('.g-modal_open')) return;
      const n = Number(e.key) - 1;
      if (n >= 0 && n < q.options.length) ref.current.toggle(n);
      // Enter on an answer submits too: it is marked with a digit, a click or a space.
      else if (e.key === 'Enter' && q.multi && !(e.target as HTMLElement).closest('button:not(.test-opt), a, input, textarea')) { e.preventDefault(); ref.current.submit(); }
    };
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
      {q.multi && <i>{picks.includes(i) && <Icon data={Check} size={15} />}</i>}{image ? <Pic src={image} /> : <span className="grow" lang={langOf(text ?? '')}>{soft(text)}</span>}</button>;
    const ok = includes(result.correct, i), chosen = includes(result.choice, i);
    // With one right answer there is nothing to miss: it is simply shown.
    const kind = ok ? (chosen || !q.multi ? 'ok' : 'missed') : chosen ? 'no' : 'rest';
    const mark = kind !== 'rest' && <Icon data={ok ? Check : Xmark} size={22} />, word = {ok: tr('Correct', 'Верно'), missed: tr('Missed', 'Пропущено'), no: tr('Wrong', 'Неверно'), rest: ''}[kind];
    if (image) return <div key={i} role="img" aria-label={word ? `${name}, ${word}` : name} className={`test-opt ${kind}`}><Pic src={image} /><i>{mark}</i></div>;
    return <div key={i} className={`test-opt ${kind}`}>{live && <AnswerSymbol index={i} size={28} />}{/* Alone the text stays where it was before the answer. */ q.multi && !live && <i />}<span className="grow" lang={langOf(text ?? '')}>{kind === 'missed' && <small>{word}</small>}{soft(text)}</span>{kind !== 'missed' && <small className="sr">{word}</small>}<i className="mark">{mark}</i></div>;
  };
  // Several answers are right only together, so the verdict is said in words.
  const right = !!result && isRight(result.correct, result.choice);
  // In a class the result is a new screen, so it is said there after every question.
  const said = result && (q.multi || live) ? right ? tr('Correct', 'Верно') : result.choice?.length ? tr('Wrong', 'Неверно') : live ? tr('Time is up', 'Время вышло') : tr('No answer', 'Нет ответа') : '';
  return <div className={`test-q n${q.options.length} ${q.prompt.image ? 'with-pic' : ''} ${q.options.length > 4 ? 'many' : ''} ${dense ? 'dense' : ''} ${photos ? 'photos' : ''}`}>
    {q.prompt.image && <div className="test-pic"><Pic src={q.prompt.image} alt={q.prompt.text ? '' : tr('Question photo', 'Фото к вопросу')} /></div>}
    <div className="test-side">
      {(q.prompt.text || said || (q.multi && !result)) && <div className="test-ask">{q.prompt.text && <h1>{soft(q.prompt.text)}</h1>}{said ? <p className={right ? 'good' : 'bad'}>{said}</p> : q.multi && <p>{tr('Select all that apply', 'Выберите все верные варианты')}</p>}</div>}
      <div className="test-opts">{q.options.map((o, i) => option(o, i))}</div>
      {result?.explanation && <p className="test-explain"><QuizExplanation text={result.explanation} /></p>}
      {(children || (q.multi && !result)) && <div className="test-foot">{children ?? <Main disabled={busy || !picks.length} onClick={() => send(picks)}>{tr('Submit', 'Ответить')}</Main>}</div>}
    </div>
  </div>;
}

interface Started {id: string; name: string; questions: TestAsked[]; /** For an author: the quiz and the numbers of the questions in it. */ test?: string; places?: number[]}
type Answered = TestKey & {choice: number[]};
/** A quiz that was being played when the page was reloaded. */
export interface HeldTest {g: Started; seconds: number; i: number; answers: Answered[]}
export function TestGame({id, count, mixed = false, seconds, preview = false, back, exit, onEdit}: {/** From a preview back to the editor, to this question. */ onEdit?: (n: number) => void; id: string; count?: number; mixed?: boolean; seconds: number; preview?: boolean; back?: HeldTest; exit: () => void}) {
  const {errorText} = useI18n();
  const [round, setRound] = useState<{n: number; missed?: string}>({n: 0});
  const kept = round.n ? undefined : back;
  const l = useLoad(() => kept ? Promise.resolve(kept.g) : api<Started>(`/api/tests/${id}/play`, 'POST', {preview, count: count || undefined, mixed, missed: round.missed}), `${id}/${round.n}`);
  if (!l.data) return <Page back={exit} title="">{l.error ? <Failed error={l.error} title={l.error.status === 400 ? errorText(l.error) : undefined} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  return <Game key={l.data.id} g={l.data} seconds={seconds} preview={preview} back={kept} exit={exit} onEdit={onEdit} again={(missed) => setRound({n: round.n + 1, missed})} />;
}

function Game({g, seconds, preview, back, exit, again, onEdit}: {onEdit?: (n: number) => void; g: Started; seconds: number; preview: boolean; back?: HeldTest; exit: () => void; again: (missed?: string) => void}) {
  const {user, refresh} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [avatar] = useState(() => user?.avatar ?? guestAvatar());
  const [i, setI] = useState(back?.i ?? 0);
  const [picks, setPicks] = useState<number[]>([]);
  const [answers, setAnswers] = useState<Answered[]>(back?.answers ?? []);
  const place = useLocation().key;
  const [waiting, setWaiting] = useState<number[] | null>(null);
  const [error, setError] = useState('');
  const [quit, setQuit] = useState(false);
  const x = g.questions[i], done = answers[i], n = g.questions.length;
  useBackStep(!!x || preview, () => (preview ? exit() : setQuit(true)));
  useHush(true);
  useEffect(() => { const next = g.questions[i + 1]; if (next) fetchPhotos([next.prompt.image, ...next.options.map((o) => o.image)]); }, [i]);
  useEffect(() => { if (preview) return; if (x) hold('test', place, user?.id, g, {g, seconds}, {i, answers} satisfies Partial<HeldTest>); else letGo(); }, [i, answers]);
  useEffect(() => { if (!x && user && !preview) refresh(); }, [!x]);
  const send = async (choice: number[]) => {
    if (done || (waiting && !error)) return;
    setWaiting(choice); setError('');
    try {
      const r = await api<Answered>(`/api/test-plays/${g.id}`, 'POST', {i, choice});
      setAnswers((a) => [...a, r]); setWaiting(null);
      beep(isRight(r.correct, r.choice) ? 'ok' : 'no', user?.sound ?? true);
    } catch (e) { setError(errorText(e as Error)); setDown(isDown(e as ApiError)); }
  };
  // The answer goes by itself when the connection is back.
  const [down, setDown] = useState(false), resend = useRef(() => {});
  resend.current = () => { if (waiting) void send(waiting); };
  useEffect(() => {
    if (!down || !error) return;
    const f = () => { if (navigator.onLine) resend.current(); }, t = setInterval(f, 5000);
    addEventListener('online', f); return () => { clearInterval(t); removeEventListener('online', f); };
  }, [down, error]);
  const next = () => { setPicks([]); setI(i + 1); };
  useEffect(() => {
    if (!done) return;
    const f = (e: KeyboardEvent) => { if (!quit && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button:not(.test-opt)')) { e.preventDefault(); next(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!x) {
    const missed = g.questions.flatMap((q, k) => (isRight(answers[k].correct, answers[k].choice) ? [] : [{q, k}]));
    return <div className={`page focus big res play-res ${missed.length ? '' : 'alone'}`}><div className="col"><header className="head"><IconButton label={tr('Close', 'Закрыть')} icon={Xmark} onClick={() => (preview ? exit() : retreat(go, lastPlace()))} /></header>
      <main><div className="result"><Avatar n={avatar} size={84} mood={missed.length * 2 <= n ? 'victory' : 'sad'} /><span>{testName(g.name)}</span><strong className="score">{`${n - missed.length} / ${n}`}</strong></div>
        {missed.length > 0 && <div className="miss"><h2 className="sub">{tr('Mistakes', 'Ошибки')}</h2><div className="box mistakes">{missed.map(({q, k}) => <div className="line" key={k}>{q.prompt.image && <span className="mini"><Pic src={q.prompt.image} /></span>}<span className="grow">{q.prompt.text && <b>{soft(q.prompt.text)}</b>}
          {answers[k].correct.map((c) => <span className="ok-line" key={c}><Icon data={Check} size={16} />{q.options[c].image ? <span className="mini"><Pic src={q.options[c].image} alt={`${tr('Photo', 'Фото')} ${c + 1}`} /></span> : q.options[c].text}</span>)}
          {answers[k].choice.filter((c) => !includes(answers[k].correct, c)).map((c) => <span className="no-line" key={c}><Icon data={Xmark} size={16} />{q.options[c].image ? <span className="mini"><Pic src={q.options[c].image} alt={`${tr('Photo', 'Фото')} ${c + 1}`} /></span> : q.options[c].text}</span>)}
          {!answers[k].choice.length && <span className="no-line"><Icon data={Xmark} size={16} />{tr('No answer', 'Нет ответа')}</span>}</span></div>)}</div></div>}</main>
      <div className="foot stack">{preview ? <Main onClick={exit}>{tr('Back to editing', 'Вернуться в редактор')}</Main>
        : missed.length ? <><Main onClick={() => again(g.id)}>{tr('Repeat mistakes', 'Повторить ошибки')}</Main><Second onClick={() => again()}>{tr('Play again', 'Сыграть ещё раз')}</Second></>
          : <Main onClick={() => again()}>{tr('Play again', 'Сыграть ещё раз')}</Main>}</div></div></div>;
  }
  return <div className="page focus test-game"><div className="col">
    <header className="head"><IconButton label={preview ? tr('Close', 'Закрыть') : tr('Quit quiz', 'Выйти из игры')} icon={Xmark} onClick={() => (preview ? exit() : setQuit(true))} />
      {seconds > 0 && !done && <PlayTimer key={i} seconds={x.time ?? seconds} paused={quit || !!waiting} onExpire={() => void send([])} />}
      {done && !done.choice.length && <TimeUp />}
      <Steps i={i + 1} n={n} /><span className="count">{`${i + 1}/${n}`}</span>
      {done && !!g.places?.[i] && <IconButton label={tr('Edit question', 'Изменить вопрос')} icon={Pencil} onClick={() => { const at = g.places![i]; if (onEdit) onEdit(at); else go(`/q/${g.test}/edit?n=${at}`, {state: {fromList: true}}); }} />}</header>
    <main><TestQuestionView key={i} q={x} picks={picks} onPicks={setPicks} send={(c) => void send(c)} busy={!!waiting} result={done}>
      {done ? <Main onClick={next}>{tr('Next', 'Далее')}</Main> : error ? <><p className="error" role="alert">{error}</p><Main onClick={() => void send(waiting!)}>{tr('Try again', 'Попробовать ещё раз')}</Main></> : undefined}</TestQuestionView></main>
    <Ask open={quit} title={tr('Quit quiz?', 'Выйти из игры?')} yes={tr('Quit', 'Выйти')} no={tr('Stay', 'Остаться')} onYes={exit} onNo={() => setQuit(false)} /></div></div>;
}

// ---- choosing a quiz: the same in Play and in Host a game
type Lists = Record<'mine' | 'groups' | 'explore', TestBrief[]>;
/** Quizzes that can be played: the person's own and saved ones, then Explore. `extra` was opened by its link. */
export function usePlayable(extra: string | null) {
  const l = useTests();
  const more = useLoad(() => (extra ? api<TestBrief & {edit?: boolean}>(`/api/tests/${extra}`).catch((e: ApiError) => { if (e.status !== 404) throw e; return null; }) : Promise.resolve(null)), String(extra) + useI18n().lang);
  const loaded = l.data && (more.data !== undefined || !!more.error);
  // A saved folder stands among the person's own, with their copies in place of the originals.
  const saved = (l.data?.folders ?? []).filter((x) => x.saved), inside = new Set(saved.flatMap((x) => x.quizzes));
  const mine = [...ownQuizzes(l.data), ...saved.flatMap((x) => insideOf(x, l.data!).map((y) => ({...y, folder: x.name})))].filter((x) => x.ready), groups = (l.data?.groups ?? []).filter((x) => x.ready), explore: TestBrief[] = (l.data?.explore ?? []).filter((x) => !x.saved && !inside.has(x.id));
  const x = more.data;
  if (x && x.ready && ![...mine, ...groups, ...explore].some((y) => y.id === x.id)) explore.unshift(x);
  const lists: Lists | undefined = loaded ? {mine, groups, explore} : undefined;
  // The quiz of the link cannot be played: the page says why and starts no other one by itself.
  const lost: Lost | undefined = lists && extra && ![...mine, ...groups, ...explore].some((y) => y.id === extra) ? {id: extra, what: 'quiz', ...(x ? {draft: {name: x.name, edit: !!x.edit}} : more.data === undefined && {unsure: true})} : undefined;
  return {...l, lists, lost};
}
export function TestChoice({lists, value, onChange}: {lists: Lists; value?: TestBrief; onChange: (id: string) => void}) {
  const [typed, setQ] = useState('');
  const row = (x: TestBrief) => <button type="button" role="radio" aria-checked={x.id === value?.id} key={x.id} onClick={() => onChange(x.id)}>
    <DeckIcon icon={TEST_ICON} size={48} /><span className="grow"><b>{soft(testName(x.name))}</b><small>{questionsN(x.available ?? x.total)}{!x.own && (x.group ? ` · ${x.group}` : ` · ${tr('by', 'автор')} ${x.author}`)}</small></span><i /></button>;
  if (!lists.mine.length && !lists.groups.length && !lists.explore.length) return <p className="nothing">{tr('No quizzes yet', 'Пока нет квизов')}</p>;
  const all = [...lists.mine, ...lists.groups, ...lists.explore], q = meant(typed, () => all.flatMap((x) => [testName(x.name), x.folder])), search = all.length > 8 && <Search value={typed} onChange={setQ} label={tr('Search quizzes', 'Поиск квизов')} near={q !== typed} />;
  if (q.trim()) {
    const found = all.filter((x) => matches(testName(x.name), q, x.folder ?? undefined));
    return <div className="test-choice">{search}<div className="test-choice" role="radiogroup" aria-label={tr('Quizzes', 'Квизы')}>{found.map(row)}</div>{!found.length && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</div>;
  }
  return <div className="test-choice" role="radiogroup" aria-label={tr('Quizzes', 'Квизы')}>{search}{lists.mine.length > 0 && lists.mine.length < all.length && <h2>{tr('My quizzes', 'Мои квизы')}</h2>}<QuizFolders items={lists.mine} row={row} active={value?.id} />
    {lists.groups.length > 0 && <h2>{tr('Groups', 'Группы')}</h2>}{lists.groups.map(row)}
    {lists.explore.length > 0 && <h2>{tr('Explore', 'Каталог')}</h2>}<QuizFolders items={lists.explore} row={row} active={value?.id} /></div>;
}
export function TestCount({test, value, onChange}: {test: TestBrief; value: number; onChange: (n: number) => void}) {
  const total = test.available ?? test.total;
  if (total < 2) return null;
  const label = tr('Questions', 'Вопросы');
  const choices = [5, 10, 15].filter(n => n < total).map((n): [number, string] => [n, String(n)]);
  return <section><h2>{label}</h2>
    <Segments<number> key={test.id} label={label} value={value >= total ? 0 : value}
      options={[...choices, [0, tr('All', 'Все')]]} custom={{min: 1, max: total}} onChange={onChange} /></section>;
}
/** `answers`: on the big screen they stand in the order of the author, unless they are mixed too. */
export const TestOrder = ({test, mixed, answers, onChange}: {test: TestBrief; mixed: boolean; answers?: boolean; onChange: (v: boolean) => void}) => {
  const label = answers ? tr('Shuffle questions and answers', 'Перемешать вопросы и варианты') : tr('Shuffle questions', 'Перемешать вопросы');
  return (test.available ?? test.total) > 1 || answers ? <label className="order-line"><span>{label}</span><Toggle label={label} checked={mixed} onChange={onChange} /></label> : null;
};
export function TestSeconds({value, onChange, off}: {value: number; onChange: (n: number) => void; off?: boolean}) {
  const label = tr('Seconds per question', 'Секунд на вопрос');
  return <section><h2>{label}</h2><Segments label={label} value={value} options={[...(off ? [[0, tr('Off', 'Выкл.')] as [number, string]] : []), [10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={onChange} /></section>;
}
/** The same tiles as for decks. Only one quiz is chosen, so a folder just opens. */
export function QuizTiles({l, value, onChange, size, top}: {l: ReturnType<typeof usePlayable>; value?: TestBrief; onChange: (id: string) => void; size: number; top: ReactNode}) {
  const [typed, setQ] = useState(''), [open, setOpen] = useState<{part: string; name: string} | null>(null);
  const tile = (x: TestBrief) => { const on = x.id === value?.id; return <div key={x.id}><button type="button" aria-pressed={on} onClick={() => onChange(x.id)}>
    <DeckIcon icon={TEST_ICON} size={size} /><span><b>{soft(testName(x.name))}</b><small>{questionsN(x.available ?? x.total)}{!x.own && (x.group ? ` · ${x.group}` : ` · ${tr('by', 'автор')} ${x.author}`)}</small></span>{on && <Icon className="tick" data={Check} size={22} />}</button></div>; };
  const parts = !l.lists ? [] : ([[tr('My quizzes', 'Мои квизы'), l.lists.mine], [tr('Groups', 'Группы'), l.lists.groups], [tr('Explore', 'Каталог'), l.lists.explore]] as [string, TestBrief[]][]).map(([title, items]) => ({title, ...filed(items), items}));
  const folder = open && parts.find((x) => x.title === open.part)?.folders.find(([name]) => name === open.name), q = meant(typed, () => parts.flatMap((x) => x.items).flatMap((x) => [testName(x.name), x.folder])), find = q.trim();
  const shown = folder ? [{title: '', folders: [] as typeof parts[number]['folders'], loose: folder[1]}]
    : parts.map((x) => (find ? {...x, folders: [], loose: x.items.filter((y) => matches(testName(y.name), q, y.folder ?? undefined))} : x)).filter((x) => x.loose.length + x.folders.length);
  return <div className="decks-side">{top}<Search value={typed} onChange={(v) => { setQ(v); setOpen(null); }} label={tr('Search quizzes', 'Поиск квизов')} near={q !== typed} /><div className="decks-list">
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.lists ? <Waiting slow={l.slow} /> : shown.map((x) => <section key={x.title}><h2>{folder ? <FolderBack name={folder[0]} onClick={() => setOpen(null)} /> : x.title}</h2><div className="pick-tiles">{x.loose.map(tile)}
      {x.folders.map(([name, list]) => <div key={name}><button type="button" className={`enter ${list.some((y) => y.id === value?.id) ? 'some' : ''}`} onClick={() => setOpen({part: x.title, name})}><FolderIcon size={size} /><span><b>{soft(name)}</b><small>{quizzesN(list.length)}</small></span><Icon className="go" data={ChevronRight} size={20} /></button></div>)}</div></section>)}
    {l.lists && !shown.length && <p className="nothing">{find ? tr('Nothing found', 'Ничего не найдено') : tr('No quizzes yet', 'Пока нет квизов')}</p>}</div></div>;
}
/** The chosen quiz over the settings of a game. */
export const ChosenQuiz = ({test}: {test: TestBrief}) => <div className="chosen-top"><span className="icons"><DeckIcon icon={TEST_ICON} size={56} /></span><span><b>{soft(testName(test.name))}</b><small>{questionsN(test.available ?? test.total)}</small></span></div>;

/** Unfinished questions stay out of a game. The author is told how many, as with the cards of a deck. */
export function LeftOut({test}: {test: TestBrief}) {
  const n = test.total - (test.available ?? test.total);
  return n > 0 ? <p className="play-note" role="status">{tr(`${questionsN(n)} will be skipped: ${n === 1 ? 'it is' : 'they are'} not finished.`, `${ruPlural(n, 'Не войдёт', 'Не войдут', 'Не войдут')} в игру ${questionsN(n)}: ${ruPlural(n, 'в нём ошибка', 'в них ошибки', 'в них ошибки')}.`)} <Link to={`/q/${test.id}/edit`}>{tr('Fix', 'Исправить')}</Link></p> : null;
}
export function TestPlaySetup({tabs, asked, back, seconds, onSeconds, mixed, onMixed, chosen, onChoose, start}: {
  tabs: ReactNode; asked: string | null; back: () => void; seconds: number; onSeconds: (n: number) => void; mixed: boolean; onMixed: (v: boolean) => void; chosen: string; onChoose: (id: string) => void; start: (id: string, count: number) => void;
}) {
  const [count, setCount] = useState(0), [open, setOpen] = useState(false);
  const l = usePlayable(asked);
  const {online} = useSession();
  const wide = useWide();
  const all = l.lists ? [...l.lists.mine, ...l.lists.groups, ...l.lists.explore] : [];
  const lost = l.lost?.id === chosen ? l.lost : undefined, test = all.find((x) => x.id === chosen) ?? (lost ? undefined : all[0]);
  const title = tr('Play', 'Играть');
  const list = l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.lists ? <Waiting slow={l.slow} /> : <TestChoice lists={l.lists} value={test} onChange={id => {setCount(0); setOpen(false); onChoose(id);}} />;
  const pick = test && <><TestCount test={test} value={count} onChange={setCount} /><TestOrder test={test} mixed={mixed} onChange={onMixed} /><TestSeconds off value={seconds} onChange={onSeconds} /></>;
  const go = <Main disabled={!test || !online} onClick={() => start(test!.id, count)}>{tr('Start', 'Начать')}</Main>;
  // On a phone the settings would stand under the whole list, so the list opens in a window, as with decks.
  if (!wide) return <Page className="setup" title={title} back={back} foot={go}>{tabs}
    {lost && <Missing lost={lost} />}{!l.lists || !test ? list : <><button type="button" className="chosen" onClick={() => setOpen(true)}><DeckIcon icon={TEST_ICON} size={52} /><span className="grow"><b>{soft(testName(test.name))}</b><small>{questionsN(test.available ?? test.total)}</small></span><Icon data={ChevronRight} size={18} /></button><LeftOut test={test} />{pick}</>}
    <Panel tall open={open} title={tr('Quizzes', 'Квизы')} onClose={() => setOpen(false)}>{list}</Panel></Page>;
  return <Page wide className="setup" title={title} back={back}><QuizTiles l={l} value={test} onChange={(id) => { setCount(0); onChoose(id); }} size={56} top={tabs} />
    {lost && <div className="opts-side"><Missing lost={lost} /></div>}{test && <div className="opts-side"><ChosenQuiz test={test} /><LeftOut test={test} />{pick}<div className="create">{go}<HostThis query={`quiz=${test.id}`} /></div></div>}</Page>;
}
