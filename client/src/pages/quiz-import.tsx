import {useEffect, useMemo, useRef, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, MIN_ANSWERS, problemOf, testQuestion} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {Check, CircleInfo, Layers, Picture, Sheet} from '../icons.ts';
import {newId, store} from '../api.ts';
import {useGuide} from '../guide.tsx';
import type {Step} from '../guide.tsx';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {answerColumns, parseQuiz, photoColumn} from '../import-quiz.ts';
import {numbered, IconButton, Main, Panel, Pic, useSession, soft} from '../ui.tsx';
import {CellPic, ImportInput, LatexHint, LocalPic, TableExample, isLink, ownPhoto, photoError, photoNames, takeFiles, takeLinks, useImportFiles} from './import-files.tsx';
import {hasLatex} from '../latex.ts';
import {problemText} from './test-problems.ts';

const tips: Step[] = ['quiz-1', 'quiz-text', 'quiz-table', 'quiz-files', 'quiz-ai'];
/** The same question word for word. One with a photo is never the same: the photo may be another. */
const keyOf = (q: TestQuestion) => JSON.stringify([q.text.trim(), q.explanation.trim(), q.answers.map((a) => [a.text.trim(), a.ok])]);
/** `room`: how many questions the quiz can still take; `have`: the ones it has. */
export function QuizImport({room, have, start, onFrom, onClose, onAgain, onAdd}: {/** Opens the window with what has been left in it. */ onAgain: (start: string | File) => void; /** What has been pasted into a question. */ start?: string | File; /** Questions are taken from other quizzes or made from decks. */ onFrom: (x: 'quizzes' | 'decks') => void; room: number; have: TestQuestion[]; onClose: () => void; onAdd: (q: TestQuestion[]) => void}) {
  const {errorText} = useI18n();
  const {online} = useSession();
  const files = useImportFiles(photoColumn, 0, start, answerColumns);
  const {text, local, setBad} = files;
  const [busy, setBusy] = useState<{done: number; of: number} | null>(null);
  const parsed = useMemo(() => parseQuiz(text).map((r) => ({...r, id: newId(), open: !r.tooMany && !r.answers.some((a) => a.ok)})), [text]);
  // Where the text does not say which answer is right, it is marked here by a tap.
  const [taps, setTaps] = useState<Record<string, number[]>>({});
  const rows = parsed.map((r) => ({...r, q: testQuestion({id: r.id, text: r.text, explanation: r.explanation, ...(r.time && {time: r.time}), photos: !!r.photos, answers: taps[r.id] ? r.answers.map((a, k) => ({...a, ok: taps[r.id].includes(k)})) : r.answers})}));
  const tap = (id: string, k: number) => setTaps((t) => { const was = t[id] ?? []; return {...t, [id]: was.includes(k) ? was.filter((x) => x !== k) : [...was, k]}; });
  const errorOf = (r: typeof rows[number]) => {
    if (r.tooMany) return tr(`More than ${MAX_ANSWERS} answers, not added`, `Больше ${MAX_ANSWERS} вариантов, вопрос не добавится`);
    if (r.photo && !isLink(r.photo) && !local(r.photo)) return photoError(r.photo);
    const lost = r.photos && r.answers.find((a) => !isLink(a.image) && !local(a.image)); if (lost) return photoError(lost.image);
    const p = problemOf({...r.q, image: r.photo});
    return p && problemText(p, r.q);
  };
  const errors = rows.map(errorOf);
  // A table that has grown is imported again: only what is new in it is added.
  const seen = new Set(have.filter((q) => !q.image && !q.missing && !q.photos).map(keyOf));
  const twice = rows.map((r) => { if (r.photo || r.photos || r.tooMany) return false; const k = keyOf(r.q), was = seen.has(k); seen.add(k); return was; }), same = twice.filter(Boolean).length;
  const good = rows.filter((r, i) => !r.tooMany && !twice[i]), many = good.length > room;
  const wrong = errors.filter((e, i) => e && !twice[i]).length;
  const locked = files.reading || !!busy;
  const add = async () => {
    const names = photoNames(good.flatMap((r) => [r.photo, ...(r.photos ? r.answers.map((a) => a.image) : [])])), links = names.filter(isLink);
    const own = new Map(names.flatMap((n) => { const f = isLink(n) ? null : local(n); return f ? [[n, f] as const] : []; }));
    const of = links.length + own.size;
    setBusy({done: 0, of}); setBad('');
    try {
      const got = new Map<string, unknown>([...await takeLinks(links, (n) => setBusy({done: n, of})), ...await takeFiles(own, (n) => setBusy({done: links.length + n, of}))]);
      const taken = (name: string) => { const x = got.get(name); return typeof x === 'string' ? x : ''; };
      onAdd(good.map((r) => { const q = r.photos ? {...r.q, answers: r.q.answers.map((a) => ({...a, image: taken(a.image)}))} : r.q, image = taken(r.photo); return image ? {...q, image} : {...q, missing: r.photo.slice(0, 2000)}; }));
    } catch (e) { setBad(errorText(e as Error)); setBusy(null); }
  };
  const {questions} = currentLabels();
  const label = busy ? (busy.of ? tr(`Loading pictures ${busy.done} / ${busy.of}`, `Загружаем фото ${busy.done} / ${busy.of}`) : tr('Adding…', 'Добавляем…'))
    : good.length && !many ? `${tr('Add', 'Добавить')} ${questions(good.length)}` : tr('Add questions', 'Добавить вопросы');
  /** An answer in the preview: its words or its photo with the name. */
  const face = (a: TestQuestion['answers'][number]) => { const f = a.image && !isLink(a.image) && local(a.image), own = isLink(a.image) && ownPhoto(a.image);
    return a.image ? <span className="photo-face"><span className="mini">{f ? <LocalPic file={f} /> : own ? <Pic src={own} /> : <Icon data={Picture} size={18} />}</span>{a.description}</span> : a.text; };
  const has = rows.length > 0;
  // The guide opens by itself once in a browser, and leaves with the window or when rows appear.
  const g = useGuide(), guide = useRef(g);
  guide.current = g;
  const stop = () => { if (guide.current.step?.startsWith('quiz-')) guide.current.end(); };
  useEffect(() => { if (!start && !store.get('quiz-import-guide', false)) { store.set('quiz-import-guide', true); g.replayOf(tips); } return stop; }, []);
  useEffect(() => { if (has) stop(); }, [has]);
  return <Panel tall kind="two-part import quiz-import" open title={tr('Import', 'Импорт')} onClose={() => { if (busy) return; onClose(); files.leave(onAgain); }}
    aside={<IconButton label={tr('How it works', 'Как это работает')} icon={CircleInfo} className="info" onClick={() => g.replayOf(tips)} />}
    foot={<Main disabled={!good.length || many || locked || !online} onClick={() => void add()}>{label}</Main>}>
    <ImportInput files={files} locked={locked} label={tr('Questions', 'Вопросы')} hint={tr('Paste a table or the text of a test', 'Вставьте таблицу или текст теста')}
      more={<><button type="button" className="add line-btn" disabled={locked} onClick={() => onFrom('quizzes')}><Icon data={Sheet} size={20} />{tr('From quizzes', 'Из квизов')}</button><button type="button" className="add line-btn" disabled={locked} onClick={() => onFrom('decks')}><Icon data={Layers} size={20} />{tr('From decks', 'Из колод')}</button></>}
      wrong={many ? tr(`A quiz has up to ${MAX_TEST_QUESTIONS} questions, ${room} more can be added`, `В квизе может быть до ${MAX_TEST_QUESTIONS} вопросов, можно добавить ещё ${room}`) : ''} />
    {has ? <div className="quiz-rows" style={numbered(rows.length)}><p>{questions(rows.length)}{wrong > 0 && <span className="error">, {tr(`${wrong} to fix`, `исправить ${wrong}`)}</span>}{same > 0 && tr(`, ${same} repeated`, `, повторов ${same}`)}</p>
      {rows.some((r) => hasLatex([r.q.text, r.q.explanation, ...r.q.answers.map((a) => a.text)].join(' '))) && <LatexHint />}
      <ol>{rows.map((r, i) => { const photo = r.photo && !isLink(r.photo) && local(r.photo);
        return <li key={r.line} className={twice[i] ? 'twice' : undefined}><span>{i + 1}</span><div className="grow"><b>{soft(r.text || (r.photo ? tr('Photo question', 'Вопрос по фото') : tr('New question', 'Новый вопрос')))}</b>{twice[i] ? <small>{tr('Already in the quiz, not added', 'Уже есть в квизе, не добавится')}</small> : errors[i] ? <small className="error">{errors[i]}</small> : r.open && /* the rows below do not jump under the finger */ <small aria-hidden="true">{'\u00a0'}</small>}
          {r.q.answers.map((a, k) => (r.open && !twice[i] ? <button type="button" key={k} className="tap" aria-pressed={a.ok} onClick={() => tap(r.id, k)}><i>{a.ok && <Icon data={Check} size={14} />}</i>{face(a)}</button>
            : <span key={k} className={a.ok ? 'yes' : ''}>{a.ok && <Icon data={Check} size={16} />}{face(a)}</span>))}</div>
          {photo ? <span className="mini"><LocalPic file={photo} /></span> : isLink(r.photo) && <span className="mini">{ownPhoto(r.photo) ? <Pic src={ownPhoto(r.photo)} /> : <Icon data={Picture} size={20} />}</span>}</li>; })}</ol></div>
      : <QuizExample />}
  </Panel>;
}

function QuizExample() {
  return <TableExample file="quiz" head={[tr('Question', 'Вопрос'), tr('Photo', 'Фото'), tr('Explanation', 'Пояснение'), tr('Answer 1', 'Вариант 1'), tr('Answer 2', 'Вариант 2')]}
    rows={[[tr('What is the formula of water?', 'Какая формула у воды?'), '', tr('Two hydrogen atoms and one oxygen atom.', 'Два атома водорода и один атом кислорода.'), '*H₂O', 'CO₂'],
      [tr('What is in the photo?', 'Что на фото?'), <CellPic name="round-bottom-flask-1" />, '', tr('*Flask', '*Колба'), tr('Test tube', 'Пробирка')]]}
    note={tr(`Put * before every correct answer. From ${MIN_ANSWERS} to ${MAX_ANSWERS} answers. The row with column names is optional: without it, keep the columns in this order.`, `Поставьте * перед каждым верным вариантом. Вариантов от ${MIN_ANSWERS} до ${MAX_ANSWERS}. Строка с названиями столбцов необязательна: без неё оставьте столбцы в этом порядке.`)} />;
}
