// Questions for Play (in the browser) and for Multiplayer (on the server).
/** Cards in one deck. */
export const MAX_CARDS = 2000;
export interface Card {
  id: string; name: string; description: string; images: string[]; topic?: string;
  lesson?: {note: string; ref?: string; url?: string; wrong?: string[]; hazard?: string; easy?: boolean};
}
export type Mode = 'mix' | 'name' | 'find';
export interface Option {cardId: string; text?: string; image?: string}
export interface Question {
  cardId: string;
  kind: 'name' | 'find';
  /** What is asked: a picture, a description or a name. */
  prompt: {text?: string; image?: string};
  options: Option[];
  correct: number;
}

export function shuffle<T>(list: T[], rnd = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Test the meaning of a pictogram, while keeping its standard name on the study card.
export const quizName = (card: Card) => card.lesson?.hazard ?? card.name;
export const norm = (s: string) => s.trim().toLowerCase();
/** Names stand in the order of the alphabet, Russian too, and "Topic 2" before "Topic 10". SQLite knows only the case of a–z. */
export const byName = (s: string) => norm(s).replaceAll('ё', 'е').replace(/\d+/g, (n) => n.padStart(9, '0'));
const one = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** A close-up is made to tell things apart, so a game shows it rather than the other photos of the card. */
const view = (images: string[]) => { const near = images.filter((x) => /-zoom\.\w+$/.test(x)); return one(near.length ? near : images); };

/** The two texts of a card as they are compared. Kept with the card: in a deck where many cards say the same every card is compared with every other one. */
const texts = new WeakMap<Card, {name: string; about: string; from: Card['description']; as: string}>();
const said = (c: Card) => { const name = quizName(c), old = texts.get(c); if (old && old.as === name && old.from === c.description) return old; const now = {name: norm(name), about: norm(c.description), from: c.description, as: name}; texts.set(c, now); return now; };
/** Whether a card can be a wrong option in a question about another one. `find`: the options are pictures or descriptions. */
const rival = (card: Card, c: Card, kind: 'name' | 'find') => {
  const a = said(card), b = said(c);
  if (c.id === card.id || !b.name || a.name === b.name) return false;
  const pic = card.images.length > 0;
  if (kind === 'find' && c.images.length > 0 !== pic) return false;
  if (pic) return kind === 'name' || c.images.some((x) => !card.images.includes(x));
  return !c.description || a.about !== b.about;
};
/** A question needs at least two different options. */
const canAsk = (card: Card, deck: Card[], kind: 'name' | 'find') => {
  if (card.lesson?.wrong) return true;
  // Usually one of the first cards will do.
  for (let i = 0; i < deck.length && i < 30; i++) if (rival(card, deck[i], kind)) return true;
  if (deck.length <= 30) return false;
  // When none does, the deck repeats the same name, text or photo many times. Cards that differ in the rest are looked for once, and two names among them are enough to know the answer.
  let seen = names.get(deck); if (!seen) names.set(deck, seen = new Map());
  const pic = card.images.length > 0, a = said(card), key = `${kind}\n${!pic ? a.about : kind === 'find' ? card.images.join() : ''}\n${pic}`;
  let found = seen.get(key);
  if (!found) {
    seen.set(key, found = []);
    for (const c of deck) {
      const n = said(c).name; if (!n || found.includes(n)) continue;
      if (kind === 'find' && c.images.length > 0 !== pic) continue;
      if (pic ? kind === 'name' || c.images.some((x) => !card.images.includes(x)) : !c.description || said(c).about !== a.about) { found.push(n); if (found.length === 2) break; }
    }
  }
  return found.some((n) => n !== a.name);
};
const names = new WeakMap<Card[], Map<string, string[]>>();
const kindsOf = (card: Card, deck: Card[], mode: Mode) => (['name', 'find'] as const).filter((k) => (mode === 'mix' || mode === k) && canAsk(card, deck, k));

export interface Playable {/** Cards that can be asked in each mode. */ mix: number; name: number; find: number; noName: number}
export function playable(cards: Card[], only?: ReadonlySet<string>): Playable {
  const named = cards.filter((c) => quizName(c).trim());
  const selected = only ? named.filter(c => only.has(c.id)) : named;
  const n = (mode: Mode) => selected.filter((c) => kindsOf(c, named, mode).length > 0).length;
  return {mix: n('mix'), name: n('name'), find: n('find'), noName: (only ? cards.filter(c => only.has(c.id)).length : cards.length) - selected.length};
}

export function makeQuestion(card: Card, deck: Card[], mode: Mode): Question {
  // A scenario has its own alternatives. Never reverse it or borrow advice from another question.
  if (card.lesson?.wrong) {
    const right = {cardId: card.id, text: card.description};
    const options = shuffle([right, ...card.lesson.wrong.map((text, i) => ({cardId: card.id + ':' + i, text}))]);
    return {cardId: card.id, kind: 'find', prompt: {text: card.name}, options, correct: options.indexOf(right)};
  }
  const kinds = kindsOf(card, deck, mode);
  const kind = kinds.length ? one(kinds) : mode === 'mix' ? one(['name', 'find'] as const) : mode;
  const pic = card.images.length > 0;
  // Wrong options come from the same deck and look like the right one: pictures with pictures, words with words.
  const used = new Set([norm(quizName(card))]);
  const answers = new Set([norm(card.description)]);
  const wrong: Card[] = [];
  const shot = new Map([[card.id, view(card.images)]]), shots = new Set(shot.values());
  for (const c of shuffle(deck)) {
    if (wrong.length === 3) break;
    if (c.id === card.id || used.has(norm(quizName(c)))) continue;
    if (kind === 'find' && c.images.length > 0 !== pic) continue;
    if (!pic && c.description && answers.has(norm(c.description))) continue;
    if (kind === 'find' && pic) {
      // The same picture cannot be two different answers.
      const free = c.images.filter((x) => !shots.has(x));
      if (!free.length) continue;
      shot.set(c.id, view(free)); shots.add(shot.get(c.id)!);
    }
    used.add(norm(quizName(c))); answers.add(norm(c.description)); wrong.push(c);
  }
  const list = shuffle([card, ...wrong]);
  return {
    cardId: card.id, kind, correct: list.indexOf(card),
    prompt: kind === 'find' ? {text: quizName(card)} : pic ? {image: view(card.images)} : {text: card.description},
    options: list.map((c) => ({cardId: c.id, ...(kind === 'name' ? {text: quizName(c)} : pic ? {image: shot.get(c.id)} : {text: c.description})})),
  };
}

export function makeQuiz(decks: Card[][], mode: Mode, count: number, only?: string[]): Question[] {
  // Picture-only flashcards have no text for either side of a quiz question.
  const ids = only && new Set(only);
  const all = decks.map((deck) => deck.filter((card) => quizName(card).trim())).flatMap((d) => d.map((card) => ({card, d}))).filter((x) => (!ids || ids.has(x.card.id)) && kindsOf(x.card, x.d, mode).length > 0);
  const pool = shuffle(all);
  // Alternate only when the whole selection has difficulty labels. A review may have uneven groups.
  if (pool.length && pool.every(({card}) => card.lesson?.easy !== undefined)) {
    const easy = pool.filter(({card}) => card.lesson!.easy);
    const regular = pool.filter(({card}) => !card.lesson!.easy);
    const [first, second] = easy.length >= regular.length ? [easy, regular] : [regular, easy];
    for (let i = 0; i < pool.length; i++) {
      pool[i] = i % 2 === 0 ? first.pop() ?? second.pop()! : second.pop() ?? first.pop()!;
    }
  }
  return pool.slice(0, count).map(({card, d}) => makeQuestion(card, d, mode));
}
export const clampInt = (v: unknown, min: number, max: number, or: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && String(v).trim() !== '' ? Math.min(max, Math.max(min, n)) : or;
};
