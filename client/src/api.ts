import type {Card, Playable} from '../../shared/quiz.ts';
import type {TestQuestion} from '../../shared/test.ts';
import type {Kind as GroupKind, Place, Role} from '../../server/access.ts';
export type {GroupKind, Place, Role};
import {FREE_AVATARS, starterAvatar} from '../../shared/level.ts';

export interface Me {studyGuideDone: boolean; importGuideDone: boolean; id: number; name: string; email: string; avatar: number; sound: boolean; avatarAnimations: boolean; xp: number}
export interface DeckBrief {id: string; name: string; otherName?: string; icon: number | string; total: number; /** How many cards can be asked, by mode. */ play: Playable}
/** pace: the deck's own number of new cards per day; ruled: a folder's number counts instead. */
export interface Stats {total: number; learned: number; learning: number; due: number; pace: number; ruled: boolean}
export interface Pace {n: number; folder: {id: string; name: string; n: number} | null; /** New cards a day from all decks. */ perDay: number}
/** sum: what the decks of the folder bring by themselves. */
export interface FolderPace {n: number; sum: number; perDay: number}
/** movable: own or saved on its own, so it can be put into own folders. */
export type MyDeck = DeckBrief & Stats & {own: boolean; movable: boolean; /** The name of the group it is in. */ group?: string};
export interface FolderBrief {icon: number | string; id: string; name: string; otherName?: string; author: string; own: boolean; group?: string; update: boolean; decks: string[]}
/** saves: 0 is not shown. ours: made by the OdanQuiz team. shownAt: the first showing in Explore. saved: the person has it. */
export interface Marks {saves: number; ours: boolean; shownAt: number; saved: boolean}
export type ExploreDeck = DeckBrief & Marks & {author: string};
export type ExploreFolder = FolderBrief & Marks;
/** Decks to choose from. */
export interface DeckChoice {mine: MyDeck[]; explore: DeckBrief[]; folders: FolderBrief[]; exploreFolders: FolderBrief[]; perDay: number}
export interface AllDecks extends DeckChoice {explore: ExploreDeck[]; exploreFolders: ExploreFolder[]}
export interface FolderFull {icon: number | string; id: string; name: string; author: string; own: boolean; group: Place | null; saved: boolean; saves: number; ours: boolean; public: boolean; decks: (DeckBrief & {stats: Stats | null})[]; changes: {added: DeckBrief[]; removed: string[]; decks: string[]} | null; pace: FolderPace | null; sample: Card | null}
/** groups: those in which this person sees it. owned: it belongs to a group and not to a person. v: the version of a card, only for editors of a group. */
interface InGroups {edit: boolean; groups: Place[]; owned: boolean; at: number; editedBy?: {name: string; you: boolean}}
export interface DeckFull extends DeckBrief, InGroups {author: string; own: boolean; saved: boolean; saves: number; ours: boolean; /** For a saved copy: the deck it was made from, while that one can be saved. */ source: string | null; libraryId: string | null; inFolder: boolean; folder: {id: string; own: boolean; group: boolean} | null; public: boolean; cards: (Card & {v?: number})[]; stats: Stats | null; pace: Pace | null}
/** Where a card stands today; the order is that of the buttons Again, Hard, Good, Easy. */
export const KINDS = ['forgot', 'learn', 'review', 'new'] as const;
export type Kind = (typeof KINDS)[number];
export interface StudyCard extends Card {intervals: number[]; kind: Kind; deck?: string}
export interface StudyGroup {deckId: string; name: string; icon: number | string; cards: StudyCard[]}
export interface Study {folder?: string; decks?: string[] | null; groups: StudyGroup[]; /** New cards not started yet in the chosen decks. */ fresh: number; /** Cards left for today in all decks. */ left: number; hasDecks: boolean; inStudy: boolean; next: {inDays: number; cards: number} | null}
export type {Card};
/** A quiz with the author's own questions. own: false in Explore and in saved copies. */
export interface TestBrief {folder?: string; available?: number; id: string; name: string; total: number; author: string; own: boolean; ready: boolean; group?: string}
export type ExploreTest = TestBrief & Marks;
/** A ready folder of quizzes, saved as a whole. */
export interface QuizFolder extends Marks {id: string; name: string; author: string; quizzes: string[]}
export interface AllTests {mine: TestBrief[]; groups: TestBrief[]; explore: ExploreTest[]; folders: QuizFolder[]}
/** Others get questions without answers. saved: the id of the person's copy. */
export type TestFull = TestBrief & InGroups & {public: boolean; saved: string | null; saves: number; ours: boolean; source: string | null; questions: (Pick<TestQuestion, 'id' | 'text' | 'image'> & Partial<TestQuestion>)[]};

// ---- groups and classes
export interface GroupBrief {id: string; name: string; kind: GroupKind; role: Role; people: number}
export interface Person {id: number; name: string; avatar: number; role: Role; you: boolean}
/** by: the author of something that is only shown to the group. */
export interface GroupFull extends GroupBrief {invite?: string; joinRole?: 'editor' | 'member'; folders: {id: string; name: string; icon: number | string; decks: string[]}[];
  decks: (DeckBrief & {by?: string})[]; quizzes: {id: string; name: string; total: number; ready: boolean; by?: string}[]; members: Person[]}
export interface Invite {id: string; name: string; kind: GroupKind; owner: string; people: number; joined: boolean}
export interface Progress {cards: number; students: {id: number; name: string; avatar: number; learned: number; last: number | null}[]}
export interface StudentProgress {id: number; name: string; decks: {id: string; name: string; icon: number | string; total: number; learned: number}[]; quizzes: {id: string; name: string; best: {right: number; total: number} | null}[]}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response;
  const raw = body instanceof Blob;
  try {
    r = await fetch(path, {method, headers: {'x-lang': document.documentElement.lang, 'x-tz': Intl.DateTimeFormat().resolvedOptions().timeZone, ...(body === undefined ? {} : {'content-type': raw ? (body as Blob).type : 'application/json'})},
      body: body === undefined ? undefined : raw ? (body as Blob) : JSON.stringify(body)});
  } catch { throw new ApiError(0, 'No connection'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error ?? 'Something went wrong');
  return data as T;
}

// Storage can be switched off in the browser: the site still works, it only forgets.
export const store = {
  get<T>(key: string, or: T): T { try { const v = localStorage.getItem(key); return v === null ? or : JSON.parse(v) as T; } catch { return or; } },
  set(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* full or blocked */ } },
  del(key: string) { try { localStorage.removeItem(key); } catch { /* blocked */ } },
};

const guestAvatarKey = 'guest-avatar';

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
export function later(user: number, path: string, body: unknown) {
  store.set('queue', [...store.get<Job[]>('queue', []), {id: crypto.randomUUID?.() ?? String(Math.random()), user, path, body}]);
  return flush(user);
}
/** Everybody who asks waits for the same sending, so after it the server knows all answers. */
export const flush = (user: number) => (sending ??= sendAll(user).finally(() => { sending = null; }));
async function sendAll(user: number) {
  for (;;) {
    const job = store.get<Job[]>('queue', []).find((j) => j.user === user);
    if (!job) break;
    try { await api(job.path, 'POST', job.body); }
    catch (e) { const s = (e as ApiError).status; if (s === 0 || s === 401 || s >= 500) break; }
    store.set('queue', store.get<Job[]>('queue', []).filter((j) => j.id !== job.id));
  }
}
export const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

// Word starts in either language, including Бюхнер/Buchner and Дина — Старка/Дина-Старка.
const searchText = (s: string) => s.toLowerCase().replaceAll('ё', 'е')
  .normalize('NFD').replace(/([a-z])\p{M}+/gu, '$1').normalize('NFC')
  .replace(/[\s«»"()[\]‐‑–—-]+/g, ' ').trim();

export function matches(name: string, q: string, otherName?: string) {
  const v = searchText(q);
  const has = (text: string) => (' ' + searchText(text)).includes(' ' + v);
  return !v || has(name) || (!!otherName && has(otherName));
}

/** Photos are made smaller before sending: phones take pictures of 5–10 MB. */
export async function uploadPhoto(file: File, cover = false): Promise<string> {
  const img = await createImageBitmap(file, {imageOrientation: 'from-image'}).catch(() => {
    throw new Error('This photo cannot be opened');
  });
  const side = Math.min(img.width, img.height);
  const w = cover ? side : img.width, h = cover ? side : img.height;
  const k = Math.min(1, (cover ? 384 : 1200) / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, (img.width - w) / 2, (img.height - h) / 2, w, h, 0, 0, c.width, c.height);
  img.close();
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
  if (!blob) throw new Error('This photo cannot be opened');
  return (await api<{image: string}>('/api/uploads', 'POST', blob)).image;
}

let ctx: AudioContext | null = null;
/** Unlock Web Audio during the host's Start click, before the first timed sound. */
export function prepareSound() {
  try {
    ctx ??= new AudioContext();
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  } catch { /* audio is optional */ }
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
