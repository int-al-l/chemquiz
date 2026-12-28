// Lists pasted into one field of an editor.
import {describe, expect, it} from 'vitest';
import {parseRows, pastedCards, swapRows, wrapped} from '../client/src/import.ts';
import {pastedAnswers} from '../client/src/import-quiz.ts';

describe('the columns of an import', () => {
  it('change places: the meaning came first', () => {
    const rows = swapRows(parseRows('Чистая H₂O — Вода\nNaCl — Соль'));
    expect(rows.map((r) => [r.name, r.description])).toEqual([['Вода', 'Чистая H₂O'], ['Соль', 'NaCl']]);
    expect(swapRows(rows).map((r) => r.name)).toEqual(['Чистая H₂O', 'NaCl']);
  });
  it('a long text in the place of a name is cut, and that is said', () => expect(swapRows(parseRows('Слово\t' + 'а'.repeat(300)))[0]).toMatchObject({cut: true, name: 'а'.repeat(200), description: 'Слово'}));
});
describe('a list pasted into one field', () => {
  it.each(['Соль\tNaCl\nСода\tNaHCO₃', 'Вода — H₂O\nСоль — NaCl', 'Вода\nСоль\nСода', 'Колба\r\nСтакан\r\nБюретка\r\n', 'Бюретка — стеклянная трубка с делениями и краном, из неё добавляют раствор при титровании.\nПипетка — трубка, которой переносят точный объём раствора из одного сосуда в другой.'])('%j is a list of cards', (x) => expect(pastedCards(x)).toBe(true));
  it.each(['Вода', 'Вода\n', 'Серная кислота\nконцентрированная', 'Прибор для точного измерения объёма\nжидкости при титровании', 'Соль\tNaCl', 'Длинный абзац текста из учебника, который занимает больше шестидесяти знаков.\nВторой такой же длинный абзац текста, который занимает больше шестидесяти знаков.\nТретий такой же длинный абзац текста, который занимает больше шестидесяти знаков.'])('%j is one card', (x) => expect(pastedCards(x)).toBe(false));
  const answers = (x: string) => pastedAnswers(x).map((a) => (a.ok ? '*' : '') + a.text);
  it.each([['Соляная\nСерная\nАзотная', ['Соляная', 'Серная', 'Азотная']], ['Соляная\tСерная', ['Соляная', 'Серная']], ['а) Соляная\nб) Серная', ['Соляная', 'Серная']], ['1. Соляная\n2. Серная', ['Соляная', 'Серная']], ['- Соляная\n- Серная', ['Соляная', 'Серная']],
    ['*Соляная\nСерная', ['*Соляная', 'Серная']], ['Соляная*\nСерная', ['*Соляная', 'Серная']], ['а) Соляная +\nб) Серная', ['*Соляная', 'Серная']], ['+ H₂O\n− CO₂', ['*H₂O', 'CO₂']], ['10\n20\n30', ['10', '20', '30']], ['1,5\n2,5', ['1,5', '2,5']], ['✓ Да\nНет', ['*Да', 'Нет']],
    ['Na+\nK+', ['Na+', 'K+']]] as [string, string[]][])('%j gives answers', (x, y) => expect(answers(x)).toEqual(y));
  it('knows a sentence that was wrapped', () => { expect(wrapped('Смесь сильно нагревается, и вода\nможет закипеть')).toBe(true); expect(wrapped('соляная\nсерная')).toBe(false); });
});
