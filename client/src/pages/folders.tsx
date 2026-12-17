import {useContext, useEffect, useState} from 'react';
import {Navigate, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Book, Bookmark, BookmarkFill, CircleQuestion, Copy, Ellipsis, Plus, Share} from '../icons.ts';
import {api} from '../api.ts';
import type {ApiError, DeckBrief, FolderFull, Stats} from '../api.ts';
import {Ask, Failed, FolderIcon, IconButton, InFrame, Main, Page, Panel, Pick, Second, StatsLine, Toggle, Waiting, decksN, signIn, useDecks, useLoad, useSession} from '../ui.tsx';
import {List, Mine, Other} from './decks.tsx';

const useFolder = () => { const {id} = useParams(); return useLoad(() => api<FolderFull>(`/api/folders/${id}`), id!); };
const Row = ({d, mark}: {d: DeckBrief & {stats?: Stats | null}; mark?: 'new' | 'gone'}) => (d.stats ? <Mine d={{...d, ...d.stats}} mark={mark} /> : <Other d={d} mark={mark} />);
const Title = ({name, children}: {name: string; children: React.ReactNode}) => <span className="deck-title"><FolderIcon size={64} /><span><span className="t">{name}</span>{children}</span></span>;

export function Folder() {
  const l = useFolder();
  const list = useContext(List);
  const f = l.data;
  const {user, online} = useSession();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'share' | 'menu' | 'decks' | 'name' | 'delete' | 'signin'>('');
  const [p, setP] = useSearchParams();
  const again = () => { setPanel(''); l.again(); list?.again(); };
  const save = async (on: boolean) => { l.setData({...f!, saved: on}); try { await api(`/api/folders/${f!.id}/saved`, on ? 'PUT' : 'DELETE', {}); } finally { l.again(); list?.again(); } };
  // Back from the sign-in: the folder is saved by itself.
  useEffect(() => { if (user && f && p.get('save')) { setP({}, {replace: true}); if (!f.own && !f.saved) void save(true); } }, [user, f?.id]);
  if (!f) return <Page wide back="/decks" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const total = f.decks.reduce((n, d) => n + d.total, 0);
  const sum = (k: keyof Stats) => f.decks.reduce((n, d) => n + (d.stats?.[k] ?? 0), 0);
  const study = () => { const to = `/study?folder=${f.id}`; return user && (f.own || f.saved) ? go(to) : user ? void save(true).then(() => go(to)) : setPanel('signin'); };
  return <Page wide className="deck-page folder-page" back="/decks" title={<Title name={f.name}>{f.own && total > 0 ? <StatsLine s={{total, learned: sum('learned'), learning: sum('learning'), due: sum('due')}} /> : <small>{decksN(f.decks.length)}{!f.own && ` · by ${f.author}`}</small>}</Title>}
    right={f.own ? <span className="acts"><button className="link" onClick={() => setPanel('share')}><Icon data={Share} size={18} />Share</button><span className="menu-wrap"><IconButton label="More" icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><button type="button" className="veil" aria-label="Close menu" onClick={() => setPanel('')} /><nav className="menu" aria-label="Folder menu"><button type="button" onClick={() => setPanel('decks')}>Choose decks</button><button type="button" onClick={() => setPanel('name')}>Rename</button><button type="button" className="danger" onClick={() => setPanel('delete')}>Delete</button></nav></>}</span></span>
      : <button className="link" disabled={!online} aria-label={f.saved ? 'Saved, remove from My decks' : 'Save'} onClick={() => (user ? void save(!f.saved) : setPanel('signin'))}><Icon data={f.saved ? BookmarkFill : Bookmark} size={18} />{f.saved ? 'Saved' : 'Save'}</button>}>
    {f.changes && <div className="update-bar"><span>Update available</span><button type="button" onClick={() => go(`/f/${f.id}/changes`)}>View changes</button></div>}
    {f.decks.length ? <><div className="deck-actions"><Main onClick={study}><Icon data={Book} size={20} />Study</Main><Second to={`/play?folder=${f.id}`} disabled={total < 2}><Icon data={CircleQuestion} size={18} />Quiz</Second></div>
      <div className="grid3">{f.decks.map((d) => <Row key={d.id} d={d} />)}</div></>
      : <div className="center"><FolderIcon size={112} /><h2>No decks yet</h2>{f.own && <Main onClick={() => setPanel('decks')}>Choose decks</Main>}</div>}
    <ShareWindow open={panel === 'share'} path={`/f/${f.id}`} api={`/api/folders/${f.id}`} isPublic={f.public} onClose={() => setPanel('')} onChange={(v) => l.setData({...f, public: v})} again={l.again} />
    {panel === 'decks' && <ChooseDecks folder={f} onClose={() => setPanel('')} onDone={again} />}
    {panel === 'name' && <NameWindow title="Rename folder" button="Save" name={f.name} onClose={() => setPanel('')} onSave={async (name) => { await api(`/api/folders/${f.id}`, 'PUT', {name}); again(); }} />}
    <Panel open={panel === 'signin'} title="Sign in to save decks" onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/f/${f.id}?save=1`)}>Continue with Odan</Main></Panel>
    <Ask open={panel === 'delete'} title="Delete folder?" note="Decks will stay" yes="Delete" no="Cancel" onNo={() => setPanel('')} onYes={async () => { await api(`/api/folders/${f.id}`, 'DELETE', {}); list?.again(); go('/decks', {replace: true}); }} />
  </Page>;
}

/** What the author has changed since the person saved the folder. Nothing changes until they agree. */
export function Changes() {
  const l = useFolder();
  const list = useContext(List);
  const inFrame = useContext(InFrame);
  const go = useNavigate();
  const {online} = useSession();
  const [error, setError] = useState('');
  const f = l.data;
  if (!f) return <Page wide back="/decks" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const back = `/f/${f.id}`;
  if (!f.changes) return <Navigate to={back} replace />;
  const {added, removed, decks} = f.changes;
  const update = async () => {
    setError('');
    try { await api(`/api/folders/${f.id}/update`, 'POST', {decks}); list?.again(); go(back, {replace: true}); }
    catch (e) { setError((e as ApiError).message); l.again(); }
  };
  const foot = <div className="foot two">{error && <p className="error" role="alert">{error}</p>}<Second onClick={() => go(back, {replace: true})}>Not now</Second><Main disabled={!online} onClick={() => void update()}>Update</Main></div>;
  return <Page wide className="deck-page folder-page changes" back={back} title={<Title name={f.name}><small>by {f.author}</small></Title>}>
    <div className="grid3">{added.map((d) => <Row key={d.id} d={d} mark="new" />)}{f.decks.filter((d) => !removed.includes(d.id)).map((d) => <Row key={d.id} d={d} />)}{f.decks.filter((d) => removed.includes(d.id)).map((d) => <Row key={d.id} d={d} mark="gone" />)}</div>
    {inFrame && <span className="grow" />}{foot}
  </Page>;
}

// ---- windows
export function ShareWindow({open, path, api: url, isPublic, onClose, onChange, again}: {open: boolean; path: string; api: string; isPublic: boolean; onClose: () => void; onChange: (v: boolean) => void; again: () => void}) {
  const [copied, setCopied] = useState(false);
  const link = location.origin + path;
  return <Panel open={open} title="Share" onClose={onClose}>
    <input className="field" readOnly aria-label="Link" value={link} onFocus={(e) => e.target.select()} />
    <Main onClick={async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* the link can be copied by hand */ } }}><Icon data={Copy} size={18} />{copied ? 'Copied' : 'Copy link'}</Main>
    <div className="line top-line"><span><b>Show in Explore</b><small>{isPublic ? 'Anyone can find it' : 'Only people with the link'}</small></span><Toggle label="Show in Explore" checked={isPublic} onChange={async (v) => { onChange(v); try { await api(`${url}/public`, 'PUT', {public: v}); } catch { again(); } }} /></div>
  </Panel>;
}
function NameWindow({title, button, name = '', onClose, onSave}: {title: string; button: string; name?: string; onClose: () => void; onSave: (name: string) => Promise<void>}) {
  const [v, setV] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await onSave(v.trim()); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return <Panel open title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (v.trim() && !busy) void save(); }}>
    <input className="field" autoFocus maxLength={80} placeholder="Name" aria-label="Name" value={v} onChange={(e) => setV(e.target.value)} />
    {error && <p className="error" role="alert">{error}</p>}<Main disabled={!v.trim() || busy} onClick={() => void save()}>{button}</Main></form></Panel>;
}
export const NewFolder = ({deck, onClose, onDone}: {deck?: string; onClose: () => void; onDone: (id: string) => void}) =>
  <NameWindow title="New folder" button="Create" onClose={onClose} onSave={async (name) => onDone((await api<{id: string}>('/api/folders', 'POST', {name, ...(deck ? {deck} : {})})).id)} />;

function ChooseDecks({folder, onClose, onDone}: {folder: FolderFull; onClose: () => void; onDone: () => void}) {
  const l = useDecks();
  const [v, setV] = useState(() => folder.decks.map((d) => d.id));
  const [error, setError] = useState('');
  const save = async () => { try { await api(`/api/folders/${folder.id}/decks`, 'PUT', {decks: v}); onDone(); } catch (e) { setError((e as Error).message); } };
  const decks = (l.data?.mine ?? []).filter((d) => d.movable);
  return <Panel tall open title="Choose decks" onClose={onClose} foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!l.data} onClick={() => void save()}>Done</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <Pick label="Search decks" groups={[{folders: [], decks}]} value={v} onChange={setV} />}</Panel>;
}
export function MoveDeck({deck, now, onClose, onDone}: {deck: string; now: string | null; onClose: () => void; onDone: () => void}) {
  const l = useDecks();
  const [v, setV] = useState(now);
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState('');
  if (naming) return <NewFolder deck={deck} onClose={onClose} onDone={onDone} />;
  const save = async () => { try { if (v !== now) await api(`/api/decks/${deck}/folder`, 'PUT', {folder: v}); onDone(); } catch (e) { setError((e as Error).message); } };
  const row = (id: string | null, name: string) => <label className="pick-row" key={id ?? ''}>{id && <FolderIcon />}<span className="grow"><b>{name}</b></span><input type="radio" name="folder" checked={v === id} onChange={() => setV(id)} /></label>;
  return <Panel open title="Move to folder" onClose={onClose} foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!l.data} onClick={() => void save()}>Done</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <div className="rows" role="radiogroup" aria-label="Folder">{l.data.folders.filter((f) => f.own).map((f) => row(f.id, f.name))}{row(null, 'No folder')}
      <button type="button" className="pick-row link" onClick={() => setNaming(true)}><Icon data={Plus} size={22} />New folder</button></div>}</Panel>;
}
