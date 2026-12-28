// A quiz made from cards. It is a new quiz of its own: later changes of the decks do not reach it.
import {hideName, nameWords, sameWord, tells} from './hideName.ts';
import {TEXT} from './proposals.ts';
import {norm, quizName, shuffle} from './quiz.ts';
import type {Card} from './quiz.ts';
import {MAX_TEST_QUESTIONS, testAnswer, testQuestion} from './test.ts';
import type {TestAnswer, TestQuestion} from './test.ts';

/** What the question shows and what stands in the answers: photo → names, description → names, name → descriptions, name → photos. */
export type AskWith = 'photo' | 'description' | 'about' | 'name';
export const FORMS: AskWith[] = ['photo', 'description', 'about', 'name'];
export interface Words {what: string; find: (name: string) => string}
/** A wrong answer in its place: a card, or words of the author. */
export type Wrong = {card: string} | {own: string};
export interface Drafted {card: Card; deck: Card[]; /** null: a scenario with answers of its own. */ form: AskWith | null; question: TestQuestion; wrong: Wrong[]; /** Which answer of the question stands in which place of `wrong`; -1 is the right one. */ places: number[]}
export interface Plan {
  forms: AskWith[]; /** Answers in a question. */ size: number; /** Wrong answers are like the right one, or any. */ near: boolean; words: Words;
  /** Chosen cards; without it all of them. */ only?: ReadonlySet<string>; /** Questions taken out: the others keep their form and answers. */ dropped?: ReadonlySet<string>;
  /** Wrong answers changed by hand: the card and the place. */ swaps?: Record<string, Record<number, Wrong>>;
  most?: number; /** The same seed gives the same quiz. */ seed?: number;
}

/** Chance that repeats itself: a quiz on the screen must not change with every tap. */
function chance(...from: (string | number)[]) {
  let h = 2166136261;
  for (const c of from.join('\n')) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
const nameOf = (c: Card) => quizName(c).trim();

/** A description as an answer: its first part, first sentence or first words. */
export function brief(description: string) {
  const first = description.trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' '), dot = (s: string) => s.replace(/(?<!\.)\.$/, '');
  if (dot(first).length <= TEXT.answer) return dot(first);
  const sentence = dot(first.split(/(?<=[.!?])\s+(?=[\p{Lu}\p{N}«"_])/u)[0]);
  if (sentence.length <= TEXT.answer) return sentence;
  const cut = sentence.slice(0, TEXT.answer - 1), at = cut.lastIndexOf(' ');
  return `${(at > TEXT.answer / 2 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, '')}…`;
}
/** What stands after the answer in a card made from a quiz: the explanation. */
const rest = (description: string) => { const more = description.trim().split(/\n\s*\n/).slice(1).join('\n\n').trim(); return more.length > TEXT.explanation ? `${more.slice(0, TEXT.explanation - 1)}…` : more; };

/** The description of a card without its name. */
const without = new WeakMap<Card[], {names: string[]; texts: Map<Card, string>}>();
function hidden(c: Card, deck: Card[]) {
  let d = without.get(deck); if (!d) without.set(deck, d = {names: deck.map(nameOf), texts: new Map()});
  let text = d.texts.get(c);
  if (text === undefined) { const own = nameOf(c); d.texts.set(c, text = hideName(c.description.trim(), own, d.names.filter((n) => n !== own))); }
  return text;
}
/** A card as an answer to a question of this form. */
export function face(c: Card, deck: Card[], form: AskWith): TestAnswer {
  // Behind a photo stands the name of the card: the board shows it after the question.
  return form === 'name' ? testAnswer({image: c.images[0], description: nameOf(c).slice(0, TEXT.description)}) : testAnswer({text: form === 'about' ? brief(hidden(c, deck)) : nameOf(c)});
}
/** Whether the card has what the question and its right answer need. */
const has = (c: Card, form: AskWith) => !!nameOf(c) && (form === 'photo' || form === 'name' ? !!c.images[0] : !!c.description.trim() && norm(c.description) !== norm(nameOf(c)));
/** Whether another card can be a wrong answer. */
function rival(c: Card, x: Card, form: AskWith) {
  if (x === c || !nameOf(x) || norm(nameOf(x)) === norm(nameOf(c))) return false;
  if (form === 'name') return !!x.images[0] && x.images[0] !== c.images[0];
  if (form === 'photo') return !x.images.includes(c.images[0]);
  // Two cards with one description would both be right.
  return form === 'about' ? !!x.description.trim() && norm(x.description) !== norm(c.description) : !x.description.trim() || norm(x.description) !== norm(c.description);
}
export const canAsk = (c: Card, deck: Card[], form: AskWith) => !!c.lesson?.wrong || (has(c, form) && deck.some((x) => rival(c, x, form)));

/** How alike two cards are: by the words of their names first, then of their descriptions. */
const words = new WeakMap<Card, {name: string[]; about: Set<string>}>();
const wordsOf = (c: Card) => { let w = words.get(c); if (!w) words.set(c, w = {name: [...new Set(nameWords(nameOf(c)))], about: new Set((c.description.toLowerCase().match(/\p{L}{5,}/gu) ?? []).map((x) => x.slice(0, 5)))}); return w; };
function likeness(a: Card, b: Card) {
  const x = wordsOf(a), y = wordsOf(b);
  const names = x.name.filter((w) => y.name.some((z) => sameWord(w, z))).length / Math.max(1, x.name.length, y.name.length);
  let both = 0; for (const w of x.about) if (y.about.has(w)) both++;
  return 3 * names + both / Math.max(1, x.about.size + y.about.size - both) + (a.topic && a.topic === b.topic ? .3 : 0);
}
/** The other cards of the deck in the order in which they are taken for wrong answers. */
export function rivals(c: Card, deck: Card[], form: AskWith, near: boolean, seed = 0) {
  const rnd = chance(seed, c.id, form), list = shuffle(deck.filter((x) => rival(c, x, form)), rnd);
  // A little chance stays, so that in a deck of twins the same three are not always taken.
  return near ? list.map((x) => ({x, by: likeness(c, x) + rnd() * .1})).sort((a, b) => b.by - a.by).map(({x}) => x) : list;
}

function draftOne(card: Card, deck: Card[], form: AskWith, plan: Plan, seed: number): Drafted | null {
  const q = {id: card.id, explanation: ''};
  if (card.lesson?.wrong) {
    const list = shuffle([testAnswer({text: card.description, ok: true}), ...card.lesson.wrong.map((text) => testAnswer({text}))], chance(seed, card.id));
    return {card, deck, form: null, wrong: [], places: list.map(() => -1), question: testQuestion({...q, text: card.name, image: card.images[0] ?? '', explanation: card.lesson.note ?? '', answers: list})};
  }
  const right = {...face(card, deck, form), ok: true}, key = (a: TestAnswer) => (form === 'name' ? a.image : norm(a.text)), seen = new Set([key(right)]), names = new Set([norm(nameOf(card))]);
  const text = form === 'photo' ? plan.words.what : form === 'description' ? hidden(card, deck) : form === 'about' ? nameOf(card) : plan.words.find(nameOf(card));
  if ((form === 'description' && !tells(text)) || (form === 'about' && !tells(right.text))) return null;
  const wrong: Wrong[] = [], swaps = plan.swaps?.[card.id] ?? {}, byId = (id: string) => deck.find((x) => x.id === id);
  // What was put by hand is not taken once more.
  for (const s of Object.values(swaps)) { const x = 'card' in s && byId(s.card); if (x) { seen.add(key(face(x, deck, form))); names.add(norm(nameOf(x))); } else if ('own' in s) seen.add(norm(s.own)); }
  for (const c of rivals(card, deck, form, plan.near, seed)) {
    if (wrong.length + 1 >= plan.size) break;
    const a = face(c, deck, form), k = key(a), n = norm(nameOf(c));
    if (!k || seen.has(k) || names.has(n) || (form === 'about' && !tells(a.text))) continue;
    seen.add(k); names.add(n); wrong.push({card: c.id});
  }
  for (const [at, s] of Object.entries(swaps)) if (+at < plan.size - 1) wrong[Math.min(+at, wrong.length)] = s;
  if (!wrong.length) return null;
  const answers = [right, ...wrong.map((w) => ('own' in w ? testAnswer({text: w.own}) : face(byId(w.card)!, deck, form)))];
  const order = shuffle(answers.map((_, i) => i), chance(seed, card.id, 'order'));
  return {card, deck, form, wrong, places: order.map((i) => i - 1), question: testQuestion({...q, photos: form === 'name', text, image: form === 'photo' ? card.images[0] : '', explanation: form === 'about' ? rest(card.description) : '', answers: order.map((i) => answers[i])})};
}

/** One question for every chosen card that fits, in the order of the decks. Several forms take turns. Wrong answers come from the same deck. */
export function draftQuiz(decks: Card[][], plan: Plan): Drafted[] {
  const seed = plan.seed ?? Math.floor(Math.random() * 1e9), most = Math.min(plan.most ?? MAX_TEST_QUESTIONS, MAX_TEST_QUESTIONS);
  let list = decks.flatMap((deck) => deck.filter((c) => !plan.only || plan.only.has(c.id)).map((c) => ({c, deck, forms: plan.forms.filter((f) => canAsk(c, deck, f))}))).filter((x) => x.forms.length);
  // More than a quiz can take: some of them, chosen by chance and still in order.
  if (list.length > most) { const on = new Set(shuffle(list.map((_, i) => i), chance(seed, 'some')).slice(0, most)); list = list.filter((_, i) => on.has(i)); }
  return list.flatMap(({c, deck, forms}, i) => {
    if (plan.dropped?.has(c.id)) return [];
    // The turn of the form goes on where the card does not fit it.
    const at = plan.forms.indexOf(plan.forms[i % plan.forms.length]), turn = [...plan.forms.slice(at), ...plan.forms.slice(0, at)].filter((f) => forms.includes(f));
    for (const f of turn) { const q = draftOne(c, deck, f, plan, seed); if (q) return [q]; }
    return [];
  });
}
/** The questions of a draft, ready for a quiz. */
export const questionsOf = (list: Drafted[], newId: () => string) => list.map((d) => ({...d.question, id: newId()}));
/** One form, four answers, any cards of the deck. */
export const fromDecks = (decks: Card[][], by: AskWith, words: Words, newId: () => string) => questionsOf(draftQuiz(decks, {forms: [by], size: 4, near: false, words}), newId);
