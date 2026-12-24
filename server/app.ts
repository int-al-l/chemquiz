import {elementNames} from './elementNames.ts';
import {safetyDecks} from './safety.ts';
import {keep} from './images.ts';
import {randomBytes, randomUUID} from 'node:crypto';
import {existsSync, mkdirSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import Fastify from 'fastify';
import type {FastifyReply, FastifyRequest} from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import websocket from '@fastify/websocket';
import {playable} from '../shared/quiz.ts';
import type {Card, Playable} from '../shared/quiz.ts';
import {makeWagerBoard, WAGER_DECKS} from '../shared/wagerBoard.ts';
import {deckName, libraryCard, localCard, localFolder} from './catalog.ts';
import {auth} from './auth.ts';
import type {DB} from './db.ts';
import {achievements} from './achievements.ts';
import {levelOf} from '../shared/level.ts';
import {PERFECT_QUESTIONS} from '../shared/achievements.ts';
import {iconSchema} from './icon.ts';
import {folderRoutes, folderStore} from './folders.ts';
import {testRoutes, testStore} from './tests.ts';
import {Rooms} from './live.ts';
import type {Source} from './live.ts';
import {validTz} from './srs.ts';
import {setDeckPace} from './pace.ts';
import {addNew, deckStats, myDeckIds, planOf, playMistakes, profile, saveAnswers, studyQueue, xpOf} from './study.ts';
import type {Answer, User} from './study.ts';

interface Deck {id: string; owner_id: number | null; author: string; name: string; icon: number | string; public: number; deleted: number; updated_at: number}
interface CardRow {id: string; name: string; description: string; images: string; topic: string}
const inRussian = (req: FastifyRequest) => req.headers['x-lang'] === 'ru';
const readCard = (c: CardRow) => ({id: c.id, name: c.name, description: c.description, images: JSON.parse(c.images) as string[], topic: c.topic});
const ICONS = 8, MAX_CARDS = 2000, AVATARS = 35;
const str = {type: 'string'}, ids = (max: number) => ({type: 'array', maxItems: max, items: str});

export async function buildApp(db: DB, env: NodeJS.ProcessEnv = process.env, root = process.cwd()) {
  const app = Fastify({logger: env.LOG === '1', bodyLimit: 4 * 1024 * 1024, trustProxy: env.TRUST_PROXY === '1'});
  const uploads = resolve(root, env.UPLOADS_DIR ?? 'data/uploads');
  mkdirSync(uploads, {recursive: true});
  await app.register(cookie);
  await app.register(websocket, {options: {maxPayload: 4096}});
  app.addContentTypeParser('application/x-www-form-urlencoded', {parseAs: 'string'}, (_r, b, done) => done(null, Object.fromEntries(new URLSearchParams(b as string))));
  app.addContentTypeParser(/^image\//, {parseAs: 'buffer', bodyLimit: 4 * 1024 * 1024}, (_r, b, done) => done(null, b));

  // Changes are accepted only from pages of this site.
  const ownOrigin = (req: FastifyRequest) => {
    const o = req.headers.origin;
    if (!o) return true;
    try { return new URL(o).host === req.headers.host || o === env.PUBLIC_URL || o === env.DEV_ORIGIN; } catch { return false; }
  };
  app.addHook('onRequest', async (req, reply) => {
    if (req.url.startsWith('/api/')) reply.header('Vary', 'X-Lang');
    reply.header('x-content-type-options', 'nosniff').header('referrer-policy', 'same-origin');
    if ((req.method !== 'GET' || req.headers.upgrade) && !ownOrigin(req)) return reply.code(403).send({error: 'Wrong origin'});
  });
  const {user, demo} = auth(app, db, env);
  const prizes = achievements(db);
  const rooms = new Rooms(prizes.finished);
  const need = (req: FastifyRequest, reply: FastifyReply): User | null => {
    const u = user(req);
    if (!u) { reply.code(401).send({error: 'Sign in'}); return null; }
    // Days are counted in the zone of the device in use.
    const tz = validTz(req.headers['x-tz'] ?? u.tz);
    if (tz !== u.tz) { db.prepare('UPDATE users SET tz = ? WHERE id = ?').run(tz, u.id); u.tz = tz; }
    return u;
  };

  const who = (req: FastifyRequest, reply: FastifyReply) => (req.cookies.sid && user(req) ? need(req, reply) : null);

  const deckRow = (id: string) => db.prepare('SELECT * FROM decks WHERE id = ?').get(id) as Deck | undefined;
  const cardsOf = (id: string, ru: boolean): (Card & {topic: string})[] => (db.prepare('SELECT * FROM cards WHERE deck_id = ? ORDER BY position').all(id) as CardRow[])
    .map((c) => localCard(readCard(c), ru));
  const isSaved = (u: User | null, id: string) => !!u && !!db.prepare('SELECT 1 FROM saved WHERE user_id = ? AND deck_id = ?').get(u.id, id);
  const inSavedFolder = (u: User | null, id: string) => !!u && !!db.prepare('SELECT 1 FROM saved_folder_decks WHERE user_id = ? AND deck_id = ?').get(u.id, id);
  const has = (u: User | null, id: string) => isSaved(u, id) || inSavedFolder(u, id);
  const folders = folderStore(db);
  /** A link opens any deck; a deleted one stays only with those who saved it. */
  const visible = (id: string, u: User | null) => { const d = deckRow(id); return d && (!d.deleted || has(u, id)) ? d : undefined; };
  // Counted once for every version of a deck: the lists ask for it on every page.
  const counted = new Map<string, {at: number; play: Playable}>();
  const playOf = (d: Deck, ru: boolean) => {
    const key = d.id + (ru ? '/ru' : '/en'), old = counted.get(key);
    if (old?.at === d.updated_at) return old.play;
    const play = playable(cardsOf(d.id, ru));
    counted.set(key, {at: d.updated_at, play});
    return play;
  };
  const brief = (d: Deck, ru: boolean) => {
    const total = (db.prepare('SELECT COUNT(*) c FROM cards WHERE deck_id = ?').get(d.id) as {c: number}).c;
    const name = deckName(d, ru), otherName = deckName(d, !ru);
    return {id: d.id, name, icon: d.icon, total, play: playOf(d, ru), ...(otherName !== name && {otherName})};
  };

  // ---- person
  const me = (u: User) => ({id: u.id, name: u.name, email: u.email, avatar: u.avatar, sound: !!u.sound, avatarAnimations: !!u.avatar_animations, studyGuideDone: !!u.study_guide_done, importGuideDone: !!u.import_guide_done, xp: xpOf(db, u.id)});
  /** A level that has been reached, but not shown yet. The first look only remembers where the person is. */
  const newLevel = (u: User) => {
    const {level} = levelOf(xpOf(db, u.id));
    if (u.level_seen === null) db.prepare('UPDATE users SET level_seen = ? WHERE id = ?').run(level, u.id);
    return u.level_seen !== null && level > u.level_seen ? {level, from: u.level_seen} : null;
  };
  /** A guide is done: it is not shown again by itself, on this device or another. */
  app.post('/api/guides', {schema: {body: {type: 'object', additionalProperties: false, properties: {study: {type: 'boolean'}, import: {type: 'boolean'}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {study?: boolean; import?: boolean};
    if (b.study) db.prepare('UPDATE users SET study_guide_done = 1 WHERE id = ?').run(u.id);
    if (b.import) db.prepare('UPDATE users SET import_guide_done = 1 WHERE id = ?').run(u.id);
    reply.send({user: me(user(req)!)});
  });
  app.post('/api/level/seen', (req, reply) => { const u = need(req, reply); if (!u) return; db.prepare('UPDATE users SET level_seen = ? WHERE id = ?').run(levelOf(xpOf(db, u.id)).level, u.id); reply.send({ok: true}); });
  app.get('/api/me', (req, reply) => { const u = user(req); reply.send({user: u ? me(u) : null, fresh: u ? prizes.fresh(u) : [], newLevel: u ? newLevel(u) : null, demo, profileUrl: env.ODAN_PROFILE_URL ?? 'https://odanchem.org/settings/security'}); });
  app.patch('/api/me', {schema: {body: {type: 'object', additionalProperties: false, properties: {
    avatar: {type: 'integer', minimum: 0, maximum: AVATARS - 1}, sound: {type: 'boolean'}, avatarAnimations: {type: 'boolean'}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {avatar?: number; sound?: boolean; avatarAnimations?: boolean};
    if (b.avatar !== undefined && !prizes.mayUse(u, b.avatar)) return reply.code(403).send({error: 'This avatar is locked'});
    if (b.avatar !== undefined) db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(b.avatar, u.id);
    if (b.sound !== undefined) db.prepare('UPDATE users SET sound = ? WHERE id = ?').run(b.sound ? 1 : 0, u.id);
    if (b.avatarAnimations !== undefined) db.prepare('UPDATE users SET avatar_animations = ? WHERE id = ?').run(b.avatarAnimations ? 1 : 0, u.id);
    reply.send({user: me(user(req)!)});
  });
  app.get('/api/achievements', (req, reply) => { const u = need(req, reply); if (u) reply.send({list: prizes.list(u)}); });
  app.post('/api/achievements/seen', (req, reply) => { const u = need(req, reply); if (!u) return; prizes.seen(u); reply.send({ok: true}); });
  app.get('/api/profile', (req, reply) => { const u = need(req, reply); if (u) reply.send({...profile(db, u), multiplayer: prizes.history(u)}); });
  const summary = 'g.id, g.title, g.players, g.place, g.at, a.total, a.correct AS "right"';
  type HistoryQuery = {host?: string};
  app.get<{Querystring: HistoryQuery}>('/api/profile/games', (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const hosted = req.query.host === '1';
    const items = db.prepare(`SELECT ${summary} FROM games g LEFT JOIN game_answers a ON a.game_id = g.id
      WHERE g.user_id = ? AND g.hosted = ? ORDER BY g.at DESC, g.id DESC`).all(u.id, Number(hosted));
    return {items, wins: hosted ? 0 : prizes.history(u).wins};
  });
  app.get<{Params: {id: string}; Querystring: HistoryQuery}>('/api/profile/games/:id', (req, reply) => {
    const u = need(req, reply);
    if (!u) return;
    const hosted = req.query.host === '1';
    const game = db.prepare(`SELECT ${summary}, a.choices, s.questions FROM games g
      JOIN game_answers a ON a.game_id = g.id JOIN game_sets s ON s.id = a.set_id
      WHERE g.id = ? AND g.user_id = ? AND g.hosted = ?`).get(req.params.id, u.id, Number(hosted)) as {choices: string; questions: string} | undefined;
    if (!game) return reply.code(404).send({error: 'Game not found'});
    const {choices, questions, ...details} = game;
    return {...details, [hosted ? 'roster' : 'choices']: JSON.parse(choices), questions: JSON.parse(questions)};
  });

  // ---- decks
  app.get('/api/decks', (req, reply) => {
    const u = who(req, reply);
    const mineIds = new Set(u ? myDeckIds(db, u.id) : []), plan = u && planOf(db, u);
    const opened = new Map(u ? (db.prepare('SELECT deck_id, at FROM opened WHERE user_id = ?').all(u.id) as {deck_id: string; at: number}[]).map((r) => [r.deck_id, r.at]) : []);
    const mine = [...mineIds].map((id) => { const d = deckRow(id)!; return {...brief(d, inRussian(req)), ...deckStats(db, u!, id, undefined, plan!), own: d.owner_id === u!.id, movable: folders.movable(u!, id), at: opened.get(id) ?? d.updated_at}; })
      .sort((a, b) => Number(b.due > 0) - Number(a.due > 0) || b.at - a.at);
    const explore = (db.prepare(`SELECT d.*, (SELECT COUNT(*) FROM saved s WHERE s.deck_id = d.id) n FROM decks d
      WHERE d.public = 1 AND d.deleted = 0 ORDER BY n DESC, d.created_at`).all() as Deck[]).filter((d) => !mineIds.has(d.id)).map((d) => brief(d, inRussian(req)));
    const myFolders = u ? folders.mine(u) : [], other = folders.explore(u);
    // A folder of Explore can hold decks that are not there one by one.
    for (const id of new Set(other.flatMap((f) => f.decks))) if (!mineIds.has(id) && !explore.some((d) => d.id === id)) explore.push(brief(deckRow(id)!, inRussian(req)));
    reply.send({mine, explore, perDay: plan?.perDay ?? 0, folders: myFolders.map((f) => localFolder(f, inRussian(req))), exploreFolders: other.map((f) => localFolder(f, inRussian(req)))});
  });
  app.get('/api/decks/:id', (req, reply) => {
    const u = who(req, reply);
    const d = visible((req.params as {id: string}).id, u);
    if (!d) return reply.code(404).send({error: 'Deck not found'});
    const own = !!u && d.owner_id === u.id, saved = isSaved(u, d.id);
    if (u) db.prepare('INSERT INTO opened VALUES (?,?,?) ON CONFLICT (user_id, deck_id) DO UPDATE SET at = excluded.at').run(u.id, d.id, Date.now());
    reply.send({...brief(d, inRussian(req)), author: d.author, own, saved, inFolder: !own && !saved && inSavedFolder(u, d.id), folder: folders.holding(d.id, u), public: !!d.public, cards: cardsOf(d.id, inRussian(req)), stats: u && (own || has(u, d.id)) ? deckStats(db, u, d.id) : null, pace: u && (own || has(u, d.id)) ? paceOf(u, d.id) : null});
  });

  const paceOf = (u: User, id: string) => { const p = planOf(db, u); return {n: p.own.get(id) ?? 0, folder: p.ruler.get(id) ?? null, perDay: p.perDay}; };
  /** 0 takes the deck out of Study; its progress stays. */
  app.put('/api/decks/:id/pace', {schema: {body: {type: 'object', required: ['n'], properties: {n: {type: 'integer', minimum: 0, maximum: 999}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const id = (req.params as {id: string}).id;
    if (!myDeckIds(db, u.id).includes(id)) return reply.code(404).send({error: 'Deck not found'});
    setDeckPace(db, u.id, id, (req.body as {n: number}).n);
    reply.send({ok: true});
  });

  const imagePattern = '^/(uploads/[a-f0-9-]{36}\\.(webp|jpg|png|gif)|img/[a-z0-9-]+\\.webp)$';
  const deckBody = {schema: {body: {type: 'object', required: ['name', 'cards'], properties: {
    icon: iconSchema, name: {type: 'string', minLength: 1, maxLength: 80},
    cards: {type: 'array', minItems: 1, maxItems: MAX_CARDS, items: {type: 'object', required: ['name'], properties: {
      id: {type: 'string', maxLength: 40}, name: {type: 'string', maxLength: 200}, description: {type: 'string', maxLength: 2000, default: ''},
      images: {type: 'array', maxItems: 10, default: [], items: {type: 'string', pattern: imagePattern}}}}}}}}};
  type Body = {icon?: number | string; name: string; cards: {id?: string; name: string; description: string; images: string[]}[]};
  const wrong = (b: Body) => !b.name.trim() || b.cards.some((c) => !c.images.length && (!c.name.trim() || !c.description.trim()));
  const writeCards = (deckId: string, cards: Body['cards']) => {
    const old = new Set((db.prepare('SELECT id FROM cards WHERE deck_id = ?').all(deckId) as {id: string}[]).map((r) => r.id));
    const ins = db.prepare(`INSERT INTO cards (id, deck_id, position, name, description, images) VALUES (?,?,?,?,?,?)
      ON CONFLICT (id) DO UPDATE SET position = excluded.position, name = excluded.name, description = excluded.description, images = excluded.images`);
    const kept = new Set<string>();
    cards.forEach((c, i) => {
      // A known id keeps the card's schedule; anything else becomes a new card.
      const id = c.id && old.has(c.id) && !kept.has(c.id) ? c.id : randomUUID();
      kept.add(id);
      ins.run(id, deckId, i, c.name.trim(), c.description.trim(), JSON.stringify(c.images));
    });
    for (const id of old) if (!kept.has(id)) db.prepare('DELETE FROM cards WHERE id = ?').run(id);
  };
  const emptyLibrary = (u: User) => myDeckIds(db, u.id).length === 0;
  app.post('/api/decks', deckBody, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as Body;
    if (wrong(b)) return reply.code(400).send({error: 'Every card needs a name and a picture or a description'});
    const id = randomBytes(8).toString('base64url'), now = Date.now();
    const firstDeck = emptyLibrary(u);
    db.transaction(() => {
      db.prepare('INSERT INTO decks (id, owner_id, author, name, icon, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run(id, u.id, u.name, b.name.trim(), b.icon ?? (id.charCodeAt(0) % ICONS), now, now);
      writeCards(id, b.cards);
    })();
    reply.code(201).send({id, firstDeck});
  });
  const own = (req: FastifyRequest, reply: FastifyReply) => {
    const u = need(req, reply); if (!u) return null;
    const d = deckRow((req.params as {id: string}).id);
    if (!d || d.deleted) { reply.code(404).send({error: 'Deck not found'}); return null; }
    if (d.owner_id !== u.id) { reply.code(403).send({error: 'Not your deck'}); return null; }
    return d;
  };
  app.put('/api/decks/:id', deckBody, (req, reply) => {
    const d = own(req, reply); if (!d) return;
    const b = req.body as Body;
    if (wrong(b)) return reply.code(400).send({error: 'Every card needs a name and a picture or a description'});
    db.transaction(() => { db.prepare('UPDATE decks SET name = ?, icon = ?, updated_at = ? WHERE id = ?').run(b.name.trim(), b.icon ?? d.icon, Date.now(), d.id); writeCards(d.id, b.cards); })();
    reply.send({id: d.id});
  });
  app.delete('/api/decks/:id', (req, reply) => {
    const d = own(req, reply); if (!d) return;
    // The author's own copies go at once: out of own folders and out of saved ones.
    folders.takeOut(d.owner_id!, d.id);
    db.prepare('DELETE FROM saved_folder_decks WHERE user_id = ? AND deck_id = ?').run(d.owner_id, d.id);
    const kept = db.prepare('SELECT 1 FROM saved WHERE deck_id = ? UNION ALL SELECT 1 FROM saved_folder_decks WHERE deck_id = ? LIMIT 1').get(d.id, d.id);
    if (kept) db.prepare('UPDATE decks SET deleted = 1, public = 0 WHERE id = ?').run(d.id);
    else db.prepare('DELETE FROM decks WHERE id = ?').run(d.id);
    reply.send({ok: true});
  });
  app.put('/api/decks/:id/public', {schema: {body: {type: 'object', required: ['public'], properties: {public: {type: 'boolean'}}}}}, (req, reply) => {
    const d = own(req, reply); if (!d) return;
    db.prepare('UPDATE decks SET public = ? WHERE id = ?').run((req.body as {public: boolean}).public ? 1 : 0, d.id);
    reply.send({ok: true});
  });
  app.put('/api/decks/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const d = visible((req.params as {id: string}).id, u);
    if (!d) return reply.code(404).send({error: 'Deck not found'});
    const firstDeck = emptyLibrary(u);
    if (d.owner_id !== u.id) db.prepare('INSERT OR IGNORE INTO saved VALUES (?,?,?)').run(u.id, d.id, Date.now());
    reply.send({ok: true, firstDeck});
  });
  app.delete('/api/decks/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const id = (req.params as {id: string}).id;
    if (db.prepare('DELETE FROM saved WHERE user_id = ? AND deck_id = ?').run(u.id, id).changes) { folders.takeOut(u.id, id); if (!has(u, id)) setDeckPace(db, u.id, id, 0); }
    reply.send({ok: true});
  });
  const perfect = (u: User, total: number, right: number) => { if (total >= PERFECT_QUESTIONS && right === total) prizes.give(u, 'perfect'); };
  const tests = testStore(db);
  testRoutes(app, db, tests, {need, who, imagePattern, perfect});
  folderRoutes(app, db, folders, {need, who, brief: (id, ru) => { const d = deckRow(id); return d && brief(d, ru); }});

  app.get('/api/library', (req, reply) => {
    if (!need(req, reply)) return;
    const rows = db.prepare(`SELECT c.* FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.owner_id IS NULL AND c.topic != '' ORDER BY c.name`).all() as CardRow[];
    const ru = inRussian(req);
    const cards = rows.map((c) => libraryCard(readCard(c), ru));
    if (ru) cards.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    reply.send({cards});
  });
  /** Pictures for imported cards, by their links. A picture that cannot be had is null, and the card goes without it. */
  app.post('/api/import/images', {schema: {body: {type: 'object', required: ['urls'], properties: {urls: {type: 'array', maxItems: 50, items: {type: 'string', maxLength: 2000}}}}}}, async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    return reply.send({images: await keep((req.body as {urls: string[]}).urls, uploads)});
  });
  // Only the rendered PNG travels with the card or quiz. Keep the editable source private.
  app.get<{Params: {name: string}}>('/api/drawings/:name', async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    const row = db.prepare('SELECT ket FROM drawings WHERE owner_id = ? AND image = ?').get(u.id, '/uploads/' + req.params.name);
    return reply.header('Cache-Control', 'no-store').send(row ?? {ket: null});
  });
  app.post<{Body: {ket: string; png: string}}>('/api/drawings', {
    schema: {body: {type: 'object', required: ['ket', 'png'], properties: {
      ket: {type: 'string', maxLength: 1000000}, png: {type: 'string', maxLength: 3000000},
    }}},
  }, async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    const {ket, png} = req.body;
    const bytes = Buffer.from(png, 'base64');
    let nodes;
    try { nodes = JSON.parse(ket)?.root?.nodes; } catch { /* Invalid document */ }
    if (!Array.isArray(nodes) || !nodes.length || bytes.length < 33 || bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
      return reply.code(400).send({error: 'Invalid drawing'});
    }
    const name = randomUUID() + '.png', image = '/uploads/' + name;
    await writeFile(join(uploads, name), bytes);
    db.prepare('INSERT INTO drawings (image, owner_id, ket) VALUES (?, ?, ?)').run(image, u.id, ket);
    return reply.code(201).send({image});
  });
  app.post('/api/uploads', async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    const b = req.body as Buffer;
    // The type is taken from the bytes, not from the header.
    const ext = !Buffer.isBuffer(b) || b.length < 16 ? null : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png'
      : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
    if (!ext) return reply.code(415).send({error: 'Use a JPEG, PNG or WebP picture'});
    const name = `${randomUUID()}.${ext}`;
    await writeFile(join(uploads, name), b);
    return reply.code(201).send({image: `/uploads/${name}`});
  });

  // ---- study and play
  app.get('/api/study', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const q = req.query as {decks?: string; folder?: string; extra?: string; cards?: string};
    const folder = q.folder ? folders.visible(q.folder, u) : undefined;
    if (q.folder && !folder) return reply.code(404).send({error: 'Folder not found'});
    const decks = folder ? folders.decks(folder, u) : q.decks ? q.decks.split(',').filter((id) => visible(id, u)) : null;
    const r = studyQueue(db, u, decks, q.extra === '1', q.cards ? q.cards.split(',') : undefined);
    const ru = inRussian(req);
    reply.send({...r, folder: folder && deckName(folder, ru), decks, groups: r.groups.map((g) => {
      const d = deckRow(g.deckId)!;
      return {...g, name: deckName(d, ru), icon: d.icon, cards: g.cards.map((c) => localCard(c, ru))};
    })});
  });
  app.post('/api/study/more', {schema: {body: {type: 'object', required: ['count'], properties: {count: {type: 'integer', minimum: 1, maximum: 999}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    addNew(db, u, (req.body as {count: number}).count);
    reply.send({ok: true});
  });
  app.post('/api/study/answers', {schema: {body: {type: 'object', required: ['answers'], properties: {answers: {type: 'array', maxItems: 1000, items: {type: 'object', required: ['id', 'cardId', 'rating', 'at'],
    properties: {id: {type: 'string', maxLength: 60}, cardId: str, rating: {type: 'integer', minimum: 1, maximum: 4}, at: {type: 'integer', minimum: 0}, showMs: {type: 'integer', minimum: 0}, extra: {type: 'boolean'}}}}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    saveAnswers(db, u, (req.body as {answers: Answer[]}).answers);
    reply.send({ok: true});
  });
  app.post('/api/play/mistakes', {schema: {body: {type: 'object', required: ['cards'], properties: {cards: ids(2000)}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    playMistakes(db, u, (req.body as {cards: string[]}).cards);
    reply.send({ok: true});
  });
  /** The quiz is played in the browser, so its result is what the browser says. */
  app.post('/api/play/done', {schema: {body: {type: 'object', required: ['total', 'right'], properties: {total: {type: 'integer', minimum: 1, maximum: 10_000}, right: {type: 'integer', minimum: 0}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {total: number; right: number};
    perfect(u, b.total, b.right);
    reply.send({ok: true});
  });

  // The practice board stays in the browser. Shared rooms deal their own
  // questions on the server and never send the whole board to a player.
  const wagerSources = (ru: boolean): Source[] => WAGER_DECKS.map(id => {
    // These categories live only on the wager board now.
    const source = [elementNames, ...safetyDecks].find(d => d.id === id && id !== 'ghs');
    if (source) return {id, name: deckName(source, ru), icon: source.icon,
      cards: source.cards.map(c => localCard({...c, images: []}, ru))};
    const d = deckRow(id)!;
    return {id, name: deckName(d, ru), icon: d.icon, cards: cardsOf(id, ru)};
  });
  app.get('/api/wager', (req, reply) => {
    if (!need(req, reply)) return;
    const ru = inRussian(req);
    reply.header('Cache-Control', 'no-store').send({clues: makeWagerBoard(wagerSources(ru), ru)});
  });
  app.post('/api/wager', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const ru = inRussian(req);
    const r = rooms.create(u.id, wagerSources(ru), {}, {wager: {ru}});
    reply.code(201).send({pin: r.pin, key: r.key});
  });

  // ---- multiplayer
  app.post('/api/live', {schema: {body: {type: 'object', anyOf: [{required: ['decks']}, {required: ['test']}], properties: {decks: {...ids(200), minItems: 1}, test: str}}}}, (req, reply) => {
    const u = user(req);
    const b = req.body as {decks?: string[]; test?: string; mode?: string; count?: number; seconds?: number};
    // A game has either one quiz or decks, never both.
    if (b.test !== undefined) {
      const t = tests.visible(b.test, u, inRussian(req));
      if (!t) return reply.code(404).send({error: 'Quiz not found'});
      if (!t.ready) return reply.code(400).send({error: 'Fix the questions first'});
      const r = rooms.create(u?.id ?? null, [], b, {test: {name: t.name, questions: tests.questions(t)}});
      return reply.code(201).send({pin: r.pin, key: r.key});
    }
    // Freeze the host's question language for the entire room, including reconnects.
    const ru = inRussian(req);
    const list: Source[] = [];
    for (const id of new Set(b.decks!)) {
      const d = visible(id, u);
      // A guest hosts only with decks from Explore.
      if (d && (d.public || (u && (d.owner_id === u.id || has(u, id))) || folders.inPublic(id))) list.push({id, name: deckName(d, ru), icon: d.icon, cards: cardsOf(id, ru)});
    }
    if (!list.some((d) => d.cards.length)) return reply.code(400).send({error: 'Choose a deck'});
    if (!Rooms.canPlay(list, b.mode)) return reply.code(400).send({error: 'No cards to play'});
    const r = rooms.create(u?.id ?? null, list, b);
    reply.code(201).send({pin: r.pin, key: r.key});
  });
  app.get('/api/live/:pin', (req, reply) => {
    const r = rooms.get((req.params as {pin: string}).pin);
    if (!r) return reply.code(404).send({error: 'Game not found'});
    // A player who lost the page comes back with the token kept in the browser.
    const known = r.players.has(String((req.query as {token?: string}).token));
    if (r.phase !== 'lobby' && !known) {
      const u = user(req);
      if (!u || ![...r.players.values()].some((p) => p.userId === u.id)) return reply.code(409).send({error: 'Game has started'});
    }
    reply.send(r.info);
  });
  app.get('/ws', {websocket: true}, (ws, req) => { const u = user(req); rooms.connect(ws, u && {id: u.id, avatar: u.avatar}); });

  // ---- files and pages
  await app.register(fstatic, {root: uploads, prefix: '/uploads/', maxAge: '365d', immutable: true});
  await app.register(fstatic, {root: resolve(root, 'data/img'), prefix: '/img/', decorateReply: false, maxAge: '30d'});
  const dist = resolve(root, 'dist');
  if (existsSync(join(dist, 'index.html'))) {
    await app.register(fstatic, {root: dist, prefix: '/', decorateReply: false, wildcard: false});
    app.setNotFoundHandler((req, reply) => (req.method !== 'GET' || /^\/(api|auth|img|uploads|assets|ws)\b/.test(req.url)
      ? reply.code(404).send({error: 'Not found'}) : reply.sendFile('index.html', dist)));
  }
  app.setErrorHandler((e: {statusCode?: number; message: string}, req, reply) => {
    const code = e.statusCode ?? 500;
    if (code >= 500) req.log.error(e);
    reply.code(code).send({error: code >= 500 ? 'Something went wrong' : e.message});
  });
  return Object.assign(app, {rooms});
}
