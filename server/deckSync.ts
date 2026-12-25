// Decks of groups are saved card by card. A card that has changed since the person opened it is not written over:
// they choose between two versions, and the other one goes to the history. Deleted cards wait for 30 days.
import {randomUUID} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import type {Access} from './access.ts';
import type {DB} from './db.ts';
import {iconSchema} from './icon.ts';
import type {User} from './study.ts';

export const KEEP_MS = 30 * 86_400_000;
/** Pauses while typing do not fill the history: the same person's changes within this time are one entry. */
const ONE_ENTRY_MS = 2 * 60_000;
interface Card {id: string; deck_id: string; name: string; description: string; images: string; version: number; deleted_at: number | null; deleted_by: number | null}
interface Sent {id: string; v: number; name: string; description: string; images: string[]}
interface Deck {id: string; name: string; icon: number | string; group_id: string; updated_at: number}

/** The first entry of the history: what the card is when it comes to the group. */
export function beginHistory(db: DB, deck: string, u: {id: number; name: string}, at: number) {
  db.prepare(`INSERT INTO card_history (card_id, user_id, who, at, version, name, description, images)
    SELECT id, ?, ?, ?, version, name, description, images FROM cards WHERE deck_id = ? AND deleted_at IS NULL`).run(u.id, u.name, at, deck);
}
/** Things of groups that were deleted more than 30 days ago go for good. */
export function purge(db: DB, now = Date.now()) {
  db.transaction(() => {
    db.prepare('DELETE FROM cards WHERE deleted_at < ?').run(now - KEEP_MS);
    for (const table of ['folders', 'decks', 'tests']) db.prepare(`DELETE FROM ${table} WHERE group_id IS NOT NULL AND trashed_at < ?`).run(now - KEEP_MS);
    db.prepare('DELETE FROM group_shares WHERE removed_at < ?').run(now - 86_400_000);
  })();
}

export function deckSync(app: FastifyInstance, db: DB, groups: Access, {need, imagePattern, maxCards}: {
  need: (req: FastifyRequest, reply: FastifyReply) => User | null; imagePattern: string; maxCards: number;
}) {
  purge(db);
  const daily = setInterval(() => purge(db), 6 * 3_600_000);
  daily.unref();
  app.addHook('onClose', async () => clearInterval(daily));

  const deckOf = db.prepare('SELECT * FROM decks WHERE id = ?'), cardOf = db.prepare('SELECT * FROM cards WHERE id = ?');
  const log = db.prepare('INSERT INTO card_history (card_id, user_id, who, at, version, name, description, images) VALUES (?,?,?,?,?,?,?,?)');
  const foreign = db.prepare('SELECT 1 FROM card_history WHERE card_id = ? AND version > ? AND user_id IS NOT ?');
  const lastOf = db.prepare('SELECT * FROM card_history WHERE card_id = ? ORDER BY id DESC LIMIT 1');
  const write = db.prepare('UPDATE cards SET name = ?, description = ?, images = ?, lesson = CASE WHEN ? THEN lesson END, version = version + 1, deleted_at = NULL, deleted_by = NULL WHERE id = ?');
  type Text = {name: string; description: string; images: string};
  const text = (c: Sent): Text => ({name: c.name.trim(), description: c.description.trim(), images: JSON.stringify(c.images)});
  const same = (a: Text, b: Text) => a.name === b.name && a.description === b.description && a.images === b.images;
  const empty = (c: Sent) => !c.images.length && (!c.name.trim() || !c.description.trim());
  const save = (c: Card, t: Text, u: User, now: number, fresh = false) => {
    write.run(t.name, t.description, t.images, Number(same(c, t)), c.id);
    const last = lastOf.get(c.id) as {id: number; user_id: number | null; at: number; version: number | null; fresh?: number} | undefined;
    const typing = !fresh && last?.version === c.version && last.user_id === u.id && now - last.at < ONE_ENTRY_MS
      && (db.prepare('SELECT COUNT(*) n FROM card_history WHERE card_id = ?').get(c.id) as {n: number}).n > 1;
    if (typing) db.prepare('UPDATE card_history SET at = ?, version = ?, name = ?, description = ?, images = ? WHERE id = ?').run(now, c.version + 1, t.name, t.description, t.images, last!.id);
    else log.run(c.id, u.id, u.name, now, c.version + 1, t.name, t.description, t.images);
  };
  const touch = (d: Deck, u: User, name = d.name, icon = d.icon) => {
    const at = Math.max(Date.now(), (deckOf.get(d.id) as Deck).updated_at + 1);
    db.prepare('UPDATE decks SET name = ?, icon = ?, updated_at = ?, edited_by = ? WHERE id = ?').run(name, icon, at, u.id, d.id);
    return at;
  };
  /** The person and a deck of a group they may edit. */
  const allowed = (req: FastifyRequest, reply: FastifyReply, deckId: string | undefined, missing = 'Deck not found') => {
    const u = need(req, reply); if (!u) return null;
    const d = deckId === undefined ? undefined : deckOf.get(deckId) as (Deck & {deleted: number}) | undefined;
    const role = d && !d.deleted ? groups.role(d.group_id, u.id) : null;
    if (!d || !role) { reply.code(404).send({error: missing}); return null; }
    if (role === 'member') { reply.code(403).send({error: 'Not your deck'}); return null; }
    return {u, d};
  };
  const ofCard = (req: FastifyRequest, reply: FastifyReply) => {
    const c = cardOf.get((req.params as {id: string}).id) as Card | undefined;
    const a = allowed(req, reply, c?.deck_id, 'Card not found');
    return a && {...a, c: c!};
  };
  const nameOf = (id: number | null) => (id ? (db.prepare('SELECT name FROM users WHERE id = ?').get(id) as {name: string} | undefined)?.name ?? null : null);

  const card = {type: 'object', additionalProperties: false, required: ['id', 'v', 'name'], properties: {
    id: {type: 'string', pattern: '^[A-Za-z0-9-]{8,40}$'}, v: {type: 'integer', minimum: 0}, name: {type: 'string', maxLength: 200}, description: {type: 'string', maxLength: 2000, default: ''},
    images: {type: 'array', maxItems: 10, default: [], items: {type: 'string', pattern: imagePattern}}}};
  /** v = 0 is a new card. `lost` are texts that were not chosen in a conflict. */
  app.post('/api/decks/:id/sync', {schema: {body: {type: 'object', additionalProperties: false, properties: {
    name: {type: 'string', maxLength: 80}, icon: iconSchema, set: {type: 'array', maxItems: maxCards, items: card}, lost: {type: 'array', maxItems: 100, items: card},
    drop: {type: 'array', maxItems: maxCards, items: {type: 'string', maxLength: 40}}, order: {type: 'array', maxItems: maxCards * 2, items: {type: 'string', maxLength: 40}}}}}}, (req, reply) => {
    const a = allowed(req, reply, (req.params as {id: string}).id); if (!a) return;
    const {u, d} = a, b = req.body as {name?: string; icon?: number | string; set?: Sent[]; lost?: Sent[]; drop?: string[]; order?: string[]};
    if (b.set?.some(empty)) return reply.code(400).send({error: 'Every card needs a name and a picture or a description'});
    reply.send(db.transaction(() => {
      const now = Date.now();
      const conflicts: {id: string; v: number; theirs: {name: string; description: string; images: string[]} | null; by: string | null}[] = [], versions: Record<string, number> = {}, ids: Record<string, string> = {};
      let changed = false, total = (db.prepare('SELECT COUNT(*) n FROM cards WHERE deck_id = ? AND deleted_at IS NULL').get(d.id) as {n: number}).n;
      const place = db.prepare(`INSERT INTO cards (id, deck_id, position, name, description, images) VALUES (?,?,(SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE deck_id = ?),?,?,?)`);
      for (const s of b.set ?? []) {
        const c = cardOf.get(s.id) as Card | undefined, t = text(s);
        if (c?.deck_id === d.id) {
          if (!c.deleted_at && same(c, t)) { versions[c.id] = c.version; continue; }
          // The answer to an earlier request may have been lost, or the person has the deck open twice: only other people's changes are a conflict.
          if (c.version !== s.v && (c.deleted_at || foreign.get(c.id, s.v, u.id))) {
            conflicts.push({id: c.id, v: c.version, theirs: c.deleted_at ? null : {name: c.name, description: c.description, images: JSON.parse(c.images)}, by: c.deleted_at ? nameOf(c.deleted_by) : (lastOf.get(c.id) as {who: string} | undefined)?.who ?? null});
            continue;
          }
          save(c, t, u, now); versions[c.id] = c.version + 1; changed = true;
          continue;
        }
        if (s.v > 0) { conflicts.push({id: s.id, v: 0, theirs: null, by: null}); continue; }
        if (total >= maxCards) continue;
        const id = c ? randomUUID() : s.id;
        if (id !== s.id) ids[s.id] = id;
        place.run(id, d.id, d.id, t.name, t.description, t.images);
        log.run(id, u.id, u.name, now, 1, t.name, t.description, t.images);
        versions[id] = 1; total++; changed = true;
      }
      for (const s of b.lost ?? []) {
        const c = cardOf.get(s.id) as Card | undefined;
        if (c?.deck_id === d.id && !same(c, text(s))) { const t = text(s); log.run(c.id, u.id, u.name, now, null, t.name, t.description, t.images); }
      }
      // Its version grows too: those who still have the card open learn that it is gone.
      const drop = db.prepare('UPDATE cards SET deleted_at = ?, deleted_by = ?, version = version + 1 WHERE id = ? AND deck_id = ? AND deleted_at IS NULL');
      const last = db.prepare('UPDATE card_history SET version = version + 1 WHERE card_id = ? AND version = (SELECT version - 1 FROM cards WHERE id = ?)');
      for (const id of b.drop ?? []) if (drop.run(now, u.id, id, d.id).changes) { last.run(id, id); changed = true; }
      if (b.order) {
        // Cards this person has not seen yet stay after the one they were after.
        const list = (db.prepare('SELECT id FROM cards WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, rowid').all(d.id) as {id: string}[]).map((c) => c.id), here = new Set(list);
        const known = [...new Set(b.order.map((id) => ids[id] ?? id))].filter((id) => here.has(id)), seen = new Set(known), sorted = [...known];
        list.forEach((id, i) => { if (!seen.has(id)) sorted.splice(i ? sorted.indexOf(list[i - 1]) + 1 : 0, 0, id); });
        if (sorted.some((id, i) => id !== list[i])) { const put = db.prepare('UPDATE cards SET position = ? WHERE id = ?'); sorted.forEach((id, i) => put.run(i, id)); changed = true; }
      }
      const name = b.name?.trim() || d.name, icon = b.icon ?? d.icon;
      const at = changed || name !== d.name || icon !== d.icon ? touch(d, u, name, icon) : d.updated_at;
      return {conflicts, versions, ids, prev: d.updated_at, at};
    })());
  });
  app.get('/api/decks/:id/deleted', (req, reply) => {
    const a = allowed(req, reply, (req.params as {id: string}).id); if (!a) return;
    const list = db.prepare('SELECT * FROM cards WHERE deck_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC').all(a.d.id) as Card[];
    reply.send({cards: list.map((c) => ({id: c.id, name: c.name, description: c.description, images: JSON.parse(c.images), at: c.deleted_at, by: nameOf(c.deleted_by), you: c.deleted_by === a.u.id}))});
  });
  app.post('/api/cards/:id/restore', (req, reply) => {
    const a = ofCard(req, reply); if (!a) return;
    db.transaction(() => { if (db.prepare('UPDATE cards SET deleted_at = NULL, deleted_by = NULL WHERE id = ? AND deleted_at IS NOT NULL').run(a.c.id).changes) touch(a.d, a.u); })();
    reply.send({ok: true});
  });
  app.get('/api/cards/:id/history', (req, reply) => {
    const a = ofCard(req, reply); if (!a) return;
    const list = db.prepare('SELECT * FROM card_history WHERE card_id = ? ORDER BY id DESC LIMIT 200').all(a.c.id) as (Text & {id: number; user_id: number | null; who: string; at: number; version: number | null})[];
    reply.send({list: list.map((h) => ({id: h.id, who: h.who, you: h.user_id === a.u.id, avatar: h.user_id ? (db.prepare('SELECT avatar FROM users WHERE id = ?').get(h.user_id) as {avatar: number} | undefined)?.avatar ?? 0 : 0,
      at: h.at, now: h.version === a.c.version, name: h.name, description: h.description, images: JSON.parse(h.images)}))});
  });
  /** An old text comes back as a new version. */
  app.post('/api/cards/:id/history/:entry', (req, reply) => {
    const a = ofCard(req, reply); if (!a) return;
    const h = db.prepare('SELECT * FROM card_history WHERE id = ? AND card_id = ?').get((req.params as {entry: string}).entry, a.c.id) as Text | undefined;
    if (!h || a.c.deleted_at) return reply.code(404).send({error: 'Card not found'});
    db.transaction(() => { if (!same(a.c, h)) { save(a.c, h, a.u, Date.now(), true); touch(a.d, a.u); } })();
    reply.send({ok: true});
  });
}
