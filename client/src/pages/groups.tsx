import {copyAndSay} from '../copy.ts';
// Groups and classes: the list, the page of a group, joining by a code or a link.
import {useContext, useEffect, useRef, useState, type ReactNode} from 'react';
import {Link, Navigate, Outlet, useLocation, useMatch, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import {api, latin, matches, meant} from '../api.ts';
import type {AllDecks, AllTests, DeckBrief, FolderBrief, TestBrief, GroupBrief, GroupFull, GroupKind, Invite, Person, Progress, Role, StudentProgress} from '../api.ts';
import {currentLabels, tr, useI18n, quoted, ruPlural} from '../i18n.tsx';
import {Cap, Check, ChevronLeft, ChevronRight, Compass, Copy, Ellipsis, FileArrowDown, Folder as FolderPic, Layers, PersonPlus, Persons, Plus, Sheet} from '../icons.ts';
import {Qr} from '../qr.tsx';
import {say} from '../toast.tsx';
import {before, retreat} from '../trail.ts';
import {SEARCH_FROM, SendLink, Ask, Avatar, DeckIcon, Failed, FolderIcon, IconButton, InFrame, KindTabs, Main, Page, Panel, Search, Second, SignInFirst, TopBar, Veil, Waiting, cards, decksN, signIn, useFresh, useLoad, useSession, useWide, soft} from '../ui.tsx';
import type {LibraryKind} from '../ui.tsx';
import {SortBy} from './catalog.tsx';
import {GroupList, isClass, roleName, run, saveTable, useGroupsChanged} from './group-parts.tsx';
import {insideOf} from './library-items.ts';
import {ownQuizzes, quizzesN} from './tests.tsx';
import './groups.css';

const useGroups = () => useFresh(useLoad(() => api<{groups: GroupBrief[]}>('/api/groups'), 'groups'));
const sizeOf = (g: {kind: string; people: number}) => (isClass(g) ? `${tr('Class', 'Класс')} · ${currentLabels().students(g.people)}` : `${tr('Group', 'Группа')} · ${currentLabels().people(g.people)}`);
const GroupIcon = ({kind, size = 44}: {kind: GroupKind; size?: number}) => <span className="deck-icon group-icon" style={{width: size, height: size}}><Icon data={kind === 'class' ? Cap : Persons} size={Math.round(size * .55)} /></span>;
const Row = ({g, on}: {g: GroupBrief; on?: boolean}) => <Link className={`side-deck ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} to={`/groups/${g.id}`}><GroupIcon kind={g.kind} /><span className="grow"><b>{soft(g.name)}</b><small>{sizeOf(g)}</small></span></Link>;

function JoinCreate({again}: {again: () => void}) {
  // From the field of a game code: there somebody has typed the code of a class.
  const asked = (useLocation().state as {join?: boolean} | null)?.join, [open, setOpen] = useState<'' | 'join' | 'create'>(asked ? 'join' : '');
  return <><div className="two join-create"><Second onClick={() => setOpen('join')}>{tr('Join', 'Вступить')}</Second><Main onClick={() => setOpen('create')}>{tr('Create', 'Создать')}</Main></div>
    {open === 'join' && <JoinWindow onClose={() => setOpen('')} again={again} />}{open === 'create' && <CreateWindow onClose={() => setOpen('')} again={again} />}</>;
}

/** On a computer the list of groups stays on the left. */
export function GroupsFrame() {
  const {user} = useSession(), wide = useWide();
  if (!user) return <SignInFirst title={tr('Groups', 'Группы')} back="/" kind="groups">{tr('Sign in to use groups', 'Войдите, чтобы пользоваться группами')}</SignInFirst>;
  return wide ? <Frame /> : <Outlet />;
}
function Frame() {
  const l = useGroups();
  useGroupsChanged(l.again);
  const go = useNavigate();
  const id = useMatch('/groups/:id/*')?.params.id;
  return <div className="page frame"><TopBar /><div className="split"><nav className="side-list" aria-label={tr('Groups', 'Группы')}>
    <div className="head"><IconButton className="back-button" label={tr('Back', 'Назад')} icon={ChevronLeft} onClick={() => retreat(go, before('groups'))} /><h1>{tr('Groups', 'Группы')}</h1></div>
    <JoinCreate again={l.again} />
    <div className="side-rows">{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : l.data.groups.map((g) => <Row key={g.id} g={g} on={g.id === id} />)}</div></nav>
    <InFrame.Provider value><GroupList.Provider value={{again: l.again}}><Outlet context={l.data?.groups} /></GroupList.Provider></InFrame.Provider></div></div>;
}
export function Groups() {
  const frame = useContext(InFrame);
  const l = useGroups();
  const go = useNavigate();
  const list = l.data?.groups;
  const none = <div className="center"><h2>{tr('No groups yet', 'Пока нет групп')}</h2></div>;
  if (frame) return list?.length ? <Navigate to={`/groups/${list[0].id}`} replace /> : <section role="main" className="pane">{list && none}</section>;
  return <Page className="tests" title={tr('Groups', 'Группы')} back={() => retreat(go, before('groups'))}><JoinCreate again={l.again} />
    {l.error && !list ? <Failed error={l.error} again={l.again} /> : !list ? <Waiting slow={l.slow} /> : list.length ? <div className="test-rows">{list.map((g) => <Row key={g.id} g={g} />)}</div> : none}</Page>;
}

type Tab = 'materials' | 'people' | 'progress';
export function Group() {
  const {g: id} = useParams();
  const {lang} = useI18n();
  const l = useFresh(useLoad(() => api<GroupFull>(`/api/groups/${id}`), `${lang}${id}`));
  const list = useContext(GroupList);
  const go = useNavigate();
  const loc = useLocation();
  const [p, setP] = useSearchParams();
  const [panel, setPanel] = useState<'' | 'invite' | 'menu' | 'name' | 'delete' | 'leave' | 'add'>('');
  const [person, setPerson] = useState<Person | null>(null);
  const [student, setStudent] = useState<number | null>(null);
  const [typed, setQ] = useState('');
  const again = () => { l.again(); list?.again(); };
  useGroupsChanged(again);
  // What other people do is seen without reloading the page.
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) l.again(); }, 10_000); return () => clearInterval(t); }, []);
  // The list on the left follows a new name and new people.
  const line = l.data && `${l.data.id} ${l.data.name} ${l.data.people}`, shown = useRef(line);
  useEffect(() => { if (shown.current?.split(' ')[0] === line?.split(' ')[0] && shown.current !== line) list?.again(); shown.current = line; }, [line]);
  useEffect(() => { setPanel(''); setPerson(null); setStudent(null); setQ(''); }, [id]);
  useEffect(() => { if ((loc.state as {invite?: boolean} | null)?.invite) { setPanel('invite'); go(loc.pathname, {replace: true, state: null}); } }, [loc.state]);
  const g = l.data;
  if (!g || (l.error?.status === 404)) return <Page back="/groups" title="">{l.error ? <Failed list="/groups" error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const edit = g.role !== 'member', cls = isClass(g), url = `/api/groups/${g.id}`;
  const tabs: [Tab, string][] = [['materials', tr('Materials', 'Материалы')], ['people', cls ? tr('People', 'Люди') : tr('Members', 'Участники')], ...(cls && edit ? [['progress', tr('Progress', 'Прогресс')] as [Tab, string]] : [])];
  const tab = tabs.find(([v]) => v === p.get('tab'))?.[0] ?? 'materials';
  // A long list is searched, like the cards of a deck.
  const find = (tab === 'materials' ? g.folders.length + g.decks.length + g.quizzes.length : g.members.length) > SEARCH_FROM;
  const q = meant(typed, () => (tab === 'materials' ? [...g.folders, ...g.decks, ...g.quizzes] : tab === 'people' ? g.members : g.members.filter((m) => m.role === 'member')).map((x) => x.name)), word = find ? q : '';
  const leave = async (method: 'POST' | 'DELETE') => { if (await run(() => api(method === 'POST' ? `${url}/leave` : url, method, {}))) { list?.again(); go('/groups', {replace: true}); } };
  return <Page wide className="group-page" back="/groups" title={<span className="deck-title"><span><span className="t">{soft(g.name)}</span><small>{sizeOf(g)}</small></span></span>}
    right={<span className="acts">{edit && <IconButton label={tr('Invite', 'Пригласить')} icon={PersonPlus} onClick={() => setPanel('invite')} />}<span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
      {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className="menu" aria-label={tr('Group menu', 'Меню группы')}>
        {g.role === 'owner' ? <><button type="button" onClick={() => setPanel('name')}>{tr('Rename', 'Переименовать')}</button><button type="button" className="danger" onClick={() => setPanel('delete')}>{cls ? tr('Delete class', 'Удалить класс') : tr('Delete group', 'Удалить группу')}</button></>
          : <button type="button" className="danger" onClick={() => setPanel('leave')}>{cls ? tr('Leave class', 'Выйти из класса') : tr('Leave group', 'Выйти из группы')}</button>}</nav></>}</span></span>}>
    <div className="seg" role="radiogroup" aria-label={tr('Sections', 'Разделы')}>{tabs.map(([v, name]) => <button type="button" key={v} role="radio" aria-checked={v === tab} onClick={() => { setQ(''); setP(v === 'materials' ? {} : {tab: v}, {replace: true}); }}>{name}</button>)}</div>
    <div className="group-body">
      {find && <Search value={typed} onChange={setQ} near={q !== typed} label={tab === 'materials' ? tr('Search materials', 'Поиск материалов') : tr('Search people', 'Поиск людей')} />}
      {tab === 'materials' && <Materials g={g} q={word} only={p.get('only')} onOnly={(v) => setP(v ? {only: v} : {}, {replace: true})} onAdd={edit ? () => setPanel('add') : undefined} />}
      {tab === 'people' && <>{edit && <Second onClick={() => setPanel('invite')}><Icon data={PersonPlus} size={20} />{tr('Invite', 'Пригласить')}</Second>}
        <div className="group-grid">{g.members.filter((m) => matches(m.name, word)).map((m) => { const own = g.role === 'owner' && !m.you, body = <><Avatar n={m.avatar} /><span className="grow"><b>{m.name}</b><small>{roleName(g.kind, m.role)}{m.you && ` · ${tr('you', 'вы')}`}</small></span>{own && <Icon data={ChevronRight} size={18} />}</>;
          return own ? <button type="button" className="deck" key={m.id} onClick={() => setPerson(m)}>{body}</button> : <div className="deck" key={m.id}>{body}</div>; })}</div>{word && !g.members.some((m) => matches(m.name, word)) && <Nothing />}</>}
      {tab === 'progress' && <ClassProgress materials={g} id={g.id} name={g.name} q={word} onOpen={setStudent} onInvite={() => setPanel('invite')} />}</div>
    {panel === 'invite' && <InviteWindow g={g} onClose={() => setPanel('')} again={l.again} />}
    {panel === 'add' && <AddWindow g={g} onClose={() => setPanel('')} again={again} />}
    {panel === 'name' && <NameOnly title={tr('Rename', 'Переименовать')} button={tr('Save', 'Сохранить')} name={g.name} onClose={() => setPanel('')} onSave={async (name) => { await api(url, 'PATCH', {name}); setPanel(''); again(); }} />}
    <Ask open={panel === 'delete'} title={tr(`Delete ${g.name}?`, `Удалить ${quoted(g.name)}?`)} note={tr('Its materials will move to your Library.', 'Материалы перейдут в вашу библиотеку.')} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => leave('DELETE')} />
    <Ask open={panel === 'leave'} title={tr(`Leave ${g.name}?`, `Выйти из ${quoted(g.name)}?`)} note={cls ? tr('Materials of the class will leave your Library. Your progress is kept.', 'Материалы класса пропадут из вашей библиотеки. Прогресс сохранится.') : tr('Materials of the group will leave your Library. Your progress is kept.', 'Материалы группы пропадут из вашей библиотеки. Прогресс сохранится.')}
      yes={tr('Leave', 'Выйти')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => leave('POST')} />
    {person && <PersonWindow g={g} m={person} onClose={() => setPerson(null)} onDone={() => { setPerson(null); again(); }} />}
    {student !== null && <Student group={g.id} id={student} onClose={() => setStudent(null)} />}
  </Page>;
}

const Nothing = () => <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>;
/** `only`: in a long list just decks or just quizzes, so that quizzes are not under twenty decks. */
function Materials({g, q, only, onOnly, onAdd}: {g: GroupFull; q: string; only: string | null; onOnly: (v: string) => void; onAdd?: () => void}) {
  const to = `/groups/${g.id}`, inside = new Set(g.folders.flatMap((f) => f.decks)), hit = (x: {name: string}) => matches(x.name, q);
  // The search looks into folders too.
  const both = g.quizzes.length > 0 && g.decks.length > 5, show = both ? only : null;
  const decks = show === 'quizzes' ? [] : g.decks.filter((d) => (q ? hit(d) : !inside.has(d.id))), folders = show === 'quizzes' ? [] : g.folders.filter(hit), quizzes = show === 'decks' ? [] : g.quizzes.filter(hit);
  const chip = (v: string, name: string, n: number) => <button type="button" className="cat-ours" aria-pressed={show === v} onClick={() => onOnly(show === v ? '' : v)}>{name} {n}</button>;
  const by = (x: {by?: string}) => (x.by ? ` · ${tr('by', 'автор')} ${x.by}` : '');
  const did = (n: number | undefined, word: string) => (n === undefined || !g.people ? '' : ` · ${word} ${n} / ${g.people}`);
  const section = (title: string, rows: React.ReactNode[]) => rows.length > 0 && <section><h2 className="section">{title}</h2><div className="group-grid">{rows}</div></section>;
  return <>{onAdd && <Second onClick={onAdd}><Icon data={Plus} size={20} />{tr('Add', 'Добавить')}</Second>}
    {both && <div className="only">{chip('decks', tr('Decks', 'Колоды'), g.decks.length)}{chip('quizzes', tr('Quizzes', 'Квизы'), g.quizzes.length)}</div>}
    {g.folders.length + g.decks.length + g.quizzes.length ? <>
      {section(tr('Folders', 'Папки'), folders.map((f) => <Link className="deck" key={f.id} to={`${to}/f/${f.id}`}><FolderIcon icon={f.icon} /><span className="grow"><b>{soft(f.name)}</b><small>{decksN(f.decks.length)}</small></span></Link>))}
      {section(tr('Decks', 'Колоды'), decks.map((d) => <Link className="deck" key={d.id} to={`${to}/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><b>{soft(d.name)}</b><small>{d.known + d.working ? learnt(d.known, d.working, d.total) : cards(d.total)}{did(d.students, tr('studied by', 'учат'))}{by(d)}</small></span></Link>))}
      {section(tr('Quizzes', 'Квизы'), quizzes.map((q) => <Link className="deck" key={q.id} to={`${to}/q/${q.id}`}><DeckIcon icon={TEST_ICON} /><span className="grow"><b>{soft(q.name || tr('New quiz', 'Новый квиз'))}</b><small>{q.best ? tr(`Best result ${q.best.right} / ${q.best.total}`, `Лучший результат ${q.best.right} / ${q.best.total}`) : currentLabels().questions(q.total)}{did(q.students, tr('played by', 'прошли'))}{by(q)}</small></span></Link>))}{q && !folders.length && !decks.length && !quizzes.length && <Nothing />}</>
      : <div className="center"><h2>{tr('Nothing here yet', 'Здесь пока пусто')}</h2></div>}</>;
}

function ClassProgress({id, name, q, onOpen, onInvite, materials}: {materials: Pick<GroupFull, 'decks' | 'quizzes'>; id: string; name: string; q: string; onInvite?: () => void; onOpen: (id: number) => void}) {
  const [order, setOrder] = useState<'name' | 'behind'>('name'), [what, setWhat] = useState('');
  const l = useFresh(useLoad(() => api<Progress>(`/api/groups/${id}/progress`), id));
  const d = l.data;
  // One deck or quiz of the class: what each student has done with it.
  const all = useFresh(useLoad(() => (what ? api<StudentProgress[]>(`/api/groups/${id}/progress/all`) : Promise.resolve(null)), `${id}${!!what}`));
  const things = [...materials.decks.map((x) => [`d${x.id}`, x.name]), ...materials.quizzes.map((x) => [`q${x.id}`, x.name || tr('New quiz', 'Новый квиз')])] as [string, string][], picked = things.find(([k]) => k === what);
  if (!d) return l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />;
  if (!d.students.length) return <div className="center"><h2>{tr('No students yet', 'Пока нет учеников')}</h2>{onInvite && <Main onClick={onInvite}>{tr('Invite', 'Пригласить')}</Main>}</div>;
  // The share of what is done: learned cards and quizzes played, whichever the class has. A card in work is half of a learned one.
  const parts = +!!d.cards + +!!d.quizzes;
  const share = (s: Progress['students'][0]) => ({learned: parts && ((d.cards && s.learned / d.cards) + (d.quizzes && s.passed / d.quizzes)) / parts, learning: d.cards && s.working / d.cards / parts});
  const done = (s: Progress['students'][0]) => { const {learned, learning} = share(s); return learned + learning / 2; };
  const of = new Map((picked && all.data ? all.data : []).map((s) => [s.id, {deck: s.decks.find((x) => `d${x.id}` === what), quiz: s.quizzes.find((x) => `q${x.id}` === what)}]));
  const part = (s: Progress['students'][0]) => { const x = of.get(s.id); return x?.deck ? (x.deck.learned + x.deck.working / 2) / Math.max(1, x.deck.total) : x?.quiz?.best ? x.quiz.best.right / x.quiz.best.total : x?.quiz ? -1 : 0; };
  const far = picked ? part : done, named = d.students.filter((s) => matches(s.name, q)), list = order === 'name' ? named : [...named].sort((x, y) => far(x) - far(y) || (x.last ?? 0) - (y.last ?? 0));
  const save = () => void run(async () => { const all = await api<StudentProgress[]>(`/api/groups/${id}/progress/all`); saveTable(name, (x, ru) => x.classRows(all, ru)); });
  return <><div className="progress-sort">{things.length > 1 && <div className="progress-what"><SortBy label={tr('Material', 'Материал')} value={picked ? what : ''} onChange={setWhat} options={[['', tr('All materials', 'Все материалы')], ...things]} /></div>}
    {d.cards + d.quizzes > 0 && <button type="button" className="link" onClick={save}><Icon data={FileArrowDown} size={18} />{tr('Download as a table', 'Скачать таблицу')}</button>}
    {d.students.length > 1 && <SortBy value={order} onChange={setOrder} options={[['name', tr('By name', 'По имени')], ['behind', tr('Least done first', 'Сначала отстающие')]]} />}</div>
    {picked && !all.data ? all.error ? <Failed error={all.error} again={all.again} /> : <Waiting slow={all.slow} /> : <div className="group-grid">{list.map((s) => { const x = of.get(s.id); return <button type="button" className="deck" key={s.id} onClick={() => onOpen(s.id)}><Avatar n={s.avatar} /><span className="grow"><b>{s.name}</b>
      {picked ? x?.deck ? <DeckDone x={x.deck} /> : x?.quiz && <QuizDone x={x.quiz} /> : <>
      {d.cards > 0 && <small>{learnt(s.learned, s.working, d.cards)}</small>}
      <small>{[d.quizzes > 0 && tr(`Quizzes ${s.passed} / ${d.quizzes}`, `Квизы ${s.passed} / ${d.quizzes}`), s.last ? tr(`Last time ${currentLabels().ago(s.last)}`, `Занятие: ${currentLabels().ago(s.last)}`) : tr('Not started', 'Ещё не начато')].filter(Boolean).join(' · ')}</small>
      <Track n={share(s).learned} more={share(s).learning} of={1} /></>}</span></button>; })}</div>}{!list.length && <Nothing />}</>;
}
const Track = ({n, more = 0, of}: {n: number; /** In work, not done yet. */ more?: number; of: number}) => <span className="bar"><i style={{width: `${of ? 100 * n / of : 0}%`}} /><b style={{width: `${of ? 100 * more / of : 0}%`}} /></span>;
const learnt = (n: number, working: number, total: number) => tr(`${n} / ${total} learned`, `Выучено ${n} / ${total}`) + (working ? ` · ${tr(`${working} learning`, `в работе ${working}`)}` : '');
const DeckDone = ({x}: {x: StudentProgress['decks'][0]}) => <><small>{learnt(x.learned, x.working, x.total)}</small><Track n={x.learned} more={x.working} of={x.total} /></>;
const QuizDone = ({x}: {x: StudentProgress['quizzes'][0]}) => <><small>{x.best ? tr(`Best result ${x.best.right} / ${x.best.total}`, `Лучший результат ${x.best.right} / ${x.best.total}`) + ` · ${tr(`${x.best.tries} ${x.best.tries === 1 ? 'attempt' : 'attempts'}`, `${x.best.tries}\u00a0${ruPlural(x.best.tries, 'попытка', 'попытки', 'попыток')}`)}` : tr('Not played', 'Ещё не пройден')}</small><Track n={x.best?.right ?? 0} of={x.best?.total ?? 1} /></>;
function Student({group, id, onClose}: {group: string; id: number; onClose: () => void}) {
  const {lang} = useI18n();
  const l = useLoad(() => api<StudentProgress>(`/api/groups/${group}/progress/${id}`), `${group}${id}${lang}`);
  const d = l.data;
  return <Panel open kind="group-window" title={d?.name ?? ''} onClose={onClose}>{!d ? l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />
    : !d.decks.length && !d.quizzes.length ? <div className="center"><h2>{tr('No materials yet', 'Материалов пока нет')}</h2></div> : <div className="group-rows">
      {d.decks.map((x) => <div className="group-row" key={x.id}><DeckIcon icon={x.icon} size={44} /><span className="grow"><b>{soft(x.name)}</b><DeckDone x={x} /></span></div>)}
      {d.quizzes.map((x) => <div className="group-row" key={x.id}><DeckIcon icon={TEST_ICON} size={44} /><span className="grow"><b>{soft(x.name)}</b><QuizDone x={x} /></span></div>)}</div>}</Panel>;
}

// ---- windows
const Option = ({on, icon, title, note, onClick, blue}: {on?: boolean; icon?: string; title: string; note?: string; onClick: () => void; blue?: boolean}) => <button type="button" className="group-option" aria-pressed={on} onClick={onClick}>
  {icon && <span className={`deck-icon ${blue ? 'group-icon' : 'plain-icon'}`} style={{width: 44, height: 44}}><Icon data={icon} size={24} /></span>}<span className="grow"><b>{title}</b>{note && <small>{note}</small>}</span></button>;
function NameOnly({title, button, name = '', before, onClose, onSave}: {title: string; button: string; name?: string; before?: React.ReactNode; onClose: () => void; onSave: (name: string) => Promise<void>}) {
  const [v, setV] = useState(name), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { if (!v.trim() || busy) return; setBusy(true); setError(''); try { await onSave(v.trim()); } catch (e) { setError(currentLabels().errorText(e as Error)); setBusy(false); } };
  return <Panel open kind="group-window" title={title} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void save(); }}>{before}
    <input className="field" data-first={before ? undefined : true} maxLength={80} placeholder={tr('Name', 'Название')} aria-label={tr('Name', 'Название')} value={v} onChange={(e) => setV(e.target.value)} />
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
  const choose = async (joinRole: 'editor' | 'member') => { setRole(joinRole); if (await run(() => api(`/api/groups/${g.id}`, 'PATCH', {joinRole}))) again(); else setRole(role); };
  return <Panel open kind="group-window" title={tr('Invite', 'Пригласить')} onClose={onClose} foot={<Main onClick={onClose}>{tr('Done', 'Готово')}</Main>}>
    <Qr text={link} label={tr('QR code with the invitation', 'QR-код с приглашением')} code={g.invite} />
    <div className="invite-code"><b>{g.invite}</b><IconButton label={tr('Copy code', 'Скопировать код')} icon={Copy} onClick={() => void copyAndSay(g.invite!)} /></div>
    <div className="invite-code link-line"><b>{link.replace(/^https?:\/\//, '')}</b><IconButton label={tr('Copy link', 'Скопировать ссылку')} icon={Copy} onClick={() => void copyAndSay(link)} /></div>
    <SendLink url={link} />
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
    {cls && <div className="teachers-see"><b>{tr('Teachers will see', 'Преподаватели увидят')}</b><p>{tr('How many cards you study and have learned, quiz results and last activity, only in this class.', 'Сколько карточек вы учите и уже выучили, результаты квизов и последнюю активность, только в этом классе.')}</p></div>}
    {i.joined ? <Main onClick={() => { onDone(); go(`/groups/${i.id}`, {replace: true}); }}>{tr('Open', 'Открыть')}</Main> : <Main disabled={busy || !online} onClick={() => void join()}>{cls ? tr('Join class', 'Вступить в класс') : tr('Join group', 'Вступить в группу')}</Main>}</>;
}
function JoinWindow({onClose, again}: {onClose: () => void; again: () => void}) {
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Invite | null>(null);
  const next = async () => { if (code.length !== 6 || busy) return; setBusy(true); setError(''); try { setFound(await api<Invite>(`/api/invites/${code}`)); } catch (e) { setError(currentLabels().errorText(e as Error)); } setBusy(false); };
  if (found) return <Panel open kind="group-window" title={found.name} onClose={onClose}><InviteInfo i={found} code={code} onDone={() => { onClose(); again(); }} /></Panel>;
  return <Panel open kind="group-window" title={tr('Join', 'Вступить')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void next(); }}>
    <input className="field code-field" data-first autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-label={tr('Code', 'Код')} placeholder={tr('Code', 'Код')} value={code}
      onChange={(e) => { setError(''); const v = e.target.value, inLink = /\/g\/([a-z0-9]{6})/i.exec(v); setCode((inLink ? inLink[1] : latin(v).replace(/[^a-z0-9]/gi, '').slice(0, 6)).toUpperCase()); }} />
    {error && <p className="error" role="alert">{error}</p>}<Main disabled={code.length !== 6 || busy} onClick={() => void next()}>{tr('Next', 'Далее')}</Main></form></Panel>;
}
/** The page of the link /g/CODE. A guest signs in and comes back here. */
export function JoinPage() {
  const code = useParams().code!.toUpperCase();
  const {user, online} = useSession();
  const l = useLoad(() => (user ? api<Invite>(`/api/invites/${code}`) : Promise.resolve(null)), `${code}${user?.id}`), guest = useLoad(() => (user ? Promise.resolve(null) : api<Pick<Invite, 'name' | 'kind'>>(`/api/invites/${code}/name`)), `${code}${user?.id}`);
  const i = l.data;
  if (!user) return <Page back="/" title="">{guest.error ? <Failed error={guest.error} title={currentLabels().errorText(guest.error)} again={guest.again} /> : !guest.data ? <Waiting slow={guest.slow} /> : <div className="center invite-page"><GroupIcon kind={guest.data.kind} size={96} /><h2>{soft(guest.data.name)}</h2><p className="invite-info">{tr('Sign in to join', 'Войдите, чтобы вступить')}</p><Main disabled={!online} onClick={() => signIn(`/g/${code}`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></div>}</Page>;
  return <Page back="/groups" title="">{!i ? l.error ? <Failed list="/groups" error={l.error} title={currentLabels().errorText(l.error)} again={l.again} /> : <Waiting slow={l.slow} /> : <div className="center invite-page"><GroupIcon kind={i.kind} size={96} /><h2>{soft(i.name)}</h2><InviteInfo i={i} code={code} onDone={() => {}} /></div>}</Page>;
}

function PersonWindow({g, m, onClose, onDone}: {g: GroupFull; m: Person; onClose: () => void; onDone: () => void}) {
  const url = `/api/groups/${g.id}/people/${m.id}`;
  const [ask, setAsk] = useState<'' | 'owner' | 'remove'>('');
  const role = async (r: Role) => { if (r === m.role) return onClose(); if (await run(() => api(url, 'PUT', {role: r}))) onDone(); };
  return <Panel open kind="group-window" title={m.name} onClose={onClose}>
    <Option on={m.role === 'member'} title={roleName(g.kind, 'member')} note={tr('Studies and plays', 'Учит и играет')} onClick={() => void role('member')} />
    <Option on={m.role === 'editor'} title={roleName(g.kind, 'editor')} note={tr('Edits materials and invites people', 'Правит материалы и приглашает людей')} onClick={() => void role('editor')} />
    <Option title={roleName(g.kind, 'owner')} note={tr('You will become an editor', 'Вы станете редактором')} onClick={() => setAsk('owner')} />
    <Second danger onClick={() => setAsk('remove')}>{tr('Remove', 'Удалить')}</Second>
    <Ask open={ask === 'owner'} title={tr(`Make ${m.name} the owner?`, `Сделать владельцем: ${m.name}?`)} note={tr('You will become an editor and will not be able to take it back', 'Вы станете редактором и сами вернуть себе роль не сможете')} yes={tr('Hand over', 'Передать')} no={tr('Cancel', 'Отмена')} onNo={() => setAsk('')} onYes={() => { setAsk(''); void role('owner'); }} />
    <Ask open={ask === 'remove'} title={tr(`Remove ${m.name}?`, `Удалить: ${m.name}?`)} note={isClass(g) ? tr('The code of the class will change', 'Код класса изменится') : tr('The code of the group will change', 'Код группы изменится')} yes={tr('Remove', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setAsk('')}
      onYes={async () => { setAsk(''); if (await run(() => api(url, 'DELETE', {}))) { say(tr('Removed. The code has changed', 'Участник удалён, код изменён')); onDone(); } }} /></Panel>;
}

/** copy: from Explore or saved from it, so the group gets a copy. */
interface Picked {kind: 'deck' | 'quiz' | 'folder'; id: string; name: string; copy: boolean}
/** New things and those from Library. In a folder only decks can be added. */
export function AddWindow({g, folder, onClose, again}: {g: {id: string; kind: GroupKind}; folder?: string; onClose: () => void; again: () => void}) {
  const go = useNavigate();
  const [step, setStep] = useState<'' | 'deck' | 'quiz' | 'folder' | 'library' | 'explore'>('');
  const [own, setOwn] = useState<Picked | null>(null);
  const [give, setGive] = useState(false);
  const [busy, setBusy] = useState(false);
  const url = `/api/groups/${g.id}`;
  /** What has been added since the window was opened: several things go one after another. */
  const [added, setAdded] = useState<string[]>([]);
  const put = async (x: Picked, give: boolean) => {
    if (busy) return;
    setBusy(true);
    if (await run(() => api(`${url}/add`, 'POST', {kind: x.kind, item: x.id, give, ...(folder && {folder})}))) { say(tr('Added', 'Добавлено')); setAdded((l) => [...l, x.id]); setOwn(null); again(); }
    setBusy(false);
  };
  if (step === 'library' || step === 'explore') return <><Ready from={step} g={g} folder={folder} added={added} busy={busy} onClose={onClose} onPick={(x) => (x.copy ? void put(x, false) : setOwn(x))} />
    {own && <Panel open kind="group-window" title={own.name} onClose={() => setOwn(null)} foot={<Main disabled={busy} onClick={() => void put(own, give)}>{tr('Add', 'Добавить')}</Main>}>
      <Option on={!give} title={tr('Share', 'Показать')} note={tr('Only you can edit', 'Править можете только вы')} onClick={() => setGive(false)} />
      <Option on={give} title={isClass(g) ? tr('Give to the class', 'Передать классу') : tr('Give to the group', 'Передать группе')} note={tr('All editors can edit', 'Править могут все редакторы')} onClick={() => setGive(true)} /></Panel>}</>;
  if (step) {
    const title = {folder: tr('New folder', 'Новая папка'), deck: tr('New deck', 'Новая колода'), quiz: tr('New quiz', 'Новый квиз')}[step];
    return <NameOnly title={title} button={tr('Create', 'Создать')} onClose={onClose} onSave={async (name) => { const {id} = await api<{id: string}>(`${url}/new`, 'POST', {kind: step, name, ...(folder && {folder})}); onClose(); again();
      go(`/groups/${g.id}/${step === 'folder' ? `f/${id}` : `${step === 'deck' ? 'd' : 'q'}/${id}/edit`}`); }} />;
  }
  return <Panel open kind="group-window" title={tr('Add', 'Добавить')} onClose={onClose}>
    {!folder && <Option icon={FolderPic} title={tr('New folder', 'Новая папка')} onClick={() => setStep('folder')} />}<Option icon={Layers} title={tr('New deck', 'Новая колода')} onClick={() => setStep('deck')} />
    {!folder && <Option icon={Sheet} title={tr('New quiz', 'Новый квиз')} onClick={() => setStep('quiz')} />}<Option icon={Copy} title={tr('From my Library', 'Из моей библиотеки')} onClick={() => setStep('library')} /><Option icon={Compass} title={tr('From Explore', 'Из каталога')} onClick={() => setStep('explore')} /></Panel>;
}
interface Thing {id: string; name: string; total: number; own: boolean; icon?: number | string; author?: string; draft?: boolean}
const deckOf = (x: DeckBrief & {own?: boolean; author?: string}): Thing => ({id: x.id, name: x.name, total: x.total, own: !!x.own, icon: x.icon, author: x.author});
const quizOf = (x: TestBrief): Thing => ({id: x.id, name: x.name, total: x.total, own: x.own, author: x.author, draft: !x.ready});
/** Decks and quizzes that exist already: the person's own and saved ones, or those of Explore. */
function Ready({from, g: at, folder: into, added, busy, onClose, onPick}: {from: 'library' | 'explore'; g: {id: string; kind: GroupKind}; folder?: string; added: string[]; busy: boolean; onClose: () => void; onPick: (x: Picked) => void}) {
  const {lang} = useI18n(), group = at.id, decksOnly = !!into;
  const l = useLoad(async () => {
    const [d, t, g] = await Promise.all([api<AllDecks>('/api/decks'), api<AllTests>('/api/tests'), api<GroupFull>(`/api/groups/${group}`)]);
    const has = new Set([...g.decks, ...g.quizzes].map((x) => x.id)), names = (list: {name: string}[]) => new Set(list.map((x) => x.name));
    const free = <T extends {id: string}>(list: T[]) => list.filter((x) => !has.has(x.id));
    const by = new Map([...d.explore, ...d.mine].map((x) => [x.id, x])), inside = (f: FolderBrief) => free(f.decks.flatMap((id) => by.get(id) ?? [])).map(deckOf);
    // Folders saved from Explore keep their decks and quizzes inside.
    const folders = from === 'explore' ? d.exploreFolders : d.folders.filter((f) => !f.group), held = new Set(folders.flatMap((f) => f.decks));
    const ready = t.folders.filter((f) => from === 'explore' || f.saved), filed = new Set(ready.flatMap((f) => f.quizzes));
    return {
      decks: free<DeckBrief>(from === 'explore' ? d.explore : d.mine.filter((x) => x.own || !x.group)).filter((x) => !held.has(x.id)).map(deckOf),
      folders: folders.map((f) => ({id: f.id, name: f.name, own: 'own' in f && !!f.own, decks: inside(f)})).filter((f) => f.decks.length),
      quizzes: decksOnly ? [] : free<TestBrief>(from === 'explore' ? t.explore.filter((x) => !filed.has(x.id)) : ownQuizzes(t)).map(quizOf),
      quizFolders: decksOnly ? [] : ready.map((f) => ({id: f.id, name: f.name, quizzes: insideOf(f, t).map(quizOf)})),
      // A copy has another id, so what is already here is known by its name.
      here: {deck: names(g.decks), quiz: names(g.quizzes), folder: names(g.folders)},
    };
  }, from + group + lang);
  const [chosen, setChosen] = useState<LibraryKind | null>(null), [typed, setQ] = useState('');
  const d = l.data, inDecks = d ? [...d.decks, ...d.folders.flatMap((f) => f.decks)] : [], inQuizzes = d ? [...d.quizzes, ...d.quizFolders.flatMap((f) => f.quizzes)] : [], all = inDecks.length + inQuizzes.length;
  const tab = chosen ?? (d && !inDecks.length ? 'tests' : 'decks'), q = meant(typed, () => (tab === 'decks' ? inDecks : inQuizzes).map((x) => x.name));
  const already = (kind: Picked['kind'], name: string) => !!d?.here[kind].has(name) && ` · ${tr('already here', 'уже добавлено')}`;
  const by = (x: Thing) => (from === 'explore' && x.author ? ` · ${tr('by', 'автор')} ${x.author}` : '');
  const row = (kind: 'deck' | 'quiz', x: Thing, icon: number | string, note: ReactNode, done = added.includes(x.id)) => <button type="button" className={`group-row ${done ? 'added' : ''}`} key={x.id} disabled={busy || done} onClick={() => onPick({kind, id: x.id, name: x.name || tr('New quiz', 'Новый квиз'), copy: !x.own})}><DeckIcon icon={icon} size={44} /><span className="grow"><b>{soft(x.name || tr('New quiz', 'Новый квиз'))}</b><small>{note}{by(x)}{done ? ` · ${tr('added', 'добавлено')}` : !x.own && already(kind, x.name)}</small></span><Icon data={done ? Check : Plus} size={20} /></button>;
  const deck = (x: Thing) => row('deck', x, x.icon!, cards(x.total));
  const quiz = (x: Thing) => row('quiz', x, TEST_ICON, <>{currentLabels().questions(x.total)}{x.draft && <span className="draft">{tr('Draft', 'Черновик')}</span>}</>);
  const folder = (kind: 'deck' | 'quiz', f: {id: string; name: string; own?: boolean}, n: string, rows: ReactNode) => <details className="group-folder" key={f.id}><summary className="group-row"><FolderIcon size={44} /><span className="grow"><b>{soft(f.name)}</b><small>{n}{kind === 'deck' && already('folder', f.name)}</small></span><Icon data={ChevronRight} size={18} /></summary>
    <div className="group-rows">{kind === 'deck' && !decksOnly && <button type="button" className="group-row link" disabled={busy || added.includes(f.id)} onClick={() => onPick({kind: 'folder', id: f.id, name: f.name, copy: !f.own})}><Icon data={added.includes(f.id) ? Check : Plus} size={20} />{added.includes(f.id) ? tr('The folder is added', 'Папка добавлена') : tr('Add the whole folder', 'Добавить всю папку')}</button>}{rows}</div></details>;
  const list = !d ? [] : q.trim() ? tab === 'decks' ? inDecks.filter((x) => matches(x.name, q)).map(deck) : inQuizzes.filter((x) => matches(x.name, q)).map(quiz)
    : tab === 'decks' ? [...d.folders.map((f) => folder('deck', f, decksN(f.decks.length), f.decks.map(deck))), ...d.decks.map(deck)]
      : [...d.quizFolders.map((f) => folder('quiz', f, quizzesN(f.quizzes.length), f.quizzes.map(quiz))), ...d.quizzes.map(quiz)];
  return <Panel open tall={all > 6} kind="group-window" title={from === 'explore' ? tr('From Explore', 'Из каталога') : tr('From my Library', 'Из моей библиотеки')} onClose={onClose} foot={added.length > 0 && <Main onClick={onClose}>{tr('Done', 'Готово')}</Main>}>{!d ? l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />
    : all ? <>{!!inDecks.length && !!inQuizzes.length && <KindTabs value={tab} onChange={setChosen} />}{(all > 8 || !!q) && <Search value={typed} onChange={setQ} near={q !== typed} label={from === 'explore' ? tr('Search Explore', 'Поиск в каталоге') : tr('Search my Library', 'Поиск в моей библиотеке')} />}
      {(from === 'explore' || (tab === 'decks' ? [...inDecks] : [...inQuizzes]).some((x) => !x.own)) && <p className="note">{from === 'explore' ? isClass(at) ? tr('The class gets a copy. All editors can edit it.', 'В класс попадёт копия. Править её могут все редакторы.') : tr('The group gets a copy. All editors can edit it.', 'В группу попадёт копия. Править её могут все редакторы.') : tr('What you saved from other authors is added as a copy.', 'Сохранённое у других авторов добавляется копией.')}</p>}
      {list.length ? <div className="group-rows">{list}</div> : <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}</>
      : <div className="center"><h2>{tr('Nothing to add', 'Добавить нечего')}</h2></div>}</Panel>;
}
