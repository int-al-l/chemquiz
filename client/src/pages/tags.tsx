// Subjects of a material in Explore: their names, the buttons to pick them and the window where they are picked before a material is shown.
import {useEffect, useState} from 'react';
import {MAX_TAGS, TAGS} from '../../../shared/tags.ts';
import type {Tag} from '../../../shared/tags.ts';
import {api} from '../api.ts';
import {tr} from '../i18n.tsx';
import {Main, Panel} from '../ui.tsx';
import {run} from './group-parts.tsx';
import './catalog.css';

export const tagName = (t: Tag) => ({
  chemistry: tr('Chemistry', 'Химия'), biology: tr('Biology', 'Биология'), physics: tr('Physics', 'Физика'), maths: tr('Maths', 'Математика'), computing: tr('Computing', 'Информатика'),
  medicine: tr('Medicine', 'Медицина'), geography: tr('Geography', 'География'), history: tr('History', 'История'), society: tr('Social studies', 'Обществознание'), languages: tr('Languages', 'Языки'),
  literature: tr('Literature', 'Литература'), art: tr('Art', 'Искусство'), other: tr('Other', 'Другое'),
})[t];

export function TagPick({value, onChange}: {value: Tag[]; onChange: (v: Tag[]) => void}) {
  const full = value.length >= MAX_TAGS;
  return <div className="tag-pick" role="group" aria-label={tr('Tags', 'Теги')}><div className="tag-head"><b>{tr('Tags', 'Теги')}</b><small>{tr(`1 to ${MAX_TAGS}`, `от 1 до ${MAX_TAGS}`)}</small></div>
    <div className="chips">{TAGS.map((t) => { const on = value.includes(t); return <button key={t} type="button" className="cat-ours" aria-pressed={on} disabled={full && !on} onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}>{tagName(t)}</button>; })}</div></div>;
}

/** Where there is only a switch, tags are picked in this window, and the material appears in Explore after Done. */
export function TagsWindow({open, url, tags, before, onClose, onDone}: {open: boolean; url: string; tags: Tag[]; /** What has to be saved first. */ before?: () => Promise<boolean>; onClose: () => void; onDone: (tags: Tag[]) => void}) {
  const [picked, setPicked] = useState(tags), [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setPicked(tags); }, [open]);
  const show = async () => {
    setBusy(true);
    const ok = (!before || await before()) && await run(() => api(`${url}/public`, 'PUT', {public: true, tags: picked}));
    setBusy(false);
    if (ok) onDone(picked);
  };
  return <Panel open={open} title={tr('Show in Explore', 'Показывать в каталоге')} onClose={onClose} foot={<Main disabled={!picked.length || busy} onClick={() => void show()}>{tr('Done', 'Готово')}</Main>}>
    <TagPick value={picked} onChange={setPicked} /></Panel>;
}
