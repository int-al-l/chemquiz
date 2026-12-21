import type {WagerClue} from './wagerBoard.ts';
import type {Card, Question} from './quiz.ts';

export const OPENING_SCORE = 1000;
export const PICKS = 6;
export const STEP = 100;
export const wagerLimit = (price: number, score: number) => Math.max(price, score);

interface Seat {id: number; name: string; avatar: number; avatarNumber?: number}
interface Standing extends Seat {score: number; right: number; gained: number; place: number}
interface Player extends Standing {bet: number | null; choice: number | null}
type Phase = 'board' | 'bet' | 'question' | 'result' | 'final';
type Viewer = 'host' | number;
export interface Action {t: string; i?: unknown; cell?: unknown; amount?: unknown; choice?: unknown}
export interface WagerView {
  phase: Phase;
  i: number;
  board: {topic: string; price: number; used: boolean}[];
  clue?: {topic: string; price: number};
  picker: number;
  ready: number;
  total: number;
  standings: Standing[];
  me?: Player;
  q?: Pick<Question, 'kind' | 'prompt'> & {options: {text?: string}[]};
  correct?: number;
  review?: Pick<Card, 'name' | 'description' | 'lesson'>;
}

// The same rules run locally in practice and on the server for a room.
// Only snapshot() crosses the wire. Committed stakes stay private until scoring.
export class WagerGame {
  private readonly clues: WagerClue[];
  private readonly players: Player[];
  private readonly used = new Set<number>();
  private connected: Set<number>;
  private picker: number;
  private readonly rightOrder: number[] = [];
  private cell = -1;
  private i = 0;
  private stage: Phase = 'board';
  get phase() { return this.stage; }

  constructor(clues: WagerClue[], seats: Seat[]) {
    this.clues = clues;
    this.players = seats.map(({id, name, avatar, avatarNumber}) => ({
      id, name, avatar, avatarNumber, score: OPENING_SCORE, right: 0, gained: 0, place: 1, bet: null, choice: null,
    }));
    this.connected = new Set(seats.map(s => s.id));
    this.picker = seats[0].id;
  }

  // An explicit exit forfeits the seat. A dropped connection keeps it,
  // including any wager already made, but does not hold up the room.
  leave(id: number) {
    const index = this.players.findIndex(x => x.id === id);
    if (index < 0 || this.stage === 'final') return;
    this.players.splice(index, 1);
    this.connected.delete(id);
    const right = this.rightOrder.indexOf(id);
    if (right >= 0) this.rightOrder.splice(right, 1);
    if (this.picker === id && this.players.length) this.picker = this.players[0].id;
    this.rank();
  }

  sync(connected: number[], paused = false) {
    this.connected = new Set(connected);
    if (this.stage === 'board' && !this.connected.has(this.picker)) {
      this.picker = this.players.find(x => this.connected.has(x.id))?.id ?? this.picker;
    }
    if (!paused) this.check();
  }

  act(actor: Viewer, m: Action, connected: number[]) {
    const host = actor === 'host';
    const p = this.players.find(x => x.id === actor);
    if (!host && (!p || !connected.includes(p.id))) return;
    if (m.i !== this.i) return; // A late tap or retry from another round.
    this.connected = new Set(connected);

    if (this.stage === 'board' && m.t === 'pick' && (host || actor === this.picker)) {
      const cell = m.cell;
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < 0 || cell >= this.clues.length - 1 || this.used.has(cell)) return;
      this.cell = cell;
      this.stage = 'bet';
    } else if (this.stage === 'bet') {
      if (host && m.t === 'open' && this.players.some(x => this.connected.has(x.id) && x.bet !== null)) this.stage = 'question';
      else if (p && m.t === 'bet' && p.bet === null) {
        const price = this.clues[this.cell].price, amount = m.amount;
        if (typeof amount !== 'number' || !Number.isInteger(amount) || amount % STEP || amount < price || amount > wagerLimit(price, p.score)) return;
        p.bet = amount;
        this.check();
      }
    } else if (this.stage === 'question') {
      if (host && m.t === 'reveal') this.score();
      else if (p && m.t === 'answer' && p.bet !== null && p.choice === null) {
        const q = this.clues[this.cell].question, choice = m.choice;
        if (typeof choice !== 'number' || !Number.isInteger(choice) || choice < 0 || choice >= q.options.length) return;
        p.choice = choice;
        if (choice === q.correct) this.rightOrder.push(p.id);
        this.check();
      }
    } else if (this.stage === 'result' && host && m.t === 'next') {
      if (this.i === PICKS) { this.stage = 'final'; return; }
      this.i++;
      this.picker = this.rightOrder.find(id => this.connected.has(id)) ?? this.picker;
      this.rightOrder.length = 0;
      for (const x of this.players) { x.choice = null; x.bet = null; x.gained = 0; }
      this.cell = this.i === PICKS ? this.clues.length - 1 : -1;
      this.stage = this.i === PICKS ? 'bet' : 'board';
      this.sync(connected);
    }
  }

  // Only for local practice. A live room cannot change a question under a pending bet.
  cancelPick() {
    if (this.stage === 'bet' && this.i < PICKS && this.players.every(x => x.bet === null)) {
      this.cell = -1;
      this.stage = 'board';
    }
  }

  private eligible() {
    return this.players.filter(x => this.connected.has(x.id) && (this.stage === 'bet' || x.bet !== null));
  }

  private check() {
    // Spectators who skipped the wager cannot answer. If the last active
    // bidder loses their connection, keep the question open for a reconnect.
    const present = this.eligible();
    if (!present.length) return;
    if (this.stage === 'bet' && present.every(x => x.bet !== null)) this.stage = 'question';
    else if (this.stage === 'question' && present.every(x => x.choice !== null)) this.score();
  }

  private score() {
    this.used.add(this.cell);
    this.stage = 'result';
    for (const x of this.players) {
      if (x.bet === null) continue;
      const right = x.choice === this.clues[this.cell].question.correct;
      if (right) x.right++;
      x.gained = right ? x.bet : -x.bet;
      x.score += x.gained;
    }
    this.rank();
  }

  private rank() {
    this.players.sort((a, b) => b.score - a.score || a.id - b.id);
    this.players.forEach((x, i, all) => { x.place = i && x.score === all[i - 1].score ? all[i - 1].place : i + 1; });
  }

  snapshot(viewer: Viewer): WagerView {
    const {stage: phase, i, picker} = this;
    const me = this.players.find(x => x.id === viewer);
    const betting = phase === 'bet';
    const eligible = this.eligible();
    const view: WagerView = {
      phase, i, picker,
      board: this.clues.slice(0, -1).map(({topic, price}, index) => ({topic, price, used: this.used.has(index)})),
      ready: eligible.filter(x => (betting ? x.bet : x.choice) !== null).length,
      total: eligible.length,
      standings: this.players.map(({id, name, avatar, avatarNumber, score, right, gained, place}) =>
        ({id, name, avatar, avatarNumber, score, right, gained, place})),
      ...(me && {me: {...me}}),
    };
    if (phase === 'board' || phase === 'final') return view;
    const {topic, price, question, card} = this.clues[this.cell];
    view.clue = {topic, price};
    if (phase === 'bet') return view;
    view.q = {kind: question.kind, prompt: question.prompt, options: question.options.map(({text}) => ({text}))};
    if (phase === 'result') {
      view.correct = question.correct;
      const {name, description, lesson} = card;
      view.review = {name, description, lesson: lesson && {note: lesson.note, ref: lesson.ref, url: lesson.url}};
    }
    return view;
  }
}
