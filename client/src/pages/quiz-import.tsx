import {useMemo, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, MIN_ANSWERS, problemOf, testQuestion} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {Check, CircleInfo, FileArrowDown, Picture} from '../icons.ts';
import {newId} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {parseQuiz, photoColumn} from '../import-quiz.ts';
import {IconButton, Main, Panel, useSession} from '../ui.tsx';
import {ImportInput, LocalPic, isLink, photoError, photoNames, takeFiles, takeLinks, useImportFiles} from './import-files.tsx';
import {problemText} from './test-problems.ts';

/** `room`: how many questions the quiz can still take. */
export function QuizImport({room, onClose, onAdd}: {room: number; onClose: () => void; onAdd: (q: TestQuestion[]) => void}) {
  const {lang, errorText} = useI18n();
  const {online} = useSession();
  const files = useImportFiles(photoColumn);
  const {text, local, setBad} = files;
  const [example, setExample] = useState(false);
  const [busy, setBusy] = useState<{done: number; of: number} | null>(null);
  const rows = useMemo(() => parseQuiz(text).map((r) => ({...r, q: testQuestion({id: newId(), text: r.text, explanation: r.explanation, answers: r.answers})})), [text]);
  const errorOf = (r: typeof rows[number]) => {
    if (r.tooMany) return tr(`More than ${MAX_ANSWERS} answers, not added`, `Больше ${MAX_ANSWERS} вариантов, вопрос не добавится`);
    if (r.photo && !isLink(r.photo) && !local(r.photo)) return photoError(r.photo, local);
    const p = problemOf({...r.q, image: r.photo});
    return p && problemText(p, r.q);
  };
  const errors = rows.map(errorOf), wrong = errors.filter(Boolean).length;
  const good = rows.filter((r) => !r.tooMany), many = good.length > room;
  const locked = files.reading || !!busy;
  const add = async () => {
    const names = photoNames(good.map((r) => r.photo)), links = names.filter(isLink);
    const own = new Map(names.flatMap((n) => { const f = isLink(n) ? null : local(n); return f ? [[n, f] as const] : []; }));
    const of = links.length + own.size;
    setBusy({done: 0, of}); setBad('');
    try {
      const got = new Map<string, unknown>([...await takeLinks(links, (n) => setBusy({done: n, of})), ...await takeFiles(own, (n) => setBusy({done: links.length + n, of}))]);
      onAdd(good.map((r) => { const image = got.get(r.photo); return typeof image === 'string' ? {...r.q, image} : {...r.q, missing: r.photo.slice(0, 2000)}; }));
    } catch (e) { setBad(errorText(e as Error)); setBusy(null); }
  };
  const {questions} = currentLabels();
  const label = busy ? (busy.of ? tr(`Loading pictures ${busy.done} / ${busy.of}`, `Загружаем картинки ${busy.done} / ${busy.of}`) : tr('Adding…', 'Добавляем…'))
    : good.length && !many ? `${tr('Add', 'Добавить')} ${questions(good.length)}` : tr('Add questions', 'Добавить вопросы');
  const has = rows.length > 0;
  return <Panel tall kind="two-part import quiz-import" open title={tr('Import', 'Импорт')} onClose={() => { if (!busy) onClose(); }}
    aside={<IconButton label={tr('Example', 'Пример')} icon={CircleInfo} className="info" onClick={() => setExample(!example)} />}
    foot={<Main disabled={!good.length || many || locked || !online} onClick={() => void add()}>{label}</Main>}>
    <ImportInput files={files} locked={locked} label={tr('Table with questions', 'Таблица с вопросами')}
      wrong={many ? tr(`A quiz has up to ${MAX_TEST_QUESTIONS} questions, ${room} more can be added`, `В квизе может быть до ${MAX_TEST_QUESTIONS} вопросов, можно добавить ещё ${room}`) : ''} />
    {has && !example ? <div className="quiz-rows"><p>{questions(rows.length)}{wrong > 0 && <span className="error">, {tr(`${wrong} to fix`, `исправить ${wrong}`)}</span>}</p>
      <ol>{rows.map((r, i) => { const photo = r.photo && !isLink(r.photo) && local(r.photo);
        return <li key={r.line}><span>{i + 1}</span><div className="grow"><b>{r.text || (r.photo ? tr('Photo question', 'Вопрос по фото') : tr('New question', 'Новый вопрос'))}</b>{errors[i] && <small className="error">{errors[i]}</small>}
          {r.answers.map((a, k) => <span key={k} className={a.ok ? 'yes' : ''}>{a.ok && <Icon data={Check} size={16} />}{a.text}</span>)}</div>
          {photo ? <span className="mini"><LocalPic file={photo} /></span> : isLink(r.photo) && <span className="mini"><Icon data={Picture} size={20} /></span>}</li>; })}</ol></div>
      : <Example lang={lang} />}
  </Panel>;
}

function Example({lang}: {lang: string}) {
  const head = [tr('Question', 'Вопрос'), tr('Photo', 'Фото'), tr('Explanation', 'Пояснение'), tr('Answer 1', 'Вариант 1'), tr('Answer 2', 'Вариант 2')];
  const rows = [[tr('What does a burette deliver?', 'Что отмеряет бюретка?'), '', tr('An exact volume.', 'Точный объём.'), tr('*Exact volume', '*Точный объём'), tr('Any volume', 'Любой объём')],
    [tr('Which is a primary standard?', 'Что служит первичным стандартом?'), 'flask.jpg', '', '*Na₂CO₃', 'NaOH']];
  return <div className="quiz-example"><h3>{tr('Example', 'Пример')}</h3>
    <div className="scroll"><table><thead><tr>{head.map((t) => <th key={t}>{t}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r[0]}>{r.map((t, i) => <td key={i}>{t}</td>)}</tr>)}</tbody></table></div>
    <p>{tr(`Put * before every correct answer. From ${MIN_ANSWERS} to ${MAX_ANSWERS} answers.`, `Поставьте * перед каждым верным вариантом. Вариантов от ${MIN_ANSWERS} до ${MAX_ANSWERS}.`)}</p>
    <a className="link" href={`/templates/quiz-${lang === 'ru' ? 'ru' : 'en'}.xlsx`} download><Icon data={FileArrowDown} size={18} />{tr('Download example', 'Скачать пример')}</a></div>;
}
