import {useEffect, useMemo, useRef, useState} from 'react';
import {Navigate, useNavigate, useParams} from 'react-router-dom';
import {Checkbox, Icon} from '@gravity-ui/uikit';
import {Camera, Check, FileArrowDown, Funnel, Layers, Picture, PicturePlus, Plus, Xmark} from '../icons.ts';
import {api, matches, newId, uploadPhoto} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import {parseRows, sheetRows} from '../import.ts';
import {Ask, Failed, IconButton, Main, Page, Panel, Pic, Search, Waiting, cards as nCards, fmt, useHush, useLoad, useSession, useWide} from '../ui.tsx';

interface Draft extends Card {wide?: boolean}
const LIMIT = 1000;
const ok = (c: Draft) => !!c.name.trim() && (c.images.length > 0 || !!c.description.trim());

export function Editor() {
  const {id} = useParams();
  const {user} = useSession();
  useHush(true);
  const l = useLoad(() => (id ? api<DeckFull>(`/api/decks/${id}`) : Promise.resolve(null)), id ?? 'new');
  if (!user) return <Navigate to="/decks" replace />;
  if (l.data === undefined) return <Page wide back={id ? `/d/${id}` : '/decks'} title={id ? 'Edit deck' : 'New deck'}>{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (l.data && !l.data.own) return <Navigate to={`/d/${id}`} replace />;
  return <Form deck={l.data} />;
}

function Form({deck}: {deck: DeckFull | null}) {
  const go = useNavigate();
  const {online, refresh} = useSession();
  const back = deck ? `/d/${deck.id}` : '/decks';
  const [name, setName] = useState(deck?.name ?? '');
  const [list, setList] = useState<Draft[]>(() => (deck?.cards ?? []).map((c) => ({...c, wide: !!c.description})));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [panel, setPanel] = useState<'' | 'library' | 'import'>('');
  const [edit, setEdit] = useState<Draft | null>(null);
  const start = useRef(JSON.stringify([deck?.name ?? '', (deck?.cards ?? []).map((c) => [c.id, c.name, c.description, c.images])]));
  const dirty = useMemo(() => JSON.stringify([name, list.map((c) => [c.id, c.name, c.description, c.images])]) !== start.current, [name, list]);
  const photos = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const focus = useRef('');
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const add = (c: Partial<Card>[], scroll = true) => {
    const fresh = c.map((x) => ({id: newId(), name: '', description: '', images: [], ...x, wide: !!x.description}));
    setList((s) => [...s, ...fresh]);
    if (fresh.length === 1) focus.current = fresh[0].id;
    if (scroll) setTimeout(() => end.current?.scrollIntoView({block: 'end', behavior: 'smooth'}), 30);
  };
  const set = (id: string, o: Partial<Draft>) => setList((s) => s.map((c) => (c.id === id ? {...c, ...o} : c)));
  const ready = !!name.trim() && list.length > 0 && list.every(ok);
  const save = async () => {
    setBusy('save'); setError('');
    try {
      const body = {name: name.trim(), cards: list.map(({id, name: n, description, images}) => ({id, name: n, description, images}))};
      const r = await api<{id: string}>(deck ? `/api/decks/${deck.id}` : '/api/decks', deck ? 'PUT' : 'POST', body);
      go(`/d/${r.id}`, {replace: true});
      refresh();
    } catch (e) { setError((e as Error).message); setBusy(''); }
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy('photos'); setError('');
    for (const f of files) { try { const image = await uploadPhoto(f); add([{images: [image]}]); } catch (e) { setError(`${f.name}: ${(e as Error).message}`); } }
    setBusy('');
  };
  const saveBtn = <Main disabled={!ready || !!busy || !online} onClick={save}>Save {nCards(list.length)}</Main>;
  const addBtn = (t: string, icon: typeof Plus, f: () => void) => <button type="button" className="add" disabled={!!busy} onClick={f}><Icon data={icon} size={20} />{t}</button>;
  return <Page wide className="editor" title={deck ? 'Edit deck' : 'New deck'} back={() => (dirty ? setAsk(true) : go(back))} right={<div className="save-top">{saveBtn}</div>} foot={<div className="save-bottom">{saveBtn}</div>}>
    <input className="field deck-name" placeholder="Deck name" aria-label="Deck name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
    <div className="adds">{addBtn('Card', Plus, () => add([{}]))}{addBtn('Photos', Picture, () => photos.current?.click())}{addBtn('Library', Layers, () => setPanel('library'))}{addBtn('Import', FileArrowDown, () => setPanel('import'))}</div>
    <input ref={photos} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
    {error && <p className="error" role="alert">{error}</p>}
    <div className="edit-list">{list.map((c) => <div className="edit-row" key={c.id}>
      <button type="button" className={c.images.length ? 'slot' : 'slot empty'} aria-label={c.images.length ? `Open card ${c.name}` : 'Add a picture'} onClick={() => setEdit(c)}>{c.images.length ? <Pic src={c.images[0]} /> : <><Icon data={PicturePlus} size={28} /><i>+</i></>}</button>
      <div className={`pair ${c.images.length ? 'has-pic' : ''}`}><input placeholder="Name" aria-label="Card name" maxLength={200} autoFocus={focus.current === c.id} value={c.name} onChange={(e) => set(c.id, {name: e.target.value})} />
        {c.wide ? <input className="descr" placeholder="Description" aria-label="Description" maxLength={2000} value={c.description} autoFocus={focus.current === `${c.id}d`} onChange={(e) => set(c.id, {description: e.target.value})} />
          : <><input className="descr desk" placeholder="Description" aria-label="Description" maxLength={2000} value={c.description} onChange={(e) => set(c.id, {description: e.target.value})} />
            <button type="button" className="descr more" onClick={() => { focus.current = `${c.id}d`; set(c.id, {wide: true}); }}><Icon data={Plus} size={16} />Description</button></>}</div>
      <IconButton label="Delete card" icon={Xmark} onClick={() => setList((s) => s.filter((x) => x.id !== c.id))} /></div>)}<div ref={end} /></div>
    <Ask open={ask} title="Discard changes?" yes="Discard" no="Keep editing" onNo={() => setAsk(false)} onYes={() => go(back)} />
    <CardPanel card={edit} onClose={() => setEdit(null)} onDone={(c) => { set(c.id, {...c, wide: !!c.description}); setEdit(null); }} />
    <Library open={panel === 'library'} onClose={() => setPanel('')} onAdd={(c) => { add(c.map(({name: n, description, images}) => ({name: n, description, images}))); setPanel(''); }} />
    <Import open={panel === 'import'} onClose={() => setPanel('')} onAdd={(c) => { add(c); setPanel(''); }} />
  </Page>;
}

function CardPanel({card, onClose, onDone}: {card: Draft | null; onClose: () => void; onDone: (c: Draft) => void}) {
  const [c, setC] = useState<Draft | null>(card);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (card) { setC(card); setError(''); } }, [card]);
  const load = async (f?: File) => { if (!f) return; setBusy(true); setError(''); try { const image = await uploadPhoto(f); setC((x) => ({...x!, images: [image]})); } catch (e) { setError((e as Error).message); } setBusy(false); };
  return <Panel tall kind="two-part" open={!!card} title="Card" onClose={onClose} foot={<Main disabled={!c || !ok(c) || busy} onClick={() => onDone(c!)}>Done</Main>}>{c && <>
    <div className={`card-pic ${c.images.length ? '' : 'empty'}`}>{c.images.length ? <Pic src={c.images[0]} alt={c.name} /> : <Icon data={Picture} size={48} />}<IconButton label={c.images.length ? 'Change picture' : 'Add a picture'} icon={c.images.length ? Camera : Plus} onClick={() => file.current?.click()} /></div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="part">{error && <p className="error" role="alert">{error}</p>}
    <input className="field strong" placeholder="Name" aria-label="Name" maxLength={200} value={c.name} onChange={(e) => setC({...c, name: e.target.value})} />
    <textarea className="field" rows={3} placeholder="Description" aria-label="Description" maxLength={2000} value={c.description} onChange={(e) => setC({...c, description: e.target.value})} /></div></>}</Panel>;
}

type LibCard = Card & {topic: string};
function Library({open, onClose, onAdd}: {open: boolean; onClose: () => void; onAdd: (c: LibCard[]) => void}) {
  const [all, setAll] = useState<LibCard[]>([]);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [on, setOn] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [filter, setFilter] = useState<string[] | null>(null);
  const wide = useWide();
  const load = () => { setFailed(false); api<{cards: LibCard[]}>('/api/library').then((r) => setAll(r.cards), () => setFailed(true)); };
  useEffect(() => { if (open) { setOn([]); if (!all.length) load(); } }, [open]);
  const names = [...new Set(all.map((c) => c.topic))].sort();
  const show = all.filter((c) => matches(c.name, q) && (!topics.length || topics.includes(c.topic)));
  const picked = show.length > 0 && show.every((c) => on.includes(c.id));
  const title = `${topics.length === 1 ? topics[0] : topics.length ? `${topics.length} topics` : 'All topics'} · ${nCards(show.length)}`;
  return <><Panel tall kind="library" open={open} title="Library" onClose={onClose} foot={<Main disabled={!on.length} onClick={() => onAdd(all.filter((c) => on.includes(c.id)))}>{on.length ? `Add ${nCards(on.length)}` : 'Add cards'}</Main>}>
    {wide && <div className="topics" role="group" aria-label="Topics"><label><span>All topics</span><small>{all.length}</small><Checkbox size="l" checked={!topics.length} onUpdate={() => setTopics([])} /></label>{names.map((t) => <label key={t}><span>{t}</span><small>{all.filter((c) => c.topic === t).length}</small><Checkbox size="l" checked={topics.includes(t)} onUpdate={(v) => setTopics(v ? [...topics, t] : topics.filter((x) => x !== t))} /></label>)}</div>}
    <div className="lib-main"><div className="with-filter"><Search value={q} onChange={setQ} label="Search cards" />{!wide && <button type="button" className={`icon-btn filter ${topics.length ? 'on' : ''}`} aria-label={topics.length ? `Topics, ${topics.length} selected` : 'Topics'} onClick={() => setFilter(topics)}><Icon data={Funnel} size={20} />{topics.length > 0 && <i>{topics.length}</i>}</button>}</div>
    {failed ? <Failed again={load} /> : <><div className="lib-head"><span>{title}</span>{show.length > 0 && <button type="button" className="link" onClick={() => setOn(picked ? on.filter((id) => !show.some((c) => c.id === id)) : [...new Set([...on, ...show.map((c) => c.id)])])}>{picked ? 'Clear' : 'Select all'}</button>}</div>
      <div className="lib">{show.map((c) => { const s = on.includes(c.id); return <button type="button" key={c.id} aria-pressed={s} onClick={() => setOn(s ? on.filter((x) => x !== c.id) : [...on, c.id])}><span><img className="pic" loading="lazy" src={c.images[0]} alt="" />{s && <i><Icon data={Check} size={14} /></i>}</span><b>{c.name}</b></button>; })}</div>{all.length > 0 && !show.length && <p className="nothing">Nothing found</p>}</>}</div>
  </Panel>
  <Panel open={open && filter !== null} title="Topics" onClose={() => setFilter(null)} foot={<Main onClick={() => { setTopics(filter!); setFilter(null); }}>Done</Main>}>
    <label className="pick-row all"><span>All topics</span><Checkbox size="l" checked={!filter?.length} onUpdate={() => setFilter([])} /></label>
    <div className="rows">{names.map((t) => <label className="pick-row" key={t}><span className="grow"><b>{t}</b><small>{nCards(all.filter((c) => c.topic === t).length)}</small></span><Checkbox size="l" checked={!!filter?.includes(t)} onUpdate={(v) => setFilter(v ? [...filter!, t] : filter!.filter((x) => x !== t))} /></label>)}</div></Panel></>;
}

function Import({open, onClose, onAdd}: {open: boolean; onClose: () => void; onAdd: (c: Partial<Card>[]) => void}) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState('');
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setText(''); setBad(''); } }, [open]);
  const rows = useMemo(() => parseRows(text), [text]);
  const many = rows.length > LIMIT;
  const load = async (f?: File) => { if (!f) return; try { setText(await sheetRows(f)); setBad(''); } catch { setBad('This file cannot be read'); } };
  return <Panel tall kind="two-part" open={open} title="Import" onClose={onClose} foot={<Main disabled={!rows.length || many} onClick={() => onAdd(rows)}>{rows.length && !many ? `Add ${fmt(rows.length)} ${rows.length === 1 ? 'card' : 'cards'}` : 'Add cards'}</Main>}>
    <div className="part"><textarea className={`field paste ${many || bad ? 'bad' : ''}`} aria-label="List of cards" aria-invalid={many || !!bad} placeholder="Paste from a spreadsheet" value={text} onChange={(e) => { setText(e.target.value); setBad(''); }} />
    {(many || bad) && <p className="error" role="alert">{bad || `${fmt(rows.length)} rows, the limit is ${fmt(LIMIT)}`}</p>}
    <button type="button" className="add line-btn" onClick={() => file.current?.click()}><Icon data={FileArrowDown} size={20} />Choose a file</button>
    <input ref={file} type="file" accept=".csv,.txt,.tsv,.xlsx" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></div>
    {!(rows.length > 0 && !many) && <div className="preview none" />}{rows.length > 0 && !many && <div className="preview">{rows.slice(0, 200).map((r, i) => <div key={i}><b>{r.name}</b><span>{r.description}</span></div>)}{rows.length > 200 && <div><span>+{fmt(rows.length - 200)}</span></div>}</div>}
  </Panel>;
}
