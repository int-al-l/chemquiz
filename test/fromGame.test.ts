// A quiz from the hard questions of a finished game.
import {describe, expect, it} from 'vitest';
import {hardOnes, toQuiz} from '../shared/fromGame.ts';
import type {Participant, SavedQuestion} from '../shared/history.ts';
import {problemOf} from '../shared/test.ts';

const ask = {what: 'What is this?', find: (n: string) => `Find: ${n}`};
let n = 0; const id = () => `q${++n}`;
const who = (choices: Participant['choices']): Participant => ({name: 'A', avatar: 1, choices});
const card = (name: string, image?: string) => ({name, description: `About ${name}`, images: image ? [image] : []});

describe('a quiz from a game', () => {
  const written: SavedQuestion = {kind: 'test', prompt: {text: 'Water?'}, correct: [0, 2], explanation: 'Why', options: [{text: 'H₂O', card: card('H₂O')}, {text: 'CO₂'}, {text: 'HOH'}]};
  const named: SavedQuestion = {kind: 'name', prompt: {image: '/img/a.webp'}, correct: 1, options: [{text: 'Flask', card: card('Flask', '/img/b.webp')}, {text: 'Beaker', card: card('Beaker', '/img/a.webp')}]};
  const found: SavedQuestion = {kind: 'find', prompt: {text: 'Beaker'}, correct: 0, options: [{image: '/img/a.webp', card: card('Beaker', '/img/a.webp')}, {image: '/img/b.webp', card: card('Flask', '/img/b.webp')}]};
  it('takes questions of every kind, ready to play', () => {
    const list = toQuiz([written, named, found], ask, id);
    expect(list.map(problemOf)).toEqual([null, null, null]);
    expect(list[0]).toMatchObject({text: 'Water?', explanation: 'Why', answers: [{text: 'H₂O', ok: true, description: 'About H₂O'}, {text: 'CO₂', ok: false}, {text: 'HOH', ok: true}]});
    expect(list[1]).toMatchObject({text: 'What is this?', image: '/img/a.webp', photos: false, answers: [{text: 'Flask', ok: false}, {text: 'Beaker', ok: true}]});
    expect(list[2]).toMatchObject({text: 'Find: Beaker', photos: true, answers: [{image: '/img/a.webp', ok: true, description: 'Beaker'}, {image: '/img/b.webp', ok: false, description: 'Flask'}]});
  });
  it('takes what a third or more did not know', () => {
    const roster = [who([[0, 2], 1, 1]), who([[0, 2], 0, 0]), who([[0, 2], 1, null])];
    expect(hardOnes([written, named, found], roster)).toEqual([found]);
    expect(hardOnes([written], [])).toEqual([]);
  });
});
