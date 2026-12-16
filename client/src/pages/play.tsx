import {useEffect, useRef, useState} from 'react';
import {useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {ChevronRight, Xmark} from '@gravity-ui/icons';
import {clampInt, makeQuiz} from '../../../shared/quiz.ts';
import type {Mode, Question} from '../../../shared/quiz.ts';
import {api, beep, later, store} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import {Ask, CardInfo, DeckIcon, Failed, IconButton, InfoButton, Main, Mark, Page, Panel, Pic, Pick, Second, Segments, Steps, TimerCross, Toggle, Waiting, cards, useDecks, useLoad, useSession} from '../ui.tsx';

interface Setup {decks: string[]; mode: Mode; count: number; timer: boolean; seconds: number}
export const MODES: [Mode, string][] = [['mix', 'Mix'], ['name', 'Name it'], ['find', 'Find it']];
export const modeNote = {mix: 'Pictures and names, mixed', name: 'See the answer, choose the name', find: 'See the name, choose the answer'};
const ALL = 9999;

export function Play() {
  const [p] = useSearchParams();
  const [s, setS] = useState<Setup>(() => {
    const old = store.get<Partial<Setup>>('play', {});
    return {decks: p.get('decks')?.split(',') ?? old.decks ?? [], mode: old.mode ?? 'mix', count: old.count ?? 10, timer: old.timer ?? false, seconds: old.seconds ?? 20};
  });
  const [game, setGame] = useState<{q: Question[]; decks: DeckFull[]} | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const l = useDecks();
  const {online} = useSession();
  const asked = p.get('decks');
  // A deck opened by link is in neither list, so it is loaded on its own.
  const extra = useLoad(() => (asked ? api<DeckFull>(`/api/decks/${asked.split(',')[0]}`).catch(() => null) : Promise.resolve(null)), asked ?? '');
  const known = [...(l.data?.mine ?? []), ...(l.data?.explore ?? [])];
  const all = extra.data && !known.some((d) => d.id === extra.data!.id) ? [extra.data, ...known] : known;
  useEffect(() => { if (l.data && extra.data !== undefined) setS((x) => { const ok = x.decks.filter((id) => all.some((d) => d.id === id)); return {...x, decks: ok.length ? ok : all.slice(0, 1).map((d) => d.id)}; }); }, [l.data, extra.data]);
  const chosen = all.filter((d) => s.decks.includes(d.id));
  const total = chosen.reduce((n, d) => n + d.total, 0);
  const start = async (only?: string[]) => {
    setBusy(true); setError('');
    try {
      const decks = game?.decks ?? await Promise.all(s.decks.map((id) => api<DeckFull>(`/api/decks/${id}`)));
      store.set('play', s);
      setGame({decks, q: makeQuiz(decks.map((d) => d.cards), s.mode, s.count === ALL ? total : clampInt(s.count, 1, total, 10), only)});
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  if (game) return <Quiz key={game.q.map((q) => q.cardId).join() + game.q[0]?.correct} q={game.q} decks={game.decks} seconds={s.timer ? s.seconds : 0} again={() => void start()} exit={() => setGame(null)} />;
  return <Page title="Play" back={() => history.length > 1 && asked ? history.back() : (location.href = '/')} className="setup" foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!total || busy || !online} onClick={() => void start()}>Start</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <>
      <button type="button" className="chosen" onClick={() => { setDraft(s.decks); setOpen(true); }}><span className="icons">{chosen.slice(0, 3).map((d) => <DeckIcon key={d.id} icon={d.icon} />)}</span><span className="grow"><b>{chosen.length === 1 ? chosen[0].name : `${chosen.length} decks`}</b><small>{cards(total)}</small></span><Icon data={ChevronRight} size={18} /></button>
      <section><h2>Mode</h2><Segments label="Mode" value={s.mode} options={MODES} onChange={(mode) => setS({...s, mode})} note={modeNote[s.mode]} /></section>
      <section><h2>Questions</h2><Segments key={total} label="Questions" value={total && s.count >= total ? ALL : s.count} options={[...[10, 20].filter((n) => !total || n < total).map((n): [number, string] => [n, String(n)]), [ALL, 'All'] as [number, string]]} custom={{min: 1, max: Math.max(total, 1)}} onChange={(count) => setS({...s, count})} /></section>
      <section><h2 className="row"><span>Timer</span><Toggle label="Timer" checked={s.timer} onChange={(timer) => setS({...s, timer})} /></h2>{s.timer && <Segments label="Timer" value={s.seconds} options={[[10, '10'], [20, '20'], [30, '30']]} custom={{min: 5, max: 120}} onChange={(seconds) => setS({...s, seconds})} note="Seconds per question" />}</section></>}
    <Panel tall open={open} title="Decks" onClose={() => setOpen(false)} foot={<Main disabled={!draft.length} onClick={() => { setS({...s, decks: draft}); setOpen(false); }}>Done</Main>}><Pick label="Search decks" decks={all} value={draft} onChange={setDraft} note={(d) => cards(d.total)} /></Panel>
  </Page>;
}

function Quiz({q, decks, seconds, again, exit}: {q: Question[]; decks: DeckFull[]; seconds: number; again: () => void; exit: () => void}) {
  const {user} = useSession();
  const go = useNavigate();
  const [i, setI] = useState(0);
  const [choice, setChoice] = useState<number | null>(null); // -1: the time is up
  const [wrong, setWrong] = useState<string[]>([]);
  const [info, setInfo] = useState<Card | null>(null);
  const [quit, setQuit] = useState(false);
  const left = useRef(seconds * 1000);
  const from = useRef(Date.now());
  const find = (id: string) => decks.flatMap((d) => d.cards).find((c) => c.id === id)!;
  const x = q[i];
  const done = choice !== null;
  const answer = (n: number) => {
    if (done) return;
    setChoice(n);
    const ok = n === x.correct;
    beep(ok ? 'ok' : 'no', user?.sound ?? true);
    if (!ok) { setWrong((w) => [...w, x.cardId]); if (user) void later(user.id, '/api/play/mistakes', {cards: [x.cardId]}); }
  };
  const latest = useRef(answer);
  latest.current = answer;
  // The clock stops while the question about leaving is open.
  useEffect(() => {
    if (!seconds || done || quit || !x) return;
    from.current = Date.now();
    const t = setTimeout(() => latest.current(-1), left.current);
    return () => { clearTimeout(t); left.current -= Date.now() - from.current; };
  }, [i, done, quit]);
  const next = () => { left.current = seconds * 1000; setChoice(null); setInfo(null); setI(i + 1); };
  useEffect(() => { for (const n of [q[i + 1]]) for (const s of [n?.prompt.image, ...(n?.options.map((o) => o.image) ?? [])]) if (s) new Image().src = s; }, [i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (quit || info || !x) return; const n = Number(e.key) - 1; if (!done && n >= 0 && n < x.options.length) answer(n); if (done && (e.key === 'Enter' || e.key === ' ') && !(e.target as HTMLElement).closest('button:not(.opt)')) { e.preventDefault(); next(); } };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!x) {
    const list = wrong.map(find);
    const title = decks.length === 1 ? decks[0].name : `${decks.length} decks`;
    return <div className="page focus small"><div className="col"><header className="head"><IconButton label="Close" icon={Xmark} onClick={() => go('/')} /></header><main><div className="result"><span>{title}</span><strong className="score">{q.length - wrong.length} / {q.length}</strong></div>
      {list.length > 0 && <><h2 className="sub">Mistakes</h2><div className="box mistakes">{list.map((c) => <div className="line" key={c.id}>{c.images[0] && <span className="mini"><Pic src={c.images[0]} /></span>}<b className="grow">{c.name}</b>{c.description && <InfoButton onClick={() => setInfo(c)} />}</div>)}</div></>}</main>
      <div className="foot stack">{list.length > 0 ? <><Main onClick={() => go('/study', {state: {local: {cards: list}}})}>Study mistakes</Main><Second onClick={again}>Play again</Second></> : <Main onClick={again}>Play again</Main>}</div><CardInfo card={info} onClose={() => setInfo(null)} /></div></div>;
  }
  return <div className={`page focus quiz ${x.options.some((o) => o.image) ? 'mid' : 'big side'}`}><div className="col"><header className="head"><TimerCross label="Quit quiz" left={seconds && !done ? left.current : null} total={seconds * 1000} run={!quit} onClick={() => setQuit(true)} /><Steps i={i + 1} n={q.length} /><span className="count">{i + 1}/{q.length}</span></header>
    <main><Asked q={x} /><div className="answers"><Options q={x} choice={choice} onPick={answer} onInfo={(id) => setInfo(find(id))} /><div className="foot keep">{done && <Main onClick={next}>Next</Main>}</div></div></main>
    <Ask open={quit} title="Quit quiz?" yes="Quit" no="Stay" onYes={exit} onNo={() => setQuit(false)} /><CardInfo card={info} onClose={() => setInfo(null)} /></div></div>;
}
export const Asked = ({q}: {q: Pick2}) => (q.prompt.image ? <div className="asked"><Pic src={q.prompt.image} alt="What is it?" /></div> : q.kind === 'find' && q.options.some((o) => o.image) ? <h1 className="asked-name">{q.prompt.text}</h1> : <div className="asked"><h1>{q.prompt.text}</h1></div>);
export type Pick2 = globalThis.Pick<Question, 'kind' | 'prompt'> & {options: {text?: string; image?: string}[]};

function Options({q, choice, onPick, onInfo}: {q: Question; choice: number | null; onPick: (i: number) => void; onInfo: (id: string) => void}) {
  const done = choice !== null;
  const pics = q.options.some((o) => o.image);
  return <div className={pics ? 'opts pics' : 'opts'}>{q.options.map((o, n) => {
    const st = !done ? '' : n === q.correct ? 'ok' : n === choice ? 'no' : 'rest';
    const body = o.image ? <Pic src={o.image} alt={`Picture ${n + 1}`} /> : <span className="grow">{o.text}</span>;
    return done ? <div key={o.cardId} className={`opt ${st}`}>{body}{(st === 'ok' || st === 'no') && <span className="mark" role="img" aria-label={st === 'ok' ? 'Right answer' : 'Your answer, wrong'}><Mark ok={st === 'ok'} /></span>}<InfoButton onClick={() => onInfo(o.cardId)} /></div>
      : <button type="button" key={o.cardId} className="opt" onClick={() => onPick(n)}>{body}</button>;
  })}</div>;
}
