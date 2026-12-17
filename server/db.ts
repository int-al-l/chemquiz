import Database from 'better-sqlite3';
import {mkdirSync} from 'node:fs';
import {dirname} from 'node:path';

export type DB = Database.Database;

export function openDb(file: string): DB {
  if (file !== ':memory:') mkdirSync(dirname(file), {recursive: true});
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY, sub TEXT UNIQUE NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '',
    avatar INTEGER NOT NULL DEFAULT 0, sound INTEGER NOT NULL DEFAULT 1, tz TEXT NOT NULL DEFAULT 'UTC',
    new_per_day INTEGER, new_next INTEGER, new_next_from INTEGER, created_at INTEGER NOT NULL);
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
  CREATE INDEX IF NOT EXISTS reviews_day ON reviews(user_id, day);
  `);
  return db;
}
