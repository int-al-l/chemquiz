import type {Card, Playable} from '../../shared/quiz.ts';
import type {TestQuestion} from '../../shared/test.ts';
import type {Tag} from '../../shared/tags.ts';
import type {Kind as GroupKind, Place, Role} from '../../server/access.ts';
export type {GroupKind, Place, Role};
import {FREE_AVATARS, starterAvatar} from '../../shared/level.ts';
import {isPale} from './pale.ts';
import {retyped} from '../../shared/search.ts';
export {matches, meant} from '../../shared/search.ts';

export interface Me {studyGuideDone: boolean; importGuideDone: boolean; id: number; name: string; email: string; avatar: number; sound: boolean; avatarAnimations: boolean; xp: number}
export interface DeckBrief {verifiedAuthor?: string; id: string; name: string; otherName?: string; icon: number | string; total: number; /** How many cards can be asked, by mode. */ play: Playable}
/** pace: the deck's own number of new cards per day; ruled: a folder's number counts instead. */
export interface Stats {total: number; learned: number; learning: number; due: number; pace: number; ruled: boolean}
export interface Pace {n: number; folder: {id: string; name: string; n: number} | null; /** New cards a day from all decks. */ perDay: number}
/** sum: what the decks of the folder bring by themselves. */
export interface FolderPace {n: number; sum: number; perDay: number}
/** movable: own or saved on its own, so it can be put into own folders. */
export type MyDeck = DeckBrief & Stats & {own: boolean; /** Saved from somebody and changed or kept as an own copy. */ copy: boolean; movable: boolean; /** The name of the group it is in. */ group?: string; tags: Tag[]; /** Opened or changed last. */ at: number};
export interface FolderBrief {icon: number | string; id: string; name: string; otherName?: string; author: string; own: boolean; group?: string; update: boolean; decks: string[]; /** Those that this person can open. */ quizzes: string[]; tags: Tag[]; /** Made. */ at?: number}
/** saves: 0 is not shown. ours: made by the OdanQuiz team. shownAt: the first showing in Explore. saved: the person has it. tags: subjects. */
export interface Marks {saves: number; ours: boolean; shownAt: number; saved: boolean; tags: Tag[]}
export type ExploreDeck = DeckBrief & Marks & {author: string};
export type ExploreFolder = FolderBrief & Marks;
/** Decks to choose from. */
export interface DeckChoice {mine: MyDeck[]; explore: DeckBrief[]; folders: FolderBrief[]; exploreFolders: FolderBrief[]; perDay: number}
export interface AllDecks extends DeckChoice {explore: ExploreDeck[]; exploreFolders: ExploreFolder[]}
export interface FolderFull {icon: number | string; id: string; name: string; author: string; own: boolean; group: Place | null; saved: boolean; saves: number; ours: boolean; public: boolean; tags: Tag[]; /** closed: others do not see it here yet. */ quizzes: (TestBrief & {closed: boolean})[]; decks: (DeckBrief & {stats: Stats | null})[]; changes: {added: DeckBrief[]; removed: string[]; decks: string[]} | null; pace: FolderPace | null; sample: Card | null}
/** groups: those in which this person sees it. owned: it belongs to a group and not to a person. v: the version of a card, only for editors of a group. */
interface InGroups {edit: boolean; groups: Place[]; owned: boolean; at: number; editedBy?: {name: string; you: boolean}}
export interface DeckFull extends DeckBrief, InGroups {author: string; own: boolean; saved: boolean; saves: number; ours: boolean; /** For a saved copy: the deck it was made from, while that one can be saved. */ source: string | null; libraryId: string | null; inFolder: boolean; folder: {id: string; own: boolean; group: boolean} | null; public: boolean; tags: Tag[]; cards: (Card & {v?: number; /** For somebody who studies the deck; a card without it is new. */ stage?: 'done' | 'work' | 'hard'})[]; stats: Stats | null; pace: Pace | null}
/** Where a card stands today; the order is that of the buttons Again, Hard, Good, Easy. */
export const KINDS = ['forgot', 'learn', 'review', 'new'] as const;
export type Kind = (typeof KINDS)[number];
export interface StudyCard extends Card {intervals: number[]; kind: Kind; deck?: string; deckId?: string; edit?: boolean; copies?: boolean}
export interface StudyGroup {deckId: string; /** The person may change its cards. */ edit?: boolean; /** The first change makes a personal copy. */ copies?: boolean; name: string; icon: number | string; cards: StudyCard[]}
export interface Study {folder?: string; /** The deck, when only one is chosen: it may have no cards for today. */ name?: string; decks?: string[] | null; groups: StudyGroup[]; /** New cards not started yet in the chosen decks. */ fresh: number; /** Cards left for today in all decks. */ left: number; hasDecks: boolean; inStudy: boolean; next: {inDays: number; cards: number} | null}
export type {Card};
/** A quiz with the author's own questions. own: false in Explore and in saved copies. */
export interface TestBrief {/** The best result of this person. */ best?: {right: number; total: number}; folder?: string; folderId?: string; /** Only for the person's own ones. */ tags?: Tag[]; at?: number; available?: number; id: string; name: string; total: number; author: string; own: boolean; ready: boolean; group?: string; /** For a saved copy: the quiz it was made from. */ source?: string}
export type ExploreTest = Omit<TestBrief, 'tags'> & Marks;
/** A ready folder of quizzes, saved as a whole. */
export interface QuizFolder extends Marks {id: string; name: string; author: string; quizzes: string[]}
export interface AllTests {mine: TestBrief[]; groups: TestBrief[]; explore: ExploreTest[]; folders: QuizFolder[]}
/** Others get questions without answers. saved: the id of the person's copy. */
export type TestFull = Omit<TestBrief, 'source' | 'tags'> & InGroups & {public: boolean; /** Only for those who can show it in Explore. */ tags: Tag[]; /** The author has let in those who have the link. */ linked: boolean; saved: string | null; /** Saved with a ready folder. */ inFolder: boolean; saves: number; ours: boolean; source: string | null; questions: (Pick<TestQuestion, 'id' | 'text' | 'image'> & Partial<TestQuestion>)[]};

// ---- groups and classes
export interface GroupBrief {id: string; name: string; kind: GroupKind; role: Role; people: number}
export interface Person {id: number; name: string; avatar: number; role: Role; you: boolean}
/** by: the author of something that is only shown to the group. */
export interface GroupFull extends GroupBrief {invite?: string; joinRole?: 'editor' | 'member'; folders: {id: string; name: string; icon: number | string; decks: string[]}[];
  decks: (DeckBrief & {by?: string; /** For a teacher: how many students have begun it. */ students?: number; /** Cards this person has learned. */ known: number; /** Begun, not learned yet. */ working: number})[]; quizzes: {id: string; name: string; total: number; ready: boolean; by?: string; /** For a teacher: how many students have played it. */ students?: number; /** The best result of a student. */ best?: {right: number; total: number}}[]; members: Person[]}
export interface Invite {id: string; name: string; kind: GroupKind; owner: string; people: number; joined: boolean}
export interface Progress {cards: number; quizzes: number; students: {id: number; name: string; avatar: number; learned: number; /** Begun, not learned yet. */ working: number; /** Quizzes played at least once. */ passed: number; last: number | null}[]}
export interface StudentProgress {id: number; name: string; decks: {id: string; name: string; icon: number | string; total: number; learned: number; working: number}[]; quizzes: {id: string; name: string; best: {right: number; total: number; /** Played to the end. */ tries: number} | null}[]}

/** No connection, or the site is being restarted: the page tries again by itself. */
export const isDown = (e?: ApiError | null) => e?.status === 0 || e?.status === 503;
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

/** A network may vanish without a word, and the browser would wait for minutes. What is safe to ask for twice is given up sooner. */
const GIVE_UP_MS = 12_000, GIVE_UP_LATER_MS = 30_000, BYTES_PER_MS = 5;
export async function api<T>(path: string, method = 'GET', body?: unknown, options?: {signal?: AbortSignal; timeout?: number; expectedUser?: number}): Promise<T> {
  let r: Response;
  const raw = body instanceof Blob, text = body === undefined || raw ? undefined : JSON.stringify(body);
  const twice = method === 'GET' || method === 'PUT' || /^\/api\/study\/answers$|\/sync$/.test(path), size = raw ? (body as Blob).size : text?.length ?? 0;
  const stop = new AbortController(), cancel = () => stop.abort();
  const late = setTimeout(cancel, options?.timeout ?? (twice ? GIVE_UP_MS : GIVE_UP_LATER_MS) + size / BYTES_PER_MS);
  if (options?.signal?.aborted) cancel();
  else options?.signal?.addEventListener('abort', cancel);
  try {
    r = await fetch(path, {method, signal: stop.signal, headers: {
      ...(options?.expectedUser !== undefined && {'x-expected-user': String(options.expectedUser)}),
      'x-v': '2', 'x-lang': document.documentElement.lang, 'x-tz': Intl.DateTimeFormat().resolvedOptions().timeZone, ...(body === undefined ? {} : {'content-type': raw ? (body as Blob).type : 'application/json'})},
      body: raw ? (body as Blob) : text});
  } catch { throw new ApiError(0, 'No connection'); } finally { clearTimeout(late); options?.signal?.removeEventListener('abort', cancel); }
  const data = await r.json().catch(() => ({})), user = r.headers.get('x-user');
  if (user !== null) dispatchEvent(new CustomEvent('user', {detail: Number(user)}));
  // An answer without `x-user` is not from the site: a server in front of it says that the site is busy or restarting, whatever its number is.
  if (!r.ok && r.status !== 413 && (user === null || r.status > 501)) throw new ApiError(503, 'The site is not available right now');
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Something went wrong');
  return data as T;
}

// Storage can be switched off in the browser: the site still works, it only forgets.
export const store = {
  get<T>(key: string, or: T): T { try { const v = localStorage.getItem(key); return v === null ? or : JSON.parse(v) as T; } catch { return or; } },
  set(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* full or blocked */ } },
  del(key: string) { try { localStorage.removeItem(key); } catch { /* blocked */ } },
  keys(start: string): string[] { try { return Object.keys(localStorage).filter((k) => k.startsWith(start)); } catch { return []; } },
};

const guestAvatarKey = 'guest-avatar';

/** Leaving for the page with the sign-in: what is not saved stays in the tab, so the browser does not ask. */
export const away = {on: false};
export function loginUrl(lang: string, to: string) {
  const query = new URLSearchParams({lang, to});
  const saved = store.get<unknown>(guestAvatarKey, null);
  if (typeof saved === 'number' && FREE_AVATARS.includes(saved)) query.set('avatar', String(saved));
  return '/auth/login?' + query;
}

export function saveGuestAvatar(avatar: number) {
  if (FREE_AVATARS.includes(avatar)) store.set(guestAvatarKey, avatar);
}

export function guestAvatar() {
  const saved = store.get<unknown>(guestAvatarKey, null);
  const avatar = starterAvatar(saved);
  if (avatar !== saved) saveGuestAvatar(avatar);
  return avatar;
}

// ---- answers given without a connection wait on the device and go out later
interface Job {id: string; user: number; path: string; body: unknown}
let sending: Promise<void> | null = null;
/** The last answer in Study waits here until the next one, so it can be taken back. After a reload it goes out as any other. */
let held: string | null = null;
export function later(user: number, path: string, body: unknown, hold = false) {
  const id = newId();
  held = hold ? id : null;
  store.set('queue', [...store.get<Job[]>('queue', []), {id, user, path, body}]);
  return flush(user);
}
/** Takes the held answer back. False: it has already gone, for example from another tab. */
export function takeBack() {
  const queue = store.get<Job[]>('queue', []), id = held;
  held = null;
  if (!id || !queue.some((j) => j.id === id)) return false;
  store.set('queue', queue.filter((j) => j.id !== id));
  return true;
}
/** Sends everything, the held answer too. */
export const release = (user: number) => { held = null; return flush(user); };
/** Everybody who asks waits for the same sending, so after it the server knows all answers. */
export const flush = (user: number) => (sending ??= sendAll(user).finally(() => { sending = null; }));
async function sendAll(user: number) {
  for (;;) {
    const job = store.get<Job[]>('queue', []).find((j) => j.user === user && j.id !== held);
    if (!job) break;
    // With the time of this device: when its clock is wrong, the server moves the times of the answers.
    try { await api(job.path, 'POST', {...job.body as object, now: Date.now()}); }
    catch (e) { const s = (e as ApiError).status; if (s === 0 || s === 401 || s === 429 || s >= 500) break; /* any other: the site will never take it */ }
    store.set('queue', store.get<Job[]>('queue', []).filter((j) => j.id !== job.id));
  }
}
/** toSpliced is not in the browsers of older phones. */
export const spliced = <T>(list: T[], at: number, drop: number, ...add: T[]) => [...list.slice(0, at), ...add, ...list.slice(at + drop)];
export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** A code of Latin letters typed on a Russian keyboard. On a phone people press the letters that look the same, on a computer the same keys. */
export const latin = (code: string, touch = matchMedia('(pointer: coarse)').matches) => [...code].map((c) => {
  const i = 'авекмнорстху'.indexOf(c.toLowerCase());
  return touch ? (i < 0 ? c : 'abekmhopctxy'[i]) : /[а-яё]/i.test(c) ? retyped(c) : c;
}).join('');

let coming: HTMLImageElement[] = [];
/** Photos of the next question: they are ready when it opens. */
export function fetchPhotos(list: (string | undefined)[]) {
  const fresh = [...new Set(list)].filter((x): x is string => !!x);
  if (fresh.join() !== coming.map((x) => x.dataset.of).join()) coming = fresh.map((src) => { const i = new Image(); i.dataset.of = src; i.src = src; return i; });
}
const SVG = 'image/svg+xml';
/** A drawing of lines often has no width and height, and then a canvas shows nothing. It is made as large as a photo. */
async function sized(file: Blob) {
  const doc = new DOMParser().parseFromString(await file.text(), SVG), svg = doc.documentElement;
  const px = (side: string) => { const v = svg.getAttribute(side) ?? ''; return parseFloat(v) * ({mm: 96 / 25.4, cm: 96 / 2.54, in: 96, pt: 4 / 3, pc: 16}[v.replace(/[^a-z]/g, '')] ?? 1); };
  const box = svg.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number) ?? [0, 0, px('width'), px('height')];
  if (!(box[2] > 0 && box[3] > 0)) return file;
  if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', box.join(' '));
  const k = 1200 / Math.max(box[2], box[3]);
  svg.setAttribute('width', String(Math.round(box[2] * k))); svg.setAttribute('height', String(Math.round(box[3] * k)));
  return new Blob([new XMLSerializer().serializeToString(doc)], {type: SVG});
}
/** A photo turned the right way up. iOS 15 and an old Android do not know this option, and an SVG opens only as a page opens it. */
export async function openPhoto(file: Blob): Promise<{img: ImageBitmap | HTMLImageElement; width: number; height: number; close: () => void}> {
  try {
    const img = await createImageBitmap(file, {imageOrientation: 'from-image'});
    return {img, width: img.width, height: img.height, close: () => img.close()};
  } catch { /* the other way */ }
  const url = URL.createObjectURL(file.type === SVG ? await sized(file) : file), img = new Image();
  const close = () => URL.revokeObjectURL(url);
  img.src = url;
  try { await img.decode(); } catch { close(); throw new Error('This photo cannot be opened'); }
  return {img, width: img.naturalWidth, height: img.naturalHeight, close};
}
/** What to do with a file that the browser does not show as a photo; nothing is known about a damaged one. */
const whyClosed = ({name, type}: File) => (/\.(heic|heif)$/i.test(name) || /hei[cf]/i.test(type) ? 'This browser cannot open HEIC photos. Save the photo as JPG'
  : /\.(tiff?|psd|dng|cr[23]|nef|arw|raw|ai|eps|emf|wmf)$/i.test(name) ? 'This format cannot be opened here. Save the photo as JPG or PNG' : type && !type.startsWith('image/') ? 'This is not a photo. JPG, PNG, WebP and GIF will do' : null);
/** Photos are made smaller before sending: phones take pictures of 5–10 MB. */
export async function uploadPhoto(file: File, cover = false, small?: () => void, closeup = false): Promise<string> {
  const {img, width, height, close} = await openPhoto(file).catch((e: Error) => { throw new Error(whyClosed(file) ?? e.message); });
  if (!width || !height) { close(); throw new Error('This photo cannot be opened'); }
  if (width < 200 && height < 200) small?.();
  // A light drawing keeps its empty background: on white it would disappear.
  const drawing = !cover && !/jpe?g$/i.test(file.type) && isPale(img, width, height);
  const side = Math.min(width, height);
  const w = cover ? side : width, h = cover ? side : height;
  const k = Math.min(1, (cover ? 384 : 1200) / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d')!;
  if (!drawing) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, (width - w) / 2, (height - h) / 2, w, h, 0, 0, c.width, c.height);
  close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, drawing ? 'image/png' : 'image/jpeg', 0.86));
  if (!blob) throw new Error('This photo cannot be opened');
  return (await api<{image: string}>(`/api/uploads${closeup ? '?zoom=1' : ''}`, 'POST', blob)).image;
}

let ctx: AudioContext | null = null;
/** Unlock Web Audio during a user gesture, before the first game sound. */
export function prepareSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { /* audio is optional */ }
}

export function playPlayerJoin(volume = 0.35) {
  if (ctx?.state !== 'running' || volume <= 0) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(420, now);
  osc.frequency.exponentialRampToValueAtTime(680, now + 0.085);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(Math.min(volume, 1), now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.15);
}

/** Short sounds made in the browser, no files needed. */
export function beep(kind: 'ok' | 'no' | 'end' | 'tick', on: boolean) {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    // Never queue a countdown sound that would play after the clock has moved on.
    if (kind === 'tick' && ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const notes = {ok: [660, 880], no: [220, 180], end: [523, 659, 784], tick: [880]}[kind];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator(), g = ctx!.createGain();
      o.frequency.value = f; o.type = kind === 'no' ? 'triangle' : 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.1); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.1 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.1 + 0.18);
      o.connect(g).connect(ctx!.destination); o.start(t + i * 0.1); o.stop(t + i * 0.1 + 0.2);
    });
  } catch { /* no sound device */ }
}
