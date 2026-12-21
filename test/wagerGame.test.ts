import {describe, expect, it} from 'vitest';
import type {WagerClue} from '../shared/wagerBoard.ts';
import {WagerGame} from '../shared/wagerGame.ts';

const clues = Array.from({length: 21}, (_, i): WagerClue => {
  const id = 'private-' + i, name = 'Question ' + i;
  return {
    topic: i === 20 ? 'Final' : 'Topic ' + Math.floor(i / 5), price: (i % 5 + 1) * 100,
    card: {id, name, description: 'B', images: [], lesson: {note: 'Explanation', wrong: ['A', 'C', 'D']}},
    question: {cardId: id, kind: 'find', prompt: {text: name}, correct: 1,
      options: ['A', 'B', 'C', 'D'].map((text, j) => ({cardId: j === 1 ? id : id + j, text}))},
  };
});

function game(...ids: number[]) {
  const g = new WagerGame(clues, ids.map(id => ({id, name: 'Player ' + id, avatar: id})));
  const view = (id: 'host' | number = 'host') => g.snapshot(id);
  const host = (t: string, i = 0) => g.act('host', {t, i}, ids);
  const pick = (cell: unknown, actor: number | 'host' = ids[0], i = 0) => g.act(actor, {t: 'pick', i, cell}, ids);
  const bet = (id: number, amount: unknown, i = 0) => g.act(id, {t: 'bet', i, amount}, ids);
  const answer = (id: number, choice: unknown, i = 0) => g.act(id, {t: 'answer', i, choice}, ids);
  return {g, view, host, pick, bet, answer};
}

describe('wager game', () => {
  it('plays six different board cells in any order, then deals a compulsory final', () => {
    const {view, pick, bet, answer, host} = game(1);
    expect(view().board).toHaveLength(20);
    const cells = [19, 3, 5, 11, 16, 0];
    for (const [i, cell] of cells.entries()) {
      if (i) pick(cells[i - 1], 1, i);
      expect(view()).toMatchObject({phase: 'board', i});
      pick(cell, 1, i);
      bet(1, clues[cell].price, i);
      expect(view().q?.prompt).toEqual(clues[cell].question.prompt);
      answer(1, 1, i);
      expect(view().board[cell].used).toBe(true);
      host('next', i);
    }
    expect(view()).toMatchObject({phase: 'bet', i: 6, clue: {topic: 'Final'}});
    expect(view().board.filter(c => c.used)).toHaveLength(6);
    const score = 1000 + cells.reduce((sum, i) => sum + clues[i].price, 0);
    bet(1, score, 6);
    expect(view().q?.prompt).toEqual(clues[20].question.prompt);
    answer(1, 1, 6);
    host('next', 6);
    expect(view(1)).toMatchObject({phase: 'final', me: {score: score * 2, right: 7}});
  });

  it('can change a practice pick before seeing the question without using a turn', () => {
    const {g, view, pick, bet} = game(1);
    pick(19);
    g.cancelPick();
    expect(view()).toMatchObject({phase: 'board', i: 0});
    expect(view().board.every(cell => !cell.used)).toBe(true);
    pick(1);
    bet(1, 200);
    g.cancelPick();
    expect(view(1)).toMatchObject({phase: 'question', me: {bet: 200}});
  });

  it('keeps stakes, answers, and review private until scoring, including on the host screen', () => {
    const {view, pick, bet, answer} = game(1, 2);
    expect(view().board[0]).toEqual({topic: 'Topic 0', price: 100, used: false});
    pick(0);
    bet(1, 700);
    expect(view(1).me?.bet).toBe(700);
    expect(view().me).toBeUndefined();
    for (const v of [view(), view(1), view(2)]) {
      expect(v).toMatchObject({phase: 'bet', ready: 1, total: 2});
      expect(v.q).toBeUndefined();
      expect(v.standings[0]).not.toHaveProperty('bet');
    }
    bet(2, 400);
    answer(1, 1);
    expect(view(1).me?.choice).toBe(1);
    for (const v of [view(), view(1), view(2)]) {
      expect(v.q?.options).toEqual(['A', 'B', 'C', 'D'].map(text => ({text})));
      expect(JSON.stringify(v)).not.toContain('private-');
      expect(v.correct).toBeUndefined();
      expect(v.review).toBeUndefined();
      expect(v.standings[0]).not.toHaveProperty('choice');
      expect(v.standings[0].gained).toBe(0);
    }
    answer(2, 0);
    expect(view()).toMatchObject({phase: 'result', correct: 1, review: {lesson: {note: 'Explanation'}},
      standings: [{score: 1700, gained: 700}, {score: 600, gained: -400}]});
  });

  it('gives the first correct player the next pick, even on a tie, and lets the host override it', () => {
    const {view, pick, bet, answer, host} = game(1, 2, 3);
    pick(0, 3);
    expect(view().phase).toBe('board');
    pick(0, 'host');
    for (const n of [1, 2, 3]) bet(n, 100);
    answer(1, 0); answer(3, 1); answer(2, 1);
    expect(view().standings.map(p => [p.id, p.place])).toEqual([[2, 1], [3, 1], [1, 3]]);
    host('next');
    expect(view().picker).toBe(3);
    pick(1, 2, 1);
    expect(view().phase).toBe('board');
    pick(1, 3, 1);
    expect(view().clue?.price).toBe(200);
  });

  it('rejects malformed, stale, out-of-turn and duplicate actions', () => {
    const {g, view, pick, bet, answer, host} = game(1, 2);
    for (const cell of [-1, 0.1, '0', null, NaN, 20, 21]) pick(cell);
    pick(0, 1, -1);
    g.act(1, {t: 'pick', i: 0, cell: 0}, [2]);
    expect(view().phase).toBe('board');
    pick(2);
    host('open');
    for (const amount of [-100, 0, 200, 350, 300.1, '300', null, Infinity, 1100]) bet(1, amount);
    bet(1, 300, 1);
    expect(view().ready).toBe(0);
    bet(1, 300);
    bet(1, 800);
    expect(view(1)).toMatchObject({phase: 'bet', me: {bet: 300}});
    bet(2, 300);
    for (const choice of [-1, 4, '1', 1.1, undefined, NaN]) answer(1, choice);
    answer(1, 1, 1);
    g.act(1, {t: 'reveal', i: 0}, [1, 2]);
    expect(view()).toMatchObject({phase: 'question', ready: 0});
    answer(1, 0); answer(1, 1); answer(2, 0);
    host('reveal'); host('next', 1);
    expect(view(1)).toMatchObject({phase: 'result', me: {choice: 0, score: 700}});
    host('next');
    expect(view(1)).toMatchObject({picker: 1, me: {bet: null, choice: null, gained: 0}});
  });

  it('allows only the face value at zero and negative scores and lets the player recover', () => {
    const {view, pick, bet, answer, host} = game(1);
    pick(0); bet(1, 1000); answer(1, 0); host('next');
    expect(view(1).me?.score).toBe(0);
    pick(1, 1, 1); bet(1, 300, 1);
    expect(view().phase).toBe('bet');
    bet(1, 200, 1); answer(1, 0, 1); host('next', 1);
    expect(view(1).me?.score).toBe(-200);
    pick(3, 1, 2); bet(1, 500, 2);
    expect(view().phase).toBe('bet');
    bet(1, 400, 2); answer(1, 1, 2);
    expect(view(1).me?.score).toBe(200);
  });

  it('skips players without a bet and forfeits committed stakes on a forced reveal', () => {
    const {view, pick, bet, answer, host} = game(1, 2);
    pick(0); bet(1, 600); host('open');
    answer(2, 1);
    expect(view()).toMatchObject({phase: 'question', ready: 0, total: 1});
    host('reveal');
    expect(view().standings).toMatchObject([{id: 2, score: 1000, gained: 0}, {id: 1, score: 400, gained: -600}]);
  });

  it('advances when only disconnected players are missing a bet or an answer', () => {
    const {g, view, pick, bet} = game(1, 2, 3);
    pick(0); bet(1, 100); bet(2, 200);
    g.sync([1, 2]);
    expect(view().phase).toBe('question');
    g.act(1, {t: 'answer', i: 0, choice: 1}, [1, 2]);
    g.sync([1]);
    expect(view()).toMatchObject({phase: 'result', standings: [{id: 1, score: 1100}, {id: 3, score: 1000}, {id: 2, score: 800}]});
  });
});
