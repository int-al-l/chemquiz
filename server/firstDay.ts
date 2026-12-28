import {localCard} from './catalog.ts';
import {randomUUID} from 'node:crypto';
import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {openDb, type DB} from './db.ts';

const items = [
  'beaker', 'test-tube', 'erlenmeyer-flask', 'round-bottom-flask', 'reagent-bottle',
  'watch-glass', 'evaporating-dish', 'graduated-cylinder', 'volumetric-flask', 'pasteur-pipette',
  'graduated-pipette', 'glass-funnel', 'stirring-rod', 'spatula', 'wash-bottle',
  'mortar-and-pestle', 'test-tube-rack', 'filter-paper', 'balance', 'thermometer',
];
const author = 'Denis Chusov';
export function publishFirstDay(db: DB, owner: number) {
  return db.transaction(() => {
    if (!db.prepare("SELECT 1 FROM users WHERE id=? AND trim(name)=? COLLATE NOCASE AND sub LIKE 'odan:%'").get(owner, author))
      throw new Error('Проверьте аккаунт Odan');
    const id = 'first-day-in-the-lab';
    const old = db.prepare('SELECT owner_id, deleted FROM decks WHERE id=?').get(id) as {owner_id:number; deleted:number} | undefined;
    if (old && (old.owner_id !== owner || old.deleted)) throw new Error('Колода удалена или принадлежит другому аккаунту');
    db.prepare('INSERT OR IGNORE INTO verified_authors(user_id) VALUES (?)').run(owner);
    if (old) return;
    const now = Date.now();
    db.prepare('INSERT INTO decks(id,owner_id,author,name,icon,public,created_at,updated_at) VALUES (?,?,?,?,8,1,?,?)')
      .run(id, owner, author, 'First Day in the Lab', now, now);
    const copy = db.prepare(`INSERT INTO cards(id,deck_id,position,name,description,images,topic)
      SELECT ?,?,?,c.name,c.description,c.images,c.topic FROM cards c JOIN decks d ON d.id=c.deck_id
      WHERE c.id=? AND c.deleted_at IS NULL AND d.owner_id IS NULL AND d.group_id IS NULL AND d.public=1 AND d.deleted=0`);
    items.forEach((key, i) => {
      if (!copy.run(randomUUID(), id, i, 'lab-' + key).changes) throw new Error('Нет карточки ' + key);
    });
  }).immediate();
}

// One-time production import. Bind the existing SSO account by ID, never by display name on later logins.
export function importFirstDay(db: DB) {
  return db.transaction(() => {
    db.exec('CREATE TABLE IF NOT EXISTS completed_imports (key TEXT PRIMARY KEY)');
    const key = 'first-day-in-the-lab';
    if (!db.prepare('INSERT OR IGNORE INTO completed_imports VALUES (?)').run(key).changes) return;
    if (db.prepare('SELECT 1 FROM decks WHERE id=?').get(key)) return;
    const matches = db.prepare("SELECT id, created_at FROM users WHERE sub LIKE 'odan:%' AND trim(name)=? COLLATE NOCASE")
      .all(author) as {id: number; created_at: number}[];
    if (matches.length !== 1 || matches[0].created_at >= Date.parse('2026-12-28T09:40:00Z')) {
      console.warn('First Day import skipped: existing Odan account not uniquely identified');
      return;
    }
    publishFirstDay(db, matches[0].id);
  }).immediate();
}

// Upgrade the original 20 editable copies in place so their review histories stay attached.
const extra = ['anti-splash-adapter', 'filtering-flask', 'liebig-condenser', 'allihn-condenser'];
export function updateFirstDay(db: DB) {
  const id = 'first-day-in-the-lab';
  db.transaction(() => {
    db.exec('CREATE TABLE IF NOT EXISTS completed_imports (key TEXT PRIMARY KEY)');
    const key = id + '-ru-24';
    if (db.prepare('SELECT 1 FROM completed_imports WHERE key=?').get(key)) return;
    if (!db.prepare(`SELECT 1 FROM decks d JOIN verified_authors v ON v.user_id=d.owner_id
      WHERE d.id=? AND d.author=? AND d.deleted=0 AND d.group_id IS NULL AND d.source_id IS NULL
      AND d.name='First Day in the Lab' AND d.updated_at=d.created_at`).get(id, author)) return;
    const source = db.prepare(`SELECT c.id,c.name,c.description,c.images,c.topic FROM cards c
      JOIN decks d ON d.id=c.deck_id WHERE c.id=? AND c.deleted_at IS NULL
      AND d.owner_id IS NULL AND d.group_id IS NULL AND d.public=1 AND d.deleted=0`);
    const rows = [...items, ...extra].map(k => {
      const row = source.get('lab-' + k) as {id:string; name:string; description:string; images:string; topic:string} | undefined;
      if (!row) throw new Error('Нет карточки ' + k);
      const ru = localCard(row, true);
      if (ru.name === row.name || !ru.description || ru.topic === row.topic) throw new Error('Нет перевода ' + k);
      return {row, ru};
    });
    const old = db.prepare('SELECT id,name FROM cards WHERE deck_id=? AND deleted_at IS NULL ORDER BY position').all(id) as {id:string; name:string}[];
    if (old.length !== items.length || old.some((c, i) => c.name !== rows[i].row.name)) return;
    const update = db.prepare('UPDATE cards SET name=?,description=?,topic=?,version=version+1 WHERE id=?');
    const insert = db.prepare('INSERT INTO cards(id,deck_id,position,name,description,images,topic) VALUES (?,?,?,?,?,?,?)');
    rows.forEach(({ru}, i) => {
      if (old[i]) update.run(ru.name, ru.description, ru.topic, old[i].id);
      else insert.run(randomUUID(), id, i, ru.name, ru.description, ru.images, ru.topic);
    });
    db.prepare('UPDATE decks SET name=?, updated_at=? WHERE id=?').run('Первый день в лаборатории', Date.now(), id);
    db.prepare('INSERT INTO completed_imports VALUES (?)').run(key);
  }).immediate();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.env.DB_FILE;
  if (!file || !existsSync(file)) throw new Error('Укажите DB_FILE');
  const db = openDb(file);
  try {
    const [action, id] = process.argv.slice(2);
    if (action === 'list') console.table(db.prepare("SELECT id,name,email FROM users WHERE trim(name)=? COLLATE NOCASE AND sub LIKE 'odan:%'").all(author));
    else if (action === 'publish' && Number.isSafeInteger(Number(id))) { publishFirstDay(db, Number(id)); updateFirstDay(db); }
    else throw new Error('list | publish ID');
  } finally { db.close(); }
}
