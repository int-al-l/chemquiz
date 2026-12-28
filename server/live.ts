// Multiplayer. The server owns the clock, the order of questions and the points.
import {randomBytes, randomInt} from 'node:crypto';
import type {WebSocket} from 'ws';
import {FREE_AVATARS, starterAvatar} from '../shared/level.ts';
import avatars from '../shared/avatars.json' with {type: 'json'};
import {MAX_STREAK, points} from '../shared/points.ts';
import {clampInt, makeQuiz, playable} from '../shared/quiz.ts';
import type {Card, Mode, Question} from '../shared/quiz.ts';
import {RESULT_SECONDS} from '../shared/proposals.ts';
import {finalTimes} from '../shared/final.ts';
import type {SavedQuestion} from '../shared/history.ts';
import {TEST_ICON, asked, choiceOf, deal, dealInOrder, sampleQuestions, includes, isRight} from '../shared/test.ts';
import type {Choice, TestDealt, TestQuestion} from '../shared/test.ts';
import {makeWagerBoard} from '../shared/wagerBoard.ts';
import {PICKS, WagerGame, type Action} from '../shared/wagerGame.ts';
import {badName, cleanName} from './names.ts';
import type {Finished} from './achievements.ts';

const COUNTDOWN_MS = 3_000;   // 3, 2, 1 before every question
const BOARD_LOST_MS = 120_000;
const FINISHED_MS = 15 * 60_000;
const LOBBY_MS = 6 * 3_600_000;

interface Player {
  token: string; id: number; name: string; avatar: number; avatarNumber?: number; userId: number | null; ws: WebSocket | null;
  score: number; streak: number; right: number; gained: number; choice: Choice | null; place: number; wrong: string[]; choices: (Choice | null)[]; /** Points for every question. */ gains: number[]; /** The first question of a person who came late. */ from: number; /** Has pressed Leave during the game. */ left?: boolean;
}
const playerInfo = ({id, name, avatar, avatarNumber, score}: Player) => ({id, name, avatar, avatarNumber, score});
const rankingRow = (p: Player) => ({...playerInfo(p), place: p.place});
type Phase = 'lobby' | 'countdown' | 'question' | 'result' | 'final';

export interface Settings {only?: string[]; mode: Mode; count: number; seconds: number; wager?: {ru: boolean}; /** A quiz instead of decks, as it was when the game was created. */ test?: {name: string; questions: TestQuestion[]; /** Questions and answers in any order. */ mixed?: boolean}; /** Where the questions are from, to host the same game again: quiz:ID or decks:ID,ID. */ from?: string}
export interface Source {id: string; name: string; icon: number | string; cards: Card[]}
/** Two people called Olya in one class: the second is offered “Olya 2”. */
const numbered = (name: string, n: number) => `${name.slice(0, 14 - String(n).length).trim()} ${n}`;

export class Room {
  players = new Map<string, Player>();
  phase: Phase = 'lobby';
  questions: (Question | TestDealt)[] = [];
  i = 0;
  host: WebSocket | null = null;
  readonly key = randomBytes(18).toString('base64url');
  private refused = new Set<string>();
  private readonly cards: Map<string, Card>;
  private nextId = 1;
  private timer: NodeJS.Timeout | null = null;
  private endsAt = 0;
  private left = 0;
  private paused = false;
  private revealed = false;
  private lost: NodeJS.Timeout | null = null;
  private dirty: NodeJS.Timeout | null = null;
  /** Players whose own state has changed since the last message; null: something has changed for everybody. */
  private touched: Set<Player> | null = new Set();
  private wager: WagerGame | null = null;

  readonly pin: string;
  readonly hostUser: number | null;
  readonly decks: Source[];
  readonly settings: Settings;
  private readonly close: () => void;
  private readonly report: (g: Finished) => void;

  constructor(pin: string, hostUser: number | null, decks: Source[], settings: Settings, close: () => void, report: (g: Finished) => void = () => {}) {
    this.pin = pin; this.hostUser = hostUser; this.decks = decks; this.settings = settings; this.close = close; this.report = report;
    this.cards = new Map(decks.flatMap(d => d.cards).map(c => [c.id, c]));
    this.run(LOBBY_MS, () => this.end());
  }

  get title() { return this.settings.test?.name ?? this.decks.map((d) => d.name).join(', '); }
  get info() {
    if (this.settings.wager) return {title: this.settings.wager.ru ? 'Ва-банк' : 'All in', icon: 7};
    return {title: this.title, icon: this.settings.test ? TEST_ICON : this.decks[0].icon};
  }

  private get running() { return this.phase === 'countdown' || this.phase === 'question' || this.phase === 'result'; }

  private run(ms: number, then: () => void) {
    if (this.timer) clearTimeout(this.timer);
    this.then = then; this.left = ms; this.endsAt = Date.now() + ms;
    this.timer = setTimeout(then, ms);
  }
  private then: () => void = () => {};
  private get remaining() { return this.paused ? this.left : Math.max(0, this.endsAt - Date.now()); }

  // ---- the board
  attachHost(ws: WebSocket) {
    const old = this.host;
    this.host = ws;
    if (old && old !== ws) { send(old, {t: 'moved'}); old.close(); }
    if (this.lost) clearTimeout(this.lost);
    this.lost = null;
    if (this.paused) { this.paused = false; this.run(this.left, this.then); }
    this.wager?.sync(this.active.map(p => p.id));
    this.push();
  }
  hostGone(ws: WebSocket) {
    if (this.host !== ws) return;
    this.host = null;
    if (!this.wager && (this.phase === 'countdown' || this.phase === 'question')) {
      this.left = this.remaining; this.paused = true;
      if (this.timer) clearTimeout(this.timer);
    }
    this.lost = setTimeout(() => this.settings.wager ? this.end() : this.finish(true), BOARD_LOST_MS);
    this.push();
  }
  hostSays(m: Action) {
    if (m.t === 'start' && this.phase === 'lobby' && this.active.length) this.start();
    else if (m.t === 'next' && this.phase === 'result' && m.i === this.i) this.next();
    else if (m.t === 'skip' && this.phase === 'question' && !this.wager && !this.paused && m.i === this.i) this.result();
    else if (m.t === 'again' && this.phase === 'final') this.lobby();
    else if (m.t === 'kick' && (this.phase === 'lobby' || (this.phase === 'result' && !this.wager))) this.kick(Number((m as {id?: unknown}).id));
    else if (m.t === 'shown' && this.phase === 'final' && !this.wager) this.reveal();
    else if (m.t === 'finish' && !this.wager && this.running && this.asked) { this.cut(); this.finish(false); }
    else if (m.t === 'leave') {
      if (this.running && !this.wager) { this.cut(); this.finish(true); } else this.end();
    } else if (this.wager) this.wagerAction('host', m);
  }
  private lobby() {
    this.phase = 'lobby';
    this.wager = null;
    for (const [k, p] of this.players) {
      if (!p.ws) this.players.delete(k);
      else Object.assign(p, {score: 0, streak: 0, right: 0, gained: 0, choice: null, place: 0, wrong: [], choices: [], gains: [], from: 0});
    }
    this.run(LOBBY_MS, () => this.end());
    this.push();
  }

  // ---- players
  /** New people may come until the final. A round of wagers has a fixed set of players. */
  get open() { return this.phase === 'lobby' || (this.running && !this.settings.wager); }
  get active() { return [...this.players.values()].filter((p) => p.ws); }

  private gameAvatar(preferred: number) {
    // Keep disconnected players' numbers reserved until they leave the room.
    const taken = new Map(avatars.map(({id}) => [id, new Set<number>()]));
    for (const p of this.players.values()) taken.get(p.avatar)!.add(p.avatarNumber ?? 1);
    if (taken.get(preferred)?.size === 0) return {avatar: preferred};

    const fewest = Math.min(...Array.from(taken.values(), (numbers) => numbers.size));
    const choices = [...taken].filter(([, numbers]) => numbers.size === fewest);
    // Use starter avatars first. Larger groups borrow other artwork for this room only.
    const starters = choices.filter(([id]) => FREE_AVATARS.includes(id));
    const pool = starters.length ? starters : choices;
    const [avatar, numbers] = choices.find(([id]) => id === preferred) ?? pool[randomInt(pool.length)];
    let avatarNumber = 1;
    while (numbers.has(avatarNumber)) avatarNumber++;
    return avatarNumber === 1 ? {avatar} : {avatar, avatarNumber};
  }

  join(ws: WebSocket, m: {token?: string; name?: string; avatar?: unknown}, user: {id: number; avatar: number} | null): {token: string} | {error: string; /** A name nobody has. */ free?: string} {
    let p = m.token ? this.players.get(m.token) : undefined;
    if (!p && user) {
      const mine = [...this.players.values()].find((x) => x.userId === user.id);
      if (mine?.ws) return {error: 'Already playing on another device'};
      p = mine;
    }
    const name = cleanName(m.name, 15), same = (x: Player) => x.name.toLowerCase() === name.toLowerCase();
    // Who has left by mistake comes back under the same name, with the same points.
    if (!p && this.open) p = [...this.players.values()].find((x) => x.left && !x.ws && !x.userId && !user && same(x));
    const fresh = !p;
    if (!p) {
      if (!this.open) return {error: this.phase === 'final' ? 'Game is over' : 'Game has started'};
      if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name) || badName(name) || this.refused.has(name.toLowerCase())) return {error: 'Choose another name'};
      if ([...this.players.values()].some(same)) {
        const names = new Set([...this.players.values()].map((x) => x.name.toLowerCase()));
        let n = 2; while (names.has(numbered(name, n).toLowerCase())) n++;
        return {error: 'Name is taken', free: numbered(name, n)};
      }
      p = {token: randomBytes(18).toString('base64url'), id: this.nextId++, name, ...this.gameAvatar(user?.avatar ?? starterAvatar(m.avatar)), userId: user?.id ?? null,
        ws: null, score: 0, streak: 0, right: 0, gained: 0, choice: null, place: 0, wrong: [], choices: [], gains: [], from: 0};
      this.players.set(p.token, p);
      if (this.phase !== 'lobby') {
        // Who comes late starts with 0 points and has no answers to the questions before.
        p.from = this.phase === 'result' ? this.i + 1 : this.i;
        p.choices = Array(p.from).fill(null); p.gains = Array(p.from).fill(0);
        this.rank();
      }
    }
    // Without a word the other tab would connect again and close this one, and so on.
    if (p.ws && p.ws !== ws) { send(p.ws, {t: 'moved'}); p.ws.close(); }
    p.ws = ws; p.left = false;
    if (fresh && this.host && !this.settings.wager) send(this.host, {t: 'player-joined'});
    this.wager?.sync(this.active.map(x => x.id), !this.host);
    // A phone that has only lost the line for a moment changes nothing for the others.
    this.push(this.phase === 'question' && !fresh ? p : undefined);
    return {token: p.token};
  }
  playerGone(token: string, ws: WebSocket) {
    const p = this.players.get(token);
    if (!p || p.ws !== ws) return;
    p.ws = null;
    // Nobody waits for a player who has lost the connection.
    this.checkAll();
    this.push(this.phase === 'question' ? p : undefined);
  }
  leave(token: string) {
    const p = this.players.get(token);
    if (!p) return;
    p.ws = null; p.left = true;
    if (this.phase === 'lobby' || this.wager) this.players.delete(token);
    if (this.wager && this.running) {
      if (!this.players.size) return this.lobby();
      this.wager.leave(p.id);
    }
    this.checkAll();
    this.push();
  }
  /** The host takes a player out of the lobby, or between questions if the person came late, for example because of the name. The person may come back with another one. */
  private kick(id: number) {
    const p = [...this.players.values()].find((x) => x.id === id);
    if (!p) return;
    this.refused.add(p.name.toLowerCase());
    this.players.delete(p.token);
    if (p.ws) { send(p.ws, {t: 'kicked'}); p.ws.close(); }
    if (this.phase === 'result') this.rank();
    this.push();
  }
  playerSays(token: string, ws: WebSocket, m: Action) {
    const p = this.players.get(token);
    if (!p || p.ws !== ws) return;
    if (m.t === 'leave') { this.leave(token); ws.close(); return; }
    if (this.wager) return this.wagerAction(p.id, m);
    if (m.t !== 'answer') return;
    const {i, choice} = m;
    const q = this.questions[this.i];
    if (this.phase !== 'question' || this.paused || i !== this.i || p.choice !== null) return;
    const picked = q.kind === 'test' ? choiceOf(choice, q.options.length) : choiceOf([choice], q.options.length)?.[0];
    if (picked === undefined || picked === null || (Array.isArray(picked) && !picked.length)) return;
    p.choice = picked;
    if (isRight(q.correct, p.choice)) p.gained = points(this.remaining, this.seconds * 1000, p.streak + 1);
    this.checkAll();
    this.push(p);
  }

  // ---- the game
  private wagerAction(actor: number | 'host', m: Action) {
    if (!this.host || !this.wager || this.phase !== 'question') return;
    this.wager.act(actor, m, this.active.map(p => p.id));
    if (this.wager.phase === 'final') {
      // Experimental games do not count towards achievements or profile history.
      this.phase = 'final';
      this.run(FINISHED_MS, () => this.end());
    }
    this.push();
  }
  private start() {
    if (this.settings.wager) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      for (const [k, p] of this.players) if (!p.ws) this.players.delete(k);
      this.wager = new WagerGame(makeWagerBoard(this.decks, this.settings.wager.ru), this.active.map(playerInfo));
      this.phase = 'question';
      this.push();
      return;
    }
    this.questions = this.settings.test ? sampleQuestions(this.settings.test.questions, this.settings.count, this.settings.test.mixed).map(this.settings.test.mixed ? deal : dealInOrder) : makeQuiz(this.decks.map((d) => d.cards), this.settings.mode, this.settings.count, this.settings.only);
    this.i = -1; this.revealed = false;
    this.next();
  }
  private next() {
    if (this.i + 1 >= this.questions.length) return this.finish(false);
    this.i++;
    this.phase = 'countdown';
    for (const p of this.players.values()) { p.choice = null; p.gained = 0; }
    this.run(COUNTDOWN_MS, () => this.ask());
    this.push();
  }
  /** For the question on the screen: its own time or that of the game. */
  private get seconds() { const q = this.questions[this.i]; return (q?.kind === 'test' && q.time) || this.settings.seconds; }
  private ask() {
    this.phase = 'question';
    this.run(this.seconds * 1000, () => this.result());
    this.push();
  }
  private checkAll() {
    if (this.wager) return this.wager.sync(this.active.map(p => p.id), !this.host);
    const a = this.active;
    if (this.phase === 'question' && !this.paused && a.length && a.every((p) => p.choice !== null)) this.result();
  }
  private result() {
    const q = this.questions[this.i];
    this.phase = 'result';
    for (const p of this.players.values()) {
      p.choices[this.i] = p.choice;
      p.gains[this.i] = p.gained;
      p.score += p.gained;
      p.streak = isRight(q.correct, p.choice) ? Math.min(MAX_STREAK, p.streak + 1) : 0;
      if (isRight(q.correct, p.choice)) p.right++; else if (q.kind !== 'test') p.wrong.push(q.cardId);
    }
    this.rank();
    // All players may have answered early. Leave no clock running during discussion.
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.endsAt = 0;
    if (RESULT_SECONDS) this.run(RESULT_SECONDS * 1000, () => this.next());
    this.push();
  }
  private rank() {
    const s = this.sorted();
    // Equal points share a place.
    s.forEach((p, i) => { p.place = i && s[i - 1].score === p.score ? s[i - 1].place : i + 1; });
  }
  private sorted() { return [...this.players.values()].sort((a, b) => b.score - a.score || a.id - b.id); }

  /** Questions with a result. */
  private get asked() { return this.phase === 'result' ? this.i + 1 : this.i; }
  /** The lesson is over before the questions are: the game becomes as long as what has been played. */
  private cut() { if (this.asked > 0) { this.questions = this.questions.slice(0, this.asked); this.i = this.asked - 1; } }
  private finish(early: boolean) {
    if (this.phase === 'lobby') return this.end();
    this.phase = 'final'; this.paused = false;
    if (this.lost) clearTimeout(this.lost);
    this.rank();
    // A game stopped halfway is not a finished one; those who left do not count as finished.
    if (!early) {
      const players = this.active.map(({userId, place, score, choices}) => ({userId, place, score, choices}));
      this.report({
        title: this.title.slice(0, 200), hostUser: this.hostUser, total: this.players.size, players, from: this.settings.from,
        // Include guests and disconnected players, just like the final standings.
        roster: this.hostUser ? this.sorted().map(({name, avatar, avatarNumber, choices}) =>
          ({name, avatar, avatarNumber, choices})) : undefined,
        questions: this.hostUser || players.some(p => p.userId) ? this.questions.map(q => this.snapshot(q)) : undefined,
      });
    }
    // The phones wait for the big screen. It says when the leaderboard is there; the timer is for a screen that stays silent.
    if (early || !this.host) return this.reveal();
    this.run((finalTimes(this.questions.length, this.players.size).shown + 2) * 1000, () => this.reveal());
    this.push();
  }
  private reveal() {
    if (this.revealed) return;
    this.revealed = true;
    this.run(FINISHED_MS, () => this.end());
    this.push();
  }
  end() {
    for (const t of [this.timer, this.lost, this.dirty]) if (t) clearTimeout(t);
    for (const ws of [this.host, ...this.active.map((p) => p.ws)]) if (ws) { send(ws, {t: 'ended'}); ws.close(); }
    this.host = null;
    this.close();
  }

  // ---- what each screen sees. Several changes within 60 ms go out as one message.
  /** `only`: nothing but the answer of this player has changed. The others get two numbers then: with a hundred phones the whole state is megabytes for every question. */
  push(only?: Player) {
    if (only) this.touched?.add(only); else this.touched = null;
    this.dirty ??= setTimeout(() => {
      this.dirty = null;
      const touched = this.touched;
      this.touched = new Set();
      const game = this.wager;
      if (game) {
        const active = this.active;
        const state = {t: 'state', phase: this.phase, ...this.info, count: active.length, paused: !this.host && this.phase !== 'final',
          leftMs: 0, totalMs: 0, seconds: 0, n: PICKS + 1, q: null, revealed: this.phase === 'final'};
        const view = (viewer: number | 'host') => {
          const wager = game.snapshot(viewer);
          return {...state, wager, i: wager.i, answered: wager.phase === 'bet' ? 0 : wager.ready};
        };
        if (this.host) send(this.host, {...view('host'), pin: this.pin});
        for (const p of active) send(p.ws!, view(p.id));
        return;
      }
      const common = this.common();
      if (this.host) send(this.host, this.forHost(common));
      const review = this.phase === 'result'
        ? {...common, ...this.alternatives(this.questions[this.i])}
        : common;
      const ranked = this.phase === 'result' || ((this.phase === 'countdown' || this.phase === 'question') && this.i > 0) ||
        (this.phase === 'final' && this.revealed);
      const playerState = {...review, table: ranked ? this.sorted().map(rankingRow) : []};
      const few = {t: 'count', i: this.i, answered: common.answered, count: common.count};
      for (const p of this.active) send(p.ws!, !touched || touched.has(p) || this.phase !== 'question' ? this.forPlayer(p, playerState) : few);
    }, 60);
  }
  private snapshot(q: Question | TestDealt): SavedQuestion {
    const {prompt, kind, correct} = q;
    if (q.kind === 'test') return {prompt, kind, correct, explanation: q.explanation,
      options: q.options.map(({text, image}, i) => ({text, image, ...(q.descriptions[i] && {card: text === undefined
        ? {name: q.descriptions[i], description: '', images: [image!]} : {name: text, description: q.descriptions[i], images: []}})}))};
    const scenario = this.cards.get(q.cardId)?.lesson?.wrong;
    const options = q.options.map(({cardId, text, image}, i) => {
      if (scenario && i !== correct) return {text};
      const photo = image ?? (i === correct ? prompt.image : undefined) ?? this.cards.get(cardId)?.images[0];
      return {text, image, card: {...this.review(cardId), images: photo ? [photo] : []}};
    });
    return {prompt, kind, correct, options};
  }
  private alternatives(q: Question | TestDealt) {
    // Scenario distractors are plain strings without cards of their own.
    if (q.kind === 'test' || this.cards.get(q.cardId)?.lesson?.wrong) return;
    return {alternatives: q.options.flatMap(({cardId, image}, index) => {
      const card = this.cards.get(cardId);
      if (index === q.correct || !card || (!card.description && !card.lesson?.note)) return [];
      return [{index, image: image ?? card.images[0], ...this.review(cardId)}];
    })};
  }
  /** For the board: what opens below when an option is pressed. null: the option has nothing to add. */
  private about(q: Question | TestDealt) {
    if (q.kind === 'test') return q.options.map(({text}, i) => (q.descriptions[i] ? {name: text ?? '', description: q.descriptions[i]} : null));
    const scenario = this.cards.get(q.cardId)?.lesson?.wrong;
    return q.options.map(({cardId, text, image}, i) => {
      if (scenario) return i === q.correct ? {name: text!, description: '', lesson: this.review(cardId).lesson} : null;
      const {name, description, lesson} = this.review(cardId);
      // The text of the option is already on the screen.
      const more = {name, description: description === text ? '' : description, lesson};
      return image || more.description || lesson?.note || name !== text ? more : null;
    });
  }
  private review(cardId: string) {
    const {name, description, lesson} = this.cards.get(cardId)!;
    return {name, description, lesson: lesson && {note: lesson.note, ref: lesson.ref, url: lesson.url}};
  }
  private common() {
    const q = this.questions[this.i];
    // During review count the same players as the standings, even if a phone reconnects.
    const participants = this.phase === 'result' ? [...this.players.values()].filter((p) => p.from <= this.i) : this.active;
    return {
      t: 'state', phase: this.phase, ...this.info, count: participants.length, paused: this.paused, leftMs: this.remaining,
      ...(this.settings.wager && {wager: null}),
      totalMs: this.phase === 'question' ? this.seconds * 1000 : this.phase === 'countdown' ? COUNTDOWN_MS : 0,
      i: this.i, n: this.questions.length, answered: participants.filter((p) => p.choice !== null).length,
      // Before the start 0 means that questions have times of their own.
      seconds: this.phase === 'lobby' && this.settings.test?.questions.some((q) => q.time) ? 0 : this.seconds,
      // Neither the answer nor the explanation leaves the server before the result.
      ...(this.phase === 'result' ? {correct: q.correct, ...(q.kind === 'test' ? {explanation: q.explanation} : {review: this.review(q.cardId)})} : {}),
      // While the numbers are counted down the phones fetch the photos, so on a slow network the time does not start before them. Neither the text nor the right one is sent.
      ...(this.phase === 'countdown' && q && {early: [...new Set([q.prompt.image, ...q.options.map((o) => o.image)])].filter((x): x is string => !!x).sort()}),
      q: q && (this.phase === 'question' || this.phase === 'result') ? q.kind === 'test' ? asked(q) : {kind: q.kind, prompt: q.prompt, options: q.options.map(({text, image}) => ({text, image}))} : null,
    };
  }
  private forHost(common: object) {
    const s = this.phase === 'lobby' ? this.active : this.sorted();
    const q = this.questions[this.i];
    return {
      ...common, pin: this.pin, revealed: this.revealed,
      players: this.phase === 'lobby' || this.phase === 'result' || this.phase === 'final' ? s.map((p) => ({...rankingRow(p), ...(this.phase === 'final' && {gains: p.gains})})) : [],
      ...(this.phase === 'result' && {
        standings: s.slice(0, 5).map((p) => ({...rankingRow(p), gained: p.gained})),
        right: s.filter((p) => isRight(q.correct, p.choice)).length,
        counts: q.options.map((_, i) => s.filter((p) => includes(p.choice, i)).length), about: this.about(q),
      }),
    };
  }
  private forPlayer(p: Player, common: {table: ReturnType<typeof rankingRow>[]}) {
    const over = this.phase === 'final' && this.revealed;
    return {
      ...common, me: {...playerInfo(p), choice: p.choice, gained: p.gained, right: p.right,
        ok: this.phase === 'result' ? isRight(this.questions[this.i].correct, p.choice) : null, place: common.table.length ? p.place : 0, ...(this.i < p.from && {waits: true})},
      others: this.phase === 'lobby' ? this.active.filter((x) => x !== p).slice(-60).map((x) => x.name) : [],
      revealed: this.revealed,
      wrong: over ? this.mistakes(p) : [],
      // After a quiz there are no cards to study: the questions themselves come with their answers.
      ...(over && this.settings.test && {missed: this.questions.flatMap((q, i) => (i < p.from || isRight(q.correct, p.choices[i]) ? [] : [{i, q: this.snapshot(q), choice: p.choices[i] ?? null}]))}),
    };
  }
  private mistakes(p: Player): Card[] {
    const ids = new Set(p.wrong);
    return [...this.cards.values()].filter((c) => ids.has(c.id));
  }
}

const send = (ws: WebSocket, m: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };

const modeOf = (v: unknown): Mode => (['mix', 'name', 'find'] as const).find((m) => m === v) ?? 'mix';

export class Rooms {
  private map = new Map<string, Room>();
  private readonly report: (g: Finished) => void;
  constructor(report: (g: Finished) => void = () => {}) { this.report = report; }
  create(hostUser: number | null, decks: Source[], s: {mode?: unknown; count?: unknown; seconds?: unknown}, kind: Pick<Settings, 'wager' | 'test' | 'only' | 'from'> = {}) {
    let pin: string;
    do pin = String(randomInt(100_000, 1_000_000)); while (this.map.has(pin));
    const mode = modeOf(s.mode);
    const only = kind.only && new Set(kind.only);
    const cards = kind.test?.questions.length ?? decks.reduce((n, d) => n + (only ? playable(d.cards, only)[mode] : d.cards.length), 0);
    const room = new Room(pin, hostUser, decks, {mode, count: clampInt(s.count, 1, cards, kind.test ? cards : Math.min(10, cards)), seconds: clampInt(s.seconds, 5, 120, 20), ...kind}, () => this.map.delete(pin), this.report);
    this.map.set(pin, room);
    return room;
  }
  get(pin: string) { return this.map.get(pin); }
  get size() { return this.map.size; }
  /** Whether decks can give at least one question in this mode. */
  static canPlay(decks: Source[], mode: unknown, ids?: string[]) { const m = modeOf(mode), only = ids && new Set(ids); return decks.some((d) => playable(d.cards, only)[m] > 0); }

  connect(ws: WebSocket, user: {id: number; avatar: number} | null) {
    let room: Room | undefined;
    let role: 'host' | 'player' | null = null;
    let token = '';
    let alive = true;
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 10_000);
    ws.on('pong', () => { alive = true; });
    ws.on('close', () => {
      clearInterval(beat);
      if (role === 'host') room?.hostGone(ws);
      if (role === 'player') room?.playerGone(token, ws);
    });
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw) => {
      let m: Record<string, unknown> & Action;
      try { m = JSON.parse(String(raw)); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (m.t === 'ping') return send(ws, {t: 'pong'}); // the page has come back from the background and asks whether the line is alive
      if (!role) {
        room = this.get(String(m.pin));
        if (!room) return send(ws, {t: 'error', error: 'Game not found'});
        // The same account may bring the board to another screen: the new one takes over.
        if (m.t === 'host' && (m.key === room.key || (user && user.id === room.hostUser))) { role = 'host'; room.attachHost(ws); }
        else if (m.t === 'join') {
          const r = room.join(ws, {token: m.token as string, name: m.name as string, avatar: m.avatar}, user);
          if ('error' in r) return send(ws, {t: 'error', ...r});
          role = 'player'; token = r.token; send(ws, {t: 'joined', token});
        } else send(ws, {t: 'error', error: 'Game not found'});
      } else if (role === 'host') {
        if (room!.host === ws) room!.hostSays(m);
      } else room!.playerSays(token, ws, m);
    });
  }
}
