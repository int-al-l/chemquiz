import {expect, it} from 'vitest';
import {toDeck} from '../shared/toDeck.ts';
import {testAnswer, testQuestion} from '../shared/test.ts';

const wrong = testAnswer({text: 'no'}), pic = (n: number, ok = false, description = '') => testAnswer({image: `/img/${n}.webp`, ok, description});
it('makes a card of every finished question', () => {
  expect(toDeck([
    testQuestion({id: '1', text: 'Formula of water?', explanation: 'Two atoms of H', answers: [testAnswer({text: 'H₂O', ok: true, description: 'liquid'}), wrong]}),
    testQuestion({id: '2', text: 'Noble gases?', answers: [testAnswer({text: 'He', ok: true}), testAnswer({text: 'Ne', ok: true}), wrong]}),
    testQuestion({id: '3', text: 'No right answer', answers: [wrong, testAnswer({text: 'none'})]}),
  ])).toEqual([
    {name: 'Formula of water?', description: 'H₂O\n\nliquid\n\nTwo atoms of H', images: []},
    {name: 'Noble gases?', description: 'He\nNe', images: []},
  ]);
});
it('puts photos on the front', () => {
  const q = (id: string, text: string, n: number, a: string) => testQuestion({id, text, image: `/img/${n}.webp`, answers: [testAnswer({text: a, ok: true}), wrong]});
  expect(toDeck([q('1', 'What is it?', 1, 'Flask'), q('2', 'What is it?', 2, 'Burette'), q('3', 'What is it for?', 3, 'Titration')])).toEqual([
    {name: 'Flask', description: '', images: ['/img/1.webp']},
    {name: 'Burette', description: '', images: ['/img/2.webp']},
    {name: 'Titration', description: 'What is it for?', images: ['/img/3.webp']},
  ]);
  expect(toDeck([testQuestion({id: '4', text: 'Where is the burette?', photos: true, answers: [pic(1, true, 'Burette'), pic(2)]}), testQuestion({id: '5', text: 'Where is the flask?', photos: true, answers: [pic(3, true), pic(4)]})])).toEqual([
    {name: 'Burette', description: 'Where is the burette?', images: ['/img/1.webp']},
    {name: 'Where is the flask?', description: '', images: ['/img/3.webp']},
  ]);
});
