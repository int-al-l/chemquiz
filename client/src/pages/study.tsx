import {useEffect, useRef, useState} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Check, ChevronDown, Xmark} from '../icons.ts';
import {api, later, newId} from '../api.ts';
import type {Card, Study as Data, StudyCard} from '../api.ts';
import {CardLeft, CardRight, DeckIcon, Failed, Flip, IconButton, Main, Panel, Pick, Second, Steps, Waiting, cardBack, cardFront, cards, decksN, useDecks, wholeFolder, useLoad, useSession, useWide} from '../ui.tsx';

const RATES = [['Again', 'red'], ['Hard', 'orange'], ['Good', 'green'], ['Easy', 'blue']] as const;
const days = (n: number) => (n === 0 ? 'today' : n === 1 ? '1 day' : n < 31 ? `${n} days` : n < 365 ? `${Math.round(n / 30.4)} mo` : `${(n / 365).toFixed(1).replace('.0', '')} y`);

/** Cards played with mistakes by someone who is not signed in are studied without a schedule. */
interface Local {cards: Card[]}

export function Study() {
  const {user} = useSession();
  const [p] = useSearchParams();
  const loc = useLocation();
  const local = (loc.state as {local?: Local} | null)?.local;
  const ids = p.get('decks'), folder = p.get('folder'), extra = p.get('extra') === '1', only = p.get('cards');
  const key = `${loc.key}${p}`;
  const l = useLoad<Data>(async () => {
    if (local) return {groups: [{deckId: '', name: 'Mistakes', icon: 0, cards: local.cards.map((c) => ({...c, intervals: []}))}], hasDecks: true, next: null};
    if (!user) return {groups: [], hasDecks: false, next: null};
    return api<Data>(`/api/study?${new URLSearchParams({...(folder ? {folder} : ids ? {decks: ids} : {}), ...(extra ? {extra: '1'} : {}), ...(only ? {cards: only} : {})})}`);
  }, key);
  if (!l.data) return <Shell>{l.error ? <main><Failed error={l.error} again={l.again} /></main> : <main><Waiting slow={l.slow} /></main>}</Shell>;
  return <Session key={key} data={l.data} free={extra || !!only || !!local} ids={l.data.folder ? l.data.decks ?? [] : ids ? ids.split(',') : null} local={!!local} />;
}

function Shell({children, mid, count, kind = ''}: {kind?: string; children: React.ReactNode; mid?: React.ReactNode; count?: string}) {
  const go = useNavigate();
  return <div className={`page focus ${kind}`}><div className="col"><header className="head"><IconButton label="Close" icon={Xmark} onClick={() => go('/')} />{mid ?? <span />}<span className="count side">{count}</span></header>{children}</div></div>;
}

function Session({data, free, ids, local}: {data: Data; free: boolean; ids: string[] | null; local: boolean}) {
  const {user} = useSession();
  const go = useNavigate();
  const [g, setG] = useState(0);
  const group = data.groups[g];
  const [queue, setQueue] = useState<StudyCard[]>(() => group?.cards ?? []);
  const [done, setDone] = useState<Map<string, number>>(new Map());
  const [shown, setShown] = useState(false);
  const wide = useWide();
  const [pick, setPick] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const t0 = useRef(Date.now());
  const [turned, setTurned] = useState(false); // on a phone an opened card can be turned back
  const showMs = useRef(0);
  const card = queue[0];
  const total = group?.cards.length ?? 0;
  useEffect(() => { t0.current = Date.now(); setShown(false); setTurned(false); for (const c of queue.slice(1, 4)) if (c.images[0]) new Image().src = c.images[0]; }, [card]);
  const show = () => { if (!shown) { showMs.current = Date.now() - t0.current; setShown(true); setTurned(true); } };
  const rate = (r: number) => {
    if (!card || !shown) return;
    if (!done.has(card.id)) setDone(new Map(done).set(card.id, r));
    if (user && !local) void later(user.id, '/api/study/answers', {answers: [{id: newId(), cardId: card.id, rating: r, at: Date.now(), showMs: showMs.current, extra: free || repeat}]});
    // Again: the card comes back after about ten others, until another button is pressed.
    setQueue(([c, ...rest]) => (r === 1 ? [...rest.slice(0, 10), {...c}, ...rest.slice(10)] : rest));
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (pick || (e.target as HTMLElement).closest('input,textarea,[role=dialog]')) return;
      if ((e.key === ' ' || e.key === 'Enter') && !shown && card) { e.preventDefault(); show(); }
      if (/^[1-4]$/.test(e.key)) rate(Number(e.key));
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  const chooser = <button type="button" className="chooser" onClick={() => setPick(true)}>{data.folder ?? (ids ? (ids.length === 1 ? data.groups[0]?.name ?? '1 deck' : `${ids.length} decks`) : 'All decks')}<Icon data={ChevronDown} size={16} /></button>;
  const picker = <Chooser open={pick} onClose={() => setPick(false)} ids={ids} onPick={(v, extra, folder) => { setPick(false); go(`/study?${new URLSearchParams({...(folder ? {folder} : {decks: v.join(',')}), ...(extra ? {extra: '1'} : {})})}`); }} />;

  if (!data.hasDecks) return <Shell kind="calm"><main><div className="center"><DeckIcon icon={0} size={72} /><h2>No decks yet</h2></div></main><div className="foot"><Main to="/decks/explore">Explore</Main></div></Shell>;
  if (!group) {
    const n = data.next;
    return <Shell kind="calm" mid={chooser}><main><div className="center"><span className="round green"><Icon data={Check} size={34} /></span><h2 className="big-title">All done for today</h2>{n && <p className="note">Next: {n.inDays === 1 ? 'tomorrow' : `in ${n.inDays} days`}, {cards(n.cards)}</p>}</div></main><div className="foot"><Main onClick={() => setPick(true)}>Study anyway</Main></div>{picker}</Shell>;
  }
  if (!card) {
    const v = [...done.values()];
    const next = data.groups[g + 1];
    return <Shell kind="big res study-res" mid={local ? <b>Mistakes</b> : chooser} count={`${total}/${total}`}><Steps i={1} n={1} /><main><div className="center"><div className="sum"><DeckIcon icon={group.icon} size={64} /><b>{group.name}</b><strong className="score">{v.filter((r) => r > 1).length} / {total}</strong></div>
      <div className="tally">{RATES.map(([n, c], i) => <span key={n} className={c}><b>{v.filter((r) => r === i + 1).length}</b>{n}</span>)}</div></div></main>
      <div className="foot stack"><Main onClick={() => { if (next) { setG(g + 1); setQueue(next.cards); setDone(new Map()); setRepeat(false); } else if (local || free) go('/', {replace: true}); else go(`/study`, {replace: true}); }}>{next ? `Next deck: ${next.name}` : 'Done'}</Main>
        <Second onClick={() => { setRepeat(true); setDone(new Map()); setQueue(group.cards.map((c) => ({...c}))); }}>Start over</Second></div>{picker}</Shell>;
  }
  const left = new Set(queue.map((c) => c.id)).size;
  const at = Math.min(total, total - left + 1);
  return <Shell kind="big study" mid={local ? <b>Mistakes</b> : chooser} count={`${at}/${total}`}><Steps i={total - left} n={total} />
    <main><span className="deck-name-small"><span>{group.name}</span><span className="deck-count">{at} / {total}</span></span>
      {wide ? <article className="hf" aria-live="polite"><CardLeft c={card} />{shown ? <CardRight c={card} /> : <button type="button" className="half" aria-label="Show answer" tabIndex={-1} onClick={show} />}</article>
        : <Flip key={`${card.id}${queue.length}`} on={turned} onTurn={() => (shown ? setTurned(!turned) : show())} front={cardFront(card)} back={cardBack(card)} />}
    <div className="foot">{shown ? <div className="rates">{RATES.map(([n, c], i) => <button type="button" key={n} className={c} onClick={() => rate(i + 1)}><b>{n}</b>{!free && !repeat && card.intervals.length > 0 && <span>{days(card.intervals[i])}</span>}</button>)}</div> : <Main onClick={show}>Show answer</Main>}</div></main>
    {picker}</Shell>;
}

function Chooser({open, onClose, ids, onPick}: {open: boolean; onClose: () => void; ids: string[] | null; onPick: (v: string[], extra: boolean, folder?: string) => void}) {
  const d = useDecks();
  const mine = d.data?.mine ?? [], folders = d.data?.folders ?? [];
  const dueOf = (ids: string[]) => mine.filter((x) => ids.includes(x.id)).reduce((n, x) => n + x.due, 0);
  const [v, setV] = useState<string[]>([]);
  useEffect(() => { if (open) { d.again(); setV(ids ?? mine.map((x) => x.id)); } }, [open]);
  const due = dueOf(v);
  return <Panel tall open={open} title="Decks" onClose={onClose} foot={<Main disabled={!v.length} onClick={() => onPick(v, due === 0, wholeFolder(folders, v)?.id)}>{v.length ? `Study ${decksN(v.length)}` : 'Study'}</Main>}>
    <Pick all label="Search decks" groups={[{folders, decks: mine}]} value={v} onChange={setV} note={(x) => `${dueOf([x.id])} due`} folderNote={(f) => `${dueOf(f.decks)} due`} /></Panel>;
}
