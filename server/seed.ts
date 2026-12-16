// The starting decks. Runs on every start and only adds or refreshes them; people's progress is kept.
import {readFileSync} from 'node:fs';
import type {DB} from './db.ts';

interface Seed {id: string; name: string; icon: number; cards: {id: string; name: string; description: string; images?: string[]; topic?: string}[]}

export function seed(db: DB, file = new URL('../data/decks.json', import.meta.url)) {
  const decks = JSON.parse(readFileSync(file, 'utf8')) as Seed[];
  const deck = db.prepare(`INSERT INTO decks (id, owner_id, author, name, icon, public, created_at, updated_at) VALUES (?, NULL, 'ChemQuiz', ?, ?, 1, ?, ?)
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, icon = excluded.icon`);
  const card = db.prepare(`INSERT INTO cards (id, deck_id, position, name, description, images, topic) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT (id) DO UPDATE SET position = excluded.position, name = excluded.name, description = excluded.description, images = excluded.images, topic = excluded.topic`);
  db.transaction(() => decks.forEach((d, n) => {
    deck.run(d.id, d.name, d.icon, n, Date.now());
    d.cards.forEach((c, i) => card.run(c.id, d.id, i, c.name, c.description, JSON.stringify(c.images ?? []), c.topic ?? ''));
  }))();
}
