// Refresh built-in decks on startup, preserving progress for retained cards.
import {readFileSync} from 'node:fs';
import {safetyDecks} from './safety.ts';
import type {DB} from './db.ts';

const lessonDecks = safetyDecks.filter(d => d.id === 'ghs');

interface SeedFile {folders: {id: string; name: string}[]; decks: Seed[]}
interface Seed {id: string; name: string; icon: number; /** The deck it was cut from. */ was?: string; folder?: string; cards: {id: string; name: string; description: string; images?: string[]; topic?: string}[]}

export function seed(db: DB, file?: URL) {
 const blocks=[
 ['Первое знакомство с посудой','Какие предметы встречаются на рабочем столе?','beaker test-tube test-tube-rack stirring-rod spatula watch-glass'],
 ['Объём и перенос жидкости','Сравните форму и назначение разных пипеток.','pasteur-pipette graduated-pipette volumetric-pipette micropipette volumetric-flask wash-bottle'],
 ['Посуда для вакуумного фильтрования','Обратите внимание на различия между воронками Бюхнера и Шотта.','buchner-funnel filtering-flask fritted-filter-funnel water-aspirator support-stand clamp']
 ].map(([title,intro,s],i)=>({id:'lab'+i,title,intro,cards:s.split(' ').map(k=>'lab-'+k)}));
 db.prepare("INSERT OR IGNORE INTO courses(path,live,revision) VALUES('/f/lab-glassware',?,1)").run(JSON.stringify({title:'Базовая лабораторная посуда',blocks}));

  const {folders, decks} = JSON.parse(readFileSync(file ?? new URL('../data/decks.json', import.meta.url), 'utf8')) as SeedFile;
  if (!file) decks.splice(decks.filter((d) => d.folder === 'lab-glassware').length, 0, ...lessonDecks);
  const deck = db.prepare(`INSERT INTO decks (id, owner_id, author, name, icon, public, created_at, updated_at) VALUES (?, NULL, 'OdanQuiz', ?, ?, 1, ?, ?)
    ON CONFLICT (id) DO UPDATE SET author = excluded.author, name = excluded.name, icon = excluded.icon, created_at = excluded.created_at`);
  const card = db.prepare(`INSERT INTO cards (id, deck_id, position, name, description, images, topic) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (id) DO UPDATE SET deck_id = excluded.deck_id, position = excluded.position, name = excluded.name, description = excluded.description, images = excluded.images, topic = excluded.topic`);
  db.transaction(() => {
    for (const [n, d] of decks.entries()) {
      deck.run(d.id, d.name, d.icon, n, Date.now());
      d.cards.forEach((c, i) => card.run(c.id, d.id, i, c.name, c.description, JSON.stringify(c.images ?? []), c.topic ?? ''));
    }
    // Retired questions have no translation and would appear in English in every locale.
    if (!file) {
      db.prepare("DELETE FROM decks WHERE owner_id IS NULL AND id IN ('safety-ru', 'element-names')").run();
      const prune = db.prepare('DELETE FROM cards WHERE deck_id = ? AND id NOT IN (SELECT value FROM json_each(?))');
      for (const d of lessonDecks) prune.run(d.id, JSON.stringify(d.cards.map(c => c.id)));
    }
    for (const f of folders) {
      const list = decks.filter((d) => d.folder === f.id);
      const isNew = !db.prepare('SELECT 1 FROM folders WHERE id = ?').get(f.id);
      db.prepare(`INSERT INTO folders (id, owner_id, author, name, public, created_at) VALUES (?, NULL, 'OdanQuiz', ?, 1, ?) ON CONFLICT (id) DO UPDATE SET author = excluded.author, name = excluded.name`).run(f.id, f.name, Date.now());
      db.prepare('DELETE FROM folder_decks WHERE folder_id = ?').run(f.id);
      list.forEach((d, i) => db.prepare('INSERT INTO folder_decks VALUES (?,?,?)').run(f.id, d.id, i));
      if (!isNew) continue;
      // Those who had the old single deck, or every deck of the folder, now have the folder.
      const old = [...new Set(list.flatMap((d) => d.was ?? []))], q = (a: unknown[]) => a.map(() => '?').join(',');
      const users = db.prepare(`SELECT user_id FROM saved WHERE deck_id IN (${q(old)}) UNION SELECT user_id FROM saved WHERE deck_id IN (${q(list)}) GROUP BY user_id HAVING COUNT(*) = ?`)
        .all(...old, ...list.map((d) => d.id), list.length) as {user_id: number}[];
      for (const {user_id} of users) {
        db.prepare('INSERT INTO saved_folders (user_id, folder_id, at) VALUES (?,?,?)').run(user_id, f.id, Date.now());
        list.forEach((d, i) => { db.prepare('INSERT INTO saved_folder_decks (user_id, folder_id, deck_id, position) VALUES (?,?,?,?)').run(user_id, f.id, d.id, i); db.prepare('DELETE FROM saved WHERE user_id = ? AND deck_id = ?').run(user_id, d.id); });
      }
    }
    // The cards have moved with everyone's progress, so the old deck can go.
    for (const id of new Set(decks.flatMap((d) => d.was ?? []))) if (!decks.some((d) => d.id === id)) db.prepare('DELETE FROM decks WHERE id = ? AND owner_id IS NULL').run(id);
  })();
}
