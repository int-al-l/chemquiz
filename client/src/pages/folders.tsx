import {copyText} from '../copy.ts';
import {say} from '../toast.tsx';
import {CoverPicker} from '../CoverPicker.tsx';
import {PaceWindow, askNow} from './pace.tsx';
import type {Ask as Asking} from './pace.tsx';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {useContext, useEffect, useRef, useState} from 'react';
import {Navigate, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {Copy, Ellipsis, Plus, Share} from '../icons.ts';
import {api} from '../api.ts';
import type {ApiError, DeckBrief, FolderFull, Stats} from '../api.ts';
import {useWide, Ask, Failed, FolderIcon, IconButton, InFrame, Main, Page, Panel, Pick, Second, SendLink, StatsLine, Toggle, Veil, Waiting, decksN, signIn, useDecks, useProgress, useSession, soft} from '../ui.tsx';
import {DeckActions, List, Mine, Other} from './decks.tsx';
import {Facts} from './catalog.tsx';
import {TagPick, TagsWindow} from './tags.tsx';
import type {Tag} from '../../../shared/tags.ts';
import {above, retreat} from '../trail.ts';
import {useGuide} from '../guide.tsx';
import {sayDeleted, ExploreLine, LinkLine, takeOut, useBase, useGroupsChanged} from './group-parts.tsx';
import {AddWindow} from './groups.tsx';
import {ToGroup, ToGroupLine} from './to-group.tsx';
import {Qr} from '../qr.tsx';

const useFolder = () => { const {id} = useParams(); const {lang} = useI18n(); return useProgress<FolderFull>(`/api/folders/${id}`, lang + id); };
const Row = ({d, mark}: {d: DeckBrief & {stats?: Stats | null}; mark?: 'new' | 'gone'}) => (d.stats ? <Mine d={{...d, ...d.stats}} mark={mark} /> : <Other d={d} mark={mark} />);
const Title = ({icon, name, children}: {icon: number | string; name: string; children: React.ReactNode}) => <span className="deck-title"><FolderIcon icon={icon} size={64} /><span><span className="t">{soft(name)}</span>{children}</span></span>;

import {CoursePanel} from './course.tsx';
export function Folder() {
  const [guided,setGuided]=useState(false);
  const l = useFolder();
  const list = useContext(List);
  const f = l.data;
  const {user, online} = useSession();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'share' | 'menu' | 'decks' | 'name' | 'delete' | 'signin' | 'signin-study' | 'add' | 'group' | 'tags'>('');
  const base = useBase();
  const [p, setP] = useSearchParams();
  const again = () => { setPanel(''); l.again(); list?.again(); };
  useGroupsChanged(again);
  const place = f?.group, here = !!place && place.role !== 'member';
  useEffect(() => { if (!place) return; const t = setInterval(() => { if (!document.hidden) l.again(); }, 10_000); return () => clearInterval(t); }, [place?.id]);
  const [ask, setAsk] = useState<Asking | null>(null);
  const loc = useLocation();
  useEffect(() => { const a = (loc.state as {ask?: Asking} | null)?.ask; if (a) { setAsk(a); go(loc.pathname + loc.search, {replace: true, state: null}); } }, [loc.state]);
  const save = async (on: boolean, then = false) => {
    // The button and the number change at once and go back if the server refuses.
    const was = f!, before = list?.data, step = on ? 1 : -1;
    l.setData({...was, saved: on, saves: was.public ? Math.max(0, was.saves + step) : 0});
    if (list && before) list.setData({...before, folders: on ? before.folders : before.folders.filter((x) => x.id !== was.id), exploreFolders: before.exploreFolders.map((x) => (x.id === was.id ? {...x, saved: on, saves: Math.max(0, x.saves + step)} : x))});
    try { await api(`/api/folders/${f!.id}/saved`, on ? 'PUT' : 'DELETE', {}); if (on) { g.end(); setAsk(askNow(user, then)); } } catch (e) { l.setData(was); if (list && before) list.setData(before); throw e; } finally { l.again(); list?.again(); } };
  // The guide to the first deck: a folder of the catalogue is saved as a deck is, then its own window goes on.
  const g = useGuide();
  useEffect(() => {
    if (!f || g.replay) return;
    if (g.step === 'a-decks' && !f.own && !f.saved && !f.group) g.go('a-save');
    if (g.step === 'c-decks' && f.pace) g.go('c-row');
  }, [f?.id, g.step]);
  // Back from the sign-in: the folder is saved by itself.
  useEffect(() => { if (user && f && p.get('save')) { setP({}, {replace: true}); if (!f.own && !f.saved && !f.group) void save(true); } }, [user, f?.id]);
  if (!f || l.error?.status === 404) return <Page wide back={base || '/decks'} title="">{l.error ? <Failed list={base ? '/groups' : '/decks'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  // A folder of a group works for its people as an own one: its number can stand over the numbers of decks.
  const mine = f.own || !!place;
  const total = f.decks.reduce((n, d) => n + d.total, 0);
  const sum = (k: 'learned' | 'learning' | 'due') => f.decks.reduce((n, d) => n + (d.stats?.[k] ?? 0), 0);
  const to = `/study?folder=${f.id}`, each = `/f/${f.id}/new-cards`, p0 = f.pace;
  // Numbers of single decks of a saved folder are changed one by one again.
  const change = (then: boolean) => (!mine && !p0!.n && p0!.sum ? go(each, {state: {then}}) : setAsk(then && !mine ? askNow(user, true) : {how: false, then}));
  const study = () => (!user ? setPanel('signin-study') : !p0 ? void save(true, true) : guided || p0.n || p0.sum ? go(to) : change(true));
  const pace = async (n: number) => { await api(`/api/folders/${f.id}/pace`, 'PUT', {n}); if (ask?.then && (n || (mine && p0!.sum))) return void go(to); setAsk(null); l.again(); list?.again(); };
  return <Page wide className="deck-page folder-page" back={() => retreat(go, above(loc.pathname, base || '/decks'))} title={<Title icon={f.icon} name={f.name}>{mine && total > 0 ? <StatsLine s={{total, learned: sum('learned'), learning: sum('learning'), due: sum('due')}} /> : <Facts count={decksN(f.decks.length)} author={mine ? undefined : f.author} more="decks" ours={f.ours} saves={f.saves} />}{mine && total > 0 && (f.ours || f.saves > 0) && <Facts count="" ours={f.ours} saves={f.saves} />}</Title>}
    right={here ? <span className="acts"><button className="link" title={tr('Add deck', 'Добавить колоду')} onClick={() => setPanel('add')}><Icon data={Plus} size={18} /><span className="act-word">{tr('Add deck', 'Добавить колоду')}</span></button><span className="menu-wrap"><IconButton label={tr("More", "Ещё")} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className="menu wide-menu" aria-label={tr("Folder menu", "Меню папки")}><button type="button" onClick={() => setPanel('name')}>{tr("Edit", "Изменить")}</button>
        {place.role === 'owner' && <ExploreLine url={`/api/folders/${f.id}`} on={f.public} onAsk={() => setPanel('tags')} onOff={() => l.setData({...f, public: false})} again={l.again} />}
        <button type="button" className="danger" onClick={() => { setPanel(''); void takeOut(place, 'folder', f.id, () => { list?.again(); go(base || '/decks', {replace: true}); }, tr('Folder deleted', 'Папка удалена')); }}>{tr("Delete", "Удалить")}</button></nav></>}</span></span>
      : f.own ? <span className="acts"><button className="link" title={tr("Share", "Поделиться")} onClick={() => setPanel('share')}><Icon data={Share} size={18} /><span className="act-word">{tr("Share", "Поделиться")}</span></button><span className="menu-wrap"><IconButton label={tr("More", "Ещё")} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className="menu" aria-label={tr("Folder menu", "Меню папки")}><button type="button" onClick={() => setPanel('decks')}>{tr("Choose decks", "Выбрать колоды")}</button><button type="button" onClick={() => setPanel('name')}>{tr("Edit", "Изменить")}</button>{f.decks.length > 0 && <ToGroupLine onClick={() => setPanel('group')} />}<button type="button" className="danger" onClick={() => setPanel('delete')}>{tr("Delete", "Удалить")}</button></nav></>}</span></span>
      : !place && <span className="acts"><span className="menu-wrap"><IconButton label={tr("More", "Ещё")} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className="menu" aria-label={tr("Folder menu", "Меню папки")}><LinkLine path={`/f/${f.id}`} onDone={() => setPanel('')} />{!!user && <ToGroupLine onClick={() => setPanel('group')} />}{f.saved && <button type="button" onClick={() => setPanel('name')}>{tr('Edit', 'Изменить')}</button>}</nav></>}</span></span>}>
    {f.changes && <div className="update-bar"><span>{tr("Update available", "Доступно обновление")}</span><button type="button" onClick={() => go(`/f/${f.id}/changes`)}>{tr("View changes", "Посмотреть изменения")}</button></div>}
    <CoursePanel key={f.id} path={'/f/'+f.id} onMode={setGuided}/>
    {(!mine || f.decks.length > 0) && <DeckActions key={f.id} item={f} total={total} onInfo={() => setAsk({how: true, only: true})} onPace={() => change(false)} onStudy={study} onSave={save} onSignIn={() => setPanel('signin')} />}
    {f.decks.length ? <div className="grid3">{f.decks.map((d) => <Row key={d.id} d={d} />)}</div>
      : <div className="center"><FolderIcon icon={f.icon} size={112} /><h2>{tr("No decks yet", "Пока нет колод")}</h2>{here && <Main onClick={() => setPanel('add')}>{tr('Add deck', 'Добавить колоду')}</Main>}{f.own && <Main onClick={() => setPanel('decks')}>{tr("Choose decks", "Выбрать колоды")}</Main>}</div>}
    {panel === 'group' && <ToGroup kind="folder" id={f.id} own={f.own} here={[]} onClose={() => setPanel('')} onDone={() => {}} />}
    <ShareWindow open={panel === 'share'} kind="folder" path={`/f/${f.id}`} api={`/api/folders/${f.id}`} isPublic={f.public} tags={f.tags} onClose={() => setPanel('')} onChange={(v, tags) => l.setData({...f, public: v, tags})} again={l.again} />
    {here && <TagsWindow open={panel === 'tags'} url={`/api/folders/${f.id}`} tags={f.tags} onClose={() => setPanel('')} onDone={(tags) => { l.setData({...f, public: true, tags}); setPanel(''); }} />}
    {ask && p0 && f.decks.length > 0 && <PaceWindow key={String(ask.only)} ask={ask} what={{kind: mine ? 'own' : 'folder', n: p0.n, brings: p0.n || p0.sum, perDay: p0.perDay, total, sum: p0.sum, sample: f.sample}} onClose={() => setAsk(null)} onSave={pace} onEach={mine ? undefined : () => go(each, {state: {then: ask.then}})} />}
    {panel === 'add' && place && <AddWindow g={place} folder={f.id} onClose={() => setPanel('')} again={again} />}
    {panel === 'decks' && <ChooseDecks folder={f} onClose={() => setPanel('')} onDone={again} />}
    {panel === 'name' && <NameWindow title={tr("Edit folder", "Изменить папку")} button={tr("Save", "Сохранить")} initial={f.icon} name={f.name} onClose={() => setPanel('')} onSave={async (name, icon) => { await api(`/api/folders/${f.id}`, 'PUT', {name, icon}); again(); }} />}
    <Panel open={panel === 'signin' || panel === 'signin-study'} title={panel === 'signin-study' ? tr('Sign in to study', 'Войдите, чтобы учить') : tr("Sign in to save decks", "Войдите, чтобы сохранять колоды")} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/f/${f.id}?save=1`)}>{tr("Continue with Odan", "Войти через Odan")}</Main></Panel>
    <Ask open={panel === 'delete'} title={tr("Delete folder?", "Удалить папку?")} note={tr("Decks will stay", "Колоды сохранятся")} yes={tr("Delete", "Удалить")} no={tr("Cancel", "Отмена")} onNo={() => setPanel('')} onYes={async () => { await api(`/api/folders/${f.id}`, 'DELETE', {}); list?.again(); go('/decks', {replace: true}); sayDeleted(tr('Folder deleted', 'Папка удалена'), `/api/folders/${f.id}`); }} />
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
  if (!f) return <Page wide back="/decks" title="">{l.error ? <Failed list="/decks" error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const back = `/f/${f.id}`;
  if (!f.changes) return <Navigate to={back} replace />;
  const {added, removed, decks} = f.changes;
  const update = async () => {
    setError('');
    try { await api(`/api/folders/${f.id}/update`, 'POST', {decks}); list?.again(); go(back, {replace: true}); }
    catch (e) { setError(currentLabels().errorText(e as ApiError)); l.again(); }
  };
  const foot = <div className="foot two">{error && <p className="error" role="alert">{error}</p>}<Second onClick={() => go(back, {replace: true})}>{tr("Not now", "Позже")}</Second><Main disabled={!online} onClick={() => void update()}>{tr("Update", "Обновить")}</Main></div>;
  return <Page wide className="deck-page folder-page changes" back={back} title={<Title icon={f.icon} name={f.name}><small>{tr("by", "Автор —")} {f.author}</small></Title>}>
    <div className="grid3">{added.map((d) => <Row key={d.id} d={d} mark="new" />)}{f.decks.filter((d) => !removed.includes(d.id)).map((d) => <Row key={d.id} d={d} />)}{f.decks.filter((d) => removed.includes(d.id)).map((d) => <Row key={d.id} d={d} mark="gone" />)}</div>
    {inFrame && <span className="grow" />}{foot}
  </Page>;
}

// ---- windows
/** A deck and a folder open by their link; a quiz is seen by others only while it is in Explore. */
export function ShareWindow({open, kind = 'deck', ready = true, path, api: url, isPublic, tags, linked = true, inGroups, onClose, onChange, onLinked, again}: {open: boolean; kind?: 'deck' | 'folder' | 'quiz'; ready?: boolean; path: string; api: string; isPublic: boolean; tags: Tag[]; /** Only a quiz can be closed to those who have the link. */ linked?: boolean; inGroups?: boolean; onClose: () => void; onChange: (v: boolean, tags: Tag[]) => void; onLinked?: (v: boolean) => void; again: () => void}) {
  const [copied, setCopied] = useState(false);
  const wide = useWide();
  const link = location.origin + path, closed = kind === 'quiz' && !isPublic && !linked;
  const found = {deck: tr("Anyone can find it", "Колоду может найти любой пользователь"), folder: tr("Anyone can find it", "Папку может найти любой пользователь"), quiz: tr("Anyone can find it", "Квиз может найти любой пользователь")}[kind];
  const byLink = tr("Only people with the link", "Доступ только по ссылке"), unready = tr("Add a quiz name and finish at least one question", "Добавьте название квиза и закончите хотя бы один вопрос");
  const line = (name: string, note: string, checked: boolean, disabled: boolean, onChange: (v: boolean) => void) => <div className="line top-line"><span><b>{name}</b>{note && <small>{note}</small>}</span><Toggle label={name} checked={checked} disabled={disabled} onChange={onChange} /></div>;
  // One after another: with quick presses the last one has to be the last on the server too.
  const queue = useRef(Promise.resolve());
  const send = (what: 'public' | 'link', body: object) => { queue.current = queue.current.then(async () => { try { await api(`${url}/${what}`, 'PUT', body); } catch { again(); } }); };
  // Nothing is shown in Explore without a tag. With no tag left the old ones stand until the window is closed.
  const [picked, setPicked] = useState(tags), [choosing, setChoosing] = useState(false), on = isPublic || choosing;
  useEffect(() => { if (open) { setPicked(tags); setChoosing(false); } }, [open]);
  const hide = () => { setChoosing(false); if (isPublic) { onChange(false, tags); send('public', {public: false}); } };
  const show = (list: Tag[]) => { setPicked(list); setChoosing(!list.length); if (list.length) { onChange(true, list); send('public', {public: true, tags: list}); } };
  const close = () => { if (on && !picked.length) hide(); onClose(); };
  // In a low window the tags come in sight when the switch is pressed.
  const tagBox = useRef<HTMLDivElement>(null);
  useEffect(() => { if (choosing) tagBox.current?.scrollIntoView({block: 'nearest'}); }, [choosing]);
  return <Panel open={open} kind="share-window" title={tr("Share", "Поделиться")} onClose={close}>
    {wide && !closed && <Qr text={link} label={tr('QR code of the link', 'QR-код ссылки')} />}
    <input className="field" readOnly aria-label={tr("Link", "Ссылка")} value={link} onFocus={(e) => e.target.select()} />
    <Main disabled={closed} onClick={async () => { if (!await copyText(link)) return say(tr('Could not copy', 'Не удалось скопировать')); setCopied(true); setTimeout(() => setCopied(false), 2000); }}><Icon data={Copy} size={18} />{copied ? tr("Copied", "Ссылка скопирована") : tr("Copy link", "Скопировать ссылку")}</Main>
    <SendLink url={link} disabled={closed} />
    {onLinked && line(tr('Access by the link', 'Доступ по ссылке'), !ready ? unready : isPublic || linked ? '' : inGroups ? tr('Only you and your groups can see the quiz', 'Квиз видите только вы и ваши группы') : tr('Only you can see the quiz', 'Квиз видите только вы'), isPublic || linked, !ready || isPublic, (v) => { onLinked(v); send('link', {linked: v}); })}
    {line(tr("Show in Explore", "Показывать в каталоге"), on ? (picked.length ? found : tr('Pick at least one tag', 'Выберите хотя бы один тег')) : onLinked ? '' : byLink, on, !ready, (v) => (v ? show(picked) : hide()))}
    {on && <div ref={tagBox}><TagPick value={picked} onChange={show} /></div>}
  </Panel>;
}
function NameWindow({initial = 29, title, button, name = '', onClose, onSave}: {title: string; button: string; initial?: number | string; name?: string; onClose: () => void; onSave: (name: string, icon: number | string) => Promise<void>}) {
  const [icon, setIcon] = useState(initial);
  const [v, setV] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setError(''); try { await onSave(v.trim(), icon); } catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); } };
  return <Panel open title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); if (v.trim() && !busy) void save(); }}>
    <div className="cover-name"><CoverPicker value={icon} onChange={setIcon} /><input className="field" data-first maxLength={80} placeholder={tr("Name", "Название")} aria-label={tr("Name", "Название")} value={v} onChange={(e) => setV(e.target.value)} /></div>
    {error && <p className="error" role="alert">{error}</p>}<Main disabled={!v.trim() || busy} onClick={() => void save()}>{button}</Main></form></Panel>;
}
export const NewFolder = ({deck, onClose, onDone}: {deck?: string; onClose: () => void; onDone: (id: string) => void}) =>
  <NameWindow title={tr("New folder", "Новая папка")} button={tr("Create", "Создать")} onClose={onClose} onSave={async (name, icon) => onDone((await api<{id: string}>('/api/folders', 'POST', {name, icon, ...(deck ? {deck} : {})})).id)} />;

function ChooseDecks({folder, onClose, onDone}: {folder: FolderFull; onClose: () => void; onDone: () => void}) {
  const l = useDecks();
  const [v, setV] = useState(() => folder.decks.map((d) => d.id));
  const [error, setError] = useState('');
  const save = async () => { try { await api(`/api/folders/${folder.id}/decks`, 'PUT', {decks: v}); onDone(); } catch (e) { setError(currentLabels().errorText(e as Error)); } };
  const decks = (l.data?.mine ?? []).filter((d) => d.movable);
  return <Panel tall open title={tr("Choose decks", "Выбрать колоды")} onClose={onClose} foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!l.data} onClick={() => void save()}>{tr("Done", "Готово")}</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <Pick label={tr("Search decks", "Поиск колод")} groups={[{folders: [], decks}]} value={v} onChange={setV} />}</Panel>;
}
export function MoveDeck({deck, now, onClose, onDone}: {deck: string; now: string | null; onClose: () => void; onDone: () => void}) {
  const l = useDecks();
  const [v, setV] = useState(now);
  const [naming, setNaming] = useState(false);
  const [error, setError] = useState('');
  if (naming) return <NewFolder deck={deck} onClose={onClose} onDone={onDone} />;
  const save = async () => { try { if (v !== now) await api(`/api/decks/${deck}/folder`, 'PUT', {folder: v}); onDone(); } catch (e) { setError(currentLabels().errorText(e as Error)); } };
  const row = (id: string | null, name: string, icon?: number | string) => <label className="pick-row" key={id ?? ''}>{id && <FolderIcon icon={icon} />}<span className="grow"><b>{soft(name)}</b></span><input type="radio" name="folder" checked={v === id} onChange={() => setV(id)} /></label>;
  return <Panel open title={tr("Move to folder", "Переместить в папку")} onClose={onClose} foot={<>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!l.data} onClick={() => void save()}>{tr("Done", "Готово")}</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <div className="rows" role="radiogroup" aria-label={tr("Folder", "Папка")}>{l.data.folders.filter((f) => f.own).map((f) => row(f.id, f.name, f.icon))}{row(null, tr("No folder", "Без папки"))}
      <button type="button" className="pick-row link" onClick={() => setNaming(true)}><Icon data={Plus} size={22} />{tr("New folder", "Новая папка")}</button></div>}</Panel>;
}
