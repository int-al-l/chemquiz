// Groups and classes: the list, the page of a group, joining by a code or a link.
import {useContext, useEffect, useState} from 'react';
import {Link, Navigate, Outlet, useLocation, useMatch, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import {api} from '../api.ts';
import type {AllDecks, AllTests, GroupBrief, GroupFull, GroupKind, Invite, Person, Progress, Role, StudentProgress} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {Cap, ChevronLeft, ChevronRight, Copy, Ellipsis, Folder as FolderPic, Layers, PersonPlus, Persons, Plus, Sheet} from '../icons.ts';
import {say} from '../toast.tsx';
import {Ask, Avatar, DeckIcon, Failed, FolderIcon, IconButton, InFrame, Main, Page, Panel, Second, TopBar, Waiting, cards, decksN, signIn, useLoad, useSession, useWide} from '../ui.tsx';
import {GroupList, isClass, roleName, run, useGroupsChanged} from './group-parts.tsx';
import './groups.css';

const useGroups = () => useLoad(() => api<{groups: GroupBrief[]}>('/api/groups'), 'groups');
const sizeOf = (g: {kind: string; people: number}) => (isClass(g) ? `${tr('Class', 'Класс')} · ${currentLabels().students(g.people)}` : `${tr('Group', 'Группа')} · ${currentLabels().people(g.people)}`);
const GroupIcon = ({kind, size = 44}: {kind: GroupKind; size?: number}) => <span className="deck-icon group-icon" style={{width: size, height: size}}><Icon data={kind === 'class' ? Cap : Persons} size={Math.round(size * .55)} /></span>;
const Row = ({g, on}: {g: GroupBrief; on?: boolean}) => <Link className={`side-deck ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} to={`/groups/${g.id}`}><GroupIcon kind={g.kind} /><span className="grow"><b>{g.name}</b><small>{sizeOf(g)}</small></span></Link>;

function SignedOut() {
  const {online} = useSession();
  return <Page title={tr('Groups', 'Группы')} back="/"><div className="center"><GroupIcon kind="group" size={96} /><h2>{tr('Sign in to use groups', 'Войдите, чтобы пользоваться группами')}</h2><Main disabled={!online} onClick={() => signIn()}>{tr('Continue with Odan', 'Войти через Odan')}</Main></div></Page>;
}
function JoinCreate({again}: {again: () => void}) {
  const [open, setOpen] = useState<'' | 'join' | 'create'>('');
  return <><div className="two join-create"><Second onClick={() => setOpen('join')}>{tr('Join', 'Вступить')}</Second><Main onClick={() => setOpen('create')}>{tr('Create', 'Создать')}</Main></div>
    {open === 'join' && <JoinWindow onClose={() => setOpen('')} again={again} />}{open === 'create' && <CreateWindow onClose={() => setOpen('')} again={again} />}</>;
}

/** On a computer the list of groups stays on the left. */
export function GroupsFrame() {
  const {user} = useSession(), wide = useWide();
  if (!user) return <SignedOut />;
  return wide ? <Frame /> : <Outlet />;
}
function Frame() {
  const l = useGroups();
  const go = useNavigate();
  const id = useMatch('/groups/:id/*')?.params.id;
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label={tr('Groups', 'Группы')}>
    <div className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={() => go('/')} /><h1>{tr('Groups', 'Группы')}</h1></div>
    <JoinCreate again={l.again} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : l.data.groups.map((g) => <Row key={g.id} g={g} on={g.id === id} />)}</div></nav>
    <InFrame.Provider value><GroupList.Provider value={{again: l.again}}><Outlet context={l.data?.groups} /></GroupList.Provider></InFrame.Provider></div></div>;
}
export function Groups() {
  const frame = useContext(InFrame);
  const l = useGroups();
  const list = l.data?.groups;
  const none = <div className="center"><h2>{tr('No groups yet', 'Пока нет групп')}</h2></div>;
  if (frame) return list?.length ? <Navigate to={`/groups/${list[0].id}`} replace /> : <section className="pane">{list && none}</section>;
  return <Page className="tests" title={tr('Groups', 'Группы')} back="/"><JoinCreate again={l.again} />
    {l.error && !list ? <Failed error={l.error} again={l.again} /> : !list ? <Waiting slow={l.slow} /> : list.length ? <div className="test-rows">{list.map((g) => <Row key={g.id} g={g} />)}</div> : none}</Page>;
}

type Tab = 'materials' | 'people' | 'progress';
export function Group() {
  const {g: id} = useParams();
  const {lang} = useI18n();
  const l = useLoad(() => api<GroupFull>(`/api/groups/${id}`), `${lang}${id}`);
  const list = useContext(GroupList);
  const go = useNavigate();
  const loc = useLocation();
  const [p, setP] = useSearchParams();
  const [panel, setPanel] = useState<'' | 'invite' | 'menu' | 'name' | 'delete' | 'leave' | 'add'>('');
  const [person, setPerson] = useState<Person | null>(null);
  const [student, setStudent] = useState<number | null>(null);
  const again = () => { l.again(); list?.again(); };
  useGroupsChanged(again);
  // What other people do is seen without reloading the page.
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) l.again(); }, 10_000); return () => clearInterval(t); }, []);
  useEffect(() => { setPanel(''); setPerson(null); setStudent(null); }, [id]);
  useEffect(() => { if ((loc.state as {invite?: boolean} | null)?.invite) { setPanel('invite'); go(loc.pathname, {replace: true, state: null}); } }, [loc.state]);
  const g = l.data;
  if (!g || (l.error?.status === 404)) return <Page back="/groups" title="">{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const edit = g.role !== 'member', cls = isClass(g), url = `/api/groups/${g.id}`;
  const tabs: [Tab, string][] = [['materials', tr('Materials', 'Материалы')], ['people', cls ? tr('People', 'Люди') : tr('Members', 'Участники')], ...(cls && edit ? [['progress', tr('Progress', 'Прогресс')] as [Tab, string]] : [])];
  const tab = tabs.find(([v]) => v === p.get('tab'))?.[0] ?? 'materials';
  const leave = async (method: 'POST' | 'DELETE') => { if (await run(() => api(method === 'POST' ? `${url}/leave` : url, method, {}))) { list?.again(); go('/groups', {replace: true}); } };
  return <Page wide className="group-page" back="/groups" title={<span className="deck-title"><span><span className="t">{g.name}</span><small>{sizeOf(g)}</small></span></span>}
    right={<span className="acts">{edit && <IconButton label={tr('Invite', 'Пригласить')} icon={PersonPlus} onClick={() => setPanel('invite')} />}<span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><button type="button" className="veil" aria-label={tr('Close menu', 'Закрыть меню')} onClick={() => setPanel('')} /><nav className="menu" aria-label={tr('Group menu', 'Меню группы')}>
        {g.role === 'owner' ? <><button type="button" onClick={() => setPanel('name')}>{tr('Rename', 'Переименовать')}</button><button type="button" className="danger" onClick={() => setPanel('delete')}>{cls ? tr('Delete class', 'Удалить класс') : tr('Delete group', 'Удалить группу')}</button></>
          : <button type="button" className="danger" onClick={() => setPanel('leave')}>{cls ? tr('Leave class', 'Выйти из класса') : tr('Leave group', 'Выйти из группы')}</button>}</nav></>}</span></span>}>
    <div className="seg" role="radiogroup" aria-label={tr('Sections', 'Разделы')}>{tabs.map(([v, name]) => <button type="button" key={v} role="radio" aria-checked={v === tab} onClick={() => setP(v === 'materials' ? {} : {tab: v}, {replace: true})}>{name}</button>)}</div>
    <div className="group-body">
      {tab === 'materials' && <Materials g={g} onAdd={edit ? () => setPanel('add') : undefined} />}
      {tab === 'people' && <>{edit && <Second onClick={() => setPanel('invite')}><Icon data={PersonPlus} size={20} />{tr('Invite', 'Пригласить')}</Second>}
        <div className="group-grid">{g.members.map((m) => { const own = g.role === 'owner' && !m.you, body = <><Avatar n={m.avatar} /><span className="grow"><b>{m.name}</b>{m.you && <small>{tr('You', 'Вы')}</small>}</span><small>{roleName(g.kind, m.role)}</small>{own && <Icon data={ChevronRight} size={18} />}</>;
          return own ? <button type="button" className="deck" key={m.id} onClick={() => setPerson(m)}>{body}</button> : <div className="deck" key={m.id}>{body}</div>; })}</div></>}
      {tab === 'progress' && <ClassProgress id={g.id} onOpen={setStudent} />}</div>
    {panel === 'invite' && <InviteWindow g={g} onClose={() => setPanel('')} again={l.again} />}
    {panel === 'add' && <AddWindow g={g} onClose={() => setPanel('')} again={again} />}
    {panel === 'name' && <NameOnly title={tr('Rename', 'Переименовать')} button={tr('Save', 'Сохранить')} name={g.name} onClose={() => setPanel('')} onSave={async (name) => { await api(url, 'PATCH', {name}); setPanel(''); again(); }} />}
    <Ask open={panel === 'delete'} title={tr(`Delete ${g.name}?`, `Удалить «${g.name}»?`)} note={tr('Its materials will move to your Library.', 'Материалы перейдут в вашу библиотеку.')} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => void leave('DELETE')} />
    <Ask open={panel === 'leave'} title={tr(`Leave ${g.name}?`, `Выйти из «${g.name}»?`)} note={cls ? tr('Materials of the class will leave your Library. Your progress is kept.', 'Материалы класса пропадут из вашей библиотеки. Прогресс сохранится.') : tr('Materials of the group will leave your Library. Your progress is kept.', 'Материалы группы пропадут из вашей библиотеки. Прогресс сохранится.')}
      yes={tr('Leave', 'Выйти')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => void leave('POST')} />
    {person && <PersonWindow g={g} m={person} onClose={() => setPerson(null)} onDone={() => { setPerson(null); again(); }} />}
    {student !== null && <Student group={g.id} id={student} onClose={() => setStudent(null)} />}
  </Page>;
}

function Materials({g, onAdd}: {g: GroupFull; onAdd?: () => void}) {
  const to = `/groups/${g.id}`, inside = new Set(g.folders.flatMap((f) => f.decks)), decks = g.decks.filter((d) => !inside.has(d.id));
  const by = (x: {by?: string}) => (x.by ? ` · ${tr('by', 'автор')} ${x.by}` : '');
  const section = (title: string, rows: React.ReactNode[]) => rows.length > 0 && <section><h2 className="section">{title}</h2><div className="group-grid">{rows}</div></section>;
  return <>{onAdd && <Second onClick={onAdd}><Icon data={Plus} size={20} />{tr('Add', 'Добавить')}</Second>}
    {g.folders.length + g.decks.length + g.quizzes.length ? <>
      {section(tr('Folders', 'Папки'), g.folders.map((f) => <Link className="deck" key={f.id} to={`${to}/f/${f.id}`}><FolderIcon icon={f.icon} /><span className="grow"><b>{f.name}</b><small>{decksN(f.decks.length)}</small></span></Link>))}
      {section(tr('Decks', 'Колоды'), decks.map((d) => <Link className="deck" key={d.id} to={`${to}/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><b>{d.name}</b><small>{cards(d.total)}{by(d)}</small></span></Link>))}
      {section(tr('Quizzes', 'Квизы'), g.quizzes.map((q) => <Link className="deck" key={q.id} to={`${to}/q/${q.id}`}><DeckIcon icon={TEST_ICON} /><span className="grow"><b>{q.name || tr('New quiz', 'Новый квиз')}</b><small>{currentLabels().questions(q.total)}{by(q)}</small></span></Link>))}</>
      : <div className="center"><h2>{tr('Nothing here yet', 'Здесь пока пусто')}</h2></div>}</>;
}

function ClassProgress({id, onOpen}: {id: string; onOpen: (id: number) => void}) {
  const l = useLoad(() => api<Progress>(`/api/groups/${id}/progress`), id);
  const d = l.data;
  if (!d) return l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />;
  if (!d.students.length) return <div className="center"><h2>{tr('No students yet', 'Пока нет учеников')}</h2></div>;
  return <div className="group-grid">{d.students.map((s) => <button type="button" className="deck" key={s.id} onClick={() => onOpen(s.id)}><Avatar n={s.avatar} /><span className="grow"><b>{s.name}</b>
    <small>{tr(`${s.learned} / ${cards(d.cards)} learned`, `Выучено ${s.learned} / ${cards(d.cards)}`)} · {s.last ? currentLabels().ago(s.last) : tr('not started', 'ещё не начато')}</small><Track n={s.learned} of={d.cards} /></span></button>)}</div>;
}
const Track = ({n, of}: {n: number; of: number}) => <span className="bar"><i style={{width: `${of ? 100 * n / of : 0}%`}} /></span>;
function Student({group, id, onClose}: {group: string; id: number; onClose: () => void}) {
  const {lang} = useI18n();
  const l = useLoad(() => api<StudentProgress>(`/api/groups/${group}/progress/${id}`), `${group}${id}${lang}`);
  const d = l.data;
  return <Panel open tall kind="group-window" title={d?.name ?? ''} onClose={onClose}>{!d ? l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />
    : !d.decks.length && !d.quizzes.length ? <div className="center"><h2>{tr('No materials yet', 'Материалов пока нет')}</h2></div> : <div className="group-rows">
      {d.decks.map((x) => <div className="group-row" key={x.id}><DeckIcon icon={x.icon} size={44} /><span className="grow"><b>{x.name}</b><small>{tr(`${x.learned} / ${cards(x.total)} learned`, `Выучено ${x.learned} / ${cards(x.total)}`)}</small><Track n={x.learned} of={x.total} /></span></div>)}
      {d.quizzes.map((x) => <div className="group-row" key={x.id}><DeckIcon icon={TEST_ICON} size={44} /><span className="grow"><b>{x.name}</b><small>{x.best ? tr(`Best result ${x.best.right} / ${x.best.total}`, `Лучший результат ${x.best.right} / ${x.best.total}`) : tr('Not played', 'Ещё не пройден')}</small><Track n={x.best?.right ?? 0} of={x.best?.total ?? 1} /></span></div>)}</div>}</Panel>;
}

// ---- windows
const Option = ({on, icon, title, note, onClick, blue}: {on?: boolean; icon?: string; title: string; note?: string; onClick: () => void; blue?: boolean}) => <button type="button" className="group-option" aria-pressed={on} onClick={onClick}>
  {icon && <span className={`deck-icon ${blue ? 'group-icon' : 'plain-icon'}`} style={{width: 44, height: 44}}><Icon data={icon} size={24} /></span>}<span className="grow"><b>{title}</b>{note && <small>{note}</small>}</span></button>;
function NameOnly({title, button, name = '', before, onClose, onSave}: {title: string; button: string; name?: string; before?: React.ReactNode; onClose: () => void; onSave: (name: string) => Promise<void>}) {
  const [v, setV] = useState(name), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { if (!v.trim() || busy) return; setBusy(true); setError(''); try { await onSave(v.trim()); } catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); } };
  return <Panel open kind="group-window" title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void save(); }}>{before}
    <input className="field" autoFocus={!before} maxLength={80} placeholder={tr('Name', 'Название')} aria-label={tr('Name', 'Название')} value={v} onChange={(e) => setV(e.target.value)} />
    {error && <p className="error" role="alert">{error}</p>}<Main disabled={!v.trim() || busy} onClick={() => void save()}>{button}</Main></form></Panel>;
}
function CreateWindow({onClose, again}: {onClose: () => void; again: () => void}) {
  const [kind, setKind] = useState<GroupKind>('group');
  const go = useNavigate();
  return <NameOnly title={tr('Create', 'Создать')} button={tr('Create', 'Создать')} onClose={onClose} onSave={async (name) => { const {id} = await api<{id: string}>('/api/groups', 'POST', {name, kind}); again(); onClose(); go(`/groups/${id}`, {state: {invite: true}}); }}
    before={<><Option blue on={kind === 'group'} icon={Persons} title={tr('Group', 'Группа')} note={tr('Create and study together', 'Вместе создавать и учить')} onClick={() => setKind('group')} />
      <Option blue on={kind === 'class'} icon={Cap} title={tr('Class', 'Класс')} note={tr('See how students are doing', 'Видеть успехи учеников')} onClick={() => setKind('class')} /></>} />;
}
function InviteWindow({g, onClose, again}: {g: GroupFull; onClose: () => void; again: () => void}) {
  const link = `${location.origin}/g/${g.invite}`;
  const [role, setRole] = useState(g.joinRole);
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); say(tr('Copied', 'Скопировано')); } catch { /* it can be copied by hand */ } };
  const choose = async (joinRole: 'editor' | 'member') => { setRole(joinRole); if (await run(() => api(`/api/groups/${g.id}`, 'PATCH', {joinRole}))) again(); else setRole(role); };
  return <Panel open kind="group-window" title={tr('Invite', 'Пригласить')} onClose={onClose} foot={<Main onClick={onClose}>{tr('Done', 'Готово')}</Main>}>
    <div className="invite-code"><b>{g.invite}</b><IconButton label={tr('Copy code', 'Скопировать код')} icon={Copy} onClick={() => void copy(g.invite!)} /></div>
    <div className="invite-code link-line"><b>{link.replace(/^https?:\/\//, '')}</b><IconButton label={tr('Copy link', 'Скопировать ссылку')} icon={Copy} onClick={() => void copy(link)} /></div>
    {!isClass(g) && <section className="join-as"><h3>{tr('New people join as', 'Роль новых участников')}</h3><div className="seg" role="radiogroup" aria-label={tr('Role', 'Роль')}>{(['editor', 'member'] as const).map((r) => <button type="button" key={r} role="radio" aria-checked={role === r} onClick={() => void choose(r)}>{roleName(g.kind, r)}</button>)}</div></section>}
  </Panel>;
}
/** What is seen before joining. */
function InviteInfo({i, code, onDone}: {i: Invite; code: string; onDone: () => void}) {
  const go = useNavigate();
  const {online} = useSession();
  const [busy, setBusy] = useState(false);
  const cls = isClass(i);
  const join = async () => { setBusy(true); if (await run(() => api(`/api/invites/${code}`, 'POST', {}))) { say(tr('Joined', 'Вы вступили')); onDone(); go(`/groups/${i.id}`, {replace: true}); } setBusy(false); };
  return <><p className="invite-info">{[cls ? tr('Class', 'Класс') : tr('Group', 'Группа'), `${tr('by', 'владелец')} ${i.owner}`, cls ? currentLabels().students(i.people) : currentLabels().people(i.people)].join(' · ')}</p>
    {cls && <div className="teachers-see"><b>{tr('Teachers will see', 'Преподаватели увидят')}</b><p>{tr('Cards you learned, quiz results and last activity, only in this class.', 'Выученные карточки, результаты квизов и последнюю активность, только в этом классе.')}</p></div>}
    {i.joined ? <Main onClick={() => { onDone(); go(`/groups/${i.id}`, {replace: true}); }}>{tr('Open', 'Открыть')}</Main> : <Main disabled={busy || !online} onClick={() => void join()}>{cls ? tr('Join class', 'Вступить в класс') : tr('Join group', 'Вступить в группу')}</Main>}</>;
}
function JoinWindow({onClose, again}: {onClose: () => void; again: () => void}) {
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Invite | null>(null);
  const next = async () => { if (code.length !== 6 || busy) return; setBusy(true); setError(''); try { setFound(await api<Invite>(`/api/invites/${code}`)); } catch (e) { setError(currentLabels().errorText(e as Error)); } setBusy(false); };
  if (found) return <Panel open kind="group-window" title={found.name} onClose={onClose}><InviteInfo i={found} code={code} onDone={() => { onClose(); again(); }} /></Panel>;
  return <Panel open kind="group-window" title={tr('Join', 'Вступить')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void next(); }}>
    <input className="field code-field" autoFocus autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label={tr('Code', 'Код')} placeholder={tr('Code', 'Код')} value={code}
      onChange={(e) => { setError(''); const v = e.target.value, inLink = /\/g\/([a-z0-9]{6})/i.exec(v); setCode((inLink ? inLink[1] : v.replace(/[^a-z0-9]/gi, '').slice(0, 6)).toUpperCase()); }} />
    {error && <p className="error" role="alert">{error}</p>}<Main disabled={code.length !== 6 || busy} onClick={() => void next()}>{tr('Next', 'Далее')}</Main></form></Panel>;
}
/** The page of the link /g/CODE. A guest signs in and comes back here. */
export function JoinPage() {
  const code = useParams().code!.toUpperCase();
  const {user, online} = useSession();
  const l = useLoad(() => (user ? api<Invite>(`/api/invites/${code}`) : Promise.resolve(null)), `${code}${user?.id}`);
  const i = l.data;
  if (!user) return <Page back="/" title=""><div className="center"><GroupIcon kind="group" size={96} /><h2>{tr('Sign in to join', 'Войдите, чтобы вступить')}</h2><Main disabled={!online} onClick={() => signIn(`/g/${code}`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></div></Page>;
  return <Page back="/groups" title="">{!i ? l.error ? <Failed error={l.error} title={currentLabels().errorText(l.error)} again={l.again} /> : <Waiting slow={l.slow} /> : <div className="center invite-page"><GroupIcon kind={i.kind} size={96} /><h2>{i.name}</h2><InviteInfo i={i} code={code} onDone={() => {}} /></div>}</Page>;
}

function PersonWindow({g, m, onClose, onDone}: {g: GroupFull; m: Person; onClose: () => void; onDone: () => void}) {
  const url = `/api/groups/${g.id}/people/${m.id}`;
  const role = async (r: Role) => { if (r === m.role) return onClose(); if (await run(() => api(url, 'PUT', {role: r}))) onDone(); };
  return <Panel open kind="group-window" title={m.name} onClose={onClose}>
    <Option on={m.role === 'member'} title={roleName(g.kind, 'member')} note={tr('Studies and plays', 'Учит и играет')} onClick={() => void role('member')} />
    <Option on={m.role === 'editor'} title={roleName(g.kind, 'editor')} note={tr('Edits materials and invites people', 'Правит материалы и приглашает людей')} onClick={() => void role('editor')} />
    <Option title={roleName(g.kind, 'owner')} note={tr('You will become an editor', 'Вы станете редактором')} onClick={() => void role('owner')} />
    <Second danger onClick={async () => { if (await run(() => api(url, 'DELETE', {}))) { say(tr('Removed. The code has changed', 'Участник удалён, код изменён')); onDone(); } }}>{tr('Remove', 'Удалить')}</Second></Panel>;
}

/** New things and own ones. In a folder only decks can be added. */
export function AddWindow({g, folder, onClose, again}: {g: {id: string; kind: GroupKind}; folder?: string; onClose: () => void; again: () => void}) {
  const go = useNavigate();
  const [step, setStep] = useState<'' | 'deck' | 'quiz' | 'folder' | 'from'>('');
  const [own, setOwn] = useState<{kind: 'deck' | 'quiz'; id: string; name: string} | null>(null);
  const [give, setGive] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `/api/groups/${g.id}`;
  if (own) return <Panel open kind="group-window" title={own.name} onClose={onClose} foot={<Main disabled={busy} onClick={async () => { setBusy(true); if (await run(() => api(`${url}/add`, 'POST', {kind: own.kind, item: own.id, give, ...(folder && {folder})}))) { say(tr('Added', 'Добавлено')); onClose(); again(); } setBusy(false); }}>{tr('Add', 'Добавить')}</Main>}>
    <Option on={!give} title={tr('Share', 'Показать')} note={tr('Only you can edit', 'Править можете только вы')} onClick={() => setGive(false)} />
    <Option on={give} title={isClass(g) ? tr('Give to the class', 'Передать классу') : tr('Give to the group', 'Передать группе')} note={tr('All editors can edit', 'Править могут все редакторы')} onClick={() => setGive(true)} /></Panel>;
  if (step === 'from') return <FromLibrary group={g.id} decksOnly={!!folder} onClose={onClose} onPick={setOwn} />;
  if (step) {
    const title = {folder: tr('New folder', 'Новая папка'), deck: tr('New deck', 'Новая колода'), quiz: tr('New quiz', 'Новый квиз')}[step];
    return <NameOnly title={title} button={tr('Create', 'Создать')} onClose={onClose} onSave={async (name) => { const {id} = await api<{id: string}>(`${url}/new`, 'POST', {kind: step, name, ...(folder && {folder})}); onClose(); again();
      go(`/groups/${g.id}/${step === 'folder' ? `f/${id}` : `${step === 'deck' ? 'd' : 'q'}/${id}/edit`}`); }} />;
  }
  return <Panel open kind="group-window" title={tr('Add', 'Добавить')} onClose={onClose}>
    {!folder && <Option icon={FolderPic} title={tr('New folder', 'Новая папка')} onClick={() => setStep('folder')} />}<Option icon={Layers} title={tr('New deck', 'Новая колода')} onClick={() => setStep('deck')} />
    {!folder && <Option icon={Sheet} title={tr('New quiz', 'Новый квиз')} onClick={() => setStep('quiz')} />}<Option icon={Copy} title={tr('From my Library', 'Из моей библиотеки')} onClick={() => setStep('from')} /></Panel>;
}
function FromLibrary({group, decksOnly, onClose, onPick}: {group: string; decksOnly: boolean; onClose: () => void; onPick: (x: {kind: 'deck' | 'quiz'; id: string; name: string}) => void}) {
  const {lang} = useI18n();
  const l = useLoad(async () => {
    const [d, t, g] = await Promise.all([api<AllDecks>('/api/decks'), api<AllTests>('/api/tests'), api<GroupFull>(`/api/groups/${group}`)]);
    const has = new Set([...g.decks, ...g.quizzes].map((x) => x.id));
    return {decks: d.mine.filter((x) => x.own && !has.has(x.id)), quizzes: decksOnly ? [] : t.mine.filter((x) => x.own && !has.has(x.id))};
  }, group + lang);
  const d = l.data;
  const row = (kind: 'deck' | 'quiz', x: {id: string; name: string}, icon: number | string, note: string) => <button type="button" className="group-row" key={x.id} onClick={() => onPick({kind, id: x.id, name: x.name || tr('New quiz', 'Новый квиз')})}><DeckIcon icon={icon} size={44} /><span className="grow"><b>{x.name || tr('New quiz', 'Новый квиз')}</b><small>{note}</small></span><Icon data={ChevronRight} size={18} /></button>;
  return <Panel open tall kind="group-window" title={tr('From my Library', 'Из моей библиотеки')} onClose={onClose}>{!d ? l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />
    : d.decks.length + d.quizzes.length ? <div className="group-rows">{d.decks.map((x) => row('deck', x, x.icon, cards(x.total)))}{d.quizzes.map((x) => row('quiz', x, TEST_ICON, currentLabels().questions(x.total)))}</div>
      : <div className="center"><h2>{tr('Nothing to add', 'Добавить нечего')}</h2></div>}</Panel>;
}
