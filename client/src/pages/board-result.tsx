import {QuizExplanation} from './quiz-explanation.tsx';
import type {CSSProperties, KeyboardEvent, ReactNode} from 'react';
import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {includes} from '../../../shared/test.ts';
import {Check, CircleInfo} from '../icons.ts';
import {useFit} from '../fit.ts';
import {tr} from '../i18n.tsx';
import type {Live} from '../live.ts';
import {Avatar, LessonNote, langOf, links, soft, Main, Panel, Pic, Points, Segments} from '../ui.tsx';
import './board-result.css';

export const optionsClass = (list: {text?: string; image?: string}[]) => `res-opts n${list.length} ${list.some((o) => o.image) ? 'photos' : ''} ${list.some((o) => (o.text?.length ?? 0) > 30) ? 'long-text' : ''}`;
/** Mounted anew for every question. */
export function BoardResult({s, next, header, everybody}: {header: (extra: ReactNode) => ReactNode; s: Live; next: () => void; everybody: ReactNode}) {
  const {prompt, options, kind} = s.q!;
  const counts = s.counts!, correct = s.correct!;
  const [view, setView] = useState<'scores' | 'review'>('scores');
  const [title, whole] = useWhole(view);
  // A question can be the description of the right card. While it is seen in full, it is not repeated below.
  const about = s.about!.map((x, i) => (x && kind !== 'test' && i === correct && whole && x.description === prompt.text ? x.lesson?.note ? {...x, description: ''} : null : x));
  // A quiz starts with the explanation of the question, a deck with its right card.
  const first = kind === 'test' ? -1 : about[correct as number] ? correct as number : -1;
  const [picked, setPicked] = useState<number>(), at = picked ?? first;
  const pics = options.some((o) => o.image);
  const info = about[at];
  const length = info ? info.name.length + info.description.length + (info.lesson?.note.length ?? 0) + (info.lesson?.url ? 120 : 0) : s.explanation?.length ?? 0;
  const people = Math.max(1, s.count), longest = Math.max(...options.map((o) => o.text?.length ?? 0));
  // Short answers are read from the last desk, as in the question itself.
  const large = !prompt.image && !pics && options.length <= 4 && longest > 0 && longest <= 90 && (longest <= 40 ? '33px' : '27px');
  const tiles = useFit(view);
  // The keyboard or a presenter's remote goes on too.
  const go = useRef(next);
  go.current = next;
  useEffect(() => {
    const f = (e: globalThis.KeyboardEvent) => {
      if (!['Enter', ' ', 'ArrowRight', 'PageDown'].includes(e.key) || e.repeat || document.querySelector('.g-modal_open') || (e.target as HTMLElement).closest('button, a, input')) return;
      e.preventDefault(); go.current();
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  }, []);
  const advance = <Main onClick={next}>{s.i + 1 === s.n ? tr('Show results', 'Показать итоги') : tr('Next', 'Далее')}</Main>;
  const head = header(s.standings && <Segments label={tr('Round results', 'Итоги вопроса')} value={view} onChange={setView}
    options={[['scores', tr('Leaderboard', 'Рейтинг')], ['review', tr('Answer review', 'Разбор ответов')]]} />);
  if (view === 'scores' && s.standings) return <>{head}<main className="board-res">
    <div className="scores-head"><h1>{tr('Leaderboard', 'Рейтинг')}</h1>{/* Somebody may come late. */}<span>{tr('Game PIN', 'Код игры')} <b>{s.pin!.slice(0, 3)} {s.pin!.slice(3)}</b></span>{everybody}</div>
    <ol className="top5 round-scores">{s.standings.map((p) => <li key={p.id}>
      <span>{p.place}</span><Avatar n={p.avatar} avatarNumber={p.avatarNumber} size={48} /><b>{p.name}</b>
      {p.gained > 0 && <span className="round-gain">+{p.gained}</span>}<Points n={p.score} size={24} />
    </li>)}</ol>
    <div className="res-foot"><span className="grow">{tr('Correct answers', 'Верных ответов')}: {s.right} / {s.count}</span>{advance}</div>
  </main></>;
  return <>{head}<main className={`board-res ${pics ? 'pics' : ''} ${kind === 'test' ? 'of-test' : ''}`}>
    <h1 ref={title} className={(prompt.text?.length ?? 0) > 200 ? 'long text' : (prompt.text?.length ?? 0) > 70 ? 'long' : ''}>{pics && kind !== 'test' ? tr(`Find: ${prompt.text}`, `Найдите: ${prompt.text}`) : prompt.text ?? (kind === 'test' ? '' : tr('What is this?', 'Что это?'))}</h1>
    <div className="res-main">
      {(!pics || kind === 'test') && prompt.image && <div className="res-pic"><Pic src={prompt.image} /></div>}
      <div ref={tiles} className={`${optionsClass(options)} ${longest > 200 ? 'longest' : ''}`} style={large ? {'--say': large} as CSSProperties : undefined}>{options.map((o, i) => {
        const ok = includes(correct, i), name = o.text ?? (about[i]?.name || undefined) ?? `${tr('Picture', 'Фото')} ${i + 1}`;
        const n = <b className="n" aria-label={tr(`${counts[i]} of ${s.count} chose it`, `Выбрали ${counts[i]} из ${s.count}`)}>{counts[i]}</b>, tick = ok && <Icon className="yes" data={Check} size={32} />;
        const body = <><span className="share" style={{width: `${Math.round(counts[i] / people * 100)}%`}} />
          {about[i] && <Icon className="more" data={CircleInfo} size={24} />}
          {o.image ? <><Pic src={o.image} /><span className="under">{tick}{n}</span></> : <><span className="grow" lang={langOf(o.text ?? '')}><span className={longest > 300 ? 'cut' : ''}>{soft(o.text)}</span></span>{tick}{n}</>}</>;
        const cls = `res-opt ${ok ? 'ok' : ''} ${i === at ? 'on' : ''}`;
        // An option nobody has described is not a button.
        return about[i] ? <button type="button" key={i} className={cls} aria-label={`${name}, ${counts[i]}`} aria-pressed={i === at} onClick={() => setPicked(i === at ? undefined : i)}>{body}</button>
          : <div key={i} className={cls}>{body}</div>;
      })}</div>
    </div>
    <div className="res-foot"><About key={at} size={length > 270 ? 'small' : length > 120 ? 'mid' : ''} title={info ? info.name : tr('Explanation', 'Пояснение')}>
      {info ? <>{info.name && <b>{soft(info.name)}</b>}{info.description && <p>{links(info.description)}</p>}{info.lesson && <LessonNote lesson={info.lesson} />}</> : s.explanation && <p><QuizExplanation text={s.explanation} /></p>}</About>
      {advance}</div>
  </main></>;
}
/** Whether the question above is seen to its last word: a long one ends with an ellipsis. */
function useWhole(view: string) {
  const ref = useRef<HTMLHeadingElement>(null), [whole, setWhole] = useState(false);
  useLayoutEffect(() => {
    const look = () => { const el = ref.current; if (el) setWhole(el.scrollHeight <= el.clientHeight + 2); };
    look();
    let live = true;
    // The page may be measured before its font has come.
    void document.fonts?.ready.then(() => { if (live) look(); });
    addEventListener('resize', look); return () => { live = false; removeEventListener('resize', look); };
  }, [view]);
  return [ref, whole] as const;
}
const SIZES = ['', 'mid', 'small'];
/** A text with many lines takes a smaller size. What still does not fit ends with an ellipsis and opens in full. */
function About({size: from, title, children}: {size: string; title: string; children: ReactNode}) {
  const box = useRef<HTMLDivElement>(null), [size, setSize] = useState(from), [cut, setCut] = useState(false), [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = box.current!, over = () => el.scrollHeight > el.clientHeight + 2;
    if (!over()) return;
    if (size !== 'small') return setSize(SIZES[SIZES.indexOf(size) + 1]);
    if (!el.querySelector('p')) return;
    setCut(true);
    for (let n = 8; n > 0 && over(); n--) el.style.setProperty('--lines', String(n));
  }, [size]);
  return <><div ref={box} className={`res-about ${size} ${cut ? 'cut-text' : ''}`} aria-live="polite" {...(cut && {role: 'button', tabIndex: 0, title: tr('Show in full', 'Показать целиком'), onClick: () => setOpen(true), onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter') setOpen(true); }})}>{children}</div>
    <Panel open={open} title={title} onClose={() => setOpen(false)}><div className="res-about full">{children}</div></Panel></>;
}
