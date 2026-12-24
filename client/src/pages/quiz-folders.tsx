import {useState} from 'react';
import type {ReactNode} from 'react';
import {TextInput} from '@gravity-ui/uikit';
import {api} from '../api.ts';
import type {TestBrief} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {FolderIcon, Main, Panel, Second, useLoad} from '../ui.tsx';

export function QuizFolders({items, row, active, expand, tiles}: {
  items: TestBrief[]; row: (x: TestBrief) => ReactNode; active?: string; expand?: boolean; tiles?: boolean;
}) {
  const folders = new Map<string, TestBrief[]>();
  for (const x of items) if (x.folder) {
    if (!folders.has(x.folder)) folders.set(x.folder, []);
    folders.get(x.folder)!.push(x);
  }
  return <>{items.filter(x => !x.folder).map(row)}{[...folders].map(([name, list]) =>
    <details key={name} className="quiz-folder" open={expand || list.some(x => x.id === active)}>
      <summary><FolderIcon size={44} /><b className="grow">{name}</b><small>{list.length}</small></summary>
      <div className={tiles ? 'deck-tiles' : 'quiz-folder-items'}>{list.map(row)}</div>
    </details>)}</>;
}

export function FileQuiz({id, close, done}: {id: string; close: () => void; done: () => void}) {
  const {errorText} = useI18n();
  const l = useLoad(() => api<{mine: TestBrief[]}>('/api/tests'), id);
  const names = [...new Set(l.data?.mine.flatMap(t => t.folder || []) ?? [])];
  const current = l.data?.mine.find(t => t.id === id)?.folder;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const move = async (value: string) => {
    setBusy(true);
    try { await api('/api/tests/' + id + '/folder', 'PUT', {name: value}); done(); }
    catch (e) { setError(errorText(e as Error)); setBusy(false); }
  };
  return <Panel open title={tr('Move to folder', 'Переместить в папку')} onClose={close}>
    {current && <Second disabled={busy} onClick={() => move('')}>{tr('Remove from folder', 'Убрать из папки')}</Second>}
    {names.map(n => <Second key={n} disabled={busy || current === n} onClick={() => move(n)}>{n}</Second>)}
    <TextInput size="xl" value={name} onUpdate={setName} placeholder={tr('New folder name', 'Название новой папки')} controlProps={{maxLength: 80}} />
    <Main disabled={busy || !name.trim()} onClick={() => move(name.trim())}>{tr('Create and move', 'Создать и переместить')}</Main>
    {(error || l.error) && <p role="alert">{error || errorText(l.error!)}</p>}
  </Panel>;
}
