import type {ReactNode} from 'react';
import type {TestBrief} from '../api.ts';
import {FolderIcon, soft} from '../ui.tsx';

/** Own folders and the quizzes outside them, in the order of the list. Two folders may have the same name. */
export function filed(items: TestBrief[]) {
  const folders = new Map<string, [string, TestBrief[]]>();
  for (const x of items) if (x.folder) { const id = x.folderId ?? x.folder, now = folders.get(id); if (now) now[1].push(x); else folders.set(id, [x.folder, [x]]); }
  return {folders: [...folders.values()], loose: items.filter((x) => !x.folder)};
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
