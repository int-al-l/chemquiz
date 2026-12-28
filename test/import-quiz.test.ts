import {readSheet} from 'read-excel-file/universal';
import {describe, expect, it} from 'vitest';
import {parseRows, sheetRows, sheetText} from '../client/src/import.ts';
import {deckRows, gameRows, quizRows, workbook} from '../client/src/export.ts';
import {diffImport} from '../client/src/import-diff.ts';
import type {Known} from '../client/src/import-diff.ts';
import {answerColumns, looksLikeQuiz, parseList, parseQuiz, photoColumn} from '../client/src/import-quiz.ts';
import {fromDecks, sample} from '../shared/fromDecks.ts';
import type {AskWith} from '../shared/fromDecks.ts';
import type {Card} from '../shared/quiz.ts';
import {deal, problemOf, testAnswer, testQuestion} from '../shared/test.ts';

describe('a test written as text', () => {
  const show = (t: string) => parseQuiz(t).map((r) => [r.text, r.explanation, ...r.answers.map((a) => (a.ok ? '*' : '') + a.text)]);
  it('reads numbered questions with lettered answers, as Word gives them', () => {
    expect(show('1.\tФормула воды?\nа)\tH₂O\nб)\tCO₂;\nв)\tO₂.\n\n2.\tЧем\nфильтруют?\nа)\tКолба\nб)\t*Воронка')).toEqual([['Формула воды?', '', 'H₂O', 'CO₂', 'O₂'], ['Чем фильтруют?', '', 'Колба', '*Воронка']]);
    expect(show('1) Кто открыл закон?\nА. Менделеев\nБ. Бутлеров, который\nжил в Казани\n2) Газ? а) азот\nа) медь\nб) азот').map((q) => q.length)).toEqual([4, 4]);
  });
  it('takes the right answers from the marks or from the line after', () => {
    expect(show('Формула воды?\n+ H₂O\n- CO₂\n- O₂')).toEqual([['Формула воды?', '', '*H₂O', 'CO₂', 'O₂']]);
    expect(show('1. Соли?\nа) KBr\nб) O₂\nв) NaCl\nОтвет: а, в\nПояснение: это соли\n2. Газ?\nа) азот б) медь в) железо\nПравильный ответ: азот')).toEqual([['Соли?', 'это соли', '*KBr', 'O₂', '*NaCl'], ['Газ?', '', '*азот', 'медь', 'железо']]);
    expect(show('Which gas?\na) N₂\nb) Cu\nCorrect answer: a')).toEqual([['Which gas?', '', '*N₂', 'Cu']]);
  });
  it('reads what an AI chat writes, and a key at the end', () => {
    expect(show('Вот тест:\n\n**1. Вода?**\nA) H₂O ✅\nB) CO₂\n\n**2. Газ?**\nA) медь\nB) азот\n**Ответ: B**\n\n---\nХотите ещё?')).toEqual([['Вода?', '', '*H₂O', 'CO₂'], ['Газ?', '', 'медь', '*азот']]);
    expect(show('### Вопрос 1\nВода?\n- A) H₂O\n- B) CO₂\n\nОтвет: A\n\n### Вопрос 2\nГаз?\n- A) медь\n- B) азот\n\nОтвет: B')).toEqual([['Вода?', '', '*H₂O', 'CO₂'], ['Газ?', '', 'медь', '*азот']]);
    expect(show('1. Соли?\nа) KBr\nб) O₂\nв) NaCl\n2. Газ?\nа) медь\nб) азот\n\nОтветы: 1-а,в; 2-б')).toEqual([['Соли?', '', '*KBr', 'O₂', '*NaCl'], ['Газ?', '', 'медь', '*азот']]);
    expect(show('| № | Вопрос | Вариант 1 | Вариант 2 |\n|---|:--|---|---|\n| 1 | **Вода?** | *H₂O | CO₂ |')).toEqual([['Вода?', '', '*H₂O', 'CO₂']]);
    // The star may stand after the answer. In a formula it belongs to the text, and next to other marks too.
    const after = [['Чем титруют?', '', '*бюретка', 'стакан'], ['Соли?', '', '*KBr', 'O₂', '*NaCl']];
    expect(show('1. Чем титруют?\nа) бюретка*\nб) стакан\n\n2. Соли?\nа) KBr *;\nб) O₂;\nв) NaCl*.')).toEqual(after);
    expect(show('Вопрос\tВариант 1\tВариант 2\tВариант 3\nЧем титруют?\tбюретка*\tстакан\t\nСоли?\tKBr *\tO₂\tNaCl*')).toEqual(after);
    expect(show('Чем титруют?\tбюретка*\tстакан')).toEqual([after[0]]);
    expect(show('1. Переход?\nа) n → π*\nб) π → π*\nв) n → π\n2. Газ?\nа) азот\nб) медь')).toEqual([['Переход?', '', 'n → π*', 'π → π*', 'n → π'], ['Газ?', '', 'азот', 'медь']]);
    expect(show('1. Ион?\nа) *Na\nб) Mg*\n2. Газ?\nа) азот*\nб) медь')).toEqual([['Ион?', '', '*Na', 'Mg*'], ['Газ?', '', 'азот*', 'медь']]);
    expect(show('1. Ион?\nа) Na*\nб) Mg*\n2. Газ?\nа) азот*\nб) медь')).toEqual([['Ион?', '', 'Na*', 'Mg*'], ['Газ?', '', '*азот', 'медь']]);
    expect(show('Вода?\n* H₂O\n* CO₂')).toEqual([['Вода?', '', 'H₂O', 'CO₂']]);
    const cards = (t: string) => parseRows(t).map((r) => [r.name, r.description]);
    for (const t of ['| Термин | Определение |\n|---|---|\n| Соль | NaCl, KBr |\n| Газ | азот |', '- **Соль**: NaCl, KBr\n- **Газ**: азот', '1. **Соль** — NaCl, KBr\n2. **Газ** — азот']) expect(cards(t)).toEqual([['Соль', 'NaCl, KBr'], ['Газ', 'азот']]);
  });
  it('reads answers under numbers, squares and dots, and marks after the text', () => {
    const want = [['Вода?', '', '*H₂O', 'CO₂'], ['Газ?', '', 'медь', '*азот']];
    for (const t of ['1. Вода?\n1) H₂O\n2) CO₂\n2. Газ?\n1) медь\n2) азот\nКлюч: 1-1, 2-2', '1. Вода?\n1) H₂O 2) CO₂\n2. Газ?\n1) медь 2) азот\nКлюч: 1-1, 2-2', 'Вода?\n1) H₂O\n2) CO₂\nОтвет: 1\n\nГаз?\n1) медь\n2) азот\nОтвет: 2',
      '1. Вода?\n[x] H₂O\n[ ] CO₂\n2. Газ?\n[ ] медь\n[x] азот', '1. Вода?\n● H₂O\n○ CO₂\n2. Газ?\n○ медь\n● азот', '1. Вода?\nВарианты ответа:\nа) H₂O (верно)\nб) CO₂\n2. Газ?\nа) медь\nб) азот +']) expect(show(t)).toEqual(want);
    expect(show('1) Вода?\nа) H₂O\nб) CO₂\n2) Ион?\nа) Na+\nб) K+\nОтветы: 1-а, 2-б')).toEqual([['Вода?', '', '*H₂O', 'CO₂'], ['Ион?', '', 'Na+', '*K+']]);
    for (const t of ['1) Вода\n2) Газ\n3) Соль', '[1] Вода\n[2] Газ']) expect(parseList(t)).toBeNull();
  });
  it('reads the plainest way: a question, its answers line by line, an empty line', () => {
    const said = (t: string) => parseList(t)?.map((r) => `${r.text} ${r.answers.map((x) => (x.ok ? '*' : '') + x.text).join('|')}`);
    const two = ['Газ? *Гелий|Медь|Соль', 'Металл? Гелий|*Медь|Соль'];
    expect(said('1. Газ?\n*Гелий\nМедь\nСоль\n\n2. Металл?\nГелий\n*Медь\nСоль')).toEqual(two);
    expect(said('1. Газ?\n*Гелий\nМедь\nСоль\n2. Металл?\nГелий\n*Медь\nСоль')).toEqual(two);
    expect(said('Газ?\nГелий +\nМедь\nСоль\n\nМеталл?\nГелий\nМедь (верно)\nСоль')).toEqual(two);
    expect(said('Газ?\nГелий\nМедь\nСоль\nОтвет: Гелий\n\nМеталл?\nГелий\nМедь\nСоль\nОтвет: 2')).toEqual(two);
    expect(said('Газ?\nГелий\nМедь\nСоль\n\nМеталл?\nГелий\nМедь\nСоль')).toEqual(['Газ? Гелий|Медь|Соль', 'Металл? Гелий|Медь|Соль']);
    // Words with a meaning of two lines are a deck.
    expect(said('Вода\nH₂O\nЖидкость\n\nСоль\nNaCl\nБелый порошок')).toBeUndefined();
    expect(said('Вода\nH₂O\n\nСоль\nNaCl')).toBeUndefined();
  });
  it('reads answers in the line of the question, a list after a word, bold and crossed ones', () => {
    const said = (t: string) => parseQuiz(t).map((r) => `${r.text} ${r.answers.map((x) => (x.ok ? '*' : '') + x.text).join('|')}`), two = ['Газ? *Гелий|Медь', 'Металл? Гелий|*Медь'];
    expect(said('1. Газ? а) Гелий б) Медь\n2. Металл? а) Гелий б) Медь\nОтветы: 1-а, 2-б')).toEqual(two);
    expect(said('Газ? а) *Гелий б) Медь\nМеталл? а) Гелий б) *Медь')).toEqual(two);
    expect(said('Вопрос: Газ?\nВарианты: Гелий, Медь\nОтвет: Гелий\n\nВопрос: Металл?\nВарианты: Гелий, Медь\nОтвет: Медь')).toEqual(two);
    expect(said('1. Газ?\n**Гелий**\nМедь\n\n2. Металл?\nГелий\n**Медь**')).toEqual(two);
    expect(said('**1. Газ?**\nа) **Гелий**\nб) Медь\n\n**2. Металл?**\nа) Гелий\nб) **Медь**')).toEqual(two);
    expect(said('1. Газ?\n✅ Гелий\n❌ Медь\n\n2. Металл?\n❌ Гелий\n✅ Медь')).toEqual(two);
    expect(said('Вопрос 1\nГаз?\nГелий*\nМедь\n\nВопрос 2\nМеталл?\nГелий\nМедь*')).toEqual(two);
  });
  it('reads the GIFT format of Moodle', () => {
    const rows = parseQuiz('// банк\n$CATEGORY: Химия\n\n::В1:: Газ? {=Гелий#лёгкий ~Медь}\n\n::В2::[html]<p>Чётные?</p> {\n~%50%2\n~%50%4\n~%-100%3\n}\n\nФормула соли {=NaCl ~H\\=O ~HCl} верна.');
    expect(rows.map((r) => [r.text, r.answers.map((a) => (a.ok ? '*' : '') + a.text)])).toEqual([['Газ?', ['*Гелий', 'Медь']], ['Чётные?', ['*2', '*4', '3']], ['Формула соли ___ верна.', ['*NaCl', 'H=O', 'HCl']]]);
    expect(rows[0].answers[0].description).toBe('лёгкий');
    expect(parseQuiz('Формула {a=b}').length).toBe(1);
  });
  it('reads tables made for Kahoot and Quizizz: the right answers have a column with their numbers', () => {
    const want = [['Water?', '', '*H₂O', 'CO₂', 'O₂'], ['Noble gases?', '', '*He', '*Ne', 'N₂']];
    expect(show('Quiz template\t\t\n\tAdd questions, at least two answer alternatives\n\tQuestion - max 120 characters\tAnswer 1 - max 75 characters\tAnswer 2 - max 75 characters\tAnswer 3 - max 75 characters\tAnswer 4 - max 75 characters\tTime limit (sec) – 5, 10, 20 secs\tCorrect answer(s) - choose at least one\n1\tWater?\tH₂O\tCO₂\tO₂\t\t20\t1\n2\tNoble gases?\tHe\tNe\tN₂\t\t20\t1,2\n3\n4')).toEqual(want);
    expect(show('Question Text\tQuestion Type\tOption 1\tOption 2\tOption 3\tCorrect Answer\tTime in seconds\tImage Link\tAnswer explanation\nWater?\tMultiple Choice\tH₂O\tCO₂\tO₂\t1\t30\thttps://a.b/c.png\tTwo atoms')).toEqual([['Water?', 'Two atoms', '*H₂O', 'CO₂', 'O₂']]);
    expect(show('Вопрос;А;Б;В;Верный ответ\nВода?;CO₂;H₂O;O₂;Б')).toEqual([['Вода?', '', 'CO₂', '*H₂O', 'O₂']]);
    // The answer itself may stand there, a number too.
    expect(show('Вопрос\tВариант 1\tВариант 2\tВариант 3\tВерный ответ\n2 + 2?\t3\t4\t5\t4\n1 + 1?\t2\t3\t4\t2')).toEqual([['2 + 2?', '', '3', '*4', '5'], ['1 + 1?', '', '*2', '3', '4']]);
    expect(show('Вопрос\tВариант 1\tВариант 2\tВариант 3\tВерный ответ\nСоли?\tKBr\tO₂\tNaCl\tKBr; NaCl')).toEqual([['Соли?', '', '*KBr', 'O₂', '*NaCl']]);
  });
  it('reads lists of words that people have', () => {
    const cards = (t: string) => parseRows(t).map((r) => [r.name, r.description]), want = [['Колба', 'сосуд'], ['Тигель', 'чаша, стойкая к жару']];
    for (const t of ['1\tКолба\tсосуд\n2\tТигель\tчаша, стойкая к жару', 'Глоссарий\t\n\t\nТермин\tОпределение\nКолба\tсосуд\nТигель\tчаша, стойкая к жару', 'Колба: сосуд\nТигель: чаша, стойкая к жару', 'Колба = сосуд\nТигель = чаша, стойкая к жару', 'Колба\nсосуд\n\nТигель\nчаша, стойкая к жару']) expect(cards(t)).toEqual(want);
    // Numbers of the elements are not numbers of the rows.
    expect(cards('1\tВодород\n2\tГелий')).toEqual([['1', 'Водород'], ['2', 'Гелий']]);
    expect(cards('Закон: Ома, U = IR\nЗакон: Гука, F = kx')).toEqual([['Закон: Ома', 'U = IR'], ['Закон: Гука', 'F = kx']]);
    expect(cards('question\tвопрос\nanswer\tответ')).toHaveLength(2);
  });
  it('reads cards of several lines, labels, headings, arrows and wide spaces', () => {
    const cards = (t: string) => parseRows(t).map((r) => [r.name, r.description]), want = [['Вода', 'H₂O'], ['Соль', 'NaCl']];
    for (const t of ['Вода → H₂O\nСоль → NaCl', 'Вода -> H₂O\nСоль -> NaCl', 'Вода | H₂O\nСоль | NaCl', 'Вода :: H₂O\nСоль :: NaCl', 'Вода    H₂O\nСоль     NaCl', '**Вода:** H₂O\n**Соль:** NaCl',
      'Термин: Вода\nОпределение: H₂O\n\nТермин: Соль\nОпределение: NaCl', 'Q: Вода\nA: H₂O\nQ: Соль\nA: NaCl', '### Вода\nH₂O\n\n### Соль\nNaCl', '# Химия\n\n## Вода\n\nH₂O\n\n## Соль\n\nNaCl', '1. **Вода**\n   - H₂O\n2. **Соль**\n   - NaCl', 'Вещества, 8 класс\n\nВода — H₂O\nСоль — NaCl'])
      expect(cards(t), t).toEqual(want);
    expect(cards('Вода\nH₂O\nЖидкость\n\nСоль\nNaCl')).toEqual([['Вода', 'H₂O\nЖидкость'], ['Соль', 'NaCl']]);
    expect(cards('Алканы — насыщенные углеводороды\nс одинарными связями\nАлкены — с двойной связью')[0]).toEqual(['Алканы', 'насыщенные углеводороды с одинарными связями']);
    // Equations are names, not pairs; words one under another are words.
    expect(cards('2H₂ + O₂ → 2H₂O\nC + O₂ → CO₂')).toEqual([['2H₂ + O₂ → 2H₂O', ''], ['C + O₂ → CO₂', '']]);
    expect(cards('Вода\nСоль\nСпирт')).toHaveLength(3);
    // The remark about a row names its line in the text.
    expect(parseRows('Вода\nH₂O\nЖидкость\n\nСоль\nNaCl').map((r) => r.line)).toEqual([1, 5]);
  });
  it('leaves tables and lists of words alone', () => {
    for (const t of ['Формула воды?;*H₂O;CO₂', 'Экстракция — извлечение\nВозгонка — переход', 'Что это?\tКолба\tСтакан', 'Вопрос\nСтрока', '- раз\n- два']) expect(parseList(t)).toBeNull();
    expect(looksLikeQuiz('1. Соли?\nа) KBr\nб) O₂')).toBe(true);
  });
});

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
  it('knows columns of right answers, and answers right after the question', () => {
    expect(show('Вопрос\tВерный ответ\tНеверный 1\tНеверный 2\nЧто это?\tКолба\tСтакан\tВоронка')).toEqual([['Что это?', '', '', '*Колба', 'Стакан', 'Воронка']]);
    expect(show('Question\tCorrect\tWrong\nN is?\tNitrogen\tNeon')).toEqual([['N is?', '', '', '*Nitrogen', 'Neon']]);
    expect(show('Что это?\tКолба\tСтакан')).toEqual([['Что это?', '', '', 'Колба', 'Стакан']]);
    expect(show('Что это?\tx.png\t\tКолба\tСтакан')).toEqual([['Что это?', 'x.png', '', 'Колба', 'Стакан']]);
    expect(show('Что это?\tколба\t\t*Колба\tСтакан')).toEqual([['Что это?', 'колба', '', '*Колба', 'Стакан']]);
  });
  it('keeps the author’s line breaks and says when a long text lost its end', () => {
    expect(parseRows('Список\t"1. Очки\n2. Тяга"')[0].description).toBe('1. Очки\n2. Тяга');
    expect(parseRows(`${'а'.repeat(201)}\tб`)[0]).toMatchObject({name: 'а'.repeat(200), cut: true});
    expect(parseRows('а\tб')[0].cut).toBeUndefined();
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

describe('text files', () => {
  const table = 'Название\tОписание\nВоронка\tДля переливания\n';
  const read = (bytes: Uint8Array<ArrayBuffer>) => sheetRows(new File([bytes], 'table.txt'), new Map(), () => -1);
  const utf16 = (little: boolean) => { const v = new DataView(new ArrayBuffer(2 + table.length * 2)); ['\ufeff', ...table].forEach((c, i) => v.setUint16(i * 2, c.charCodeAt(0), little)); return new Uint8Array(v.buffer); };
  it('Unicode text of Excel, UTF-8 and windows-1251 are read alike', async () => {
    expect(await read(utf16(true))).toBe(table);
    expect(await read(utf16(false))).toBe(table);
    expect(await read(new TextEncoder().encode(table))).toBe(table);
    const old = (c: string) => { const n = c.charCodeAt(0); return n >= 0x410 && n <= 0x44f ? n - 0x350 : n; };
    expect(await read(Uint8Array.from(table, old))).toBe(table);
  });
});

describe('a table that the site has made', () => {
  const back = async (rows: (string | number)[][]) => sheetText(await readSheet(workbook(rows).buffer));
  it('brings the same cards back', async () => {
    const cards = [{name: 'Вода', description: 'H₂O: «жидкость», 18 < 20 & 1 > 0\nвторая строка', images: []}, {name: '=1+1', description: '007', images: []}, {name: 'Tab\tin', description: '  "quotes"  ', images: []}];
    expect(parseRows(await back(deckRows(cards, true))).map((r) => [r.name, r.description])).toEqual([['Вода', cards[0].description], ['=1+1', '007'], ['Tab in', '"quotes"']]);
  });
  it('keeps who has answered what in a game, with more questions than there are letters', async () => {
    const questions = Array.from({length: 30}, (_, i) => ({kind: 'test' as const, prompt: {text: `Вопрос ${i}?`}, correct: [1], options: [{text: 'медь'}, {text: 'азот'}, {image: '/img/a.webp'}]}));
    const rows = gameRows({questions, roster: [{name: 'Аня', avatar: 1, choices: questions.map(() => [1])}, {name: 'Во', avatar: 2, choices: questions.map((_, i) => (i ? [0, 2] : null))}]}, true);
    expect(rows.map((r) => r.slice(0, 4))).toEqual([['Игрок', 'Верно', '1. Вопрос 0?', '2. Вопрос 1?'], ['Аня', 30, '✓ азот', '✓ азот'], ['Во', 0, '', '✗ медь, Фото 3'], ['Ответили верно', '', 1, 1]]);
    const last = (await back(rows)).split('\n').map((l) => l.split('\t').at(-1)?.trim());
    expect(last).toEqual(['30. Вопрос 29?', '✓ азот', '✗ медь, Фото 3', '1']);
  });
  it('brings the same questions back', async () => {
    const q = testQuestion({id: 'a', text: 'Что тяжелее?', explanation: 'Плотность 13,6', answers: [testAnswer({text: 'Ртуть', ok: true, description: 'Hg'}), testAnswer({text: 'Вода'}), testAnswer({text: '1/2'})]});
    const [r, ...more] = parseQuiz(await back(quizRows([q], false)));
    expect(more).toEqual([]); expect(r).toMatchObject({text: q.text, explanation: q.explanation});
    expect(r.answers.map((a) => [a.text, a.ok])).toEqual([['Ртуть', true], ['Вода', false], ['1/2', false]]);
  });
});

it('takes the time of a question from its own column: that of Kahoot, of Quizizz and of the table of this site', () => {
  const of = (head: string, cell: string) => parseQuiz(`Question\tAnswer 1\tAnswer 2\t${head}\tCorrect answer\nFormula of water?\tH2O\tCO2\t${cell}\t1`)[0];
  expect(of('Time limit (sec) – 5, 10, 20, 30, 60, 90, 120, or 240 secs', '60')).toMatchObject({time: 60, answers: [{text: 'H2O', ok: true}, {text: 'CO2', ok: false}]});
  expect(of('Time in seconds', '45').time).toBe(45); expect(of('Time', '2').time).toBe(5); expect(of('Time', '')).not.toHaveProperty('time');
  const ru = parseQuiz('Вопрос\tФото\tПояснение\tСекунд\tВариант 1\tВариант 2\nСчёт?\t\t\t90\t*4\t5\nЦвет?\t\t\t\t*синий\tзелёный');
  expect(ru.map((r) => r.time)).toEqual([90, undefined]); expect(ru[1].answers.map((a) => a.text)).toEqual(['синий', 'зелёный']);
});

describe('a table that the site gives comes back whole', () => {
  const table = (rows: string[][]) => rows.map((r) => r.join('\t')).join('\n');
  it('reads photos in place of answers and descriptions of answers', () => {
    const [words, photos] = parseQuiz(table([['Вопрос', 'Фото', 'Пояснение', 'Секунд', 'Вариант 1', 'Вариант 2', 'Вариант 3', 'О варианте 1', 'О варианте 2', 'О варианте 3'],
      ['Кислота?', '', '', '90', '*Соляная', 'Серная', '', 'HCl', '', ''], ['Где бюретка?', '', '', '', 'https://a.b/1.webp', '*https://a.b/2.webp', '', 'Пипетка', 'Бюретка', '']]));
    expect(words).toMatchObject({time: 90, answers: [{text: 'Соляная', ok: true, description: 'HCl'}, {text: 'Серная', ok: false, description: ''}]}); expect(words.photos).toBeUndefined();
    expect(photos).toMatchObject({photos: true, answers: [{text: '', image: 'https://a.b/1.webp', ok: false, description: 'Пипетка'}, {image: 'https://a.b/2.webp', ok: true, description: 'Бюретка'}]});
  });
  it('leaves words when a picture has slipped over the answers', () => {
    const [q] = parseQuiz(table([['Question', 'Photo', 'Answer 1', 'Answer 2', 'Answer 3'], ['What?', '', '*A', 'B', 'Excel-2-5-image1.png']]));
    expect(q.answers.map((a) => a.text)).toEqual(['A', 'B']); expect(q.photos).toBeUndefined();
  });
  it('takes links that are not pictures as words', () => { expect(parseQuiz(table([['Question', 'Answer 1', 'Answer 2'], ['Which site?', '*https://a.b/', 'https://c.d/']]))[0].answers[0].text).toBe('https://a.b/'); });
  it('knows where pictures may be answers', () => { expect(answerColumns([['Question', 'Photo', 'Answer 1', 'Answer 2']])).toEqual([2, 3]); expect(answerColumns([['What?', '', '', '*a', 'b']])[0]).toBe(3); });
});
