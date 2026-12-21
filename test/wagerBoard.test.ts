import {describe, expect, it, vi} from 'vitest';
import catalog from '../data/decks.json';
import {localCard} from '../server/catalog.ts';
import {elementNames} from '../server/elementNames.ts';
import {safetyDecks} from '../server/safety.ts';
import {makeWagerBoard, WAGER_DECKS} from '../shared/wagerBoard.ts';

function sources(ru: boolean) {
  const decks = [...catalog.decks, ...safetyDecks, elementNames];
  return WAGER_DECKS.map(id => ({
    id, cards: decks.find(d => d.id === id)!.cards.map(c => localCard({
      ...c, images: 'images' in c && Array.isArray(c.images) ? c.images : [],
    }, ru)),
  }));
}

describe('wager board', () => {
  it.each([true, false])('keeps prices, topics, prompts and answers together (ru=%s)', ru => {
    const board = makeWagerBoard(sources(ru).reverse(), ru);
    expect(board).toHaveLength(21);
    expect(new Set(board.map(c => c.card.id)).size).toBe(21);
    const topics = ru ? ['Элементы', 'Посуда', 'Знаки опасности', 'Безопасность'] : ['Elements', 'Glassware', 'Hazard signs', 'Lab safety'];
    for (const [i, topic] of topics.entries()) {
      const row = board.slice(5 * i, 5 * i + 5);
      expect(row.map(c => c.topic)).toEqual(Array(5).fill(topic));
      expect(row.map(c => c.price)).toEqual([100, 200, 300, 400, 500]);
    }
    const final = board[20];
    expect(final.topic).toBe(final.card.topic);
    expect(final.card.lesson?.easy).toBe(false);
    expect(board.slice(0, 5).map(c => c.card.topic)).not.toContain(final.topic);
    expect(board.slice(0, 5).map(c => c.card.lesson?.easy)).toEqual([true, true, false, false, false]);
    for (const {card, question} of board) {
      expect(question.cardId).toBe(card.id);
      if (card.images.length) expect(card.images).toContain(question.prompt.image);
      else expect(question.prompt.text).toBe(card.name);
      const answers = question.options.map(o => o.text);
      expect(answers).toHaveLength(4);
      expect(answers.every(t => !!t?.trim())).toBe(true);
      expect(new Set(answers).size).toBe(4);
      expect(answers[question.correct]).toBe(card.lesson?.wrong ? card.description : card.lesson?.hazard ?? card.name);
      if (card.lesson?.wrong) expect(answers).toEqual(expect.arrayContaining(card.lesson.wrong));
    }
  });

  it('reshuffles the questions and options on replay', () => {
    const decks = sources(true);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const a = makeWagerBoard(decks, true);
      random.mockReturnValue(0.999);
      const b = makeWagerBoard(decks, true);
      expect(a.map(c => c.card.id)).not.toEqual(b.map(c => c.card.id));
      expect(a[20].question.correct).not.toBe(b[20].question.correct);
    } finally { random.mockRestore(); }
  });

  it('does not silently shrink the board when a source is missing', () => {
    expect(() => makeWagerBoard(sources(false).slice(0, 3), false)).toThrow('safety-ru');
  });
});
