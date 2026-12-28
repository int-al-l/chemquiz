import {describe, expect, it} from 'vitest';
import {parseQuiz} from '../client/src/import-quiz.ts';

const show = (text: string) => parseQuiz(text).map((r) => [r.text, ...r.answers.map((a) => (a.ok ? '*' : '') + a.text)]);
const WATER = [['Формула воды?', '*H₂O', 'CO₂']], EN = [['Formula of water?', '*H₂O', 'CO₂']];
describe('words that say which answer is right', () => {
  it.each([
    ['after the answer', 'Формула воды?\nH₂O — верно\nCO₂ — неверно'],
    ['after a letter', '1. Формула воды?\nа) H₂O — верный ответ\nб) CO₂ — неверный ответ'],
    ['only the right one', '1. Формула воды?\nа) H₂O (правильный ответ)\nб) CO₂'],
    ['in square brackets', '1. Формула воды?\nа) H₂O [верно]\nб) CO₂ [неверно]'],
    ['numbered answers', 'Формула воды?\nОтвет 1: H₂O\nОтвет 2: CO₂\nОтвет 1 — верный'],
    ['with the word before', 'Формула воды?\nВерный ответ 1: H₂O\nНеверный ответ 2: CO₂'],
    ['with the word after', 'Формула воды?\nВариант 1 — H₂O (верный)\nВариант 2 — CO₂'],
    ['below, by a letter', 'Формула воды?\nа) H₂O\nб) CO₂\nа — верно\nб — неверно'],
    ['below, by a number', 'Формула воды?\n1) H₂O\n2) CO₂\n1 — верный, 2 — неверный'.replace(', 2 — неверный', '')],
    ['one line below', 'Формула воды?\nа) H₂O\nб) CO₂\nВерный: а'],
    ['the right one, then the wrong ones', 'Формула воды?\nПравильный ответ: H₂O\nНеверные ответы: CO₂'],
  ])('%s', (_, text) => expect(show(text)).toEqual(WATER));
  it.each([
    ['Answer 1 — correct', 'Formula of water?\nAnswer 1: H₂O\nAnswer 2: CO₂\nAnswer 1 — correct'],
    ['correct after the answer', 'Formula of water?\nH₂O - correct\nCO₂ - incorrect'],
    ['Option A (correct)', '1. Formula of water?\nOption A: H₂O (correct)\nOption B: CO₂'],
    ['Correct: A', 'Formula of water?\nA. H₂O\nB. CO₂\nCorrect: A'],
    ['ANSWER: A, as in Moodle', 'Formula of water?\nA. H₂O\nB. CO₂\nANSWER: A'],
    ['Correct answer, wrong answers', 'Formula of water?\nCorrect answer: H₂O\nWrong answers: CO₂'],
  ])('%s', (_, text) => expect(show(text)).toEqual(EN));
  it('several right answers and several questions', () => {
    expect(show('1. Соли?\nОтвет 1 — NaCl — верный\nОтвет 2 — KBr — верный\nОтвет 3 — O₂\n\n2. Газ?\nОтвет 1: медь\nОтвет 2: азот\nВерный ответ: 2')).toEqual([['Соли?', '*NaCl', '*KBr', 'O₂'], ['Газ?', 'медь', '*азот']]);
    expect(show('Газ?\nВерный ответ: азот\nНеверные ответы: медь; цинк; олово\n\nМеталл?\nВерный ответ: медь\nНеверные ответы: азот; гелий')).toEqual([['Газ?', '*азот', 'медь', 'цинк', 'олово'], ['Металл?', '*медь', 'азот', 'гелий']]);
  });
  it('in a table: in a cell and in the name of a column', () => {
    expect(show('Вопрос\tВариант 1\tВариант 2\nФормула воды?\tH₂O — верно\tCO₂')).toEqual(WATER);
    expect(show('Вопрос\tВариант 1 — верный\tВариант 2\tВариант 3\nСколько будет 2 + 2?\t4\t5\t6')).toEqual([['Сколько будет 2 + 2?', '*4', '5', '6']]);
    expect(show('Question\tAnswer 1 (correct)\tAnswer 2\nFormula of water?\tH₂O\tCO₂')).toEqual(EN);
  });
  it('the same words as an answer or in a question stay', () => {
    expect(show('1. Вода — это жидкость. Верно?\nа) верно*\nб) неверно')).toEqual([['Вода — это жидкость. Верно?', '*верно', 'неверно']]);
    expect(show('1. Какое утверждение верно?\nа) Соль растворима\nб) Мел растворим\nОтвет: а')).toEqual([['Какое утверждение верно?', '*Соль растворима', 'Мел растворим']]);
    expect(show('1. True or false?\na) True\nb) False\nAnswer: a')).toEqual([['True or false?', '*True', 'False']]);
  });
});
