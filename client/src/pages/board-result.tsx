import {QuizExplanation} from './quiz-explanation.tsx';
import type {ReactNode} from 'react';
import {useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {includes} from '../../../shared/test.ts';
import {Check, CircleInfo} from '../icons.ts';
import {tr} from '../i18n.tsx';
import type {Live} from '../live.ts';
import {Avatar, LessonNote, Main, Pic, Points, Segments} from '../ui.tsx';
import './board-result.css';

export const optionsClass = (list: {text?: string; image?: string}[]) => `res-opts n${list.length} ${list.some((o) => o.image) ? 'photos' : ''} ${list.some((o) => (o.text?.length ?? 0) > 30) ? 'long-text' : ''}`;
/** Mounted anew for every question. */
export function BoardResult({s, next, header}: {header: (extra: ReactNode) => ReactNode; s: Live; next: () => void}) {
  const {prompt, options, kind} = s.q!;
  const about = s.about!, counts = s.counts!, correct = s.correct!;
  // A quiz starts with the explanation of the question, a deck with its right card.
  const first = kind === 'test' ? -1 : about[correct as number] ? correct as number : -1;
  const [at, setAt] = useState(first);
  const pics = options.some((o) => o.image);
  const info = about[at];
  const length = info ? info.description.length + (info.lesson?.note.length ?? 0) + (info.lesson?.url ? 120 : 0) : s.explanation?.length ?? 0;
  const people = Math.max(1, s.count);
  const [view, setView] = useState<'scores' | 'review'>('scores');
  const advance = <Main onClick={next}>{s.i + 1 === s.n ? tr('Show results', 'Показать итоги') : tr('Next', 'Далее')}</Main>;
  const head = header(s.standings && <Segments label={tr('Round results', 'Итоги вопроса')} value={view} onChange={setView}
    options={[['scores', tr('Leaderboard', 'Рейтинг')], ['review', tr('Answer review', 'Разбор ответов')]]} />);
  if (view === 'scores' && s.standings) return <>{head}<main className="board-res">
    <h1>{tr('Leaderboard', 'Рейтинг')}</h1>
    <ol className="top5 round-scores">{s.standings.map((p) => <li key={p.id}>
      <span>{p.place}</span><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={48} /><b>{p.name}</b>
      {p.gained > 0 && <span className="round-gain">+{p.gained}</span>}<Points n={p.score} size={24} />
    </li>)}</ol>
    <div className="res-foot"><span className="grow">{tr('Correct answers', 'Верных ответов')}: {s.right} / {s.count}</span>{advance}</div>
  </main></>;
  return <>{head}<main className={`board-res ${pics ? 'pics' : ''} ${kind === 'test' ? 'of-test' : ''}`}>
    <h1 className={(prompt.text?.length ?? 0) > 70 ? 'long' : ''}>{pics && kind !== 'test' ? tr(`Find: ${prompt.text}`, `Найдите: ${prompt.text}`) : prompt.text ?? (kind === 'test' ? '' : tr('What is this?', 'Что это?'))}</h1>
    <div className="res-main">
      {(!pics || kind === 'test') && prompt.image && <div className="res-pic"><Pic src={prompt.image} /></div>}
      <div className={optionsClass(options)}>{options.map((o, i) => {
        const ok = includes(correct, i), name = o.text ?? (about[i]?.name || undefined) ?? `${tr('Picture', 'Фото')} ${i + 1}`;
        const n = <b className="n" aria-label={tr(`${counts[i]} of ${s.count} chose it`, `Выбрали ${counts[i]} из ${s.count}`)}>{counts[i]}</b>, tick = ok && <Icon className="yes" data={Check} size={32} />;
        const body = <><span className="share" style={{width: `${Math.round(counts[i] / people * 100)}%`}} />
          {about[i] && <Icon className="more" data={CircleInfo} size={24} />}
          {o.image ? <><Pic src={o.image} /><span className="under">{tick}{n}</span></> : <><span className="grow">{o.text}</span>{tick}{n}</>}</>;
        const cls = `res-opt ${ok ? 'ok' : ''} ${i === at ? 'on' : ''}`;
        // An option nobody has described is not a button.
        return about[i] ? <button type="button" key={i} className={cls} aria-label={`${name}, ${counts[i]}`} aria-pressed={i === at} onClick={() => setAt(i === at ? first : i)}>{body}</button>
          : <div key={i} className={cls}>{body}</div>;
      })}</div>
    </div>
    <div className="res-foot"><div className={`res-about ${length > 270 ? 'small' : length > 120 ? 'mid' : ''}`} aria-live="polite" key={at}>
      {info ? <>{info.name && <b>{info.name}</b>}{info.description && <p>{info.description}</p>}{info.lesson && <LessonNote lesson={info.lesson} />}</> : s.explanation && <p><QuizExplanation text={s.explanation} /></p>}</div>
      {advance}</div>
  </main></>;
}
