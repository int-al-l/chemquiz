import {useState} from 'react';
import type {ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {Plus} from '../icons.ts';
import {api} from '../api.ts';
import type {TestBrief} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {Failed, FolderIcon, Main, Panel, Waiting, useLoad, soft} from '../ui.tsx';

/** Own folders and the quizzes outside them, in the order of the list. */
export function filed(items: TestBrief[]) {
  const folders = new Map<string, TestBrief[]>();
  for (const x of items) if (x.folder) folders.set(x.folder, [...folders.get(x.folder) ?? [], x]);
  return {folders: [...folders], loose: items.filter((x) => !x.folder)};
}
/** Folders that open in place: the choice of a quiz for a game. */
export function QuizFolders({items, row, active}: {items: TestBrief[]; row: (x: TestBrief) => ReactNode; active?: string}) {
  const {folders, loose} = filed(items);
  return <>{loose.map(row)}{folders.map(([name, list]) =>
    <details key={name} className="quiz-folder" open={list.some(x => x.id === active)}>
      <summary><FolderIcon size={44} /><b className="grow">{soft(name)}</b><small>{list.length}</small></summary>
      <div className="quiz-folder-items">{list.map(row)}</div>
    </details>)}</>;
}

/** The same window as for decks. A folder of quizzes is only a name, so a new one appears with its first quiz. */
export function FileQuiz({id, close, done}: {id: string; close: () => void; done: () => void}) {
  const {errorText} = useI18n();
  const l = useLoad(() => api<{mine: TestBrief[]}>('/api/tests'), id);
  const names = [...new Set(l.data?.mine.flatMap((t) => t.folder || []) ?? [])], now = l.data?.mine.find((t) => t.id === id)?.folder ?? '';
  const [picked, setPicked] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const v = picked ?? now;
  const move = async (value: string) => {
    if (value === now) return done();
    setBusy(true); setError('');
    try { await api(`/api/tests/${id}/folder`, 'PUT', {name: value}); done(); }
    catch (e) { setError(errorText(e as Error)); setBusy(false); }
  };
  const failed = error && <p className="error" role="alert">{error}</p>;
  if (naming) return <Panel open title={tr('New folder', 'Новая папка')} onClose={close}><form onSubmit={(e) => { e.preventDefault(); if (name.trim() && !busy) void move(name.trim()); }}>
    <input className="field" data-first maxLength={80} placeholder={tr('Name', 'Название')} aria-label={tr('Name', 'Название')} value={name} onChange={(e) => setName(e.target.value)} />
    {failed}<Main disabled={busy || !name.trim()} onClick={() => void move(name.trim())}>{tr('Create', 'Создать')}</Main></form></Panel>;
  const row = (value: string, text: string) => <label className="pick-row" key={value}>{value && <FolderIcon />}<span className="grow"><b>{text}</b></span><input type="radio" name="folder" checked={v === value} onChange={() => setPicked(value)} /></label>;
  return <Panel open title={tr('Move to folder', 'Переместить в папку')} onClose={close} foot={<>{failed}<Main disabled={!l.data || busy} onClick={() => void move(v)}>{tr('Done', 'Готово')}</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <div className="rows" role="radiogroup" aria-label={tr('Folder', 'Папка')}>{names.map((n) => row(n, n))}{row('', tr('No folder', 'Без папки'))}
      <button type="button" className="pick-row link" onClick={() => setNaming(true)}><Icon data={Plus} size={22} />{tr('New folder', 'Новая папка')}</button></div>}</Panel>;
}
