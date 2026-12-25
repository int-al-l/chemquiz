import {expect, it} from 'vitest';
import {listExamples, testExamples} from '../client/src/import-examples.ts';
import {parseQuiz} from '../client/src/import-quiz.ts';
import {parseRows} from '../client/src/import.ts';

const langs = {en: (en: string) => en, ru: (_: string, ru: string) => ru};
it.each(Object.entries(langs))('every example of the guide is read as it says (%s)', (_, tr) => {
  const q = tr('Formula of water?', 'Формула воды?');
  for (const e of testExamples(tr)) {
    const rows = parseQuiz(e.text);
    expect(rows.map((r) => [r.text, ...r.answers.map((a) => a.text)]), e.name).toEqual([[q, 'H₂O', 'CO₂']]);
    // What stands out in a Word file is known from the file only (see import-docx.test.ts).
    expect(rows[0].answers.map((a) => a.ok), e.name).toEqual(e.look ? [false, false] : [true, false]);
  }
  for (const e of listExamples(tr)) expect(parseRows(e.text).map((r) => [r.name, r.description]), e.name).toEqual([[tr('Water', 'Вода'), 'H₂O'], [tr('Salt', 'Соль'), 'NaCl']]);
});
