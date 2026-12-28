// A quiz on paper: a sheet for a student without the answers, and the answers on a page of their own.
import {useState} from 'react';
import {createPortal} from 'react-dom';
import {shuffle} from '../../../shared/quiz.ts';
import {problemOf} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {tr} from '../i18n.tsx';
import {numbered, Main, Panel, Toggle} from '../ui.tsx';
import {usePaper} from './paper.ts';

const letters = () => tr('abcdef', 'абвгде');
/** Text options stand in two columns when all of them are short. */
const short = (q: TestQuestion) => !q.photos && q.answers.every((a) => a.text.length <= 32);

export function PrintTest({name, questions, onClose}: {name: string; questions: TestQuestion[]; onClose: () => void}) {
  const [mixed, setMixed] = useState(false), [key, setKey] = useState(true), [sheet, setSheet] = useState<TestQuestion[] | null>(null);
  const box = usePaper(sheet, () => setSheet(null));
  // What has an error is not asked here either.
  const good = questions.filter((q) => !problemOf(q));
  const several = (q: TestQuestion) => q.answers.filter((a) => a.ok).length > 1;
  const start = () => setSheet(mixed ? shuffle(good).map((q) => ({...q, answers: shuffle(q.answers)})) : good);
  const line = (label: string, checked: boolean, onChange: (v: boolean) => void) => <label className="order-line"><span>{label}</span><Toggle label={label} checked={checked} onChange={onChange} /></label>;
  return <><Panel open kind="group-window" title={tr('Print', 'Распечатать')} onClose={onClose} foot={<Main disabled={!good.length || !!sheet} onClick={start}>{tr('Print', 'Распечатать')}</Main>}>
    {line(tr('Shuffle questions and answers', 'Перемешать вопросы и варианты'), mixed, setMixed)}{line(tr('Page with answers', 'Лист с ответами'), key, setKey)}</Panel>
    {sheet && createPortal(<div className="print-test" ref={box}>
      <h1>{name}</h1><p className="who-line"><span>{tr('Name', 'Имя')}</span><i /><span>{tr('Date', 'Дата')}</span><i className="date" /></p>
      <ol style={numbered(sheet.length)}>{sheet.map((q, n) => <li key={q.id}><b>{n + 1}.</b><div>
        {q.text && <p>{q.text}{several(q) && <small> ({tr('several answers', 'несколько ответов')})</small>}</p>}{q.image && <img className="asked-pic" src={q.image} alt="" />}
        <div className={`options ${q.photos ? 'pics' : short(q) ? 'two' : ''}`}>{q.answers.map((a, i) => <span key={i}><b>{letters()[i]})</b> {q.photos ? <img src={a.image} alt="" /> : a.text}</span>)}</div></div></li>)}</ol>
      {key && <section><h1>{name}</h1><h2>{tr('Answers', 'Ответы')}</h2><ol className="key" style={numbered(sheet.length)}>{sheet.map((q, n) => <li key={q.id}><b>{n + 1}.</b> {q.answers.flatMap((a, i) => (a.ok ? [letters()[i]] : [])).join(', ')}</li>)}</ol></section>}
    </div>, document.body)}</>;
}
