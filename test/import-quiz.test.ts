import {describe, expect, it} from 'vitest';
import {parseRows, sheetText} from '../client/src/import.ts';
import {diffImport} from '../client/src/import-diff.ts';
import type {Known} from '../client/src/import-diff.ts';
import {looksLikeQuiz, parseQuiz, photoColumn} from '../client/src/import-quiz.ts';
import {fromDecks, sample} from '../shared/fromDecks.ts';
import type {AskWith} from '../shared/fromDecks.ts';
import type {Card} from '../shared/quiz.ts';
import {deal, problemOf, testQuestion} from '../shared/test.ts';

describe('a quiz from a table', () => {
  const show = (t: string) => parseQuiz(t).map((r) => [r.text, r.photo, r.explanation, ...r.answers.map((a) => (a.ok ? '*' : '') + a.text)]);
  const want = [['Which are bases?', 'x.jpg', 'Both take H+', '*NaOH', 'HCl', '*KOH'], ['MgO is', '', '', '*basic', 'acidic']];
  it('reads pasted cells, .csv and .xlsx rows alike', () => {
    expect(show('Which are bases?\tx.jpg\tBoth take H+\t*NaOH\tHCl\t* KOH\nMgO is\t\t\t*basic\tacidic')).toEqual(want);
    expect(show('Question;Photo;Explanation;Answer 1;Answer 2;Answer 3\nWhich are bases?;x.jpg;Both take H+;*NaOH;HCl;*KOH\nMgO is;;;*basic;acidic;')).toEqual(want);
    expect(show(sheetText([['Вопрос', 'Фото', 'Пояснение', 'Вариант 1', 'Вариант 2', 'Вариант 3'], ['Which are bases?', 'x.jpg', 'Both take H+', '*NaOH', 'HCl', '*KOH'], ['MgO is', null, null, '*basic', 'acidic']]))).toEqual(want);
  });
  it('follows the names of the columns in any order', () => {
    expect(show('Ответ 1\tОтвет 2\tВопрос\tФото\n*да\tнет\tВерно?\ta.png')).toEqual([['Верно?', 'a.png', '', '*да', 'нет']]);
    expect(photoColumn([['Answer 1', 'Question', 'Explanation', 'Photo']])).toBe(3);
    expect(photoColumn([['MgO is', 'x.png', '', 'a', 'b']])).toBe(1);
  });
  it('keeps the case of formulas, line numbers and rows with mistakes', () => {
    const rows = parseQuiz('\nMetal?\t\t\t*Co\tCO\n\nNone\t\t\ta\tb\nMany\t\t\t*1\t2\t3\t4\t5\t6\t7');
    expect(rows.map((r) => r.line)).toEqual([2, 4, 5]);
    expect(rows.map((r) => r.tooMany)).toEqual([false, false, true]);
    const problems = rows.map((r) => problemOf(testQuestion({id: 'x', text: r.text, answers: r.answers})));
    expect(problems.slice(0, 2)).toEqual([null, 'none']);
  });
  it('is noticed in the window for decks', () => {
    expect(looksLikeQuiz('N is?\tAzot\tNeon\tNatrium\tNickel')).toBe(true);
    expect(looksLikeQuiz('Beaker\tGlass\tb.png\nFlask\tRound')).toBe(false);
    // Three columns are read as before.
    expect(parseRows('Beaker\tGlass\tb.png\textra').map((r) => r.image)).toEqual(['b.png']);
  });
});

describe('repeats', () => {
  const none = async () => false;
  const run = (cards: Known[], rows: Known[]) => diffImport(cards, rows, () => false, none).then((v) => v.map((x) => x.kind));
  const list = (n: number, from = 0): Known[] => Array.from({length: n}, (_, i) => ({name: `card ${i + from}`, description: `text ${i + from}`}));
  it('a longer version of the same table adds only what is new', async () => {
    const got = await run(list(85), list(257));
    expect(got.filter((k) => k === 'added')).toHaveLength(172); expect(got.filter((k) => k === 'same')).toHaveLength(85);
    expect((await run(list(257), list(257))).every((k) => k === 'same')).toBe(true);
  });
  it('tells a changed card from a new one', async () => {
    const cards = [{name: 'Co', description: 'metal'}, {name: 'Water', description: 'H2O'}];
    expect(await diffImport(cards, [{name: 'CO', description: 'gas'}, {name: ' Water ', description: 'H₂O'}, {name: 'Co', description: ''}], () => false, none))
      .toEqual([{kind: 'added'}, {kind: 'changed', with: 1}, {kind: 'same'}]);
    // A repeated row inside the file counts once.
    expect(await run([], [{name: 'a', description: 'b'}, {name: 'a', description: 'b'}, {name: 'a', description: 'c'}])).toEqual(['added', 'twice', 'added']);
  });
  it('compares photos, also of cards with one name', async () => {
    const cards = [{name: 'What is it?', description: ''}, {name: 'What is it?', description: ''}, {name: '', description: ''}], have = ['A', 'B', 'P'], come = ['B', 'C', 'P', 'Q'];
    const rows = [cards[0], cards[0], cards[2], cards[2]];
    const same = async (r: number, o: {card: number} | {row: number}) => come[r] === ('card' in o ? have[o.card] : come[o.row]);
    expect(await diffImport(cards, rows, () => true, same)).toEqual([{kind: 'same'}, {kind: 'changed', with: 0}, {kind: 'same'}, {kind: 'added'}]);
  });
});

describe('a quiz from decks', () => {
  const words = {what: 'What is this?', find: (n: string) => `Find: ${n}`};
  const card = (n: number, o: Partial<Card> = {}): Card => ({id: `c${n}`, name: `Name ${n}`, description: `About ${n}`, images: [`/img/p${n}.webp`], ...o});
  let id = 0;
  const make = (decks: Card[][], by: AskWith) => fromDecks(decks, by, words, () => `q${id++}`);
  const deck = [1, 2, 3, 4, 5].map((n) => card(n)), other = [11, 12].map((n) => card(n));
  it('asks by photo, description or name, with wrong answers from the same deck', () => {
    for (const by of ['photo', 'description', 'name'] as const) {
      const list = make([deck, other], by);
      expect(list).toHaveLength(7);
      list.forEach((q, i) => {
        const c = [...deck, ...other][i], mine = i < 5 ? deck : other;
        expect(problemOf(q)).toBeNull();
        expect(q.explanation).toBe('');
        expect(q.answers).toHaveLength(i < 5 ? 4 : 2);
        const right = q.answers.filter((a) => a.ok);
        expect(right).toHaveLength(1);
        expect(right[0]).toMatchObject(by === 'name' ? {image: c.images[0], description: c.name} : {text: c.name, description: ''});
        for (const a of q.answers) expect(mine.some((x) => (by === 'name' ? x.images[0] === a.image : x.name === a.text))).toBe(true);
      });
      expect(list[0]).toMatchObject({photo: {text: words.what, image: '/img/p1.webp'}, description: {text: 'About 1', image: ''}, name: {text: 'Find: Name 1', image: '', photos: true}}[by]);
    }
  });
  it('leaves out cards that do not fit and marks long texts instead of cutting them', () => {
    const list = [card(1), card(2, {images: []}), card(3, {name: ''}), card(4, {description: 'x'.repeat(300)})];
    expect(make([list], 'photo')).toHaveLength(2); expect(make([list], 'name')).toHaveLength(2);
    const by = make([list], 'description');
    expect(by.map(problemOf)).toEqual([null, null, 'long']); expect(by[2].text).toHaveLength(300);
    expect(make([[card(1)]], 'photo')).toEqual([]);
  });
  it('keeps the author’s own answers and takes a part in order', () => {
    const [q] = make([[card(1, {images: [], description: 'Yes', lesson: {note: 'Because', wrong: ['No', 'Maybe']}})]], 'photo');
    expect(q).toMatchObject({text: 'Name 1', explanation: 'Because'}); expect(q.answers.map((a) => a.text).sort()).toEqual(['Maybe', 'No', 'Yes']);
    const all = make([deck], 'photo'), part = sample(all, 3);
    expect(part).toHaveLength(3); expect(part.map((x) => all.indexOf(x))).toEqual(part.map((x) => all.indexOf(x)).sort());
  });
  it('photo answers reach players without their names', () => {
    const d = deal(make([deck], 'name')[0]);
    expect(d.options.every((o) => o.image && !('text' in o))).toBe(true); expect(JSON.stringify(d.options)).not.toContain('Name'); expect(d.descriptions[d.correct[0]]).toBe('Name 1');
  });
});
