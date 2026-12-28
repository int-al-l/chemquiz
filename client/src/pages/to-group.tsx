// The same as Add in a group, from the other side: a deck, a folder or a quiz goes to one or several groups and classes.
import {Icon} from '@gravity-ui/uikit';
import {useState} from 'react';
import {api} from '../api.ts';
import type {GroupBrief} from '../api.ts';
import {currentLabels, tr} from '../i18n.tsx';
import {Cap, Check, Persons, Plus} from '../icons.ts';
import {say} from '../toast.tsx';
import {Failed, Main, Panel, Waiting, soft, useLoad} from '../ui.tsx';
import {isClass, run} from './group-parts.tsx';

export type GroupItem = 'deck' | 'quiz' | 'folder';
export const ToGroupLine = ({onClick}: {onClick: () => void}) => <button type="button" onClick={onClick}>{tr('Add to a group', 'Добавить в группу')}</button>;
/** `own`: it is shown and its author goes on editing it; anything else goes as a copy. `here`: groups that have it already. */
export function ToGroup({kind, id, own, here, onClose, onDone}: {kind: GroupItem; id: string; own: boolean; here: string[]; onClose: () => void; onDone: () => void}) {
  const l = useLoad(() => api<{groups: GroupBrief[]}>('/api/groups'), 'to-group');
  const [added, setAdded] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const list = l.data?.groups.filter((g) => g.role !== 'member');
  const put = async (g: GroupBrief) => {
    setBusy(true);
    if (await run(() => api(`/api/groups/${g.id}/add`, 'POST', {kind, item: id, give: false}))) { say(tr('Added', 'Добавлено')); setAdded((x) => [...x, g.id]); onDone(); }
    setBusy(false);
  };
  return <Panel open kind="group-window" title={tr('Add to a group', 'Добавить в группу')} onClose={onClose} foot={added.length > 0 && <Main onClick={onClose}>{tr('Done', 'Готово')}</Main>}>
    {!list ? l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />
      : !list.length ? <div className="center"><h2>{tr('No groups yet', 'Групп пока нет')}</h2><Main to="/groups">{tr('Create', 'Создать')}</Main></div>
        : <><p className="note">{own ? tr('Only you can edit it.', 'Править сможете только вы.') : tr('The group gets a copy. All editors can edit it.', 'В группу попадёт копия. Править её могут все редакторы.')}</p>
          <div className="group-rows">{list.map((g) => { const done = here.includes(g.id) || added.includes(g.id); return <button type="button" className={`group-row ${done ? 'added' : ''}`} key={g.id} disabled={busy || done} onClick={() => void put(g)}>
            <span className="deck-icon group-icon" style={{width: 44, height: 44}}><Icon data={isClass(g) ? Cap : Persons} size={24} /></span><span className="grow"><b>{soft(g.name)}</b><small>{isClass(g) ? currentLabels().students(g.people) : currentLabels().people(g.people)}{done && ` · ${added.includes(g.id) ? tr('added', 'добавлено') : tr('already here', 'уже добавлено')}`}</small></span><Icon data={done ? Check : Plus} size={20} /></button>; })}</div></>}</Panel>;
}
