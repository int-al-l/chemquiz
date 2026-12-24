// Puts the OdanQuiz label on a deck, folder or quiz, or takes it off. See README, «Сохранения и плашка OdanQuiz».
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {openDb} from './db.ts';
import type {DB} from './db.ts';
import type {SaveKind} from './saves.ts';
import {quizFolders, safetyQuizzes} from './safetyQuizzes.ts';

const TABLE = {deck: 'decks', folder: 'folders', quiz: 'tests'} as const;
/** The end of a link says what it is: /d/ a deck, /f/ a folder, /q/ a quiz, /quizzes/f/ a ready folder of quizzes. */
export function readLink(link: string) {
  const m = /(?:^|\/)(quizzes\/f|d|f|q)\/([\w-]+)\/?(?:[?#].*)?$/.exec(link);
  const kinds: Record<string, SaveKind> = {d: 'deck', f: 'folder', q: 'quiz', 'quizzes/f': 'quizzes'};
  return m && {kind: kinds[m[1]], id: m[2]};
}
/** The name of the material, or what is wrong. */
export function setBadge(db: DB, link: string, on: boolean): string {
  const x = readLink(link);
  if (!x) throw new Error('Нужна ссылка на колоду, папку или квиз: /d/…, /f/… или /q/…');
  const ready = x.kind === 'quizzes' ? quizFolders.find((f) => f.id === x.id)?.name.ru : x.id === 'element-names' && x.kind === 'quiz' ? 'Происхождение названий элементов' : x.kind === 'quiz' ? safetyQuizzes.ru.get(x.id)?.name : undefined;
  const row = ready || x.kind === 'quizzes' ? undefined : db.prepare(`SELECT * FROM ${TABLE[x.kind]} WHERE id = ? AND deleted = 0`).get(x.id) as {name: string; source_id?: string | null} | undefined;
  if (!ready && !row) throw new Error('Материал не найден: ' + link);
  if (on && row?.source_id) throw new Error('Это сохранённая копия, плашка ставится только на оригинал');
  db.prepare('INSERT INTO catalog (kind, id, ours) VALUES (?,?,?) ON CONFLICT (kind, id) DO UPDATE SET ours = excluded.ours').run(x.kind, x.id, on ? 1 : 0);
  return ready ?? row!.name;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [what, link] = process.argv.slice(2), file = process.env.DB_FILE ?? 'data/chemquiz.db';
  try {
    if ((what !== 'on' && what !== 'off') || !link) throw new Error('Как запускать: npm run badge -- on|off ССЫЛКА');
    if (!existsSync(file)) throw new Error('Нет файла базы: ' + file);
    const db = openDb(file);
    console.log(`${what === 'on' ? 'Плашка поставлена' : 'Плашка снята'}: ${setBadge(db, link, what === 'on')}`);
    db.close();
  } catch (e) { console.error((e as Error).message); process.exitCode = 1; }
}
