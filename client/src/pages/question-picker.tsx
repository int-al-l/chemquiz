import {Icon} from '@gravity-ui/uikit';
import {useMemo} from 'react';
import {MAX_TEST_QUESTIONS, testQuestion} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {api, newId} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {Check} from '../icons.ts';
import {Pic, soft, useLoad} from '../ui.tsx';
import {Shelf} from './shelf.tsx';

type Taken = TestQuestion & {quiz: string};
/** Questions of the person's other quizzes, to be copied into this one. */
export function QuestionPicker({now, room, onClose, onAdd}: {now: string; /** How many the quiz can still take. */ room: number; onClose: () => void; onAdd: (q: TestQuestion[]) => void}) {
  const {lang} = useI18n(), {questions} = currentLabels();
  const l = useLoad(() => api<{questions: Taken[]}>(`/api/questions?but=${now}`), 'questions' + lang), all = l.data?.questions;
  const quizzes = useMemo(() => [...new Set(all?.map((q) => q.quiz))].map((name) => ({name})), [all]);
  return <Shelf plain title={tr('From quizzes', 'Из квизов')} search={tr('Search questions', 'Поиск вопросов')} all={tr('All quizzes', 'Все квизы')} topicsName={tr('Quizzes', 'Квизы')} topics={quizzes} topicOf={(q) => q.quiz}
    words={(q) => [q.text, q.quiz, ...q.answers.flatMap((a) => [a.text, a.description])]} items={all} failed={!!l.error && !all} again={l.again} count={questions} most={room}
    none={tr('You have no other quizzes yet', 'Других квизов у вас пока нет')} onClose={onClose}
    button={(n) => (n > room ? tr(`Up to ${MAX_TEST_QUESTIONS} questions, ${room} more can be added`, `Вопросов может быть до ${MAX_TEST_QUESTIONS}, можно добавить ещё ${room}`) : n ? `${tr('Add', 'Добавить')} ${questions(n)}` : tr('Add questions', 'Добавить вопросы'))}
    onAdd={(list) => onAdd(list.map(({quiz: _, ...q}) => testQuestion({...q, id: newId(), v: undefined})))}
    row={(q, on, tap) => { const right = q.answers.filter((a) => a.ok);
      return <button type="button" key={q.id} aria-pressed={on} onClick={tap}><i className="tick">{on && <Icon data={Check} size={14} />}</i>{q.image && <span className="mini"><Pic lazy src={q.image} /></span>}
        <span className="grow"><b>{soft(q.text || tr('Image question', 'Вопрос с фото'))}</b><small>{q.photos ? right.map((a) => <span className="mini" key={a.image}><Pic lazy src={a.image} /></span>) : right.map((a) => a.text).join(', ')}</small></span></button>; }} />;
}
