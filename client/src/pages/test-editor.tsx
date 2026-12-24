import {ImageSource} from '../ImageSource.tsx';
import {useCallback, useEffect, useRef, useState} from 'react';
import type {KeyboardEvent, PointerEvent as ReactPointerEvent} from 'react';
import {Navigate, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {ANSWER_DESCRIPTIONS, TEXT} from '../../../shared/proposals.ts';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, TEST_NAME, isReady, problemOf, testAnswer, testQuestion} from '../../../shared/test.ts';
import type {TestAnswer, TestQuestion} from '../../../shared/test.ts';
import {Bin, Check, ChevronLeft, ChevronRight, Copy, FileArrowDown, Grip, PicturePlus, Plus, Xmark} from '../icons.ts';
import {api, newId, uploadPhoto} from '../api.ts';
import type {TestFull} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {Ask, Failed, IconButton, Main, Page, Pic, Second, Toggle, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';
import {QuizImport} from './quiz-import.tsx';
import {TestGame} from './test-play.tsx';
import {ConflictWindow, EditingNow, useBase} from './group-parts.tsx';
import {useSync} from '../sync.ts';
import type {Mark} from '../sync.ts';
import {problemText} from './test-problems.ts';
import './tests.css';

const SAVE_AFTER = 600, UNDO_FOR = 8000;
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
  if (!user) return <Navigate to="/quizzes" replace />;
  return <Page back="/quizzes" title={tr('New quiz', 'Новый квиз')}>{error && <Failed title={errorText(error)} again={make} />}</Page>;
}

export function TestEditor() {
  const {id} = useParams();
  const {user} = useSession();
  useHush(true);
  const base = useBase();
  const l = useLoad(() => api<TestFull>(`/api/tests/${id}`), id!);
  if (!user) return <Navigate to={`/q/${id}`} replace />;
  if (!l.data) return <Page back="/quizzes" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (!l.data.edit) return <Navigate to={`${base}/q/${id}`} replace />;
  return <Editor key={id} test={l.data} />;
}

type Change = Partial<TestQuestion> | ((q: TestQuestion) => Partial<TestQuestion>);
type Content = Pick<TestFull, 'name'> & {questions: TestQuestion[]};
type Status = 'saved' | 'wait' | 'failed';
/** Sends the latest state after a short pause, one request at a time. */
function useAutosave(id: string, data: Content, on: boolean) {
  const [status, setStatus] = useState<Status>('saved');
  const now = useRef(data), sent = useRef(data);
  now.current = data;
  // A quiz of a group is saved question by question, see useSync.
  if (!on) sent.current = data;
  const running = useRef<Promise<boolean> | null>(null);
  const flush = useCallback((): Promise<boolean> => running.current ??= (async () => {
    while (sent.current !== now.current) {
      const next = now.current;
      try { await api(`/api/tests/${id}`, 'PUT', next); sent.current = next; } catch { setStatus('failed'); return false; }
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
  return {status, flush};
}

function Editor({test}: {test: TestFull}) {
  const wide = useWide();
  const go = useNavigate();
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<Content>(() => ({name: test.name, questions: test.questions.length || !test.owned ? test.questions as TestQuestion[] : [question()]}));
  const [shown, setShown] = useState(test.public);
  const [gone, setGone] = useState<{q: TestQuestion; at: number} | null>(null);
  const [preview, setPreview] = useState(false);
  const [ask, setAsk] = useState(false);
  const [importing, setImporting] = useState(false);
  const base = useBase(), page = `${base}/q/${test.id}`;
  const own = useAutosave(test.id, data, !test.owned);
  const text = (q: TestQuestion) => ({id: q.id, text: q.text, image: q.image, photos: q.photos, missing: q.missing, explanation: q.explanation, answers: q.answers.map(({text, image, ok, description}) => ({text, image, ok, description}))});
  const trimmed = (q: TestQuestion) => JSON.stringify({...text(q), text: q.text.trim(), explanation: q.explanation.trim(), answers: q.answers.map((a) => [a.text.trim(), a.image, a.ok, a.description.trim()])});
  const shared = useSync<TestQuestion, {name: string}>({kind: 'quiz', id: test.id, on: test.owned, at: test.at, items: data.questions, extra: {name: data.name}, ordered: true,
    setItems: (f) => setData((d) => ({...d, questions: f(d.questions)})), setExtra: (e) => setData((d) => ({...d, ...e})),
    load: async () => { const t = await api<TestFull>(`/api/tests/${test.id}`); return {items: t.questions as TestQuestion[], extra: {name: t.name}, at: t.at}; },
    version: (q) => q.v, key: trimmed, ready: (q, known) => known || !untouched(q), wire: (q, v) => ({q: text(q), v}), take: (_, theirs) => testQuestion(theirs as TestQuestion)});
  const {status, flush} = test.owned ? shared : own;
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
  const add = () => change([...questions, question()], questions.length);
  // The empty question of a new quiz gives way to those from the table.
  const kept = questions.length === 1 && untouched(questions[0]) ? [] : questions;
  const addAll = (more: TestQuestion[]) => { setImporting(false); change([...kept, ...more], wide ? kept.length : -1); };
  const copy = () => change(questions.toSpliced(at + 1, 0, {...questions[at], id: newId()}), at + 1);
  const drop = () => {
    const list = questions.toSpliced(at, 1);
    setGone({q: questions[at], at});
    setData({...data, questions: list});
    if (wide) open(Math.min(at, list.length - 1), list); else toList();
  };
  const undo = () => { if (!gone) return; change(questions.toSpliced(gone.at, 0, gone.q), wide || at >= 0 ? gone.at : -1); setGone(null); };
  useEffect(() => { if (!gone) return; const t = setTimeout(() => setGone(null), UNDO_FOR); return () => clearTimeout(t); }, [gone]);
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
    if (!test.owned && !name.trim() && questions.every(untouched)) { await flush(); await api(`/api/tests/${test.id}`, 'DELETE', {}).catch(() => {}); return go('/quizzes', {replace: true}); }
    if (await flush()) go(page, {replace: true}); else setAsk(true);
  };
  const show = async (on: boolean) => {
    setShown(on);
    try { if (!await flush()) throw new Error(); await api(`/api/tests/${test.id}/public`, 'PUT', {public: on}); } catch { setShown(!on); }
  };
  if (preview) return <TestGame id={test.id} preview seconds={0} exit={() => setPreview(false)} />;
  const saved = <span className={`save-state ${status === 'failed' ? 'error' : ''}`} role="status">{status === 'saved' ? tr('Saved', 'Сохранено') : status === 'wait' ? tr('Saving…', 'Сохраняем…') : tr('Not saved', 'Не сохранено')}</span>;
  const noName = !name.trim() && questions.some((q) => !untouched(q));
  const title = <input className={wide ? 'test-name' : 'field strong'} aria-label={tr('Quiz name', 'Название квиза')} placeholder={tr('Quiz name', 'Название квиза')} aria-invalid={noName} autoFocus={!test.name && wide}
    maxLength={TEST_NAME} value={name} onChange={(e) => setData({...data, name: e.target.value})} />;
  const toggle = (!test.owned || test.groups[0]?.role === 'owner') && <label className="show-in">{tr('Show in Explore', 'Показать в каталоге')}<Toggle label={tr('Show in Explore', 'Показать в каталоге')} checked={shown && ready} disabled={!ready} onChange={(v) => void show(v)} /></label>;
  const playable = questions.some((q) => !problemOf(q));
  const previewBtn = <Button className="preview-btn" view="outlined" size="xl" disabled={!playable} onClick={async () => { if (await flush()) setPreview(true); }}>{tr('Preview', 'Просмотр')}</Button>;
  const back = (f: () => void) => <IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={f} />;
  const list = <Questions list={questions} at={wide ? at : -1} open={open} move={move} skipped={test.owned} editing={shared.editing} />;
  const tools = <span className="acts"><IconButton label={tr('Copy question', 'Копировать вопрос')} icon={Copy} size={20} onClick={() => { if (!full) copy(); }} /><IconButton label={tr('Delete question', 'Удалить вопрос')} icon={Bin} size={20} onClick={drop} /></span>;
  const form = at >= 0 && questions[at] && <><EditingNow marks={shared.editing} item={questions[at].id} /><Form key={questions[at].id} q={questions[at]} set={set} /></>;
  const numbered = tr(`Question ${at + 1}`, `Вопрос ${at + 1}`);
  const extra = <>
    {gone && <div className="undo" role="status">{tr('Question deleted', 'Вопрос удалён')}<button type="button" onClick={undo}>{tr('Undo', 'Вернуть')}</button></div>}
    {importing && <QuizImport room={MAX_TEST_QUESTIONS - kept.length} onClose={() => setImporting(false)} onAdd={addAll} />}
    <Ask open={ask} title={tr('Leave without saving?', 'Выйти без сохранения?')} note={tr('The last changes are not saved', 'Последние изменения не сохранены')} yes={tr('Leave', 'Выйти')} no={tr('Stay', 'Остаться')} onNo={() => setAsk(false)} onYes={() => go(page, {replace: true})} />
    {shared.conflicts[0] && <ConflictWindow key={shared.conflicts[0].id} question c={shared.conflicts[0]} show={showQuestion} onChoose={(mine) => shared.resolve(shared.conflicts[0], mine)} />}
  </>;
  if (wide) return <div className="page test-editor">
    <header>{back(() => void leave())}{title}{saved}{toggle}{previewBtn}</header>
    <div className="split"><nav className="side-list" aria-label={tr('Questions', 'Вопросы')}>
      <div className="side-title"><h2>{tr('Questions', 'Вопросы')}</h2><span><button type="button" className="link" disabled={full} onClick={() => setImporting(true)}><Icon data={FileArrowDown} size={18} />{tr('Import', 'Импорт')}</button>
        <button type="button" className="link" disabled={full} onClick={add}><Icon data={Plus} size={18} />{tr('Add', 'Добавить')}</button></span></div>{list}</nav>
      <main>{form && <><div className="row"><h1>{numbered}</h1>{tools}</div>{form}</>}</main></div>{extra}</div>;
  if (at >= 0) return <div className="page test-editor"><div className="col">
    <header className="head">{back(toList)}<h1>{numbered}</h1>{tools}</header><main>{form}</main>
    <footer className="turns"><IconButton label={tr('Previous question', 'Предыдущий вопрос')} icon={ChevronLeft} onClick={() => { if (at) open(at - 1); }} /><b>{at + 1}/{questions.length}</b><IconButton label={tr('Next question', 'Следующий вопрос')} icon={ChevronRight} onClick={() => { if (at + 1 < questions.length) open(at + 1); }} /></footer></div>{extra}</div>;
  return <div className="page test-editor"><div className="col">
    <header className="head">{back(() => void leave())}<h1 />{saved}{previewBtn}</header>
    <main>{title}{toggle}{list}</main><div className="foot import-add"><Second disabled={full} onClick={() => setImporting(true)}><Icon data={FileArrowDown} size={18} />{tr('Import', 'Импорт')}</Second><Main disabled={full} onClick={add}>{tr('Add question', 'Добавить вопрос')}</Main></div></div>{extra}</div>;
}

/** The order is changed by dragging the handle, or with the arrow keys on it. */
const showQuestion = (q: TestQuestion) => <>{q.image && <span className="mini"><Pic src={q.image} /></span>}<span className="grow"><b>{q.text || tr('New question', 'Новый вопрос')}</b>{q.answers.map((a, i) => <small key={i} className={a.ok ? 'ok' : ''}>{a.ok && <Icon data={Check} size={14} />}{q.photos ? a.image ? <img src={a.image} alt={a.description} /> : '—' : a.text || '—'}</small>)}{q.explanation && <small>{q.explanation}</small>}</span></>;
function Questions({list, at, open, move, skipped, editing}: {skipped: boolean; editing: Mark[]; list: TestQuestion[]; at: number; open: (i: number) => void; move: (from: number, to: number) => void}) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{from: number; to: number; dy: number; h: number} | null>(null);
  const last = useRef(drag);
  last.current = drag;
  const grab = (e: ReactPointerEvent, from: number) => {
    if (e.button) return;
    e.preventDefault();
    const rows = [...box.current!.children] as HTMLElement[], tops = rows.map((r) => r.offsetTop + r.offsetHeight / 2);
    const scroller = rows[from].closest<HTMLElement>('.test-list')!, page = scroller.scrollHeight > scroller.clientHeight + 1 ? scroller : document.scrollingElement as HTMLElement;
    const y = e.clientY, scroll = page.scrollTop, h = rows[from].offsetHeight;
    let clientY = y;
    const place = () => {
      const dy = clientY - y + page.scrollTop - scroll, middle = tops[from] + dy;
      let to = from;
      while (to + 1 < rows.length && middle > tops[to + 1]) to++;
      while (to > 0 && middle < tops[to - 1]) to--;
      setDrag({from, to, dy, h});
    };
    const onMove = (m: PointerEvent) => { clientY = m.clientY; place(); };
    // Near an edge the list scrolls by itself.
    const roll = setInterval(() => {
      const r = page === scroller ? scroller.getBoundingClientRect() : {top: 0, bottom: innerHeight};
      const by = clientY < r.top + 50 ? -10 : clientY > r.bottom - 50 ? 10 : 0;
      if (by) { page.scrollTop += by; place(); }
    }, 30);
    const end = (u: PointerEvent) => {
      clearInterval(roll);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      const d = last.current;
      setDrag(null);
      if (u.type === 'pointerup' && d) move(d.from, d.to);
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    setDrag({from, to: from, dy: 0, h});
  };
  const key = (e: KeyboardEvent, i: number) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (by) { e.preventDefault(); move(i, i + by); }
  };
  const shift = (i: number) => (!drag ? undefined : i === drag.from ? drag.dy : drag.from < i && i <= drag.to ? -drag.h : drag.to <= i && i < drag.from ? drag.h : 0);
  return <div className={`test-list ${drag ? 'dragging' : ''}`} ref={box}>{list.map((q, i) => {
    const problem = problemOf(q), y = shift(i);
    return <div key={q.id} className={`test-row ${i === at ? 'on' : ''} ${drag?.from === i ? 'held' : ''}`} style={y === undefined ? undefined : {transform: `translateY(${y}px)`}}>
      <button type="button" className="grip" aria-label={tr(`Move question ${i + 1}`, `Переместить вопрос ${i + 1}`)} onPointerDown={(e) => grab(e, i)} onKeyDown={(e) => key(e, i)}><Icon data={Grip} size={16} /></button>
      <button type="button" className="to-question" aria-current={i === at ? 'true' : undefined} onClick={() => open(i)}><span className="n">{i + 1}</span>
        <span className="grow"><b>{q.text.trim() || (q.image || q.missing ? tr('Image question', 'Вопрос с изображением') : tr('New question', 'Новый вопрос'))}</b>{problem && <small className="error">{problemText(problem, q)}{skipped && `. ${tr('Skipped in games', 'В играх пропускается')}`}</small>}<EditingNow marks={editing} item={q.id} /></span><Icon className="phone-only" data={ChevronRight} size={18} /></button>
    </div>;
  })}</div>;
}

function Form({q, set}: {q: TestQuestion; set: (o: Change, id?: string) => void}) {
  const {errorText} = useI18n();
  const file = useRef<HTMLInputElement>(null), several = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<'question' | 'add' | number>();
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
    try { const image = await uploadPhoto(f); set({image, missing: ''}, q.id); } catch (e) { setError(errorText(e as Error)); }
    setBusy('');
  };
  const putAnswer = (image: string, index?: number) => {
    set((now) => {
      const i = index ?? now.answers.findIndex(a => !a.image);
      if (i >= 0 && now.answers[i]) return {answers: now.answers.with(i, {...now.answers[i], image})};
      return now.answers.length < MAX_ANSWERS ? {answers: [...now.answers, testAnswer({image})]} : {};
    }, q.id);
  };
  /** Photos fill the empty places first, then new ones. */
  const loadAnswers = async (files: File[]) => {
    const index = selected.current;
    const room = index !== undefined && q.answers[index]?.image ? 1 : MAX_ANSWERS - q.answers.filter((a) => a.image).length, out: string[] = [];
    setBusy('answers'); setFailed([]);
    for (const [position, f] of files.slice(0, room).entries()) {
      try {
        const image = await uploadPhoto(f);
        putAnswer(image, position === 0 ? index : undefined);
      } catch (e) { out.push(`${f.name} — ${errorText(e as Error)}`); }
    }
    if (files.length > room) out.push(tr(`Up to ${MAX_ANSWERS} answers, ${files.length - room} not added`, `Вариантов может быть до ${MAX_ANSWERS}, не добавлено ${files.length - room}`));
    setFailed(out); setBusy('');
  };
  const doubled = (i: number) => problem === 'same' && !q.photos && q.answers.some((a, n) => n !== i && a.text.trim() === q.answers[i].text.trim());
  const tick = (a: TestAnswer, i: number) => <button type="button" className="tick-box" aria-label={tr('Correct answer', 'Верный вариант')} aria-pressed={a.ok} onClick={() => edit(i, {ok: !a.ok})}><span>{a.ok && <Icon data={Check} size={16} />}</span></button>;
  const about = (a: TestAnswer, i: number) => ANSWER_DESCRIPTIONS && <input className="field about" aria-label={tr('Description', 'Описание')} placeholder={tr('Description', 'Описание')} maxLength={Math.max(TEXT.description, a.description.length)} value={a.description} onChange={(e) => edit(i, {description: e.target.value})} />;
  const drop = (i: number) => <IconButton label={tr('Delete answer', 'Удалить вариант')} icon={Xmark} size={18} onClick={() => { if (busy !== 'answers') set({answers: q.answers.toSpliced(i, 1)}); }} />;
  const kinds: [boolean, string][] = [[false, tr('Text', 'Текст')], [true, tr('Images', 'Изображения')]];
  return <div className="test-form" data-item={q.id}>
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
    {problem && <p className="error">{problemText(problem, q)}{problem === 'missing' && <button type="button" className="link" onClick={() => set({missing: ''})}>{tr('Leave without a photo', 'Оставить без фото')}</button>}</p>}
    <div className="asked-edit"><textarea className="field" aria-label={tr('Question text', 'Текст вопроса')} placeholder={tr('Question', 'Вопрос')} aria-invalid={problem === 'long'} maxLength={Math.max(TEXT.question, q.text.length)} value={q.text} onChange={(e) => set({text: e.target.value})} />
      {q.image ? <div className="test-photo"><Pic src={q.image} alt={tr('Image', 'Изображение')} /><button className="change-image" type="button" disabled={!!busy} aria-label={tr('Change image', 'Заменить изображение')} onClick={() => setTarget('question')} /><IconButton label={tr('Remove image', 'Убрать изображение')} icon={Xmark} onClick={() => set({image: ''})} /></div>
        : <button type="button" className="test-photo none" disabled={!!busy} onClick={() => setTarget('question')}><Icon data={PicturePlus} size={26} />{busy === 'question' ? tr('Uploading…', 'Загрузка…') : tr('Add image', 'Добавить изображение')}</button>}</div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <input ref={several} type="file" accept="image/*" multiple hidden onChange={(e) => { void loadAnswers([...e.target.files ?? []]); e.target.value = ''; }} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="answers-head"><h2>{tr('Answers', 'Варианты')}</h2><div className="seg" role="radiogroup" aria-label={tr('Answers', 'Варианты')}>{kinds.map(([v, name]) => <button type="button" key={name} role="radio" aria-checked={q.photos === v} onClick={() => set({photos: v})}>{name}</button>)}</div></div>
    {failed.length > 0 && <p className="error" role="alert">{failed.map((t) => <span key={t}>{t}</span>)}</p>}
    {q.photos ? <div className="answer-photos">{q.answers.map((a, i) => <div key={i}>
      <div className={`photo-answer ${a.image ? '' : 'none'}`}>{a.image ? <><Pic src={a.image} alt={a.description || `${tr('Image', 'Изображение')} ${i + 1}`} /><button className="change-image" type="button" disabled={!!busy} aria-label={tr('Change image', 'Заменить изображение')} onClick={() => setTarget(i)} /></> : <button type="button" className="fill" disabled={!!busy} aria-label={tr('Add image', 'Добавить изображение')} onClick={() => setTarget(i)}><Icon data={PicturePlus} size={26} /></button>}{tick(a, i)}{drop(i)}</div>{about(a, i)}</div>)}
      {q.answers.length < MAX_ANSWERS && <button type="button" className="photo-answer none add-photos" disabled={!!busy} onClick={() => setTarget('add')}><Icon data={PicturePlus} size={26} />{busy === 'answers' ? tr('Uploading…', 'Загрузка…') : tr('Add image', 'Добавить изображение')}</button>}</div>
    : <>{q.answers.map((a, i) => <div className="answer-edit" key={i}>{tick(a, i)}
      <div className="grow"><input className="field" aria-label={tr('Answer', 'Вариант')} aria-invalid={doubled(i) || a.text.trim().length > TEXT.answer} maxLength={Math.max(TEXT.answer, a.text.length)} value={a.text} onChange={(e) => edit(i, {text: e.target.value})} />{about(a, i)}</div>
      {drop(i)}</div>)}
    {q.answers.length < MAX_ANSWERS && <button type="button" className="link add-answer" onClick={() => set({answers: [...q.answers, testAnswer()]})}><Icon data={Plus} size={18} />{tr('Add answer', 'Добавить вариант')}</button>}</>}
    <label className="explain">{tr('Explanation', 'Пояснение')}<textarea className="field" maxLength={Math.max(TEXT.explanation, q.explanation.length)} value={q.explanation} onChange={(e) => set({explanation: e.target.value})} /></label>
  </div>;
}
