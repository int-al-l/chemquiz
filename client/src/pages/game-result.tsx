// The end of a game played alone: the score on one side, every question with its answer on the other. After a quiz in Multiplayer the same rows show the mistakes.
import {Sparkles} from '@gravity-ui/icons';
import {Icon} from '@gravity-ui/uikit';
import {useState} from 'react';
import type {ReactNode} from 'react';
import {includes} from '../../../shared/test.ts';
import type {Choice} from '../../../shared/test.ts';
import {tr} from '../i18n.tsx';
import {Check, ChevronDown, Xmark} from '../icons.ts';
import {IconButton, Pic, Segments, langOf, soft, useAi} from '../ui.tsx';
import {ZoomPic} from '../zoom.tsx';
import {QuizExplanation} from './quiz-explanation.tsx';
import './game-result.css';

interface Said {text?: string; image?: string; /** What is on the photo. */ name?: string}
export interface AnswerRow {key: string | number; ok: boolean; image?: string; text: string; /** What was answered; empty: no answer. */ mine: Said[]; right: Said[]; about?: ReactNode}
/** A row about a question of a quiz. */
export function quizRow(key: number, q: {prompt: {text?: string; image?: string}; options: Said[]}, correct: Choice, choice: Choice | null, ok: boolean, explanation = ''): AnswerRow {
  const some = (c: Choice | null) => q.options.flatMap(({text, image}, i) => (includes(c, i) ? [{text, image, name: `${tr('Photo', 'Фото')} ${i + 1}`}] : []));
  return {key, ok, image: q.prompt.image, text: q.prompt.text ?? tr('Image question', 'Вопрос с фото'), mine: some(choice), right: some(correct), about: explanation && <p><QuizExplanation text={explanation} /></p>};
}

const Answers = ({title, list, kind}: {title: string; list: Said[]; kind: 'good' | 'bad'}) => <div className={`said ${kind}`}><small>{title}</small>
  {list.length ? list.map((x, i) => (x.image ? <span className="shot" key={i}><ZoomPic src={x.image} alt={x.name} /></span> : <span key={i} lang={langOf(x.text ?? '')}>{soft(x.text)}</span>)) : <span>{tr('No answer', 'Нет ответа')}</span>}</div>;
// Only use text already revealed to this player. The student can edit the prompt before sending.
function AskAbout({row}: {row: AnswerRow}) {
  const ai = useAi();
  if (!ai || row.image || !row.right.length || [...row.right, ...row.mine].some((x) => !x.text || x.image)) return null;
  const list = (answers: Said[]) => answers.map((a) => a.text).join(', ');
  const prompt = [tr('Explain the correct answer in simple terms.', 'Объясни правильный ответ простыми словами.'), row.text,
    tr('Correct answer', 'Верный ответ') + ' — ' + list(row.right),
    !row.ok && row.mine.length && tr('My answer', 'Мой ответ') + ' — ' + list(row.mine)].filter(Boolean).join('\n');
  return <button type="button" className="link ai-explain" onClick={() => ai.show('chat', prompt)}>
    <Icon data={Sparkles} size={18} />{tr('Ask AI to explain', 'Спросить у ИИ')}</button>;
}

/** Mistakes are open at once, right answers open with a tap. */
export function AnswerRows({rows}: {rows: AnswerRow[]}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return <div className="answer-rows">{rows.map((r) => { const on = open[r.key] ?? !r.ok; return <article key={r.key}>
    <button type="button" aria-expanded={on} onClick={() => setOpen({...open, [r.key]: !on})}><i className={r.ok ? 'good' : 'bad'} role="img" aria-label={r.ok ? tr('Correct', 'Верно') : tr('Incorrect', 'Неверно')}><Icon data={r.ok ? Check : Xmark} size={16} /></i>
      {r.image && <span className="mini"><Pic lazy src={r.image} /></span>}<b className="grow" lang={langOf(r.text)}>{soft(r.text)}</b><Icon className="turn" data={ChevronDown} size={20} /></button>
    {on && <div className="opened">{!r.ok && <Answers kind="bad" title={tr('Your answer', 'Ваш ответ')} list={r.mine} />}<Answers kind="good" title={r.right.length > 1 ? tr('Correct answers', 'Верные ответы') : tr('Correct answer', 'Верный ответ')} list={r.right} />{r.about && <div className="about">{r.about}</div>}<AskAbout row={r} /></div>}</article>; })}</div>;
}

const RING = 2 * Math.PI * 120;
export function GameResult({title, rows, onClose, foot, children}: {title: string; rows: AnswerRow[]; onClose: () => void; foot: ReactNode; children?: ReactNode}) {
  const missed = rows.filter((r) => !r.ok), n = rows.length, right = n - missed.length;
  // With a mistake or two the list alone would leave the page empty, so all the questions are shown, the mistakes first.
  const [tab, setTab] = useState<'miss' | 'all'>(missed.length > 2 ? 'miss' : 'all'), score = `${right} / ${n}`;
  const shown = tab === 'miss' ? missed : [...missed, ...rows.filter((r) => r.ok)];
  return <div className="page focus result-page"><div className="col">
    <header className="head"><IconButton label={tr('Close', 'Закрыть')} icon={Xmark} onClick={onClose} /></header>
    <main><section className="result-sum"><h1>{soft(title)}</h1><div className="ring"><svg viewBox="0 0 264 264" aria-hidden="true"><circle cx="132" cy="132" r="120" /><circle className="got" cx="132" cy="132" r="120" strokeDasharray={`${(RING * right) / Math.max(1, n)} ${RING + 1}`} /></svg><strong className={score.length > 7 ? 'long' : ''}>{score}</strong></div></section>
      <section className="result-list"><Segments label={tr('Questions', 'Вопросы')} value={tab} onChange={setTab} options={[['miss', `${tr('Mistakes', 'Ошибки')} ${missed.length}`], ['all', `${tr('All', 'Все')} ${n}`]]} />
        {shown.length ? <AnswerRows key={tab} rows={shown} /> : <p className="nothing">{tr('No mistakes', 'Ошибок нет')}</p>}</section></main>
    <div className="foot stack">{foot}</div>{children}</div></div>;
}
