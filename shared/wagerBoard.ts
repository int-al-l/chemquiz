import {makeQuestion, shuffle} from './quiz.ts';
import type {Card, Question} from './quiz.ts';

export const WAGER_DECKS = ['element-names', 'flasks', 'ghs', 'safety-ru'] as const;
export type WagerSource = {id: string; cards: Card[]};
export interface WagerClue {topic: string; price: number; question: Question; card: Card}

const titles = {
  'element-names': ['Elements', 'Элементы'],
  flasks: ['Glassware', 'Посуда'],
  ghs: ['Hazard signs', 'Знаки опасности'],
  'safety-ru': ['Lab safety', 'Безопасность'],
};

// Only the elements deck has difficulty labels. Use familiar examples from
// the other three decks for the first two cells, regardless of language.
const starters = new Set([
  'lab-round-bottom-flask', 'lab-two-neck-flask', 'lab-three-neck-flask', 'lab-beaker',
  'lab-volumetric-flask', 'lab-reagent-bottle', 'lab-flat-bottom-flask',
  'ghs01', 'ghs02', 'ghs04', 'ghs06',
  'tb-label', 'tb-vent', 'tb-pipette', 'tb-chip', 'tb-solid', 'tb-acid', 'tb-pressure', 'tb-smoke',
]);
const easy = (c: Card) => c.lesson?.easy ?? starters.has(c.id);

/** Four rows in price order, followed by a separate final with its own topic. */
export function makeWagerBoard(decks: WagerSource[], ru: boolean): WagerClue[] {
  const sources = new Map(decks.map(d => [d.id, d.cards]));
  const elements = sources.get('element-names') ?? [];
  const final = shuffle(elements).find(c => !easy(c) && c.topic);
  if (!final?.topic) throw new Error('Missing final question');

  const board = WAGER_DECKS.flatMap(id => {
    const deck = sources.get(id) ?? [];
    const pool = shuffle(deck).filter(c => id !== 'element-names' || c.topic !== final.topic);
    const picks = [...pool.filter(easy).slice(0, 2), ...pool.filter(c => !easy(c)).slice(0, 3)];
    if (picks.length !== 5) throw new Error(`Incomplete wager topic: ${id}`);
    const topic = titles[id][ru ? 1 : 0];
    return picks.map((card, i) => ({topic, price: (i + 1) * 100, question: makeQuestion(card, deck, 'name'), card}));
  });
  board.push({topic: final.topic, price: 100, question: makeQuestion(final, elements, 'name'), card: final});
  return board;
}
