import {describe, expect, it} from 'vitest';
import {brief, canAsk, draftQuiz, questionsOf, FORMS} from '../shared/fromDecks.ts';
import type {Plan} from '../shared/fromDecks.ts';
import {GAP, hideName, sameWord, tells} from '../shared/hideName.ts';
import type {Card} from '../shared/quiz.ts';
import {problemOf} from '../shared/test.ts';
import {toDeck} from '../shared/toDeck.ts';

describe('a gap in place of the name', () => {
  const flasks = ['Круглодонная колба', 'Мерная колба', 'Колба Бунзена', 'Химический стакан', 'Коническая колба (Эрленмейера)'], but = (n: string) => flasks.filter((x) => x !== n);
  const hide = (name: string, text: string) => hideName(text, name, but(name));
  it('takes out the whole name in any form', () => {
    expect(hide('Круглодонная колба', 'В круглодонной колбе проводят реакции. Округлое дно помогает.')).toBe('В ______ проводят реакции. Округлое дно помогает.');
    expect(hide('Мерная колба', 'Раствор готовят в мерных колбах, а не в стакане')).toBe('Раствор готовят в ______, а не в стакане');
    expect(hide('Коническая колба (Эрленмейера)', 'У колбы Эрленмейера широкое дно, колбу легко покачивать')).toBe('У ______ широкое дно, колбу легко покачивать');
    expect(hideName('An Erlenmeyer flask has a wide, flat base.', 'Erlenmeyer flask', ['Dewar flask'])).toBe('An ______ has a wide, flat base.');
  });
  it('leaves common words, and takes the main word that no other card has', () => {
    expect(hide('Колба Бунзена', 'Толстостенная коническая колба с боковым отводом')).toBe('Толстостенная коническая колба с боковым отводом');
    expect(hideName('В лаборатории шприцем отбирают и дозируют жидкости', 'Шприц', ['Бюретка'])).toBe('В лаборатории ______ отбирают и дозируют жидкости');
    expect(hideName('За счёт давления паров растворитель остаётся жидким', 'Пробирка для реакций под давлением', flasks)).toBe('За счёт давления паров растворитель остаётся жидким');
    expect(hideName('Кристаллизатор — широкая стеклянная чаша', 'Кристаллизатор', flasks)).toBe('______ — широкая стеклянная чаша');
  });
  it('does not touch two or three words: they are the answer itself', () => {
    expect(hideName('became, become', 'become', ['come'])).toBe('became, become');
    expect(hideName('Бразилиа', 'Бразилия', ['Чили'])).toBe('Бразилиа');
    expect(hideName('Кислотность раствора показывает pH среды', 'pH', [])).toBe('Кислотность раствора показывает ______ среды');
  });
  it('knows forms of one word', () => {
    for (const [a, b] of [['воронка', 'воронок'], ['двугорлая', 'двугорлыми'], ['колба', 'колбой'], ['flask', 'flasks']]) expect(sameWord(a, b), a).toBe(true);
    for (const [a, b] of [['реактор', 'реактивов'], ['колба', 'кольцо'], ['кран', 'край']]) expect(sameWord(a, b), a).toBe(false);
    expect(tells(GAP)).toBe(false); expect(tells(`${GAP} — чаша`)).toBe(true);
  });
});

describe('a quiz from decks', () => {
  const words = {what: 'What is this?', find: (n: string) => `Find: ${n}`};
  const card = (id: string, name: string, description: string, pic = true): Card => ({id, name, description, images: pic ? [`/img/${id}.webp`] : []});
  const deck = [card('a', 'Круглодонная колба', 'Проводят реакции и перегоняют жидкости'), card('b', 'Двугорлая круглодонная колба', 'Холодильник и термометр вставляют вместе'), card('c', 'Трёхгорлая круглодонная колба', 'Три насадки вставляют вместе'),
    card('d', 'Четырёхгорлая круглодонная колба', 'Четыре насадки вставляют вместе'), card('e', 'Химический стакан', 'Цилиндр с носиком, в нём смешивают'), card('f', 'Бюретка', 'Из неё титруют по каплям'), card('g', 'Пинцет', 'Им берут мелкие предметы')];
  const make = (o: Partial<Plan> = {}, list = [deck]) => draftQuiz(list, {forms: ['photo'], size: 4, near: true, words, seed: 7, ...o});
  it('makes every form, all of them ready to play', () => {
    for (const form of FORMS) for (const size of [2, 3, 4, 5, 6]) {
      const list = make({forms: [form], size});
      expect(list).toHaveLength(7);
      for (const {question: q} of list) { expect(problemOf(q)).toBeNull(); expect(q.answers).toHaveLength(size); expect(q.answers.filter((a) => a.ok)).toHaveLength(1); }
    }
    const [q] = make({forms: ['about']});
    expect(q.question).toMatchObject({text: 'Круглодонная колба', image: '', photos: false}); expect(q.question.answers.find((a) => a.ok)!.text).toBe('Проводят реакции и перегоняют жидкости');
  });
  it('takes similar cards for wrong answers', () => {
    const wrong = make().find((x) => x.card.id === 'a')!.wrong.map((w) => 'card' in w && w.card);
    expect(wrong.sort()).toEqual(['b', 'c', 'd']);
  });
  it('gives several forms in turn and goes past a form the card has nothing for', () => {
    expect(make({forms: ['photo', 'about']}).map((x) => x.form)).toEqual(['photo', 'about', 'photo', 'about', 'photo', 'about', 'photo']);
    const list = deck.map((c, i) => (i === 2 ? {...c, images: []} : c));
    expect(make({forms: ['photo', 'about']}, [list]).map((x) => x.form)).toEqual(['photo', 'about', 'about', 'about', 'photo', 'about', 'photo']);
    expect(canAsk(list[2], list, 'photo')).toBe(false);
  });
  it('stays the same while the person looks at it, whatever else they change', () => {
    const texts = (o: Partial<Plan>) => make(o).map((x) => [x.card.id, x.question]);
    expect(texts({})).toEqual(texts({}));
    const all = texts({forms: ['photo', 'about']}), less = texts({forms: ['photo', 'about'], dropped: new Set(['b'])});
    expect(less).toEqual(all.filter(([id]) => id !== 'b'));
    expect(make({only: new Set(['c', 'f'])}).map((x) => x.card.id)).toEqual(['c', 'f']);
  });
  it('puts another card or own words in place of a wrong answer', () => {
    const [was] = make(), [now] = make({swaps: {a: {0: {card: 'g'}, 2: {own: 'Реторта'}}}});
    expect(now.wrong[0]).toEqual({card: 'g'}); expect(now.wrong[1]).toEqual(was.wrong[1]);
    const texts = now.question.answers.map((a) => a.text);
    expect(texts).toContain('Пинцет'); expect(texts).toContain('Реторта'); expect(new Set(texts).size).toBe(4); expect(problemOf(now.question)).toBeNull();
    now.places.forEach((at, i) => { if (at < 0) expect(now.question.answers[i].ok).toBe(true); });
    // A card put by hand does not come a second time.
    expect(make({swaps: {a: {0: {card: (was.wrong[1] as {card: string}).card}}}})[0].question.answers.map((a) => a.text)).toHaveLength(4);
    expect(new Set(make({swaps: {a: {0: {card: (was.wrong[1] as {card: string}).card}}}})[0].question.answers.map((a) => a.text)).size).toBe(4);
  });
  it('takes no more questions than a quiz holds, in the order of the deck', () => {
    const big = Array.from({length: 300}, (_, i) => card(`n${i}`, `Вещество номер ${i}`, `Описание под номером ${i} целиком`));
    const list = make({most: 50}, [big]); expect(list).toHaveLength(50);
    const at = list.map((x) => big.indexOf(x.card)); expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(make({}, [big])).toHaveLength(200);
  });
  it('shortens a description that stands in an answer', () => {
    expect(brief('Короткое описание.')).toBe('Короткое описание');
    expect(brief(`Первое предложение. ${'Второе длинное '.repeat(8)}`)).toBe('Первое предложение');
    const long = brief('Описание без точек которое никак не помещается в один вариант ответа потому что оно слишком длинное для кнопки');
    expect(long.length).toBeLessThanOrEqual(80); expect(long.endsWith('…')).toBe(true);
  });
  it('brings a quiz back from the deck that was made of it', () => {
    const quiz = ['Московий', 'Нихоний', 'Полоний', 'Галлий'].map((n, i) => ({id: String(i), text: `В честь чего назвали ${n}?`, image: '', photos: false, missing: '', explanation: `Пояснение про ${n}. ${'Подробности. '.repeat(20)}`.trim(), answers: ['Город', 'Страна', 'Река', 'Гора'].map((a, k) => ({text: `${a} ${i}`, image: '', description: '', ok: k === 0}))}));
    const back = questionsOf(make({forms: ['about']}, [toDeck(quiz).map((c, i) => ({...c, id: `x${i}`}))]), () => 'new');
    expect(back).toHaveLength(4);
    back.forEach((q, i) => { expect(problemOf(q)).toBeNull(); expect(q.text).toBe(quiz[i].text); expect(q.explanation).toBe(quiz[i].explanation); expect(q.answers.find((a) => a.ok)!.text).toBe(`Город ${i}`); });
  });
});
