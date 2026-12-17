// Questions for Play (in the browser) and for Multiplayer (on the server).
export interface Card {
  id: string; name: string; description: string; images: string[]; topic?: string;
  lesson?: {note: string; ref?: string; url?: string; wrong?: string[]; hazard?: string};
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
const quizName = (card: Card) => card.lesson?.hazard ?? card.name;
const norm = (s: string) => s.trim().toLowerCase();
const one = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function makeQuestion(card: Card, deck: Card[], mode: Mode): Question {
  // A scenario has its own alternatives. Never reverse it or borrow advice from another question.
  if (card.lesson?.wrong) {
    const right = {cardId: card.id, text: card.description};
    const options = shuffle([right, ...card.lesson.wrong.map((text, i) => ({cardId: card.id + ':' + i, text}))]);
    return {cardId: card.id, kind: 'find', prompt: {text: card.name}, options, correct: options.indexOf(right)};
  }
  const kind = mode === 'mix' ? one(['name', 'find'] as const) : mode;
  const pic = card.images.length > 0;
  // Wrong options come from the same deck and look like the right one: pictures with pictures, words with words.
  const used = new Set([norm(quizName(card))]);
  const answers = new Set([norm(card.description)]);
  const wrong: Card[] = [];
  for (const c of shuffle(deck)) {
    if (wrong.length === 3) break;
    if (c.id === card.id || used.has(norm(quizName(c)))) continue;
    if (kind === 'find' && c.images.length > 0 !== pic) continue;
    if (!pic && c.description && answers.has(norm(c.description))) continue;
    used.add(norm(quizName(c))); answers.add(norm(c.description)); wrong.push(c);
  }
  const list = shuffle([card, ...wrong]);
  return {
    cardId: card.id, kind, correct: list.indexOf(card),
    prompt: kind === 'find' ? {text: quizName(card)} : pic ? {image: one(card.images)} : {text: card.description},
    options: list.map((c) => ({cardId: c.id, ...(kind === 'name' ? {text: quizName(c)} : pic ? {image: one(c.images)} : {text: c.description})})),
  };
}

export function makeQuiz(decks: Card[][], mode: Mode, count: number, only?: string[]): Question[] {
  const all = decks.flatMap((d) => d.map((card) => ({card, d}))).filter((x) => !only || only.includes(x.card.id));
  return shuffle(all).slice(0, count).map(({card, d}) => makeQuestion(card, d, mode));
}
export const clampInt = (v: unknown, min: number, max: number, or: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && String(v).trim() !== '' ? Math.min(max, Math.max(min, n)) : or;
};
