import Database from 'better-sqlite3';
import {randomBytes} from 'node:crypto';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';
import {byName} from '../shared/quiz.ts';
import {finished, isReady, isRight, testAnswer, testQuestion} from '../shared/test.ts';
import type {TestDealt, TestQuestion} from '../shared/test.ts';
import {LEARNED_DAYS} from './srs.ts';

export type DB = Database.Database;

export function openDb(file: string): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
  const db = new Database(file);
  db.function('by_name', {deterministic: true}, (s) => byName(String(s ?? '')));
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, sub TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
    avatar INTEGER NOT NULL DEFAULT 0, sound INTEGER NOT NULL DEFAULT 1, tz TEXT NOT NULL DEFAULT 'UTC',
    created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS verified_authors (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE);
  CREATE TABLE IF NOT EXISTS drawings (
    image TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    ket TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS closeups (image TEXT PRIMARY KEY, source TEXT NOT NULL, look TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS openverse_cache (phrase TEXT PRIMARY KEY, expires INTEGER NOT NULL, photos TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS decks (
    id TEXT PRIMARY KEY, owner_id INTEGER REFERENCES users(id), author TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
    icon INTEGER NOT NULL DEFAULT 0, public INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE, position INTEGER NOT NULL,
    name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', images TEXT NOT NULL DEFAULT '[]', topic TEXT NOT NULL DEFAULT '');
  CREATE INDEX IF NOT EXISTS cards_deck ON cards(deck_id, position);
  CREATE TABLE IF NOT EXISTS saved (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, PRIMARY KEY (user_id, deck_id));
  CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY, owner_id INTEGER REFERENCES users(id), author TEXT NOT NULL DEFAULT '', name TEXT NOT NULL,
    public INTEGER NOT NULL DEFAULT 0, deleted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS folder_decks (
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    position INTEGER NOT NULL, PRIMARY KEY (folder_id, deck_id));
  CREATE INDEX IF NOT EXISTS folder_decks_deck ON folder_decks(deck_id);
  CREATE TABLE IF NOT EXISTS saved_folders (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, PRIMARY KEY (user_id, folder_id));
  -- The decks of a saved folder as the person has accepted them.
  CREATE TABLE IF NOT EXISTS saved_folder_decks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE, position INTEGER NOT NULL, PRIMARY KEY (user_id, folder_id, deck_id));
  CREATE INDEX IF NOT EXISTS saved_folder_decks_deck ON saved_folder_decks(deck_id);
  -- New cards per day: of a deck, or one number for a whole folder, which then counts instead of those of its decks.
  -- A deck with no number is not in Study.
  CREATE TABLE IF NOT EXISTS deck_pace (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    n INTEGER NOT NULL, PRIMARY KEY (user_id, deck_id));
  CREATE TABLE IF NOT EXISTS folder_pace (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    n INTEGER NOT NULL, PRIMARY KEY (user_id, folder_id));
  CREATE TABLE IF NOT EXISTS opened (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
    at INTEGER NOT NULL, PRIMARY KEY (user_id, deck_id));
  CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
    state TEXT NOT NULL, due_day INTEGER NOT NULL, interval INTEGER NOT NULL, again_day INTEGER,
    intro_day INTEGER NOT NULL, last_day INTEGER NOT NULL, PRIMARY KEY (user_id, card_id));
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, card_id TEXT NOT NULL,
    rating INTEGER NOT NULL, at INTEGER NOT NULL, day INTEGER NOT NULL, show_ms INTEGER, counted INTEGER NOT NULL, client_id TEXT,
    UNIQUE (user_id, client_id));
  -- Experience outlives the card: card_id is not a reference on purpose.
  CREATE TABLE IF NOT EXISTS xp (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, card_id TEXT NOT NULL, learned INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, card_id)) WITHOUT ROWID;
  -- Finished multiplayer games, one row for each signed-in person.
  CREATE TABLE IF NOT EXISTS games (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, hosted INTEGER NOT NULL,
    players INTEGER NOT NULL, place INTEGER, at INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', score INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS games_user ON games(user_id);
  -- One immutable question set per room, with separate answers for each participant.
  CREATE TABLE IF NOT EXISTS game_sets (
    id INTEGER PRIMARY KEY, questions TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS game_answers (
    game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
    set_id INTEGER NOT NULL REFERENCES game_sets(id),
    choices TEXT NOT NULL, total INTEGER NOT NULL, correct INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS answers_set ON game_answers(set_id);
  CREATE TRIGGER IF NOT EXISTS remove_unused_set AFTER DELETE ON game_answers BEGIN
    DELETE FROM game_sets WHERE id = OLD.set_id AND NOT EXISTS
      (SELECT 1 FROM game_answers WHERE set_id = OLD.set_id);
  END;
  CREATE TABLE IF NOT EXISTS achievements (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, key TEXT NOT NULL, at INTEGER NOT NULL,
    seen INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, key));
  CREATE INDEX IF NOT EXISTS reviews_day ON reviews(user_id, day);
  -- Quizzes with the author's own questions, and copies of them that people have saved.
  -- source_id is not a reference on purpose: a copy outlives the quiz it was made from.
  CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, author TEXT NOT NULL, name TEXT NOT NULL,
    source_id TEXT, public INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
    questions TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (owner_id, source_id));
  CREATE INDEX IF NOT EXISTS tests_public ON tests(public, ready);
  -- Quizzes being played alone. Rows older than a day are removed.
  CREATE TABLE IF NOT EXISTS test_plays (
    id TEXT PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE CASCADE, preview INTEGER NOT NULL,
    questions TEXT NOT NULL, choices TEXT NOT NULL, at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS test_plays_at ON test_plays(at);
  `);
  // Columns that came after the table.
  const has = new Set((db.pragma('table_info(games)') as {name: string}[]).map((c) => c.name));
  // The source is informational: a copy outlives the original.
  if (!(db.pragma('table_info(decks)') as {name: string}[]).some((c) => c.name === 'source_id')) db.exec('ALTER TABLE decks ADD COLUMN source_id TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS decks_active_copy ON decks(source_id, owner_id) WHERE source_id IS NOT NULL AND deleted = 0');
  if (!(db.pragma('table_info(cards)') as {name: string}[]).some((c) => c.name === 'lesson')) db.exec('ALTER TABLE cards ADD COLUMN lesson TEXT');
  const savedFolderColumns = new Set((db.pragma('table_info(saved_folders)') as {name: string}[]).map((c) => c.name));
  if (!savedFolderColumns.has('name')) db.exec('ALTER TABLE saved_folders ADD COLUMN name TEXT');
  if (!savedFolderColumns.has('icon')) db.exec('ALTER TABLE saved_folders ADD COLUMN icon INTEGER');
  if (!(db.pragma('table_info(saved_folder_decks)') as {name: string}[]).some((c) => c.name === 'original_id')) db.exec('ALTER TABLE saved_folder_decks ADD COLUMN original_id TEXT');
  if (!(db.pragma('table_info(folders)') as {name: string}[]).some((c) => c.name === 'icon')) db.exec('ALTER TABLE folders ADD COLUMN icon INTEGER NOT NULL DEFAULT 29');
  if (!has.has('title')) db.exec("ALTER TABLE games ADD COLUMN title TEXT NOT NULL DEFAULT ''; ALTER TABLE games ADD COLUMN score INTEGER NOT NULL DEFAULT 1; UPDATE games SET score = 0 WHERE place IS NULL");
  const userColumns = new Set((db.pragma('table_info(users)') as {name: string}[]).map((c) => c.name));
  if (!userColumns.has('avatar_animations')) db.exec('ALTER TABLE users ADD COLUMN avatar_animations INTEGER NOT NULL DEFAULT 1');
  for (const column of ['study_guide_done', 'import_guide_done']) {
    if (!userColumns.has(column)) db.exec(`ALTER TABLE users ADD COLUMN ${column} INTEGER NOT NULL DEFAULT 0`);
  }
  if (!userColumns.has('level_seen')) db.exec('ALTER TABLE users ADD COLUMN level_seen INTEGER');
  // The simple icons 1–11 are gone: their owners have the first avatar.
  db.exec('UPDATE users SET avatar = 0 WHERE avatar BETWEEN 1 AND 11');
  // New cards a person has added for one day, over the daily numbers.
  if (!userColumns.has('extra_new')) db.exec('ALTER TABLE users ADD COLUMN extra_new INTEGER NOT NULL DEFAULT 0; ALTER TABLE users ADD COLUMN extra_day INTEGER');
  // Cards studied before there was experience count too.
  db.prepare(`INSERT INTO xp SELECT user_id, card_id, interval >= ? FROM progress WHERE true
    ON CONFLICT (user_id, card_id) DO UPDATE SET learned = MAX(learned, excluded.learned)`).run(LEARNED_DAYS);
  // ---- groups and classes: one thing with a kind. A deck, a folder or a quiz belongs to a person or to a group.
  db.exec(`
  CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('group', 'class')),
    join_role TEXT NOT NULL CHECK (join_role IN ('editor', 'member')), created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'member')), at INTEGER NOT NULL, PRIMARY KEY (group_id, user_id));
  CREATE INDEX IF NOT EXISTS group_members_user ON group_members(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS group_owner ON group_members(group_id) WHERE role = 'owner';
  -- Decks and quizzes that stay with their author, and the group sees them as they are now.
  CREATE TABLE IF NOT EXISTS group_shares (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('deck', 'quiz')), item_id TEXT NOT NULL,
    at INTEGER NOT NULL, removed_at INTEGER, folder_id TEXT, PRIMARY KEY (group_id, kind, item_id));
  CREATE INDEX IF NOT EXISTS group_shares_item ON group_shares(kind, item_id);
  -- What a card was. version is empty for a text that lost to another one in a conflict.
  CREATE TABLE IF NOT EXISTS card_history (
    id INTEGER PRIMARY KEY, card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    who TEXT NOT NULL, at INTEGER NOT NULL, version INTEGER, name TEXT NOT NULL, description TEXT NOT NULL, images TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS card_history_card ON card_history(card_id, id);
  -- The best result of a quiz played alone to the end. It is shown to the teachers of the classes that have the quiz.
  CREATE TABLE IF NOT EXISTS quiz_results (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    correct INTEGER NOT NULL, total INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (user_id, test_id));
  -- The same for the ready quizzes: they are files of the site, not rows of the table. Only the person sees these.
  CREATE TABLE IF NOT EXISTS ready_results (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, test_id TEXT NOT NULL,
    correct INTEGER NOT NULL, total INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (user_id, test_id));
  -- How many times it was played to the end. Apart from the results: the version of the site before this one writes only those.
  CREATE TABLE IF NOT EXISTS quiz_tries (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    n INTEGER NOT NULL, PRIMARY KEY (user_id, test_id));
  `);
  const columns = (table: string) => db.pragma(`table_info(${table})`) as {name: string; notnull: number}[];
  const add = (table: string, column: string, type: string) => { if (!columns(table).some((c) => c.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`); };
  // A quiz had to have a person as its owner. The table is made anew with the same rows; ids stay.
  if (columns('tests').find((c) => c.name === 'owner_id')!.notnull) {
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.exec(`CREATE TABLE tests_new (
        id TEXT PRIMARY KEY, owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE, author TEXT NOT NULL, name TEXT NOT NULL,
        source_id TEXT, public INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
        questions TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (owner_id, source_id));
      INSERT INTO tests_new (rowid, id, owner_id, author, name, source_id, public, ready, total, questions, created_at, updated_at)
        SELECT rowid, id, owner_id, author, name, source_id, public, ready, total, questions, created_at, updated_at FROM tests;
      DROP TABLE tests;
      ALTER TABLE tests_new RENAME TO tests;
      CREATE INDEX tests_public ON tests(public, ready);`);
      if ((db.pragma('foreign_key_check') as unknown[]).length) throw new Error('Quizzes could not be moved to the new table');
    })();
    db.pragma('foreign_keys = ON');
  }
  for (const table of ['decks', 'folders', 'tests']) {
    add(table, 'group_id', 'TEXT REFERENCES groups(id)');
    add(table, 'trashed_at', 'INTEGER');
    db.exec(`CREATE INDEX IF NOT EXISTS ${table}_group ON ${table}(group_id) WHERE group_id IS NOT NULL`);
  }
  for (const table of ['decks', 'tests']) add(table, 'edited_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  add('tests', 'deleted', 'INTEGER NOT NULL DEFAULT 0');
  // Questions without mistakes: a quiz can be played as soon as there is one.
  add('tests', 'good', 'INTEGER NOT NULL DEFAULT 0');
  add('test_plays', 'test_id', 'TEXT');
  add('cards', 'version', 'INTEGER NOT NULL DEFAULT 1');
  add('cards', 'deleted_at', 'INTEGER');
  add('cards', 'deleted_by', 'INTEGER REFERENCES users(id) ON DELETE SET NULL');
  db.exec(`CREATE TABLE IF NOT EXISTS quiz_filing (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    folder TEXT NOT NULL, PRIMARY KEY(user_id, test_id))`);
  // ---- Quizzes lie in the same folders as decks. Before, a folder of quizzes was only a name in `quiz_filing`; those rows stay as they were.
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'folder_tests'").get()) db.transaction(() => {
    db.exec(`CREATE TABLE folder_tests (
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE, test_id TEXT NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
      position INTEGER NOT NULL, PRIMARY KEY (folder_id, test_id));
    CREATE INDEX folder_tests_test ON folder_tests(test_id)`);
    const made = new Map<string, string>();
    for (const q of db.prepare(`SELECT q.user_id, q.test_id, q.folder, u.name author FROM quiz_filing q JOIN tests t ON t.id = q.test_id AND t.owner_id = q.user_id JOIN users u ON u.id = q.user_id
      ORDER BY q.user_id, by_name(q.folder), t.updated_at DESC`).all() as {user_id: number; test_id: string; folder: string; author: string}[]) {
      const key = `${q.user_id} ${q.folder}`;
      let id = made.get(key);
      if (!id) {
        // The decks and the quizzes of one name come together, unless other people see that folder: they must not get the quizzes by themselves.
        id = (db.prepare(`SELECT id FROM folders f WHERE owner_id = ? AND name = ? AND deleted = 0 AND group_id IS NULL AND public = 0
          AND NOT EXISTS (SELECT 1 FROM saved_folders s WHERE s.folder_id = f.id)`).get(q.user_id, q.folder) as {id: string} | undefined)?.id;
        if (!id) db.prepare('INSERT INTO folders (id, owner_id, author, name, created_at) VALUES (?,?,?,?,?)').run(id = randomBytes(8).toString('base64url'), q.user_id, q.author, q.folder, Date.now());
        made.set(key, id);
      }
      db.prepare('INSERT INTO folder_tests VALUES (?,?,(SELECT COALESCE(MAX(position), -1) + 1 FROM folder_tests WHERE folder_id = ?))').run(id, q.test_id, id);
    }
  })();
  // ---- Explore: saves, the first showing and the label of the team.
  // An editable copy that the person has taken out of My decks waits here with its progress until they save the deck again.
  add('decks', 'unsaved_at', 'INTEGER');
  // 0: the copy was made by editing a deck inside a saved folder, so the deck itself is not saved.
  if (!columns('decks').some((c) => c.name === 'counted')) db.exec(`ALTER TABLE decks ADD COLUMN counted INTEGER NOT NULL DEFAULT 1;
    UPDATE decks SET counted = 0 WHERE id IN (SELECT deck_id FROM saved_folder_decks WHERE original_id IS NOT NULL)`);
  // The same for quizzes. edited: the copy has the person's own changes, so taking the quiz out of My quizzes hides it and does not erase it.
  // counted 0: the copy was made by editing a quiz inside a saved folder.
  add('tests', 'edited', 'INTEGER NOT NULL DEFAULT 0');
  add('tests', 'counted', 'INTEGER NOT NULL DEFAULT 1');
  // 1: anyone with the link opens the quiz, though it is not in Explore.
  add('tests', 'linked', 'INTEGER NOT NULL DEFAULT 0');
  add('games', 'source', 'TEXT');
  const older = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'catalog'").get();
  db.exec(`
  -- shown_at: the first showing in Explore. ours: 1 or 0 set by the team, empty means that only ready materials have the label.
  CREATE TABLE IF NOT EXISTS catalog (
    kind TEXT NOT NULL, id TEXT NOT NULL, shown_at INTEGER, ours INTEGER, PRIMARY KEY (kind, id)) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS saved_quiz_folders (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder_id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (user_id, folder_id));
  -- Decks edited in a saved folder, while the folder is not saved.
  CREATE TABLE IF NOT EXISTS folder_copies (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    original_id TEXT NOT NULL, deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE, PRIMARY KEY (user_id, folder_id, original_id));
  CREATE INDEX IF NOT EXISTS saved_quiz_folders_folder ON saved_quiz_folders(folder_id);
  CREATE INDEX IF NOT EXISTS saved_deck ON saved(deck_id);
  CREATE INDEX IF NOT EXISTS saved_folders_folder ON saved_folders(folder_id);
  CREATE INDEX IF NOT EXISTS tests_source ON tests(source_id) WHERE source_id IS NOT NULL`);
  // Subjects picked by the author, as JSON. Empty: nobody has picked them, see shared/tags.ts.
  add('catalog', 'tags', 'TEXT');
  for (const [table, kind] of [['decks', 'deck'], ['folders', 'folder'], ['tests', 'quiz']]) {
    // Nobody wrote the first showing down before, so those already in Explore have the day they were made.
    // Ready materials have no such day: they come last in New.
    if (older) db.exec(`INSERT INTO catalog (kind, id, shown_at) SELECT '${kind}', id, CASE WHEN owner_id IS NULL AND group_id IS NULL THEN 0 ELSE created_at END FROM ${table} WHERE public = 1`);
    for (const [name, event] of [['insert', 'INSERT'], ['update', 'UPDATE OF public']]) db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_shown_${name} AFTER ${event} ON ${table} WHEN NEW.public = 1 BEGIN
      INSERT INTO catalog (kind, id, shown_at) VALUES ('${kind}', NEW.id, CAST(unixepoch('subsec') * 1000 AS INTEGER))
        ON CONFLICT (kind, id) DO UPDATE SET shown_at = COALESCE(shown_at, excluded.shown_at);
    END`);
  }
  // Before, one unfinished question kept the whole quiz out of games, and finished questions were counted only in groups.
  const count = db.prepare('UPDATE tests SET good = ?, ready = ? WHERE id = ?');
  for (const t of db.prepare('SELECT id, name, questions FROM tests WHERE total > 0 AND (good = 0 OR ready = 0)').all() as {id: string; name: string; questions: string}[]) {
    const questions = (JSON.parse(t.questions) as TestQuestion[]).map((q) => testQuestion({...q, answers: q.answers.map(testAnswer)}));
    count.run(finished(questions).length, isReady(t.name, questions) ? 1 : 0, t.id);
  }
  // Before, results were kept only while the quiz was in a class of the person. The last games are still here, so those results are added.
  const result = db.prepare('INSERT OR IGNORE INTO quiz_results VALUES (?,?,?,?,?)');
  for (const p of db.prepare(`SELECT p.*, COALESCE(t.source_id, t.id) quiz FROM test_plays p JOIN tests t ON t.id = p.test_id JOIN tests o ON o.id = COALESCE(t.source_id, t.id)
    WHERE p.user_id IS NOT NULL AND p.preview = 0 AND (t.source_id IS NULL OR t.edited = 0) ORDER BY p.at`).all() as {user_id: number; quiz: string; questions: string; choices: string; at: number}[]) {
    const questions = JSON.parse(p.questions) as TestDealt[], choices = JSON.parse(p.choices) as (number[] | null)[];
    if (choices.every(Boolean)) result.run(p.user_id, p.quiz, questions.filter((q, i) => isRight(q.correct, choices[i])).length, questions.length, p.at);
  }
  return db;
}
