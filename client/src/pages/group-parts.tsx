// What decks, folders and quizzes of groups have on their own pages: who edits now, the history of a card, deleted cards, moving, giving.
import {Fragment, createContext, useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import {Link, useLocation, useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {api} from '../api.ts';
import {copyText} from '../copy.ts';
import type {Card, GroupFull, Place} from '../api.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {Lock} from '../icons.ts';
import type {Conflict, Mark} from '../sync.ts';
import {say} from '../toast.tsx';
import {Avatar, Failed, FolderIcon, Main, Panel, Pic, Toggle, Waiting, useLoad, soft} from '../ui.tsx';

/** Inside Groups the links of decks, folders and quizzes stay there: /groups/x/d/y. Elsewhere it is an empty string. */
export const baseOf = (path: string) => /^\/groups\/[^/]+(?=\/)/.exec(path)?.[0] ?? '';
export const useBase = () => baseOf(useLocation().pathname);
/** On a computer the list of groups is on the left. It is asked again when something in it changes. */
export const GroupList = createContext<{again: () => void} | null>(null);

export const isClass = (p: {kind: string}) => p.kind === 'class';
export const roleName = (kind: string, role: string) => (role === 'owner' ? tr('Owner', 'Владелец') : role === 'editor' ? tr('Editor', 'Редактор') : kind === 'class' ? tr('Student', 'Ученик') : tr('Member', 'Участник'));
export const editedBy = (d: {editedBy?: {name: string; you: boolean}; at: number}) => d.editedBy && tr(`edited by ${d.editedBy.you ? 'you' : d.editedBy.name}, ${currentLabels().ago(d.at)}`, `${d.editedBy.you ? 'ваша правка' : `правка: ${d.editedBy.name}`}, ${currentLabels().ago(d.at)}`);

export function EditingNow({marks, item}: {marks: Mark[]; item: string}) {
  const list = marks.filter((m) => m.item === item);
  if (!list.length) return null;
  const names = [...new Set(list.map((m) => m.name))].join(', ');
  return <span className="editing-now"><Avatar n={list[0].avatar} size={22} /><span>{list.length > 1 ? tr(`${names} are editing`, `Правят: ${names}`) : tr(`${names} is editing`, `Правит ${names}`)}</span></span>;
}
export const OnlyAuthor = ({name}: {name: string}) => <span className="only-author"><Icon data={Lock} size={16} />{tr(`Only ${name} can edit`, `Править может только ${name}`)}</span>;

const failed = (e: unknown) => say(currentLabels().errorText(e as Error));
/** Runs something that can fail and says so at the bottom. */
export const run = async (f: () => Promise<unknown>) => { try { await f(); return true; } catch (e) { failed(e); return false; } };

/** A line of a menu: the same deck or quiz once more, open to be changed. Another variant of a test starts from it. */
/** A line of a menu: the address of a page for a chat. */
export const LinkLine = ({path, className, onDone}: {path: string; className?: string; onDone?: () => void}) => <button type="button" className={className} onClick={() => { onDone?.(); void copyText(location.origin + path).then((ok) => say(ok ? tr('Link copied', 'Ссылка скопирована') : tr('Could not copy', 'Не удалось скопировать'))); }}>{tr('Copy link', 'Скопировать ссылку')}</button>;
export function CopyLine({kind, name, body, folder, onDone}: {kind: 'deck' | 'quiz'; name: string; body: object; /** An own folder of the deck. */ folder?: string; onDone: () => void}) {
  const go = useNavigate(), end = tr(' (copy)', ' (копия)'), url = kind === 'deck' ? '/api/decks' : '/api/tests';
  const make = async () => {
    const {id} = await api<{id: string}>(url, 'POST', {...body, name: name.slice(0, 80 - end.length).trim() + end});
    if (folder) await api(`${url}/${id}/folder`, 'PUT', {folder}).catch(() => {});
    onDone(); go(`/${kind === 'deck' ? 'd' : 'q'}/${id}/edit`);
  };
  const [busy, setBusy] = useState(false);
  return <button type="button" disabled={busy} onClick={() => { setBusy(true); void run(make).then(() => setBusy(false)); }}>{tr('Make a copy', 'Сделать копию')}</button>;
}
/** Saves a table to the device. */
export const saveTable = (name: string, rows: (x: typeof import('../export.ts'), ru: boolean) => (string | number)[][]) => void import('../export.ts').then((x) => x.download(name, rows(x, tr('en', 'ru') === 'ru')), () => say(tr('No connection', 'Нет соединения')));
/** A line of a menu that saves the deck or the quiz as a table. */
export const TableLine = ({name, rows, onDone}: {name: string; rows: (x: typeof import('../export.ts'), ru: boolean) => string[][]; onDone: () => void}) => <button type="button" onClick={() => { onDone(); saveTable(name, rows); }}>{tr('Download as a table', 'Скачать таблицу')}</button>;

const CardText = ({c}: {c: Pick<Card, 'name' | 'description' | 'images'>}) => <>{c.images[0] && <span className="mini"><Pic src={c.images[0]} /></span>}<span className="grow"><b>{soft(c.name || tr('No name', 'Без названия'))}</b>{c.description && <small>{c.description}</small>}</span></>;

interface Entry {id: number; who: string; you: boolean; avatar: number; at: number; now: boolean; name: string; description: string; images: string[]}
export function History({card, onClose, onDone}: {card: string; onClose: () => void; onDone: () => void}) {
  const l = useLoad(() => api<{list: Entry[]}>(`/api/cards/${card}/history`), card);
  const [busy, setBusy] = useState(false);
  const restore = async (id: number) => { setBusy(true); if (await run(() => api(`/api/cards/${card}/history/${id}`, 'POST', {}))) { say(tr('Restored', 'Восстановлено')); onDone(); } setBusy(false); };
  return <Panel open tall kind="group-window" title={tr('History', 'История')} onClose={onClose}>{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} />
    : <div className="group-rows">{l.data.list.map((h) => <div className="group-row" key={h.id}><Avatar n={h.avatar} size={40} /><span className="grow"><b>{h.you ? tr('You', 'Вы') : h.who}, {currentLabels().ago(h.at)}</b>
      <span className="was">{h.images[0] && <span className="mini"><Pic src={h.images[0]} /></span>}<small>{[h.name, h.description].filter(Boolean).join('. ')}</small></span></span>
      {h.now ? <span className="draft">{tr('Current', 'Сейчас')}</span> : <button type="button" className="link" disabled={busy} onClick={() => void restore(h.id)}>{tr('Restore', 'Вернуть')}</button>}</div>)}</div>}</Panel>;
}

interface Gone extends Card {at: number; by: string | null; you: boolean}
export function DeletedCards({deck, onClose, onDone}: {deck: string; onClose: () => void; onDone: () => void}) {
  const l = useLoad(() => api<{cards: Gone[]}>(`/api/decks/${deck}/deleted`), deck);
  const restore = async (id: string) => { if (await run(() => api(`/api/cards/${id}/restore`, 'POST', {}))) { l.again(); onDone(); } };
  return <Panel open tall kind="group-window" title={tr('Deleted cards', 'Удалённые карточки')} onClose={onClose}>{l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} />
    : !l.data.cards.length ? <div className="center"><h2>{tr('No deleted cards', 'Удалённых карточек нет')}</h2></div>
      : <><div className="group-rows">{l.data.cards.map((c) => <div className="group-row" key={c.id}>{c.images[0] && <span className="mini"><Pic src={c.images[0]} /></span>}<span className="grow"><b>{soft(c.name || c.description || tr('No name', 'Без названия'))}</b>
        <small>{c.you ? tr(`Deleted by you, ${currentLabels().ago(c.at)}`, `Вы удалили ${currentLabels().ago(c.at)}`) : tr(`Deleted by ${c.by ?? '—'}, ${currentLabels().ago(c.at)}`, `Удаление: ${c.by ?? '—'}, ${currentLabels().ago(c.at)}`)}</small></span>
        <button type="button" className="link" onClick={() => void restore(c.id)}>{tr('Restore', 'Вернуть')}</button></div>)}</div><p className="note">{tr('Kept for 30 days', 'Хранятся 30 дней')}</p></>}</Panel>;
}

/** Two versions of the same card or question. */
export function ConflictWindow<T>({c, show, question, onChoose}: {c: Conflict<T>; show: (t: T) => ReactNode; question?: boolean; onChoose: (mine: boolean) => void}) {
  const [mine, setMine] = useState(true);
  const who = c.by ?? tr('Somebody', 'Кто-то');
  const title = c.theirs ? (question ? tr(`${who} changed this question too`, `${who}: этот вопрос тоже изменён`) : tr(`${who} changed this card too`, `${who}: эта карточка тоже изменена`))
    : question ? tr('This question was deleted', 'Этот вопрос удалён') : c.by ? tr(`${who} deleted this card`, `${who}: карточка удалена`) : tr('This card was deleted', 'Эта карточка удалена');
  const option = (v: boolean, name: string, body: ReactNode) => <button type="button" className="version" role="radio" aria-checked={mine === v} onClick={() => setMine(v)}><b>{soft(name)}</b><span>{body}</span></button>;
  return <Panel open kind="group-window conflict" title={title} onClose={() => {}} foot={<Main onClick={() => onChoose(mine)}>{c.theirs || mine ? tr('Keep this version', 'Оставить эту версию') : tr('Delete', 'Удалить')}</Main>}>
    <div className="versions" role="radiogroup" aria-label={title}>{option(true, tr('Your version', 'Ваша версия'), show(c.mine))}
      {c.theirs ? option(false, tr(`${who}’s version`, `Версия: ${who}`), show(c.theirs)) : option(false, tr('Leave it deleted', 'Оставить удалённым'), null)}</div></Panel>;
}
export const showCard = (c: Pick<Card, 'name' | 'description' | 'images'>) => <CardText c={c} />;

export function MoveInGroup({group, deck, onClose, onDone}: {group: string; deck: string; onClose: () => void; onDone: () => void}) {
  const l = useLoad(() => api<GroupFull>(`/api/groups/${group}`), group);
  const now = l.data?.folders.find((f) => f.decks.includes(deck))?.id ?? null;
  const [v, setV] = useState<string | null>(null);
  useEffect(() => { if (l.data) setV(now); }, [l.data]);
  const row = (id: string | null, name: string, icon?: number | string) => <label className="pick-row" key={id ?? ''}>{id && <FolderIcon icon={icon} />}<span className="grow"><b>{soft(name)}</b></span><input type="radio" name="folder" checked={v === id} onChange={() => setV(id)} /></label>;
  const save = async () => { if (v === now || await run(() => api(`/api/groups/${group}/decks/${deck}/folder`, 'PUT', {folder: v}))) onDone(); };
  return <Panel open title={tr('Move to folder', 'Переместить в папку')} onClose={onClose} foot={<Main disabled={!l.data} onClick={() => void save()}>{tr('Done', 'Готово')}</Main>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <div className="rows" role="radiogroup" aria-label={tr('Folder', 'Папка')}>{row(null, tr('No folder', 'Без папки'))}{l.data.folders.map((f) => row(f.id, f.name, f.icon))}</div>}</Panel>;
}

const give = async (p: Place, kind: 'deck' | 'quiz', id: string, onDone: () => void) => { if (await run(() => api(`/api/groups/${p.id}/add`, 'POST', {kind, item: id, give: true}))) { say(tr('All editors can edit now', 'Теперь править могут все редакторы')); onDone(); } };
/** Lines of the menu "⋯" for something shown to groups by this person. With several groups there is one line, and the groups are in a window. */
export function OwnerLines({kind, id, places, onClose, onDone, onMany}: {kind: 'deck' | 'quiz'; id: string; places: Place[]; onClose: () => void; onDone: () => void; onMany: () => void}) {
  if (places.length > 1) return <button type="button" onClick={onMany}>{tr('Groups that have it', 'В каких группах')}</button>;
  return <>{places.map((p) => <Fragment key={p.id}>
    {p.role !== 'member' && <button type="button" onClick={() => { onClose(); void give(p, kind, id, onDone); }}>{tr(`Give to the ${isClass(p) ? 'class' : 'group'}`, `Передать ${isClass(p) ? 'классу' : 'группе'}`)}</button>}
    <button type="button" className="danger" onClick={() => { onClose(); void takeOut(p, kind, id, onDone); }}>{tr(`Remove from the ${isClass(p) ? 'class' : 'group'}`, `Убрать из ${isClass(p) ? 'класса' : 'группы'}`)}</button></Fragment>)}</>;
}
export function OwnerPlaces({kind, id, places, onClose, onDone}: {kind: 'deck' | 'quiz'; id: string; places: Place[]; onClose: () => void; onDone: () => void}) {
  return <Panel open kind="group-window" title={tr('Groups that have it', 'В каких группах')} onClose={onClose}>
    {places.length ? <div className="group-rows">{places.map((p) => <div className="group-row place-row" key={p.id}><span className="grow"><Link to={`/groups/${p.id}`}><b>{soft(p.name)}</b></Link></span>
      <span className="acts">{p.role !== 'member' && <button type="button" className="link" onClick={() => void give(p, kind, id, onDone)}>{tr('Give', 'Передать')}</button>}
        <button type="button" className="link danger" onClick={() => void takeOut(p, kind, id, onDone)}>{tr('Remove', 'Убрать')}</button></span></div>)}</div> : <div className="center"><h2>{tr('Removed everywhere', 'Убрано отовсюду')}</h2></div>}
    {places.some((p) => p.role !== 'member') && <p className="note">{tr('Give: the material becomes the group’s, and all its editors can edit it.', '«Передать»: материал станет общим, и править его смогут все редакторы группы.')}</p>}</Panel>;
}
/** Takes something out of the group, or deletes what belongs to it, and lets it be brought back. */
export async function takeOut(p: {id: string}, kind: 'deck' | 'quiz' | 'folder', id: string, then: () => void, text = tr('Removed', 'Убрано')) {
  const url = `/api/groups/${p.id}/items/${kind}/${id}`;
  if (!await run(() => api(url, 'DELETE', {}))) return;
  then();
  say(text, () => run(() => api(`${url}/restore`, 'POST', {})).then((ok) => { if (ok) dispatchEvent(new Event('groups-changed')); }));
}
/** After a deck or a quiz of one's own is deleted. */
export const sayDeleted = (text: string, url: string) => say(text, () => run(() => api(`${url}/restore`, 'POST', {})).then((ok) => { if (ok) dispatchEvent(new Event('groups-changed')); }));
/** Pages that show materials ask for them again after Undo. */
export function useGroupsChanged(f: () => void) {
  useEffect(() => { addEventListener('groups-changed', f); return () => removeEventListener('groups-changed', f); });
}
/** A line with a switch inside the menu: only for the owner of the group. Tags are picked first, in a window. */
export function ExploreLine({url, on, disabled, onAsk, onOff, again}: {url: string; on: boolean; disabled?: boolean; onAsk: () => void; onOff: () => void; again: () => void}) {
  const label = tr('Show in Explore', 'Показывать в каталоге');
  return <label className="explore-line"><span>{label}</span><Toggle label={label} checked={on} disabled={disabled} onChange={async (v) => { if (v) return onAsk(); onOff(); if (!await run(() => api(`${url}/public`, 'PUT', {public: false}))) again(); }} /></label>;
}
