// Which questions of a quiz to take: for a game alone or with a class, and for a deck made from the quiz.
import {useState} from 'react';
import {finished} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {api} from '../api.ts';
import type {TestBrief, TestFull} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Failed, Main, Panel, Second, Waiting, fmt, useLoad} from '../ui.tsx';
import {Ticks} from './ticks.tsx';

/** Chosen questions of one quiz. */
export interface Chosen {test: string; ids: string[]}
export function QuestionPicker({test, value, onChange}: {test: TestBrief; value?: Chosen; onChange: (v?: Chosen) => void}) {
  const [open, setOpen] = useState(false), total = test.available ?? test.total, mine = value?.test === test.id ? value : undefined;
  if (total < 2) return null;
  return <><Second onClick={() => setOpen(true)}>{mine ? tr(`Questions · ${fmt(mine.ids.length)} of ${fmt(total)}`, `Вопросы · ${fmt(mine.ids.length)} из ${fmt(total)}`) : tr('Choose questions', 'Выбрать вопросы')}</Second>
    {open && <ChooseQuestions id={test.id} value={mine?.ids} onClose={() => setOpen(false)} onDone={(ids, all) => { onChange(all ? undefined : {test: test.id, ids}); setOpen(false); }} />}</>;
}
/** `button`: what is done with them, instead of coming back to the settings. */
export function ChooseQuestions({id, value, title = tr('Choose questions', 'Выбрать вопросы'), button, busy, onClose, onDone}: {id: string; value?: string[]; title?: string; button?: (n: number) => string; busy?: boolean; onClose: () => void; onDone: (ids: string[], all: boolean) => void}) {
  const l = useLoad(() => api<TestFull>(`/api/tests/${id}`), id);
  const [draft, setDraft] = useState<Set<string> | null>(value ? new Set(value) : null);
  // The author sees unfinished questions too, a game does not have them.
  const list = l.data ? (l.data.questions.every((q) => q.answers) ? finished(l.data.questions as TestQuestion[]) : l.data.questions) : [], on = draft ?? new Set(list.map((q) => q.id));
  const ids = list.filter((q) => on.has(q.id)).map((q) => q.id), n = ids.length;
  return <Panel open tall title={title} onClose={() => { if (!busy) onClose(); }} foot={<Main disabled={!n || busy} onClick={() => onDone(ids, n === list.length)}>{button ? button(n) : tr(`Done · ${fmt(n)} of ${fmt(list.length)}`, `Готово · ${fmt(n)} из ${fmt(list.length)}`)}</Main>}>
    {l.error ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <Ticks groups={[{id, items: list}]} selected={on} onChange={setDraft} texts={(q) => [q.text, ...(q.answers ?? []).map((a) => a.text)]}
      face={(q) => ({image: q.image, name: `${list.indexOf(q) + 1}. ${q.text || tr('Image question', 'Вопрос с фото')}`})} />}
  </Panel>;
}
