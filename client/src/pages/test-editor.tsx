import {Sparkles} from '@gravity-ui/icons';
import {AiSheet} from '../AiAssistant.tsx';
import {AiQuiz} from '../AiQuiz.tsx';
import {ImageSource} from '../ImageSource.tsx';
import {Closeup} from '../Closeup.tsx';
import {PhotoTools} from '../PhotoTools.tsx';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {useDrag} from '../drag.ts';
import {Navigate, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {ANSWER_DESCRIPTIONS, TEXT} from '../../../shared/proposals.ts';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, TEST_NAME, isReady, problemOf, testAnswer, testQuestion} from '../../../shared/test.ts';
import type {TestAnswer, TestQuestion} from '../../../shared/test.ts';
import {Bin, Check, ChevronLeft, ChevronRight, Copy, FileArrowDown, Grip, Magnifier, PicturePlus, Plus, Xmark} from '../icons.ts';
import {api, matches, meant, newId, spliced} from '../api.ts';
import type {ApiError, TestFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {numbered as width, SEARCH_FROM, Named, Ask, Failed, GrowingField, IconButton, Main, Page, Pic, Search, Second, Shut, SignInFirst, Toggle, Waiting, useAi, useHush, useLoad, useSession, useWide, soft} from '../ui.tsx';
import {QuestionPicker} from './question-picker.tsx';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {QuizImport} from './quiz-import.tsx';
import {SortBy} from './catalog.tsx';
import {TagsWindow} from './tags.tsx';
import {TestGame} from './test-play.tsx';
import {ConflictWindow, EditingNow, run, useBase} from './group-parts.tsx';
import {say, useUndo} from '../toast.tsx';
import {retreat} from '../trail.ts';
import {useSync, mergedText} from '../sync.ts';
import {merge, since} from '../../../shared/merge.ts';
import type {Mark} from '../sync.ts';
import {problemText} from './test-problems.ts';
import './tests.css';
import {wrapped} from '../import.ts';
import {parseQuiz, pastedAnswers} from '../import-quiz.ts';
import {photoName} from '../photo-name.ts';
import {takePhoto, usePhotosIn} from '../photo.tsx';

const SAVE_AFTER = 600;
const question = () => testQuestion({id: newId(), answers: [testAnswer(), testAnswer()]});
const untouched = (q: TestQuestion) => !q.text && !q.image && !q.missing && !q.explanation && q.answers.every((a) => !a.text && !a.image && !a.ok && !a.description);

/** A new quiz gets its place on the server at once: from then on everything is saved by itself. */
export function NewTest() {
  const {user} = useSession();
  const go = useNavigate();
  const [error, setError] = useState<Error>();
  const asked = useRef(false);
  const {errorText} = useI18n();
  const make = () => { setError(undefined); api<{id: string}>('/api/tests', 'POST', {name: '', questions: [question()]}).then((r) => go(`/q/${r.id}/edit`, {replace: true}), setError); };
  useEffect(() => { if (user && !asked.current) { asked.current = true; make(); } }, []);
  if (!user) return <SignInFirst kind="decks" title={tr('New quiz', 'Новый квиз')} back="/library">{tr('Sign in to make quizzes', 'Войдите, чтобы создавать квизы')}</SignInFirst>;
  return <Page back="/library" title={tr('New quiz', 'Новый квиз')}>{error && <Failed title={errorText(error)} again={make} />}</Page>;
}

export function TestEditor() {
  const {id} = useParams();
  const {user} = useSession();
  useHush(true);
  const base = useBase();
  const l = useLoad(() => api<TestFull>(`/api/tests/${id}?edit=1`), id!);
  if (!user) return <Navigate to={`/q/${id}`} replace />;
  if (!l.data) return <Page back="/library" title="">{l.error ? <Failed list={base ? '/groups' : '/library'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (!l.data.edit) return <Navigate to={`${base}/q/${id}`} replace />;
  return <Editor key={id} test={l.data} />;
}

type Change = Partial<TestQuestion> | ((q: TestQuestion) => Partial<TestQuestion>);
type Content = Pick<TestFull, 'name'> & {questions: TestQuestion[]};
type Status = 'saved' | 'wait' | 'failed';
/** Sends the latest state after a short pause, one request at a time. */
function useAutosave(id: string, data: Content, on: boolean, key: (q: TestQuestion) => string, moved: (id: string) => void, take: (theirs: Content, was: Content) => void) {
  const [status, setStatus] = useState<Status>('saved'), [shut, setShut] = useState(0);
  const now = useRef(data), sent = useRef(data);
  now.current = data;
  // A quiz of a group is saved question by question, see useSync.
  if (!on) sent.current = data;
  const running = useRef<Promise<boolean> | null>(null), fromOther = useRef(take);
  fromOther.current = take;
  const flush = useCallback((): Promise<boolean> => running.current ??= (async () => {
    while (sent.current !== now.current) {
      const next = now.current;
      try {
        const was = sent.current, r = await api<{id: string} & Partial<Content>>(`/api/tests/${id}`, 'PUT', {...next, since: since(was.questions, next.questions, key, next.name.trim() === was.name.trim())});
        moved(r.id); sent.current = next;
        if (r.questions) fromOther.current({name: r.name!, questions: r.questions}, next);
      } catch (e) { const s = (e as ApiError).status; if (s === 403 || s === 404) { sent.current = now.current; setShut(s); } setStatus('failed'); return false; }
    }
    setStatus('saved');
    return true;
  })().finally(() => { running.current = null; }), [id]);
  useEffect(() => {
    if (sent.current === data) return;
    setStatus('wait');
    const t = setTimeout(() => void flush(), SAVE_AFTER);
    return () => clearTimeout(t);
  }, [data, flush]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (sent.current !== now.current) { void flush(); e.preventDefault(); } };
    const hide = () => { if (document.hidden) void flush(); };
    const again = setInterval(() => { if (sent.current !== now.current) void flush(); }, 5000);
    addEventListener('beforeunload', leave); document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(again); removeEventListener('beforeunload', leave); document.removeEventListener('visibilitychange', hide); void flush(); };
  }, [flush]);
  return {status, shut, flush};
}

function Editor({test}: {test: TestFull}) {
  const wide = useWide();
  const go = useNavigate();
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Content>(() => ({name: test.name, questions: test.questions.length || !test.owned ? test.questions as TestQuestion[] : [question()]}));
  const [shown, setShown] = useState(test.public), [tags, setTags] = useState(test.tags), [tagging, setTagging] = useState(false);
  const [preview, setPreview] = useState(false), search = useState('');
  const [ask, setAsk] = useState(false);
  const ai = useAi();
  const [importing, setImporting] = useState<'' | 'ai' | 'text' | 'quizzes' | 'decks'>(''), [pasted, setPasted] = useState<string | File>('');
  // The first change of a quiz in a saved folder makes the person's copy: the rest happens to it.
  const real = useRef(test.id);
  const base = useBase(), page = () => `${base}/q/${real.current}`;
  const text = (q: TestQuestion) => ({id: q.id, text: q.text, image: q.image, photos: q.photos, missing: q.missing, explanation: q.explanation, ...(q.time && {time: q.time}), answers: q.answers.map(({text, image, ok, description}) => ({text, image, ok, description}))});
  const trimmed = (q: TestQuestion) => JSON.stringify({...text(q), text: q.text.trim(), explanation: q.explanation.trim(), answers: q.answers.map((a) => [a.text.trim(), a.image, a.ok, a.description.trim()])});
  const shared = useSync<TestQuestion, {name: string}>({kind: 'quiz', id: test.id, on: test.owned, at: test.at, items: data.questions, extra: {name: data.name}, ordered: true,
    setItems: (f) => setData((d) => ({...d, questions: f(d.questions)})), setExtra: (e) => setData((d) => ({...d, ...e})),
    load: async () => { const t = await api<TestFull>(`/api/tests/${test.id}`); return {items: t.questions as TestQuestion[], extra: {name: t.name}, at: t.at}; },
    version: (q) => q.v, key: trimmed, ready: (q, known) => known || !untouched(q), wire: (q, v) => ({q: text(q), v}), take: (_, theirs) => testQuestion(theirs as TestQuestion)});
  // The same quiz is open on another device: its new questions come here, and the open one stays open.
  const own = useAutosave(test.id, data, !test.owned, trimmed, (x) => { real.current = x; }, (theirs, was) => {
    const list = merge(theirs.questions.map(testQuestion), data.questions, since(was.questions, data.questions, trimmed, false), trimmed).list, i = list.findIndex((q) => q.id === questions[at]?.id);
    setData({name: data.name === was.name ? theirs.name : data.name, questions: list});
    if (i >= 0 && i !== at) open(i, list);
    say(mergedText());
  });
  const {status, shut, flush} = test.owned ? shared : own;
  const {name, questions} = data;
  const ready = isReady(name, questions);
  const asked = Number(params.get('n'));
  // A phone shows the list first; a computer always has a question open.
  const at = asked >= 1 && asked <= questions.length ? asked - 1 : wide ? Math.min(Math.max(asked - 1 || 0, 0), questions.length - 1) : -1;
  const open = (i: number, list = questions) => setParams(i >= 0 && i < list.length ? {n: String(i + 1)} : {}, {replace: wide || at >= 0, state: {fromList: at < 0 || loc.state?.fromList}});
  const toList = () => { if (loc.state?.fromList) go(-1); else setParams({}, {replace: true}); };
  const change = (list: TestQuestion[], i: number) => { setData((d) => ({...d, questions: list})); if (i >= 0) open(i, list); };
  const set = (o: Change, id = questions[at]?.id) => setData((d) => ({...d, questions: d.questions.map((q) => (q.id === id ? {...q, ...(typeof o === 'function' ? o(q) : o)} : q))}));
  const full = questions.length >= MAX_TEST_QUESTIONS;
  // An empty question at the end is the one to fill in: no second one next to it.
  const add = () => (questions.length && untouched(questions[questions.length - 1]) ? open(questions.length - 1) : change([...questions, question()], questions.length));
  // The empty question of a new quiz gives way to those from the table.
  const kept = questions.length === 1 && untouched(questions[0]) ? [] : questions;
  const addAll = (more: TestQuestion[]) => { setImporting(''); setPasted(''); change([...kept, ...more], wide ? kept.length : -1);
    // The quiz is saved by itself, so a wrong table is taken away here.
    const ids = new Set(more.map((q) => q.id));
    undoable(tr(`Added: ${currentLabels().questions(more.length)}`, `Добавлено: ${currentLabels().questions(more.length)}`), () => takeAway.current(ids), tr('Undo', 'Отменить'));
  };
  const copy = () => change(spliced(questions, at + 1, 0, {...questions[at], id: newId()}), at + 1);
  const drop = () => {
    const list = spliced(questions, at, 1);
    setData({...data, questions: list});
    if (wide) open(Math.min(at, list.length - 1), list); else toList();
    const q = questions[at];
    if (!untouched(q)) undoable(tr('Question deleted', 'Вопрос удалён'), () => bring.current(q, at));
  };
  // The list may have changed since the question was deleted.
  const undoable = useUndo(), bring = useRef((_q: TestQuestion, _i: number) => {});
  const takeAway = useRef((_ids: Set<string>) => {});
  takeAway.current = (ids) => { const list = questions.filter((q) => !ids.has(q.id)), next = list.length ? list : [question()]; change(next, wide || at >= 0 ? Math.min(Math.max(at, 0), next.length - 1) : -1); };
  bring.current = (q, i) => { if (full || questions.some((x) => x.id === q.id)) return; const to = Math.min(i, questions.length); change(spliced(questions, to, 0, q), wide || at >= 0 ? to : -1); };
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= questions.length) return;
    const list = [...questions];
    const current = questions[at]?.id;
    list.splice(to, 0, ...list.splice(from, 1));
    setData({...data, questions: list});
    if (wide) open(list.findIndex((q) => q.id === current), list);
  };
  const leave = async () => {
    // A quiz nobody has started to fill in is not kept.
    if (!test.owned && !name.trim() && questions.every(untouched)) { await flush(); await api(`/api/tests/${test.id}`, 'DELETE', {}).catch(() => {}); return retreat(go, '/library', {replace: true}); }
    if (await flush()) retreat(go, page(), {replace: true}); else setAsk(true);
  };
  const [keeping, setKeeping] = useState(false);
  const keep = async () => {
    setKeeping(true);
    const saved = await run(async () => { const r = await api<{id: string}>('/api/tests', 'POST', {name, questions: questions.map((q) => ({...text(q), id: newId()}))}); go(`/q/${r.id}/edit`, {replace: true}); });
    if (!saved) setKeeping(false);
  };
  const hide = async () => { setShown(false); if (!await run(() => api(`/api/tests/${test.id}/public`, 'PUT', {public: false}))) setShown(true); };
  if (preview) return <TestGame id={real.current} preview seconds={0} exit={() => setPreview(false)} onEdit={(n) => { setPreview(false); open(n - 1); }} />;
  const saved = <span className={`save-state ${status === 'failed' ? 'error' : ''}`} role="status">{status === 'saved' ? tr('Saved', 'Сохранено') : status === 'wait' ? tr('Saving…', 'Сохраняем…') : tr('Not saved', 'Не сохранено')}</span>;
  const noName = !name.trim() && questions.some((q) => !untouched(q));
  const title = wide ? <input className="test-name" aria-label={tr('Quiz name', 'Название квиза')} placeholder={tr('Quiz name', 'Название квиза')} aria-invalid={noName} autoFocus={!test.name}
    maxLength={TEST_NAME} value={name} onChange={(e) => setData({...data, name: e.target.value})} />
    : <GrowingField oneLine className="field strong" aria-label={tr('Quiz name', 'Название квиза')} placeholder={tr('Quiz name', 'Название квиза')} invalid={noName} maxLength={TEST_NAME} value={name} onChange={(x) => setData({...data, name: x})} />;
  const toggle = (test.owned ? test.groups[0]?.role === 'owner' : test.own) && <label className="show-in">{tr('Show in Explore', 'Показывать в каталоге')}<Toggle label={tr('Show in Explore', 'Показывать в каталоге')} checked={shown && ready} disabled={!ready} onChange={(v) => (v ? setTagging(true) : void hide())} /></label>;
  const playable = questions.some((q) => !problemOf(q));
  const previewBtn = <Button className="preview-btn" view="outlined" size="xl" disabled={!playable} onClick={async () => { if (await flush()) setPreview(true); }}>{tr('Preview', 'Просмотр')}</Button>;
  const back = (f: () => void) => <IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={f} />;
  const list = <Questions list={questions} at={wide ? at : -1} open={open} move={move} skipped={ready} editing={shared.editing} search={search} />;
  const tools = <span className="acts"><IconButton label={tr('Copy question', 'Копировать вопрос')} icon={Copy} size={20} disabled={full} onClick={copy} /><IconButton label={tr('Delete question', 'Удалить вопрос')} icon={Bin} size={20} onClick={drop} /></span>;
  const form = at >= 0 && questions[at] && <><EditingNow marks={shared.editing} item={questions[at].id} /><Form key={questions[at].id} q={questions[at]} set={set} paste={!importing && !ask && !shut} undoable={undoable} onText={(text) => { setPasted(text); setImporting('text'); }} /></>;
  const numbered = tr(`Question ${at + 1}`, `Вопрос ${at + 1}`);
  const aiButton = ai && <button type="button" className="ai-editor" disabled={full} onClick={() => setImporting('ai')}>
    <Icon data={Sparkles} size={18} />{kept.length ? tr('Add questions with AI', 'Добавить вопросы с ИИ') : tr('Create a quiz with AI', 'Создать квиз с ИИ')}</button>;
  const extra = <>
    <Named title={name.trim() || tr('New quiz', 'Новый квиз')} />
    {importing === 'ai' && ai && <AiSheet protectDraft model={ai.model} title={tr('AI questions', 'Вопросы с ИИ')} close={() => setImporting('')}>
      <AiQuiz initialTopic={name} room={MAX_TEST_QUESTIONS - kept.length} onAccept={async (draft) => {
        if (!name.trim()) setData((d) => ({...d, name: draft.name}));
        addAll(draft.questions);
      }} />
    </AiSheet>}
    {importing === 'text' && <QuizImport start={pasted} have={kept} room={MAX_TEST_QUESTIONS - kept.length} onFrom={setImporting} onClose={() => { setImporting(''); setPasted(''); }} onAgain={(start) => { setPasted(start); setImporting('text'); }} onAdd={addAll} />}
    {importing === 'quizzes' && <QuestionPicker now={test.id} room={MAX_TEST_QUESTIONS - kept.length} onClose={() => setImporting('')} onAdd={addAll} />}
    {importing === 'decks' && <QuizFromDecks room={MAX_TEST_QUESTIONS - kept.length} onClose={() => setImporting('')} onAdd={addAll} />}
    <TagsWindow open={tagging} url={`/api/tests/${test.id}`} tags={tags} before={flush} onClose={() => setTagging(false)} onDone={(x) => { setTags(x); setShown(true); setTagging(false); }} />
    <Ask open={ask} title={tr('Leave without saving?', 'Выйти без сохранения?')} note={tr('The last changes are not saved', 'Последние изменения не сохранены')} yes={tr('Leave', 'Выйти')} no={tr('Stay', 'Остаться')} onNo={() => setAsk(false)} onYes={() => go(page(), {replace: true})} />
    <Shut quiz status={shut} busy={keeping} onKeep={() => void keep()} onLeave={() => go(base || '/library', {replace: true})} />
    {shared.conflicts[0] && <ConflictWindow key={shared.conflicts[0].id} question c={shared.conflicts[0]} show={showQuestion} onChoose={(mine) => shared.resolve(shared.conflicts[0], mine)} />}
  </>;
  if (wide) return <div className="page test-editor">
    <header>{back(() => void leave())}{title}{saved}{toggle}{previewBtn}</header>
    <div className="split"><nav className="side-list" aria-label={tr('Questions', 'Вопросы')}>
      <div className="side-title"><h2>{tr('Questions', 'Вопросы')}</h2><span><button type="button" className="link" data-table-add disabled={full} onClick={() => setImporting('text')}><Icon data={FileArrowDown} size={18} />{tr('Import', 'Импорт')}</button>
        <button type="button" className="link" disabled={full} onClick={add}><Icon data={Plus} size={18} />{tr('Add', 'Добавить')}</button></span></div>{aiButton}{list}</nav>
      <main>{form && <><div className="row"><h1>{numbered}</h1>{tools}</div>{form}</>}</main></div>{extra}</div>;
  if (at >= 0) return <div className="page test-editor"><div className="col">
    <header className="head">{back(toList)}<h1>{numbered}</h1>{tools}</header><main>{form}</main>
    <footer className="turns"><IconButton label={tr('Previous question', 'Предыдущий вопрос')} icon={ChevronLeft} disabled={!at} onClick={() => open(at - 1)} /><b>{`${at + 1}/${questions.length}`}</b><IconButton label={tr('Next question', 'Следующий вопрос')} icon={ChevronRight} disabled={at + 1 >= questions.length} onClick={() => open(at + 1)} /></footer></div>{extra}</div>;
  return <div className="page test-editor"><div className="col">
    <header className="head">{back(() => void leave())}<h1 />{saved}{previewBtn}</header>
    <main>{title}{toggle}{aiButton}{list}</main><div className="foot import-add"><Second disabled={full} onClick={() => setImporting('text')}><Icon data={FileArrowDown} size={18} />{tr('Import', 'Импорт')}</Second><Main disabled={full} onClick={add}>{tr('Add question', 'Добавить вопрос')}</Main></div></div>{extra}</div>;
}

/** The order is changed by dragging the handle, or with the arrow keys on it. */
const showQuestion = (q: TestQuestion) => <>{q.image && <span className="mini"><Pic src={q.image} /></span>}<span className="grow"><b>{soft(q.text || tr('New question', 'Новый вопрос'))}</b>{q.answers.map((a, i) => <small key={i} className={a.ok ? 'ok' : ''}>{a.ok && <Icon data={Check} size={14} />}{q.photos ? a.image ? <img src={a.image} alt={a.description} /> : '—' : a.text || '—'}</small>)}{q.explanation && <small>{q.explanation}</small>}{!!q.time && <small>{tr(`Time: ${q.time} s`, `Время: ${q.time} с`)}</small>}</span></>;
function Questions({list, at, open, move, skipped, editing, search}: {/** Stays while a question is open on a phone. */ search: [string, (v: string) => void]; skipped: boolean; editing: Mark[]; list: TestQuestion[]; at: number; open: (i: number) => void; move: (from: number, to: number) => void}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useDrag(box, move);
  const [typed, setTyped] = search, long = list.length > SEARCH_FROM, all = (q: TestQuestion) => `${q.text} ${q.answers.map((a) => a.text).join(' ')}`;
  const found = useMemo(() => (long ? meant(typed, () => list.map(all)).trim() : ''), [typed, long]);
  // What is changed or added during a search stays in sight.
  const away = useMemo(() => new Set(found ? list.filter((q) => !matches(all(q), found)).map((q) => q.id) : []), [found]), show = (q: TestQuestion) => !away.has(q.id);
  return <>{list.length >= MAX_TEST_QUESTIONS && <p className="note">{tr(`A quiz has up to ${MAX_TEST_QUESTIONS} questions`, `В квизе может быть до ${MAX_TEST_QUESTIONS} вопросов`)}</p>}{long && <Search value={typed} onChange={setTyped} label={tr('Search questions', 'Поиск вопросов')} near={found !== typed.trim()} />}{!list.some(show) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}
    <div className={`test-list ${drag.on ? 'dragging' : ''} ${found ? 'found' : ''}`} style={width(list.length)} ref={box}>{list.map((q, i) => {
    const problem = problemOf(q);
    return <div key={q.id} data-drag hidden={!show(q)} className={`test-row ${i === at ? 'on' : ''} ${drag.held === i ? 'held' : ''}`} style={drag.style(i)}>
      <button type="button" className="grip" aria-label={tr(`Move question ${i + 1}`, `Переместить вопрос ${i + 1}`)} onPointerDown={(e) => drag.grab(e, i)} onKeyDown={(e) => drag.key(e, i)}><Icon data={Grip} size={16} /></button>
      <button type="button" className="to-question" aria-current={i === at ? 'true' : undefined} onClick={() => open(i)}><span className="n">{i + 1}</span>
        <span className="grow"><b>{soft(q.text.trim() || (q.image || q.missing ? tr('Image question', 'Вопрос с фото') : tr('New question', 'Новый вопрос')))}</b>{problem && <small className={untouched(q) ? undefined : 'error'}>{untouched(q) ? tr('Not filled in', 'Не заполнен') : problemText(problem, q)}{skipped && `. ${tr('Skipped in games', 'В играх пропускается')}`}</small>}<EditingNow marks={editing} item={q.id} /></span>{q.image && <span className="mini"><Pic lazy src={q.image} /></span>}<Icon className="phone-only" data={ChevronRight} size={18} /></button>
    </div>;
  })}</div></>;
}

function Form({q, set, paste, undoable, onText}: {/** Whole questions are pasted. */ onText: (text: string | File) => void; q: TestQuestion; set: (o: Change, id?: string) => void; paste: boolean; undoable: ReturnType<typeof useUndo>}) {
  const {errorText} = useI18n();
  const file = useRef<HTMLInputElement>(null), several = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<'question' | 'add' | number>(), [near, setNear] = useState<number>();
  const selected = useRef<number | undefined>(undefined);
  const [busy, setBusy] = useState<'' | 'question' | 'answers'>('');
  const [error, setError] = useState('');
  const [failed, setFailed] = useState<string[]>([]);
  const problem = problemOf(q);
  const edit = (i: number, o: Partial<TestAnswer>) => set({answers: q.answers.map((a, n) => (n === i ? {...a, ...o} : a))});
  const load = async (f?: File) => {
    if (!f) return;
    setBusy('question'); setError('');
    // The photo goes to its own question, even if another one is open by then.
    try { const image = await takePhoto(f); set({image, missing: ''}, q.id); } catch (e) { setError(errorText(e as Error)); }
    setBusy('');
  };
  /** A pasted list fills the empty answers from this one on, then adds new ones. */
  const pasteAnswers = (i: number, text: string, whole: boolean) => {
    const list = pastedAnswers(text), was = q.answers;
    if (list.length < 2 || wrapped(text) || (was[i].text.trim() && !whole)) return false;
    const answers = was.map((a) => ({...a})), marked = list.some((x) => x.ok);
    let k = i, left = 0;
    for (const x of list) {
      while (k < answers.length && k !== i && answers[k].text.trim()) k++;
      if (k >= MAX_ANSWERS) { left++; continue; }
      answers[k] = testAnswer({...answers[k], text: x.text.slice(0, TEXT.answer), ...(marked && {ok: x.ok})}); k++;
    }
    set({answers});
    const n = list.length - left;
    undoable(tr(`${n} answers added`, `Добавлено вариантов: ${n}`) + (left ? tr(`, the limit is ${MAX_ANSWERS}`, `, максимум ${MAX_ANSWERS}`) : ''), () => set({answers: was}, q.id), tr('Undo', 'Отменить'));
    return true;
  };
  const pasteQuestions = (text: string) => {
    if (!parseQuiz(text).some((r) => r.answers.length > 1)) return false;
    onText(text); return true;
  };
  /** `name` is the name of the file, when it says something: the answer shows it after the question. */
  const putAnswer = (image: string, index?: number, name = '') => {
    set((now) => {
      const i = index ?? now.answers.findIndex(a => !a.image);
      if (i >= 0 && now.answers[i]) return {answers: now.answers.map((a, n) => (n === i ? {...a, image, description: a.description || name} : a))};
      return now.answers.length < MAX_ANSWERS ? {answers: [...now.answers, testAnswer({image, description: name})]} : {};
    }, q.id);
  };
  /** Photos fill the empty places first, then new ones. */
  const loadAnswers = async (files: File[]) => {
    const index = selected.current;
    const room = index !== undefined && q.answers[index]?.image ? 1 : MAX_ANSWERS - q.answers.filter((a) => a.image).length, out: string[] = [];
    setBusy('answers'); setFailed([]);
    for (const [position, f] of files.slice(0, room).entries()) {
      try {
        const image = await takePhoto(f);
        putAnswer(image, position === 0 ? index : undefined, photoName(f.name));
      } catch (e) { out.push(`${f.name} — ${errorText(e as Error)}`); }
    }
    if (files.length > room) out.push(tr(`Up to ${MAX_ANSWERS} answers, ${files.length - room} not added`, `Вариантов может быть до ${MAX_ANSWERS}, не добавлено ${files.length - room}`));
    setFailed(out); setBusy('');
  };
  // When the answers are photos, a pasted one is an answer, unless the cursor is in the question.
  const answerAt = (at: Element | null) => { const box = at?.closest('.answer-photos'), place = at?.closest('.answer-photos > div'); return box && place ? [...box.children].indexOf(place) : -1; };
  const toQuestion = (at: Element | null, dropped: boolean) => target === 'question' || (target === undefined && (!q.photos || (!!at?.closest('.asked-edit') && (dropped || !q.image))));
  const photoAt = (name: string) => (name === 'question' ? q.image : q.answers[Number(name)]?.image) ?? '';
  usePhotosIn(paste && !busy, (files, at, dropped) => {
    const i = answerAt(at), {image} = q;
    if (toQuestion(at, dropped)) void load(files[0]).then(() => { if (image && dropped) undoable(tr('Image replaced', 'Фото заменено'), () => set({image}, q.id)); });
    else { selected.current = typeof target === 'number' ? target : i >= 0 ? i : undefined; void loadAnswers(files); }
    setTarget(undefined);
  }, {
    table: onText, text: pasteQuestions,
    spot: (at) => { const form = document.querySelector('.test-form'), i = answerAt(at); return toQuestion(at, true) ? form?.querySelector('.test-photo') : i >= 0 ? form?.querySelectorAll('.answer-photos > div > .photo-answer')[i] : form?.querySelector('.add-photos') ?? form?.querySelector('.photo-answer.none'); },
    // To an empty place it moves; two photos change places.
    move: (from, to) => {
      const a = photoAt(from), b = to === 'add' ? '' : photoAt(to), was = {image: q.image, answers: q.answers}, put = (o: {image: string; answers: TestAnswer[]}, name: string, image: string) => (name === 'question' ? {...o, image} : name === 'add' ? {...o, answers: [...o.answers, testAnswer({image})]} : {...o, answers: o.answers.map((x, n) => (n === Number(name) ? {...x, image} : x))});
      if (!a) return;
      // Two answers change places as a whole, so the right one stays right.
      if (from !== 'question' && to !== 'question') { if (to !== 'add') { const i = Number(from), k = Number(to); set({answers: q.answers.map((x, n) => (n === i ? q.answers[k] : n === k ? q.answers[i] : x))}, q.id); undoable(tr('Answers exchanged', 'Варианты поменялись местами'), () => set(was, q.id)); } return; }
      set({...put(put(was, from, b), to, a), missing: ''}, q.id);
      undoable(b ? tr('Images exchanged', 'Фото поменялись местами') : tr('Image moved', 'Фото перенесено'), () => set(was, q.id));
    },
  });
  const doubled = (i: number) => problem === 'same' && !q.photos && q.answers.some((a, n) => n !== i && a.text.trim() === q.answers[i].text.trim());
  const tick = (a: TestAnswer, i: number) => <button type="button" className="tick-box" aria-label={tr('Correct answer', 'Верный вариант')} aria-pressed={a.ok} onClick={() => edit(i, {ok: !a.ok})}><span>{a.ok && <Icon data={Check} size={16} />}</span></button>;
  const about = (a: TestAnswer, i: number) => ANSWER_DESCRIPTIONS && <GrowingField className="field about" aria-label={tr('Description', 'Описание')} placeholder={tr('Description', 'Описание')} maxLength={Math.max(TEXT.description, a.description.length)} value={a.description} onChange={(description) => edit(i, {description})} />;
  // Enter goes to the next answer, from the last one to a new one.
  const [added, setAdded] = useState(false);
  const onward = (el: HTMLElement, i: number) => {
    const next = el.closest('.test-form')!.querySelectorAll<HTMLInputElement>('.answer-edit .field:not(.about)')[i + 1];
    if (next) next.focus();
    else if (q.answers.length < MAX_ANSWERS && q.answers[i].text.trim()) { setAdded(true); set({answers: [...q.answers, testAnswer()]}); }
  };
  const drop = (i: number) => <IconButton label={tr('Delete answer', 'Удалить вариант')} icon={Xmark} size={18} onClick={() => {
    if (busy === 'answers') return;
    const gone = q.answers[i];
    set({answers: spliced(q.answers, i, 1)});
    if (gone.text.trim() || gone.image) undoable(tr('Answer deleted', 'Вариант удалён'), () => set((now) => ({answers: now.answers.length < MAX_ANSWERS ? spliced(now.answers, Math.min(i, now.answers.length), 0, gone) : now.answers}), q.id));
  }} />;
  const kinds: [boolean, string][] = [[false, tr('Text', 'Текст')], [true, tr('Images', 'Фото')]];
  return <div className="test-form" data-item={q.id}>
    {near !== undefined && !!q.answers[near]?.image && <Closeup image={q.answers[near].image} onClose={() => setNear(undefined)} onDone={(image) => putAnswer(image, near)} />}
    {target !== undefined && <ImageSource image={target === 'question' ? q.image : target === 'add' ? undefined : q.answers[target]?.image}
      onClose={() => setTarget(undefined)}
      onUpload={() => {
        if (target === 'question') return file.current?.click();
        selected.current = typeof target === 'number' ? target : undefined;
        several.current!.multiple = target === 'add' || !q.answers[target]?.image;
        several.current!.click();
      }}
      onDraw={image => {
        setError(''); setFailed([]);
        if (target === 'question') set({image, missing: ''}, q.id);
        else putAnswer(image, target === 'add' ? undefined : target);
      }} />}
    {problem && <p className={untouched(q) ? 'error calm' : 'error'}>{problemText(problem, q)}{problem === 'missing' && <button type="button" className="link" onClick={() => set({missing: ''})}>{tr('Leave without a photo', 'Оставить без фото')}</button>}</p>}
    <div className="asked-edit"><GrowingField className="field" onLines={pasteQuestions} aria-label={tr('Question text', 'Текст вопроса')} placeholder={tr('Question', 'Вопрос')} invalid={problem === 'long'} maxLength={Math.max(TEXT.question, q.text.length)} value={q.text} onChange={(text) => set({text})} />
      {q.image ? <div className="test-photo-box"><div className="test-photo" data-photo="question" draggable><Pic src={q.image} alt={tr('Image', 'Фото')} /><button className="change-image" type="button" disabled={!!busy} aria-label={tr('Change image', 'Заменить фото')} onClick={() => setTarget('question')} /></div>
        <PhotoTools small image={q.image} disabled={!!busy} onImage={(image) => { setError(''); set({image, missing: ''}, q.id); }} onReplace={() => setTarget('question')} onRemove={() => { const {image} = q; set({image: ''}); undoable(tr('Image removed', 'Фото удалено'), () => set({image}, q.id)); }} /></div>
        : <button type="button" className="test-photo none" data-photo="question" disabled={!!busy} onClick={() => setTarget('question')}><Icon data={PicturePlus} size={26} />{busy === 'question' ? tr('Uploading…', 'Загрузка…') : tr('Add image', 'Добавить фото')}</button>}</div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <input ref={several} type="file" accept="image/*" multiple hidden onChange={(e) => { void loadAnswers([...e.target.files ?? []]); e.target.value = ''; }} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="answers-head"><h2>{tr('Answers', 'Варианты')}</h2><div className="seg" role="radiogroup" aria-label={tr('Answers', 'Варианты')}>{kinds.map(([v, name]) => <button type="button" key={name} role="radio" aria-checked={q.photos === v} onClick={() => set({photos: v})}>{name}</button>)}</div></div>
    {failed.length > 0 && <p className="error" role="alert">{failed.map((t) => <span key={t}>{t}</span>)}</p>}
    {q.photos ? <div className="answer-photos">{q.answers.map((a, i) => <div key={i}>
      <div className={`photo-answer ${a.image ? '' : 'none'}`} data-photo={i} draggable={!!a.image}>{a.image ? <><Pic src={a.image} alt={a.description || `${tr('Image', 'Фото')} ${i + 1}`} /><button className="change-image" type="button" disabled={!!busy} aria-label={tr('Change image', 'Заменить фото')} onClick={() => setTarget(i)} /><IconButton className="near" label={tr('Close-up', 'Крупный план')} icon={Magnifier} onClick={() => setNear(i)} /></> : <button type="button" className="fill" disabled={!!busy} aria-label={tr('Add image', 'Добавить фото')} onClick={() => setTarget(i)}><Icon data={PicturePlus} size={26} /></button>}{tick(a, i)}{drop(i)}</div>{about(a, i)}</div>)}
      {q.answers.length < MAX_ANSWERS && <button type="button" className="photo-answer none add-photos" data-photo="add" disabled={!!busy} onClick={() => setTarget('add')}><Icon data={PicturePlus} size={26} />{busy === 'answers' ? tr('Uploading…', 'Загрузка…') : tr('Add image', 'Добавить фото')}</button>}</div>
    : <>{q.answers.map((a, i) => <div className="answer-edit" key={i}>{tick(a, i)}
      <div className="grow"><GrowingField className="field" oneLine autoFocus={added && i === q.answers.length - 1 && !a.text} onEnter={(el) => onward(el, i)} onLines={(text, whole) => pasteAnswers(i, text, whole)} placeholder={tr(`Answer ${i + 1}`, `Вариант ${i + 1}`)} aria-label={tr('Answer', 'Вариант')} invalid={doubled(i) || a.text.trim().length > TEXT.answer} maxLength={Math.max(TEXT.answer, a.text.length)} value={a.text} onChange={(text) => edit(i, {text})} />{about(a, i)}</div>
      {drop(i)}</div>)}
    {q.answers.length < MAX_ANSWERS && <button type="button" className="link add-answer" onClick={() => set({answers: [...q.answers, testAnswer()]})}><Icon data={Plus} size={18} />{tr('Add answer', 'Добавить вариант')}</button>}</>}
    <label className="explain">{tr('Explanation', 'Пояснение')}<GrowingField className="field" maxLength={Math.max(TEXT.explanation, q.explanation.length)} value={q.explanation} onChange={(explanation) => set({explanation})} /></label>
    <div className="question-time"><b>{tr('Time for this question', 'Время на этот вопрос')}</b><SortBy label={tr('Time for this question', 'Время на этот вопрос')} value={String(q.time ?? 0)} onChange={(v) => set({time: Number(v) || undefined})}
      options={[['0', tr('As in the game', 'Как в игре')], ...[...new Set([5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, ...(q.time ? [q.time] : [])])].sort((a, b) => a - b).map((n): [string, string] => [String(n), tr(`${n} s`, `${n} с`)])]} /></div>
  </div>;
}
