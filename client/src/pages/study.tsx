import {useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Check, ChevronDown, Xmark} from '@gravity-ui/icons';
import {api, later, newId} from '../api.ts';
import type {Card, Study as Data, StudyCard} from '../api.ts';
import {CardInfo, DeckIcon, Failed, IconButton, InfoButton, Main, Panel, Pic, Pick, Second, Steps, TopBar, Waiting, cards, useDecks, useLoad, useSession} from '../ui.tsx';

const RATES = [['Again', 'red'], ['Hard', 'orange'], ['Good', 'green'], ['Easy', 'blue']] as const;
const days = (n: number) => (n === 0 ? 'today' : n === 1 ? '1 day' : n < 31 ? `${n} days` : n < 365 ? `${Math.round(n / 30.4)} mo` : `${(n / 365).toFixed(1).replace('.0', '')} y`);

/** Cards played with mistakes by someone who is not signed in are studied without a schedule. */
interface Local {cards: Card[]}

export function Study() {
  const {user} = useSession();
  const [p] = useSearchParams();
  const loc = useLocation();
  const local = (loc.state as {local?: Local} | null)?.local;
  const ids = p.get('decks'), extra = p.get('extra') === '1', only = p.get('cards');
  const key = `${loc.key}${p}`;
  const l = useLoad<Data>(async () => {
    if (local) return {groups: [{deckId: '', name: 'Mistakes', icon: 0, cards: local.cards.map((c) => ({...c, intervals: []}))}], hasDecks: true, next: null};
    if (!user) return {groups: [], hasDecks: false, next: null};
    return api<Data>(`/api/study?${new URLSearchParams({...(ids ? {decks: ids} : {}), ...(extra ? {extra: '1'} : {}), ...(only ? {cards: only} : {})})}`);
  }, key);
  if (!l.data) return <Shell>{l.error ? <main><Failed error={l.error} again={l.again} /></main> : <main><Waiting slow={l.slow} /></main>}</Shell>;
  return <Session key={key} data={l.data} free={extra || !!only || !!local} ids={ids ? ids.split(',') : null} local={!!local} />;
}

function Shell({children, mid, count, top}: {children: React.ReactNode; mid?: React.ReactNode; count?: string; top?: boolean}) {
  const go = useNavigate();
  return <div className="page focus">{top && <TopBar />}<div className="col"><header className="head"><IconButton label="Close" icon={Xmark} onClick={() => go('/')} />{mid ?? <span />}<span className="count side">{count}</span></header>{children}</div></div>;
}

function Session({data, free, ids, local}: {data: Data; free: boolean; ids: string[] | null; local: boolean}) {
  const {user} = useSession();
  const go = useNavigate();
  const [g, setG] = useState(0);
  const group = data.groups[g];
  const [queue, setQueue] = useState<StudyCard[]>(() => group?.cards ?? []);
  const [done, setDone] = useState<Map<string, number>>(new Map());
  const [shown, setShown] = useState(false);
  const [info, setInfo] = useState<Card | null>(null);
  const [pick, setPick] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const t0 = useRef(Date.now());
  const showMs = useRef(0);
  const card = queue[0];
  const total = group?.cards.length ?? 0;
  useEffect(() => { t0.current = Date.now(); setShown(false); for (const c of queue.slice(1, 4)) if (c.images[0]) new Image().src = c.images[0]; }, [card]);
  const show = () => { if (!shown) { showMs.current = Date.now() - t0.current; setShown(true); } };
  const rate = (r: number) => {
    if (!card || !shown) return;
    setInfo(null);
    if (!done.has(card.id)) setDone(new Map(done).set(card.id, r));
    if (user && !local) void later(user.id, '/api/study/answers', {answers: [{id: newId(), cardId: card.id, rating: r, at: Date.now(), showMs: showMs.current, extra: free || repeat}]});
    // Again: the card comes back after about ten others, until another button is pressed.
    setQueue(([c, ...rest]) => (r === 1 ? [...rest.slice(0, 10), {...c}, ...rest.slice(10)] : rest));
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (info || pick || (e.target as HTMLElement).closest('input,textarea,[role=dialog]')) return;
      if ((e.key === ' ' || e.key === 'Enter') && !shown && card) { e.preventDefault(); show(); }
      if (/^[1-4]$/.test(e.key)) rate(Number(e.key));
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const chooser = <button type="button" className="chooser" onClick={() => setPick(true)}>{ids ? (ids.length === 1 ? data.groups[0]?.name ?? '1 deck' : `${ids.length} decks`) : 'All decks'}<Icon data={ChevronDown} size={16} /></button>;
  const picker = <Chooser open={pick} onClose={() => setPick(false)} ids={ids} onPick={(v, extra) => { setPick(false); go(`/study?${new URLSearchParams({decks: v.join(','), ...(extra ? {extra: '1'} : {})})}`); }} />;

  if (!data.hasDecks) return <Shell top><main><div className="center"><span className="round amber"><DeckIcon icon={0} size={44} /></span><h2>No decks yet</h2></div></main><div className="foot"><Main to="/decks/explore">Explore</Main></div></Shell>;
  if (!group) {
    const n = data.next;
    return <Shell mid={chooser}><main><div className="center"><span className="round green"><Icon data={Check} size={34} /></span><h2 className="big-title">All done for today</h2>{n && <p className="note">Next: {n.inDays === 1 ? 'tomorrow' : `in ${n.inDays} days`}, {cards(n.cards)}</p>}</div></main><div className="foot"><Main onClick={() => setPick(true)}>Study anyway</Main></div>{picker}</Shell>;
  }
  if (!card) {
    const v = [...done.values()];
    const next = data.groups[g + 1];
    return <Shell mid={local ? <b>Mistakes</b> : chooser} count={`${total}/${total}`}><Steps i={1} n={1} /><main><div className="center"><DeckIcon icon={group.icon} size={64} /><b>{group.name}</b><strong className="score">{v.filter((r) => r > 1).length} / {total}</strong>
      <div className="tally">{RATES.map(([n, c], i) => <span key={n} className={c}><b>{v.filter((r) => r === i + 1).length}</b>{n}</span>)}</div></div></main>
      <div className="foot stack"><Main onClick={() => { if (next) { setG(g + 1); setQueue(next.cards); setDone(new Map()); setRepeat(false); } else if (local || free) go('/', {replace: true}); else go(`/study`, {replace: true}); }}>{next ? `Next deck: ${next.name}` : 'Done'}</Main>
        <Second onClick={() => { setRepeat(true); setDone(new Map()); setQueue(group.cards.map((c) => ({...c}))); }}>Start over</Second></div>{picker}</Shell>;
  }
  const left = new Set(queue.map((c) => c.id)).size;
  const at = Math.min(total, total - left + 1);
  const pic = card.images.length > 0;
  return <Shell mid={local ? <b>Mistakes</b> : chooser} count={`${at}/${total}`}><Steps i={total - left} n={total} />
    <main><span className="deck-name-small"><span>{group.name}</span><span className="deck-count">{at} / {total}</span></span>
      <article className={`flash ${pic ? '' : 'text'}`} aria-live="polite">{pic ? <><div className="flash-pic"><Pic src={card.images[0]} /></div><div className="flash-name">{shown && <><h1>{card.name}</h1>{card.description && <InfoButton onClick={() => setInfo(card)} />}</>}</div></>
        : <><h1>{card.name}</h1><div className={shown ? 'answer' : 'answer hide'}><p>{card.description}</p></div></>}</article></main>
    <div className="foot">{shown ? <div className="rates">{RATES.map(([n, c], i) => <button type="button" key={n} className={c} onClick={() => rate(i + 1)}><b>{n}</b>{!free && !repeat && card.intervals.length > 0 && <span>{days(card.intervals[i])}</span>}</button>)}</div> : <Main onClick={show}>Show answer</Main>}</div>
    <CardInfo card={info} onClose={() => setInfo(null)} />{picker}</Shell>;
}

function Chooser({open, onClose, ids, onPick}: {open: boolean; onClose: () => void; ids: string[] | null; onPick: (v: string[], extra: boolean) => void}) {
  const d = useDecks();
  const mine = d.data?.mine ?? [];
  const [v, setV] = useState<string[]>([]);
  useEffect(() => { if (open) { d.again(); setV(ids ?? mine.map((x) => x.id)); } }, [open]);
  const due = mine.filter((x) => v.includes(x.id)).reduce((n, x) => n + x.due, 0);
  return <Panel tall open={open} title="Decks" onClose={onClose} foot={<Main disabled={!v.length} onClick={() => onPick(v, due === 0)}>{v.length ? `Study ${v.length} ${v.length === 1 ? 'deck' : 'decks'}` : 'Study'}</Main>}>
    <Pick label="Search decks" decks={mine} value={v} onChange={setV} note={(x) => `${mine.find((m) => m.id === x.id)!.due} due`} /></Panel>;
}
