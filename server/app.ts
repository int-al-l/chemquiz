import {gzip} from 'node:zlib';
import {promisify} from 'node:util';
import {elementNames} from './elementNames.ts';
import {safetyDecks} from './safety.ts';
import {keep} from './images.ts';
import {randomBytes, randomUUID} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import Fastify from 'fastify';
import type {FastifyReply, FastifyRequest} from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import websocket from '@fastify/websocket';
import {MAX_CARDS, playable} from '../shared/quiz.ts';
import {merge, sinceSchema} from '../shared/merge.ts';
import type {Since} from '../shared/merge.ts';
import {MAX_TEST_QUESTIONS, chosenOnly, finished} from '../shared/test.ts';
import {undoStore} from './undo.ts';
import {around, matches, meant, searchText} from '../shared/search.ts';
import {toDeck} from '../shared/toDeck.ts';
import type {Card, Playable} from '../shared/quiz.ts';
import {makeWagerBoard, WAGER_DECKS} from '../shared/wagerBoard.ts';
import {wantsRussian, withPreview} from './preview.ts';
import type {Shown} from './preview.ts';
import {deckName, libraryCard, localCard, localFolder} from './catalog.ts';
import {auth} from './auth.ts';
import {aiRoutes} from './ai.ts';
import type {DB} from './db.ts';
import {achievements} from './achievements.ts';
import type {HostReview, SavedQuestion} from '../shared/history.ts';
import {levelOf} from '../shared/level.ts';
import {PERFECT_QUESTIONS} from '../shared/achievements.ts';
import {iconSchema} from './icon.ts';
import {access, OPEN_FOLDER, placeName} from './access.ts';
import {beginHistory, deckSync} from './deckSync.ts';
import {groupRoutes} from './groups.ts';
import {presence} from './presence.ts';
import {folderRoutes, folderStore} from './folders.ts';
import {saveStore, showing} from './saves.ts';
import type {Showing} from './saves.ts';
import {tagsOf} from '../shared/tags.ts';
import {testRoutes, testStore} from './tests.ts';
import {Rooms} from './live.ts';
import type {Source} from './live.ts';
import {validTz} from './srs.ts';
import {setDeckPace} from './pace.ts';
import {addNew, deckStats, stages, myDeckIds, planOf, playMistakes, profile, saveAnswers, studyQueue, xpOf} from './study.ts';
import type {Answer, User} from './study.ts';

interface Deck {id: string; owner_id: number | null; author: string; name: string; icon: number | string; public: number; deleted: number; updated_at: number; group_id: string | null; edited_by: number | null; source_id: string | null; counted: number}
interface CardRow {id: string; name: string; description: string; images: string; topic: string; lesson: string | null; version: number}
const pack = promisify(gzip) as (s: string) => Promise<Buffer>;
const inRussian = (req: FastifyRequest) => req.headers['x-lang'] === 'ru';
const readCard = (c: CardRow): Card & {topic: string} => ({id: c.id, name: c.name, description: c.description,
  images: JSON.parse(c.images), topic: c.topic, ...(c.lesson && {lesson: JSON.parse(c.lesson)})});
const ICONS = 8, AVATARS = 35;
const NEW_ID = /^[a-z0-9-]{12,40}$/i;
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
  // Lists of cards are long and repeat the same words: packed they are five times smaller.
  app.addHook('onSend', async (req, reply, body) => {
    if (typeof body !== 'string' || body.length < 2000 || !/\bgzip\b/.test(String(req.headers['accept-encoding'])) || reply.getHeader('content-encoding') || !String(reply.getHeader('content-type')).includes('json')) return body;
    const small = await pack(body);
    reply.header('content-encoding', 'gzip').header('vary', 'X-Lang, Accept-Encoding').header('content-length', small.length);
    return small;
  });
  // Whose answer it is: a page that has been open for long learns that its sign-in is over.
  app.addHook('onSend', async (req, reply, body) => { if (req.url.startsWith('/api/')) reply.header('x-user', user(req)?.id ?? 0); return body; });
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
    // A draft started before an account switch in another tab must not be sent or saved as the new user.
    if (req.headers['x-expected-user'] !== undefined && req.headers['x-expected-user'] !== String(u.id)) {
      reply.code(409).send({error: 'Account changed'}); return null;
    }
    // Days are counted in the zone of the device in use.
    const tz = validTz(req.headers['x-tz'] ?? u.tz);
    if (tz !== u.tz) { db.prepare('UPDATE users SET tz = ? WHERE id = ?').run(tz, u.id); u.tz = tz; }
    return u;
  };

  const who = (req: FastifyRequest, reply: FastifyReply) => (req.cookies.sid && user(req) ? need(req, reply) : null);

  const deckRow = (id: string) => db.prepare('SELECT * FROM decks WHERE id = ?').get(id) as Deck | undefined;
  const cardsOf = (id: string, ru: boolean): (Card & {topic: string})[] => (db.prepare('SELECT * FROM cards WHERE deck_id = ? AND deleted_at IS NULL ORDER BY position, rowid').all(id) as CardRow[])
    .map((c) => localCard(readCard(c), ru));
  const isSaved = (u: User | null, id: string) => !!u && !!db.prepare('SELECT 1 FROM saved WHERE user_id = ? AND deck_id = ?').get(u.id, id);
  const inSavedFolder = (u: User | null, id: string) => !!u && !!db.prepare(`SELECT 1 FROM saved_folder_decks x JOIN folders f ON f.id = x.folder_id
    WHERE x.user_id = @u AND x.deck_id = @d AND ${OPEN_FOLDER}`).get({u: u.id, d: id});
  const has = (u: User | null, id: string) => isSaved(u, id) || inSavedFolder(u, id);
  const groups = access(db);
  const saves = saveStore(db);
  const folders = folderStore(db, groups, saves, (f, u) => tests.ofFolder(f, u, false).map((t) => t.id));
  const inCatalog = (d: Deck) => !!d.public || folders.inPublic(d.id);
  const libraryDeck = db.prepare('SELECT id, counted FROM decks WHERE owner_id = ? AND source_id = ? AND source_id IS NOT NULL AND deleted = 0');
  const libraryCopy = (u: User, id: string) => libraryDeck.get(u.id, id) as {id: string; counted: number} | undefined;
  const inLibrary = (u: User, id: string) => libraryCopy(u, id)?.id ?? null;
  /** A link opens any personal deck; a deleted one stays only with those who saved it. A deck of a group opens to its people and from Explore. */
  const visible = (id: string, u: User | null) => { const d = deckRow(id);
    return d && (d.group_id ? !d.deleted && (!!d.public || !!groups.role(d.group_id, u?.id) || folders.inPublic(id)) : !d.deleted || has(u, id)) ? d : undefined; };
  // Counted once for every version of a deck: the lists ask for it on every page.
  const counted = new Map<string, {at: number; play: Playable}>();
  const playOf = (d: Deck, ru: boolean) => {
    const key = d.id + (ru ? '/ru' : '/en'), old = counted.get(key);
    if (old?.at === d.updated_at) return old.play;
    const play = playable(cardsOf(d.id, ru));
    counted.set(key, {at: d.updated_at, play});
    return play;
  };
  const verified = db.prepare('SELECT 1 FROM verified_authors WHERE user_id = ?');
  const brief = (d: Deck, ru: boolean) => {
    const total = (db.prepare('SELECT COUNT(*) c FROM cards WHERE deck_id = ? AND deleted_at IS NULL').get(d.id) as {c: number}).c;
    const name = deckName(d, ru), otherName = deckName(d, !ru);
    return {id: d.id, name, icon: d.icon, total, ...(d.public && d.owner_id && !d.source_id && !d.group_id && verified.get(d.owner_id) ? {verifiedAuthor: d.author} : {}), play: playOf(d, ru), ...(otherName !== name && {otherName})};
  };

  const aiModel = aiRoutes(app, env, need, uploads, db);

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
  app.get('/api/me', (req, reply) => {
    // Until December 2026 browsers were told to keep the page of the site for a year. Such an old page has no X-V: it asks the browser to forget it.
    if (!req.headers['x-v'] && req.headers['sec-fetch-mode']) reply.header('clear-site-data', '"cache"');
    const u = user(req); reply.send({user: u ? me(u) : null, aiModel: u ? aiModel : undefined, fresh: u ? prizes.fresh(u) : [], newLevel: u ? newLevel(u) : null, demo, profileUrl: env.ODAN_PROFILE_URL ?? 'https://odanchem.org/settings/security'}); });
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
  /** The page that hosts the same quiz or decks once more; nothing when they are gone. */
  const hostAgain = (u: User, source: string | null) => {
    const [kind, list] = source?.split(':') ?? [];
    if (kind === 'quiz') { const t = tests.visible(list!, u); return t && tests.playable(t) ? `/host?quiz=${t.id}` : undefined; }
    const decks = kind === 'decks' ? list!.split(',').filter((id) => visible(id, u)) : [];
    return decks.length ? `/host?decks=${decks.join(',')}` : undefined;
  };
  /** Where the host can correct a question of a finished game. */
  const fixOf = (u: User, source: string | null, questions: SavedQuestion[], ru: boolean): HostReview['fix'] => {
    const [kind, list] = source?.split(':') ?? [];
    if (kind === 'quiz') {
      const t = tests.visible(list!, u); if (!t || !tests.canEdit(t, u)) return;
      const all = tests.questions(t);
      return questions.map(({prompt}) => { const at = all.findIndex((q) => q.text === (prompt.text ?? '') && q.image === (prompt.image ?? '')); return at < 0 ? null : `/q/${t.id}/edit?n=${at + 1}`; });
    }
    const mine = kind === 'decks' ? list!.split(',').flatMap((id) => { const d = visible(id, u); return d && (d.group_id ? groups.canEdit(d.group_id, u.id) : d.owner_id === u.id) ? cardsOf(id, ru).map(({id: card, name, description, images}) => ({deck: id, card: {id: card, name, description, images}})) : []; }) : [];
    if (mine.length) return questions.map((q) => { const was = q.options[q.correct as number]?.card; return mine.find(({card}) => card.name === was?.name && card.description === was.description) ?? mine.find(({card}) => card.name === was?.name) ?? null; });
  };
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
    const game = db.prepare(`SELECT ${summary}, g.source, a.choices, s.questions FROM games g
      JOIN game_answers a ON a.game_id = g.id JOIN game_sets s ON s.id = a.set_id
      WHERE g.id = ? AND g.user_id = ? AND g.hosted = ?`).get(req.params.id, u.id, Number(hosted)) as {choices: string; questions: string; source: string | null} | undefined;
    if (!game) return reply.code(404).send({error: 'Game not found'});
    const {choices, questions, source, ...details} = game;
    const asked = JSON.parse(questions) as SavedQuestion[];
    return {...details, ...(hosted && {again: hostAgain(u, source), fix: fixOf(u, source, asked, inRussian(req))}), [hosted ? 'roster' : 'choices']: JSON.parse(choices), questions: asked};
  });

  // ---- decks
  /** Those of the deck itself; a person's copy has those of the original. */
  const deckSubjects = (d: Deck) => { const x = d.source_id ? deckRow(d.source_id) : d; return x ? saves.subjects('deck', x) : []; };
  app.get('/api/decks', (req, reply) => {
    const u = who(req, reply);
    const mineIds = new Set(u ? myDeckIds(db, u.id) : []), plan = u && planOf(db, u);
    const opened = new Map(u ? (db.prepare('SELECT deck_id, at FROM opened WHERE user_id = ?').all(u.id) as {deck_id: string; at: number}[]).map((r) => [r.deck_id, r.at]) : []);
    const mine = [...mineIds].map((id) => { const d = deckRow(id)!; return {...brief(d, inRussian(req)), ...deckStats(db, u!, id, undefined, plan!), own: d.owner_id === u!.id, copy: !!d.source_id, group: placeName(groups.places('deck', d, u!.id)), movable: folders.movable(u!, id), tags: deckSubjects(d), at: opened.get(id) ?? d.updated_at}; })
      .sort((a, b) => Number(b.due > 0) - Number(a.due > 0) || b.at - a.at);
    // What the person has saved stays in Explore too; `saved` lets other pages show it once.
    const shown = (d: Deck) => { const m = saves.marks('deck', d); return {...brief(d, inRussian(req)), author: d.author, ...m, saves: d.public ? m.saves : 0, saved: mineIds.has(d.id) || (!!u && !!inLibrary(u, d.id))}; };
    const explore = (db.prepare('SELECT * FROM decks WHERE public = 1 AND deleted = 0 ORDER BY created_at').all() as Deck[])
      .filter((d) => !u || (d.owner_id !== u.id && !groups.places('deck', d, u.id).length)).map(shown).sort((a, b) => b.saves - a.saves);
    const myFolders = u ? folders.mine(u, inRussian(req)) : [], other = folders.explore(u);
    // A folder of Explore can hold decks that are not there one by one.
    // Nobody picked subjects for them, so they have those of the folder.
    for (const id of new Set(other.flatMap((f) => f.decks))) if (!explore.some((d) => d.id === id)) explore.push({...shown(deckRow(id)!), tags: tagsOf(other.filter((f) => f.decks.includes(id)).flatMap((f) => f.tags))});
    reply.send({mine, explore, perDay: plan?.perDay ?? 0, folders: myFolders, exploreFolders: other.map((f) => localFolder(f, inRussian(req)))});
  });
  /** The person learns a deck from the beginning. Experience stays: a card brings it only once. */
  app.delete('/api/decks/:id/progress', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const d = visible((req.params as {id: string}).id, u);
    if (!d) return reply.code(404).send({error: 'Deck not found'});
    db.prepare('DELETE FROM progress WHERE user_id = ? AND card_id IN (SELECT id FROM cards WHERE deck_id = ?)').run(u.id, d.id);
    reply.send({ok: true});
  });
  /** What is inside decks and quizzes: cards by their names and questions by their words. The total also counts those found by their own names. */
  app.get('/api/find', {schema: {querystring: {type: 'object', required: ['q'], properties: {q: {type: 'string', maxLength: 100}}}}}, (req, reply) => {
    const u = who(req, reply), ru = inRussian(req), typed = (req.query as {q: string}).q;
    if (searchText(typed).length < 3) return reply.send({decks: [], quizzes: [], total: {decks: 0, quizzes: 0}});
    const mine = u ? myDeckIds(db, u.id) : [], open = (db.prepare('SELECT id FROM decks WHERE public = 1 AND deleted = 0 ORDER BY created_at').all() as {id: string}[]).map((d) => d.id);
    const rows = [...new Set([...mine, ...open, ...folders.explore(u).flatMap((f) => f.decks)])].map((id) => deckRow(id)!), copied = new Set(rows.filter((d) => u && d.owner_id === u.id).map((d) => d.source_id));
    const decks = rows.filter((d) => !copied.has(d.id)).map((d) => ({id: d.id, icon: d.icon, name: deckName(d, ru), cards: cardsOf(d.id, ru).map((c) => c.name), also: cardsOf(d.id, ru).map((c) => c.description)}));
    const quizzes = tests.all(u, ru).map((t) => ({id: t.id, name: t.name, cards: tests.questions(t).map((x) => x.text), also: tests.canEdit(t, u) ? tests.questions(t).map((x) => x.answers.map((a) => a.text).filter(Boolean).join(' · ')) : []}));
    const q = meant(typed, () => [...decks, ...quizzes].flatMap((x) => [x.name, ...x.cards]));
    type Item = {id: string; name: string; cards: string[]; also: string[]};
    const inside = <T extends Item>(list: T[], q: string) => list.flatMap(({cards, also: _, ...x}) => { const at = cards.findIndex((c) => c && matches(c, q)); return at < 0 ? [] : [{...x, at, text: cards[at], more: cards.filter((c) => c && matches(c, q)).length - 1}]; }).slice(0, 30);
    const total = (list: Item[], q: string) => list.filter((x) => [x.name, ...x.cards].some((c) => c && matches(c, q))).length;
    // By the other side of a card and by the answers, but only in quizzes the person writes.
    const deep = <T extends Item>(list: T[]) => list.flatMap(({cards, also, ...x}) => { const hits = also.flatMap((c, i) => (c && matches(c, typed) ? [i] : [])), at = hits[0]; return at === undefined ? [] : [{...x, at, text: cards[at], more: hits.length - 1, by: around(also[at], typed)}]; });
    // Names as typed come first, then what stands on the other side as typed, and only then names with a mistake forgiven.
    const part = <T extends Item>(list: T[]) => { const n = total(list, typed), more = n ? [] : deep(list); return more.length ? {hits: more.slice(0, 30), n: more.length} : {hits: inside(list, n ? typed : q), n: n || total(list, q)}; };
    const d = part(decks), z = part(quizzes);
    reply.send({decks: d.hits, quizzes: z.hits, total: {decks: d.n, quizzes: z.n}});
  });
  app.get('/api/decks/:id', (req, reply) => {
    const u = who(req, reply);
    const d = visible((req.params as {id: string}).id, u);
    if (!d) return reply.code(404).send({error: 'Deck not found'});
    const own = !!u && d.owner_id === u.id, places = groups.places('deck', d, u?.id), member = !own && places.length > 0, alone = !member && isSaved(u, d.id);
    const withFolder = !own && !member && inSavedFolder(u, d.id);
    const personalEdit = !own && !member && (alone || withFolder);
    const copy = u && !own && !member && !personalEdit ? libraryCopy(u, d.id) : undefined, libraryId = copy?.id ?? null;
    // A saved copy knows the deck it was made from while that deck can still be saved: there the save is taken back.
    const original = own && d.source_id && d.counted ? visible(d.source_id, u) : undefined, source = original && !original.deleted && original.owner_id !== u!.id && !groups.places('deck', original, u!.id).length && inCatalog(original) ? original : undefined;
    const saved = !!source || alone || !!copy?.counted, inFolder = !saved && (withFolder || !!copy), marks = saves.marks('deck', d);
    const number = (x: Deck) => (x.public ? saves.saves('deck', x.id) : 0);
    // In a deck of a group every card is saved on its own, so its editors get the versions.
    const edit = groups.canEdit(d.group_id, u?.id), full = edit ? new Map((db.prepare('SELECT id, version FROM cards WHERE deck_id = ? AND deleted_at IS NULL').all(d.id) as CardRow[]).map((c) => [c.id, c.version])) : null;
    const editor = places.length && d.edited_by ? {name: (db.prepare('SELECT name FROM users WHERE id = ?').get(d.edited_by) as {name: string}).name, you: d.edited_by === u?.id} : undefined;
    const mine = !!u && (own || member || has(u, d.id));
    const going = mine ? stages(db, u!.id, d.id) : null;
    if (u) db.prepare('INSERT INTO opened VALUES (?,?,?) ON CONFLICT (user_id, deck_id) DO UPDATE SET at = excluded.at').run(u.id, d.id, Date.now());
    reply.send({...brief(d, inRussian(req)), author: d.author, own, edit: own || edit || personalEdit, groups: places, owned: !!d.group_id, at: d.updated_at, editedBy: editor, saved, saves: d.public || !source ? number(d) : number(source), ours: marks.ours, tags: saves.tags('deck', d), source: source?.id ?? null, libraryId, inFolder, folder: folders.holding(d.id, u), public: !!d.public, cards: cardsOf(d.id, inRussian(req)).map((c) => ({...c, ...(full && {v: full.get(c.id)}), ...(going?.has(c.id) && {stage: going.get(c.id)})})), stats: mine ? deckStats(db, u!, d.id) : null, pace: mine ? paceOf(u!, d.id) : null});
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

  const imagePattern = '^/(uploads/[a-f0-9-]{36}(-zoom)?\\.(webp|jpg|png|gif)|img/[a-z0-9-]+\\.webp)$';
  const deckBody = {schema: {body: {type: 'object', required: ['name', 'cards'], properties: {
    icon: iconSchema, name: {type: 'string', minLength: 1, maxLength: 80},
    cards: {type: 'array', minItems: 1, maxItems: MAX_CARDS, items: {type: 'object', required: ['name'], properties: {
      id: {type: 'string', maxLength: 40}, name: {type: 'string', maxLength: 200}, description: {type: 'string', maxLength: 2000, default: ''},
      images: {type: 'array', maxItems: 10, default: [], items: {type: 'string', pattern: imagePattern}}}}}, since: sinceSchema}}}};
  type Body = {icon?: number | string; name: string; cards: {id?: string; name: string; description: string; images: string[]}[]; since?: Since};
  const cardKey = (c: Body['cards'][number]) => JSON.stringify([c.name.trim(), c.description.trim(), c.images]);
  const wrong = (b: Body) => !b.name.trim() || b.cards.some((c) => !c.images.length && (!c.name.trim() || !c.description.trim()));
  const writeCards = (deckId: string, cards: Body['cards']) => {
    const old = new Set((db.prepare('SELECT id FROM cards WHERE deck_id = ? AND deleted_at IS NULL').all(deckId) as {id: string}[]).map((r) => r.id));
    const ins = db.prepare(`INSERT INTO cards (id, deck_id, position, name, description, images) VALUES (?,?,?,?,?,?)
      ON CONFLICT (id) DO UPDATE SET position = excluded.position,
      lesson = CASE WHEN cards.name = excluded.name AND cards.description = excluded.description AND cards.images = excluded.images THEN cards.lesson END,
      name = excluded.name, description = excluded.description, images = excluded.images`);
    const kept = new Set<string>(), taken = db.prepare('SELECT 1 FROM cards WHERE id = ?');
    cards.forEach((c, i) => {
      // A known id keeps the card's schedule; anything else becomes a new card. A new card keeps the id it came with, so the same request can come twice.
      const id = c.id && !kept.has(c.id) && (old.has(c.id) || (NEW_ID.test(c.id) && !taken.get(c.id))) ? c.id : randomUUID();
      kept.add(id);
      ins.run(id, deckId, i, c.name.trim(), c.description.trim(), JSON.stringify(c.images));
    });
    for (const id of old) if (!kept.has(id)) db.prepare('DELETE FROM cards WHERE id = ?').run(id);
  };
  /** Puts the cards of a deck into another one. Returns the new ids by the old ones. */
  const copyCards = (from: string, to: string, ru: boolean) => {
    const insert = db.prepare('INSERT INTO cards (id, deck_id, position, name, description, images, topic, lesson) VALUES (?,?,?,?,?,?,?,?)');
    return new Map(cardsOf(from, ru).map((c, i) => {
      const id = randomUUID();
      insert.run(id, to, i, c.name, c.description, JSON.stringify(c.images), c.topic, c.lesson ? JSON.stringify(c.lesson) : null);
      return [c.id, id];
    }));
  };
  // Saved decks keep their original card IDs until a personal edit needs its own storage.
  const storePersonalDeck = db.transaction((d: Deck, u: User, ru: boolean, edit?: Body, /** Filled with the new ids of the cards. */ went?: Map<string, string>) => {
    const existing = inLibrary(u, d.id);
    if (existing && !edit) { db.prepare('UPDATE decks SET counted = 1 WHERE id = ?').run(existing); return existing; }
    // Saved again: the same copy comes back with its cards and progress.
    const before = !edit && !has(u, d.id) && (db.prepare('SELECT id FROM decks WHERE owner_id = ? AND source_id = ? AND deleted = 1 AND unsaved_at IS NOT NULL ORDER BY unsaved_at DESC LIMIT 1').get(u.id, d.id) as {id: string} | undefined)?.id;
    if (before) { db.prepare('UPDATE decks SET deleted = 0, unsaved_at = NULL, counted = 1 WHERE id = ?').run(before); return before; }
    const id = randomBytes(8).toString('base64url'), now = Date.now();
    db.prepare('INSERT INTO decks (id, owner_id, author, name, icon, source_id, created_at, updated_at, counted) VALUES (?,?,?,?,?,?,?,?,?)')
      // An edit inside a saved folder makes a copy, but does not save the deck itself.
      .run(id, u.id, u.name, edit?.name.trim() ?? deckName(d, ru), edit?.icon ?? d.icon, existing ? null : d.id, now, now, !edit || isSaved(u, d.id) ? 1 : 0);
    const migrate = has(u, d.id);
    const moveCard = migrate ? ['progress', 'reviews', 'xp'].map((table) => db.prepare(`UPDATE ${table} SET card_id = ? WHERE user_id = ? AND card_id = ?`)) : [];
    const cardIds = copyCards(d.id, id, ru);
    for (const [old, now] of cardIds) for (const move of moveCard) move.run(now, u.id, old);
    if (migrate) {
      db.prepare('UPDATE folder_decks SET deck_id = ? WHERE deck_id = ? AND folder_id IN (SELECT id FROM folders WHERE owner_id = ?)').run(id, d.id, u.id);
      db.prepare('UPDATE saved_folder_decks SET deck_id = ?, original_id = COALESCE(original_id, deck_id) WHERE user_id = ? AND deck_id = ?').run(id, u.id, d.id);
      db.prepare('UPDATE deck_pace SET deck_id = ? WHERE user_id = ? AND deck_id = ?').run(id, u.id, d.id);
      db.prepare('DELETE FROM saved WHERE user_id = ? AND deck_id = ?').run(u.id, d.id);
    }
    if (edit) writeCards(id, edit.cards.map((c) => ({...c, id: c.id ? cardIds.get(c.id) : undefined})));
    if (went) for (const [old, now] of cardIds) went.set(old, now);
    return id;
  });
  const emptyLibrary = (u: User) => myDeckIds(db, u.id).length === 0;
  app.post('/api/decks', deckBody, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as Body;
    if (wrong(b)) return reply.code(400).send({error: 'Every card needs a name and a picture or a description'});
    // The answer to the first request was lost and the person has pressed Save again.
    const sent = b.cards[0].id && (db.prepare('SELECT d.id FROM cards c JOIN decks d ON d.id = c.deck_id WHERE c.id = ? AND d.owner_id = ? AND d.name = ? AND d.deleted = 0 AND d.created_at > ?').get(b.cards[0].id, u.id, b.name.trim(), Date.now() - 600_000) as {id: string} | undefined)?.id;
    if (sent) { db.transaction(() => writeCards(sent, b.cards))(); return reply.send({id: sent, firstDeck: myDeckIds(db, u.id).length === 1}); }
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
    if (d.owner_id !== u.id) { reply.code(visible(d.id, u) ? 403 : 404).send({error: visible(d.id, u) ? 'Not your deck' : 'Deck not found'}); return null; }
    return d;
  };
  app.put('/api/decks/:id', deckBody, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const d = visible((req.params as {id: string}).id, u);
    if (!d || (d.deleted && d.owner_id === u.id)) return reply.code(404).send({error: 'Deck not found'});
    const personal = d.owner_id === u.id;
    if (!personal && (!has(u, d.id) || groups.places('deck', d, u.id).length)) return reply.code(403).send({error: 'Not your deck'});
    const b = req.body as Body;
    if (wrong(b)) return reply.code(400).send({error: 'Every card needs a name and a picture or a description'});
    // The first change of a saved deck makes a copy. Whoever has its cards open, in Study or in a game, goes on with the new ones.
    if (!personal) { const cards = new Map<string, string>(), id = storePersonalDeck.immediate(d, u, inRussian(req), b, cards); return reply.send({id, cards: Object.fromEntries(cards)}); }
    const more = db.transaction(() => {
      const now = b.since && cardsOf(d.id, inRussian(req)).map(({id, name, description, images}) => ({id, name, description, images}));
      const {list, more} = now ? merge(now, b.cards, b.since!, cardKey) : {list: b.cards, more: false};
      db.prepare('UPDATE decks SET name = ?, icon = ?, updated_at = ? WHERE id = ?').run(b.since?.head ? d.name : b.name.trim(), b.since?.head ? d.icon : b.icon ?? d.icon, Date.now(), d.id);
      writeCards(d.id, list);
      return more;
    }).immediate();
    reply.send({id: d.id, more});
  });
  const undo = undoStore(db);
  app.delete('/api/decks/:id', (req, reply) => {
    const d = own(req, reply); if (!d) return;
    db.transaction(() => {
      undo.keep('deck', d.id, d.owner_id!);
      // The author's own copies go at once: out of own folders and out of saved ones. Groups that saw the deck lose it too.
      db.prepare("DELETE FROM folder_decks WHERE deck_id = ? AND folder_id IN (SELECT f.id FROM folders f JOIN group_shares s ON s.group_id = f.group_id WHERE s.kind = 'deck' AND s.item_id = ?)").run(d.id, d.id);
      db.prepare("DELETE FROM group_shares WHERE kind = 'deck' AND item_id = ?").run(d.id);
      folders.takeOut(d.owner_id!, d.id);
      db.prepare('DELETE FROM saved_folder_decks WHERE user_id = ? AND deck_id = ?').run(d.owner_id, d.id);
      const kept = db.prepare('SELECT 1 FROM saved WHERE deck_id = ? UNION ALL SELECT 1 FROM saved_folder_decks WHERE deck_id = ? LIMIT 1').get(d.id, d.id);
      if (kept) db.prepare('UPDATE decks SET deleted = 1, public = 0 WHERE id = ?').run(d.id);
      else db.prepare('DELETE FROM decks WHERE id = ?').run(d.id);
    })();
    reply.send({ok: true});
  });
  app.post('/api/decks/:id/restore', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    if (!undo.back('deck', (req.params as {id: string}).id, u.id)) return reply.code(404).send({error: 'Deck not found'});
    reply.send({ok: true});
  });
  app.put('/api/decks/:id/public', showing, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const g = deckRow((req.params as {id: string}).id);
    if (g?.group_id && visible(g.id, u) && groups.role(g.group_id, u.id) !== 'owner') return reply.code(403).send({error: 'Only the owner can do this'});
    const d = g?.group_id && visible(g.id, u) ? g : own(req, reply); if (!d) return;
    const b = req.body as Showing;
    db.transaction(() => { saves.setTags('deck', d.id, b.tags); db.prepare('UPDATE decks SET public = ? WHERE id = ?').run(b.public ? 1 : 0, d.id); })();
    reply.send({ok: true});
  });
  /** Takes the save back, by the id of the deck or of its copy. The copy is hidden and not erased: what was learned and changed waits in it. */
  const unsave = db.transaction((u: User, id: string, ru: boolean) => {
    const d = deckRow(id);
    let copy = d?.owner_id === u.id && d.source_id ? (d.deleted ? null : d.id) : inLibrary(u, id);
    // A deck saved without a copy: its progress goes to a copy first, so that it is found when the deck is saved again.
    if (!copy && d && !d.deleted && isSaved(u, id) && inCatalog(d) && !inSavedFolder(u, id)) copy = storePersonalDeck(d, u, ru);
    // In a saved folder the copy stays: the folder is still saved.
    if (copy) { if (inSavedFolder(u, copy)) db.prepare('UPDATE decks SET counted = 0 WHERE id = ?').run(copy); else folders.hide(u.id, copy); }
    if (db.prepare('DELETE FROM saved WHERE user_id = ? AND deck_id = ?').run(u.id, id).changes) { folders.takeOut(u.id, id); if (!has(u, id)) setDeckPace(db, u.id, id, 0); }
  });
  app.put('/api/decks/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const d = visible((req.params as {id: string}).id, u);
    if (!d) return reply.code(404).send({error: 'Deck not found'});
    const firstDeck = emptyLibrary(u);
    const member = groups.places('deck', d, u.id).length > 0;
    if (d.owner_id !== u.id && !member && (inCatalog(d) || inLibrary(u, d.id))) return reply.send({ok: true, id: storePersonalDeck.immediate(d, u, inRussian(req)), firstDeck});
    if (d.owner_id !== u.id && !member) db.prepare('INSERT OR IGNORE INTO saved VALUES (?,?,?)').run(u.id, d.id, Date.now());
    reply.send({ok: true, id: d.id, firstDeck});
  });
  app.delete('/api/decks/:id/saved', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    unsave.immediate(u, (req.params as {id: string}).id, inRussian(req));
    reply.send({ok: true});
  });
  const perfect = (u: User, total: number, right: number) => { if (total >= PERFECT_QUESTIONS && right === total) prizes.give(u, 'perfect'); };
  const tests = testStore(db, groups, saves);
  const quizBriefs = testRoutes(app, db, tests, {need, who, imagePattern, perfect, groups, saves, undo});
  const editing = presence(app, {need, open: (kind, id, u) => {
    if (kind === 'deck') { const d = visible(id, u); return d && groups.places('deck', d, u.id).length ? {at: d.updated_at, edit: groups.canEdit(d.group_id, u.id)} : null; }
    const t = tests.visible(id, u); return t && tests.places(t, u).length ? {at: t.updated_at, edit: !!t.group_id && tests.canEdit(t, u)} : null;
  }});
  deckSync(app, db, groups, {need, imagePattern, maxCards: MAX_CARDS});
  /** A new deck made from a quiz. The deck of a group's quiz stays in the group. A student does not get the answers of a quiz of the class. */
  app.post('/api/tests/:id/deck', {schema: {body: {type: 'object', properties: {only: {...ids(MAX_TEST_QUESTIONS), minItems: 1}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const t = tests.visible((req.params as {id: string}).id, u, inRussian(req));
    if (!t) return reply.code(404).send({error: 'Quiz not found'});
    const edit = tests.canEdit(t, u);
    if (!edit && tests.places(t, u).length) return reply.code(403).send({error: 'Not your quiz'});
    const cards = toDeck(chosenOnly(tests.questions(t), (req.body as {only?: string[]}).only));
    if (!cards.length) return reply.code(400).send({error: 'Add a quiz name and finish at least one question'});
    const id = randomBytes(8).toString('base64url'), now = Date.now(), group = edit ? t.group_id : null, name = t.name.trim() || (inRussian(req) ? 'Новая колода' : 'New deck');
    db.transaction(() => {
      if (group) db.prepare('INSERT INTO decks (id, group_id, author, name, icon, created_at, updated_at, edited_by) VALUES (?,?,?,?,?,?,?,?)').run(id, group, u.name, name, id.charCodeAt(0) % ICONS, now, now, u.id);
      else db.prepare('INSERT INTO decks (id, owner_id, author, name, icon, created_at, updated_at) VALUES (?,?,?,?,?,?,?)').run(id, u.id, u.name, name, id.charCodeAt(0) % ICONS, now, now);
      const insert = db.prepare('INSERT INTO cards (id, deck_id, position, name, description, images) VALUES (?,?,?,?,?,?)');
      cards.forEach((c, i) => insert.run(randomUUID(), id, i, c.name, c.description, JSON.stringify(c.images)));
      if (group) beginHistory(db, id, u, now);
    })();
    reply.code(201).send({id, group, cards: cards.length});
  });
  /** A deck from the person's Library or from Explore comes to a group as a copy; the Library stays as it is. */
  const deckForGroup = (group: string, from: string, u: User, ru: boolean) => {
    const d = visible(from, u);
    if (!d || (d.owner_id !== u.id && !has(u, d.id) && !d.public && !folders.inPublic(d.id) && !groups.canEdit(d.group_id, u.id))) return null;
    const id = randomBytes(8).toString('base64url'), now = Date.now();
    db.prepare('INSERT INTO decks (id, group_id, author, name, icon, created_at, updated_at, edited_by) VALUES (?,?,?,?,?,?,?,?)').run(id, group, d.author, deckName(d, ru), d.icon, now, now, u.id);
    copyCards(d.id, id, ru); beginHistory(db, id, u, now);
    return id;
  };
  groupRoutes(app, db, groups, {need, folders, brief: (id, ru) => brief(deckRow(id)!, ru), gone: editing.gone, deckForGroup, quizForGroup: tests.forGroup});
  folderRoutes(app, db, folders, {quizzes: (f, u, ru) => quizBriefs(tests.ofFolder(f, u, ru), u), undo, need, who, groups, saves, brief: (id, ru) => { const d = deckRow(id); return d && brief(d, ru); }});

  app.get('/api/library', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    // A deck without an owner is a ready one or belongs to a group; that of a group is only for its people.
    const rows = db.prepare(`SELECT c.* FROM cards c JOIN decks d ON d.id = c.deck_id WHERE d.owner_id IS NULL AND d.group_id IS NULL AND d.deleted = 0 AND c.deleted_at IS NULL AND c.topic != '' ORDER BY c.name`).all() as CardRow[];
    const ru = inRussian(req);
    const cards = rows.map((c) => libraryCard(readCard(c), ru));
    if (ru) cards.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    // Cards of the person's other decks and of the decks of their groups, by decks. Saved copies of the ready decks would repeat the ready cards.
    const mine = db.prepare(`SELECT c.*, d.name deck FROM cards c JOIN decks d ON d.id = c.deck_id LEFT JOIN decks s ON s.id = d.source_id
      WHERE d.deleted = 0 AND c.deleted_at IS NULL AND d.id != @but AND ((d.owner_id = @u AND (s.id IS NULL OR s.owner_id IS NOT NULL OR s.group_id IS NOT NULL)) OR d.group_id IN (SELECT group_id FROM group_members WHERE user_id = @u))
      ORDER BY d.updated_at DESC, c.position LIMIT 5000`).all({u: u.id, but: (req.query as {but?: string}).but ?? ''}) as (CardRow & {deck: string})[];
    reply.send({cards: [...mine.map((c) => ({...readCard(c), topic: c.deck, mine: true})), ...cards]});
  });
  /** Pictures for imported cards, by their links. A picture that cannot be had is null, and the card goes without it. */
  app.post('/api/import/images', {schema: {body: {type: 'object', required: ['urls'], properties: {urls: {type: 'array', maxItems: 50, items: {type: 'string', maxLength: 2000}}}}}}, async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    return reply.send({images: await keep((req.body as {urls: string[]}).urls, uploads)});
  });
  // Only the rendered PNG travels with the card or quiz. Keep the editable source private.
  app.get<{Params: {name: string}}>('/api/drawings/:name', async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    const row = db.prepare('SELECT ket FROM drawings WHERE owner_id = ? AND image = ?').get(u.id, '/uploads/' + req.params.name)
      // Editors of a group can change a drawing on its cards and in its quizzes, whoever has made it.
      ?? (/^[a-f0-9-]{36}\.png$/.test(req.params.name) ? db.prepare(`SELECT w.ket FROM drawings w WHERE w.image = @i AND (
        EXISTS (SELECT 1 FROM decks d JOIN cards c ON c.deck_id = d.id JOIN group_members m ON m.group_id = d.group_id AND m.user_id = @u AND m.role != 'member' WHERE d.deleted = 0 AND c.deleted_at IS NULL AND instr(c.images, @i) > 0)
        OR EXISTS (SELECT 1 FROM tests t JOIN group_members m ON m.group_id = t.group_id AND m.user_id = @u AND m.role != 'member' WHERE t.deleted = 0 AND instr(t.questions, @i) > 0))`).get({u: u.id, i: '/uploads/' + req.params.name}) : undefined);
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
  // A photo with a close-up remembers its original and where the glass stood: later it is moved or taken off. The name of the picture is known only to those who see the card.
  const part = {type: 'number', minimum: 0, maximum: 1};
  app.post('/api/closeups', {schema: {body: {type: 'object', additionalProperties: false, required: ['image', 'from', 'look'], properties: {
    image: {type: 'string', pattern: '^/uploads/[a-f0-9-]{36}-zoom\\.(webp|jpg|png)$'}, from: {type: 'string', pattern: imagePattern},
    look: {type: 'object', additionalProperties: false, required: ['x', 'y', 'zoom', 'corner'], properties: {x: part, y: part, zoom: {type: 'number', minimum: 1, maximum: 20}, corner: {type: 'integer', minimum: 0, maximum: 3}}}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const {image, from, look} = req.body as {image: string; from: string; look: object};
    // The first word stands: nobody changes the original of a picture that is on cards already.
    db.prepare('INSERT OR IGNORE INTO closeups (image, source, look) VALUES (?,?,?)').run(image, from, JSON.stringify(look));
    reply.code(201).send({ok: true});
  });
  app.get<{Params: {name: string}}>('/api/closeups/:name', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const row = db.prepare('SELECT source, look FROM closeups WHERE image = ?').get('/uploads/' + req.params.name) as {source: string; look: string} | undefined;
    reply.header('Cache-Control', 'no-store').send(row ? {from: row.source, look: JSON.parse(row.look)} : {from: null});
  });
  app.post('/api/uploads', async (req, reply) => {
    const u = need(req, reply); if (!u) return reply;
    const b = req.body as Buffer;
    // The type is taken from the bytes, not from the header.
    const ext = !Buffer.isBuffer(b) || b.length < 16 ? null : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png'
      : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'webp' : null;
    if (!ext) return reply.code(415).send({error: 'Use a JPEG, PNG or WebP picture'});
    // A close-up is known by its name: games prefer it.
    const name = `${randomUUID()}${(req.query as {zoom?: string}).zoom === '1' ? '-zoom' : ''}.${ext}`;
    await writeFile(join(uploads, name), b);
    return reply.code(201).send({image: `/uploads/${name}`});
  });

  // ---- study and play
  app.get('/api/study', (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const q = req.query as {decks?: string; folder?: string; extra?: string; cards?: string};
    const folder = q.folder ? folders.visible(q.folder, u) : undefined;
    if (q.folder && !folder) return reply.code(404).send({error: 'Folder not found'});
    // The address of a page may still hold the deck that has become a personal copy since then.
    const decks = folder ? folders.decks(folder, u) : q.decks ? [...new Set(q.decks.split(',').filter((id) => visible(id, u)).map((id) => (has(u, id) ? id : inLibrary(u, id) ?? id)))] : null;
    if (q.decks && !decks!.length) return reply.code(404).send({error: 'Deck not found'});
    const r = studyQueue(db, u, decks, q.extra === '1', q.cards ? q.cards.split(',') : undefined);
    const ru = inRussian(req);
    reply.send({...r, folder: folder && folders.details(folder, folders.member(folder, u) ? null : u, ru).name, name: decks?.length === 1 ? deckName(deckRow(decks[0])!, ru) : undefined, decks, groups: r.groups.map((g) => {
      const d = deckRow(g.deckId)!;
      // A saved deck is changed too: that makes a personal copy of it, and the author's stays as it is.
      const copies = d.owner_id !== u.id && !groups.places('deck', d, u.id).length && has(u, d.id);
      return {...g, edit: (d.owner_id === u.id && !d.group_id) || groups.canEdit(d.group_id, u.id) || copies, ...(copies && {copies}), name: deckName(d, ru), icon: d.icon, cards: g.cards.map((c) => localCard(c, ru))};
    })});
  });
  app.post('/api/study/more', {schema: {body: {type: 'object', required: ['count'], properties: {count: {type: 'integer', minimum: 1, maximum: 999}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    addNew(db, u, (req.body as {count: number}).count);
    reply.send({ok: true});
  });
  app.post('/api/study/answers', {schema: {body: {type: 'object', required: ['answers'], properties: {now: {type: 'integer', minimum: 0}, answers: {type: 'array', maxItems: 1000, items: {type: 'object', required: ['id', 'cardId', 'rating', 'at'],
    properties: {id: {type: 'string', maxLength: 60}, cardId: str, rating: {type: 'integer', minimum: 1, maximum: 4}, at: {type: 'integer', minimum: 0}, showMs: {type: 'integer', minimum: 0}, extra: {type: 'boolean'}}}}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const {answers, now} = req.body as {answers: Answer[]; now?: number}, off = now ? Date.now() - now : 0;
    // A clock that is wrong by a day would bring the cards back at once or hide them.
    saveAnswers(db, u, Math.abs(off) > 60_000 ? answers.map((a) => ({...a, at: Math.max(0, a.at + off)})) : answers);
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
  app.post('/api/live', {schema: {body: {type: 'object', anyOf: [{required: ['decks']}, {required: ['test']}], properties: {decks: {...ids(200), minItems: 1}, only: {...ids(10000), minItems: 1}, test: str}}}}, (req, reply) => {
    const u = user(req);
    const b = req.body as {decks?: string[]; only?: string[]; test?: string; mode?: string; count?: number; seconds?: number; mixed?: boolean};
    // A game has either one quiz or decks, never both.
    if (b.test !== undefined) {
      const t = tests.visible(b.test, u, inRussian(req));
      if (!t) return reply.code(404).send({error: 'Quiz not found'});
      if (!tests.playable(t)) return reply.code(400).send({error: 'Add a quiz name and finish at least one question'});
      const questions = chosenOnly(finished(tests.questions(t)), b.only);
      if (!questions.length) return reply.code(400).send({error: 'Choose at least one question'});
      const r = rooms.create(u?.id ?? null, [], b, {test: {name: t.name, questions, mixed: b.mixed === true}, from: `quiz:${t.id}`});
      return reply.code(201).send({pin: r.pin, key: r.key});
    }
    // Freeze the host's question language for the entire room, including reconnects.
    const ru = inRussian(req);
    const list: Source[] = [];
    for (const id of new Set(b.decks!)) {
      const d = visible(id, u);
      // A guest hosts only with decks from Explore.
      if (d && (d.public || (u && (d.owner_id === u.id || has(u, id) || groups.places('deck', d, u.id).length)) || folders.inPublic(id))) list.push({id, name: deckName(d, ru), icon: d.icon, cards: cardsOf(id, ru)});
    }
    if (!list.some((d) => d.cards.length)) return reply.code(400).send({error: 'Choose a deck'});
    if (!Rooms.canPlay(list, b.mode, b.only)) return reply.code(400).send({error: 'No cards to play'});
    const r = rooms.create(u?.id ?? null, list, b, {only: b.only, from: `decks:${list.map((d) => d.id).join(',')}`});
    reply.code(201).send({pin: r.pin, key: r.key});
  });
  app.get('/api/live/:pin', (req, reply) => {
    const r = rooms.get((req.params as {pin: string}).pin);
    if (!r) return reply.code(404).send({error: 'Game not found'});
    // A player who lost the page comes back with the token kept in the browser.
    const {token, key} = req.query as {token?: string; key?: string};
    const known = r.players.has(String(token)) || (!!key && key === r.key);
    if (!r.open && !known) {
      const u = user(req);
      if (!u || ![...r.players.values()].some((p) => p.userId === u.id)) return reply.code(409).send({error: r.phase === 'final' ? 'Game is over' : 'Game has started'});
    }
    reply.send({...r.info, ...(r.phase === 'final' && {over: true})});
  });
  app.get('/ws', {websocket: true}, (ws, req) => { const u = user(req); rooms.connect(ws, u && {id: u.id, avatar: u.avatar}); });

  // ---- files and pages
  await app.register(fstatic, {root: uploads, prefix: '/uploads/', maxAge: '365d', immutable: true});
  await app.register(fstatic, {root: resolve(root, 'data/img'), prefix: '/img/', decorateReply: false, maxAge: '30d'});
  const dist = resolve(root, 'dist');
  if (existsSync(join(dist, 'index.html'))) {
    // The names of files in assets change with their content, so a browser asks for each of them once.
    await app.register(fstatic, {root: dist, prefix: '/', decorateReply: false, wildcard: false, preCompressed: true,
      setHeaders: (res, path) => {
        // Those of Help have the same names in every version.
        if (/[\\/]help[\\/]|llms\.txt/.test(path)) void res.header('cache-control', 'public, max-age=300');
        else if (path.includes('/assets/')) void res.header('cache-control', 'public, max-age=31536000, immutable');
        if (/\.md(\.br|\.gz)?$/.test(path)) void res.header('content-type', 'text/markdown; charset=utf-8');
      }});
    // Help is made of plain pages outside the app: client/help.
    app.get('/help', (_req, reply) => reply.redirect('/help/'));
    const page = readFileSync(join(dist, 'index.html'), 'utf8');
    /** Only what a guest with the link would see. */
    const shown = (url: string, accepted?: string): Shown | null => {
      const [, kind, id] = /^\/(d|q|f|join)\/([\w-]{1,60})(?=[/?#]|$)/.exec(url) ?? [], ru = (name: string) => wantsRussian(accepted, name);
      if (kind === 'd') { const d = visible(id, null); if (!d) return null; const r = ru(deckName(d, true)), {name, total} = brief(d, r); return {title: name, text: r ? `Колода, карточек: ${total}` : `Deck, cards: ${total}`}; }
      if (kind === 'q') { const t = tests.visible(id, null, true); if (!t) return null; const r = ru(t.name), x = tests.visible(id, null, r) ?? t; return {title: x.name, text: r ? `Квиз, вопросов: ${x.good}` : `Quiz, questions: ${x.good}`}; }
      if (kind === 'f') { const f = folders.visible(id, null); if (!f) return null;
        const r = ru(f.name), quizzes = folders.quizzes(f, null).length > 0, decks = !quizzes || folders.current(f.id, null).length > 0;
        return {title: f.name, text: !quizzes ? (r ? 'Папка с колодами' : 'Folder of decks') : decks ? (r ? 'Папка с колодами и квизами' : 'Folder of decks and quizzes') : r ? 'Папка с квизами' : 'Folder of quizzes'}; }
      if (kind === 'join') { const r = rooms.get(id); return r ? {title: r.info.title, text: ru(r.info.title) ? `Войти в игру, код ${id}` : `Join the game, PIN ${id}`} : null; }
      return null;
    };
    app.setNotFoundHandler((req, reply) => {
      // An address of Help that is gone: its contents.
      if (req.method === 'GET' && /^\/help\b/.test(req.url) && !/\.(?!html)\w+$/.test(req.url.split('?')[0])) return reply.code(404).type('text/html; charset=utf-8').sendFile('help/index.html', dist, {maxAge: 0, immutable: false});
      if (req.method !== 'GET' || /^\/(api|auth|img|uploads|assets|ws|help)\b/.test(req.url)) return reply.code(404).send({error: 'Not found'});
      const x = shown(req.url, req.headers['accept-language']);
      return x ? reply.header('cache-control', 'no-cache').header('vary', 'accept-language').type('text/html; charset=utf-8').send(withPreview(page, x, env.PUBLIC_URL)) : reply.sendFile('index.html', dist, {maxAge: 0, immutable: false});
    });
  }
  app.setErrorHandler((e: {statusCode?: number; message: string}, req, reply) => {
    const code = e.statusCode ?? 500;
    if (code >= 500) req.log.error(e);
    reply.code(code).send({error: code >= 500 ? 'Something went wrong' : e.message});
  });
  return Object.assign(app, {rooms});
}
