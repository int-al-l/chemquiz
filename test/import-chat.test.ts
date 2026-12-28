// Whole answers of AI chats, copied together with the words around them.
import {expect, it} from 'vitest';
import {parseRows} from '../client/src/import.ts';
import {parseQuiz} from '../client/src/import-quiz.ts';

const deck = (text: string) => parseRows(text).map((r) => [r.name, r.description]);
const quiz = (text: string) => parseQuiz(text).map((r) => [r.text, r.answers.map((a) => (a.ok ? '+' : '') + a.text).join(' ')]);
it('a table for a deck, with words above and under it', () => {
  expect(deck('Вот таблица:\n\n| Название | Описание |\n|---|---|\n| **Вода** | H₂O, растворитель |\n| Соль | NaCl |\n\nХотите ещё?')).toEqual([['Вода', 'H₂O, растворитель'], ['Соль', 'NaCl']]);
  // A dash inside the cells does not cut them.
  expect(deck('| Термин | Определение |\n|:--|:--|\n| Вода | H₂O — растворитель |\n| Соль | NaCl — приправа |')).toEqual([['Вода', 'H₂O — растворитель'], ['Соль', 'NaCl — приправа']]);
  // Two tables with the same head.
  expect(deck('### Соли\n\n| Название | Описание |\n|---|---|\n| Соль | NaCl |\n\n### Кислоты\n\n| Название | Описание |\n|---|---|\n| Серная | H₂SO₄ |\n| Соляная | HCl |')).toEqual([['Соль', 'NaCl'], ['Серная', 'H₂SO₄'], ['Соляная', 'HCl']]);
});
it('words in italics lose their stars, a product keeps them', () => {
  expect(deck('- *in vitro* — в пробирке\n- *in vivo* — в живом организме')).toEqual([['in vitro', 'в пробирке'], ['in vivo', 'в живом организме']]);
  expect(deck('2 * 3 * 4 — двадцать четыре\n5*5 — двадцать пять')[0][0]).toBe('2 * 3 * 4');
});
it('a test with boxes and with a table of right answers', () => {
  expect(quiz('### Вопрос 1\nЧто такое вода?\n\n- [x] H₂O\n- [ ] NaCl\n\n### Вопрос 2\nСоль?\n\n- [ ] H₂O\n- [x] NaCl')).toEqual([['Что такое вода?', '+H₂O NaCl'], ['Соль?', 'H₂O +NaCl']]);
  expect(quiz('1. Вода?\na) H2O\nb) NaCl\n\n2. Соль?\na) H2O\nb) NaCl\n\n| № | Ответ |\n|---|---|\n| 1 | a |\n| 2 | b |')).toEqual([['Вода?', '+H2O NaCl'], ['Соль?', 'H2O +NaCl']]);
  expect(quiz('Вот квиз:\n\n| Вопрос | Фото | Пояснение | Вариант 1 | Вариант 2 |\n|---|---|---|---|---|\n| Вода? | | молекула | *H₂O | NaCl |\n\nПроверьте факты.')).toEqual([['Вода?', '+H₂O NaCl']]);
});
