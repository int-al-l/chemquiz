import {expect, it} from 'vitest';
import {deckPrompt, quizPrompt} from '../client/src/import-prompts.ts';
import {looksLikeQuiz, parseQuiz} from '../client/src/import-quiz.ts';
import {parseRows} from '../client/src/import.ts';
import {problemOf, testQuestion} from '../shared/test.ts';

it('a table made by the prompts is read as it is, also as CSV from a code block', () => {
  expect(parseRows('"Name","Description","Photo"\n"Burette","Delivers an exact, known volume",""\n"Flask","Says ""round""",""')).toMatchObject([{name: 'Burette', description: 'Delivers an exact, known volume', image: ''}, {name: 'Flask', description: 'Says "round"'}]);
  expect(parseRows('"Название","Описание","Фото"\n"Бюретка","Отмеряет точный объём, мл",""')).toHaveLength(1);
  for (const head of ['"Question","Photo","Explanation","Answer 1","Answer 2","Answer 3","Answer 4","Answer 5","Answer 6"', '"Вопрос","Фото","Пояснение","Вариант 1","Вариант 2","Вариант 3","Вариант 4","Вариант 5","Вариант 6"']) {
    const rows = parseQuiz(`${head}\n"Which, if any?","","Because, well","*H₂O","SO₄²⁻","a, b","","",""`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({text: 'Which, if any?', photo: '', explanation: 'Because, well', answers: [{text: 'H₂O', ok: true}, {text: 'SO₄²⁻', ok: false}, {text: 'a, b', ok: false}]});
    expect(problemOf(testQuestion({id: 'x', text: rows[0].text, answers: rows[0].answers}))).toBeNull();
  }
  for (const t of [(en: string) => en, (_: string, ru: string) => ru]) { expect(quizPrompt(t)).toMatch(/200[\s\S]*500[\s\S]*80/); expect(deckPrompt(t)).toContain('1000'); }
});

it('column names are optional, may be written differently and never become a card or a question', () => {
  const deck = (t: string) => parseRows(t).map((r) => [r.name, r.description, r.image]), card = [['Вода', 'H₂O', 'a.jpg']];
  for (const head of ['', 'Название\tОписание\tФото\n', 'НАЗВАНИЕ:\tОПИСАНИЕ:\tФОТО:\n', 'Имя\tТекст\tКартинка\n', 'Термин\tЗначение\t\n', 'Name\tDescription\tImage\n', 'A · Name\tB · Description\tC · Photo\n']) expect(deck(`${head}Вода\tH₂O\ta.jpg`)).toEqual(card);
  expect(deck('Фото\t№\tНазвание\tОписание\na.jpg\t1\tВода\tH₂O')).toEqual(card);
  // Ordinary words of the first card are not names of columns.
  expect(deck('Название\tСлово, которым называют предмет')).toHaveLength(1);
  const quiz = (t: string) => parseQuiz(t).map((r) => [r.text, r.explanation, ...r.answers.map((a) => (a.ok ? '*' : '') + a.text)]), row = 'Вода?\t\tпотому\t*H₂O\tCO₂\tO₂', want = [['Вода?', 'потому', '*H₂O', 'CO₂', 'O₂']];
  for (const head of ['', 'Вопрос\tФото\tПояснение\tВариант 1\tВариант 2\tВариант 3\n', 'ВОПРОС:\tФОТО:\tОБЪЯСНЕНИЕ:\tОтвет А\tОтвет Б\tОтвет В\n', 'Question\tImage\tNotes\tCorrect answer\tWrong answer\tWrong answer\n', 'Вопрос\tФото\tПояснение\tA\tB\tC\n', 'Вопрос\tФото\tПояснение\tВарианты\n']) expect(quiz(head + row)).toEqual(want);
  expect(quiz('Вода?\t*H₂O\tCO₂')).toEqual([['Вода?', '', '*H₂O', 'CO₂']]);
});

it('a deck with Question and Answer columns is not taken for a quiz', () => {
  expect(looksLikeQuiz('Вопрос\tОтвет\nФормула воды\tH₂O')).toBe(false);
  expect(looksLikeQuiz('Вопрос\tВариант 1\tВариант 2\nВода?\t*H₂O\tCO₂')).toBe(true);
});
