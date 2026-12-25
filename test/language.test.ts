import {describe, expect, it} from 'vitest';
import {labels, preferredLanguage} from '../client/src/language.ts';
import {latin, matches} from '../client/src/api.ts';
import {deckName, libraryCard, localCard} from '../server/catalog.ts';
import {makeQuiz} from '../shared/quiz.ts';
import catalog from '../data/decks.json';
import lab from '../data/lab.ru.json';

describe('language selection and labels', () => {
  it('respects explicit choices and ignores invalid stored values', () => {
    expect(preferredLanguage(null, 'ru-RU')).toBe('ru');
    expect(preferredLanguage(null, 'en-GB')).toBe('en');
    expect(preferredLanguage('ru', 'en-US')).toBe('ru');
    expect(preferredLanguage('en', 'ru')).toBe('en');
    expect(preferredLanguage('unknown', 'ru')).toBe('ru');
  });

  it('uses the right case and plural forms, including 11–14', () => {
    // The number does not part from its word at the end of a line.
    expect(labels('ru').cards(5)).toBe('5\u00a0карточек');
    const plain = (f: (n: number, acc?: boolean) => string) => (n: number, acc?: boolean) => f(n, acc).replace('\u00a0', ' ');
    const cards = plain(labels('ru').cards), decks = plain(labels('ru').decks);
    expect([0, 1, 2, 5, 11, 12, 14, 21, 22, 111].map((n) => cards(n))).toEqual([
      '0 карточек', '1 карточка', '2 карточки', '5 карточек', '11 карточек', '12 карточек',
      '14 карточек', '21 карточка', '22 карточки', '111 карточек',
    ]);
    expect(cards(21, true)).toBe('21 карточку');
    expect(decks(21, true)).toBe('21 колоду');
    expect(decks(24)).toBe('24 колоды');
    expect(decks(114)).toBe('114 колод');
    expect(plain(labels('en').cards)(21, true)).toBe('21 cards');
  });

  it('accepts е and ё and leaves raw server messages intact for a language change', () => {
    expect(matches('Ёршик для пробирок', 'ерш')).toBe(true);
    expect(matches('Воронка Бюхнера', 'buchner', 'Büchner funnel')).toBe(true);
    expect(matches('Насадка Дина — Старка', 'дина-старка')).toBe(true);
    expect(matches('Аллонж «паук»', 'паук')).toBe(true);
    expect([matches('Вода H₂O', 'h2o'), matches('Fe³⁺', 'fe3+'), matches('Дихлорметан', 'метан'), matches('Дихлорметан', 'мет')]).toEqual([true, true, true, false]);
    expect([matches('Колбы и сосуды', 'rjk,s'), matches('Irregular verbs', 'мукиы'), matches('Колбы', 'rj')]).toEqual([true, true, false]);
    expect(matches('Лабораторная посуда и оборудование', 'lab', 'Lab glassware')).toBe(true);
    expect(matches('Колба', 'олба')).toBe(false);
    const error = new Error('Name is taken');
    expect(labels('ru').errorText(error)).toBe('Это имя уже занято');
    expect(labels('en').errorText(error)).toBe('Name is taken');
  });
});

describe('built-in decks', () => {
  const {decks} = catalog;
  const glass = {cards: decks.filter((d) => d.folder === 'lab-glassware').flatMap((d) => d.cards)};
  const originals = glass.cards.map((c) => ({...c, images: 'images' in c && Array.isArray(c.images) ? c.images : []}));
  const ru = originals.map((c) => localCard(c, true));

  it('covers exactly the catalog and gives every card a distinct Russian name', () => {
    expect(Object.keys(lab).sort()).toEqual(glass.cards.map((c) => c.id).sort());
    expect(new Set(ru.map((c) => c.name.toLowerCase().replaceAll('ё', 'е'))).size).toBe(ru.length);
    for (const [i, card] of ru.entries()) {
      expect(card).toMatchObject({id: originals[i].id, images: originals[i].images});
      for (const text of [card.name, card.description, card.topic]) expect(text).toMatch(/[а-яё]/i);
      expect(localCard(originals[i], false)).toEqual(originals[i]);
      expect(libraryCard(originals[i], true).otherName).toBe(originals[i].name);
      expect(libraryCard(originals[i], false).otherName).toBe(card.name);
    }
    expect(new Set(ru.map((c) => c.topic)).size).toBe(new Set(glass.cards.map((c) => c.topic)).size);
  });

  it('keeps quiz prompts, options and answers tied to the same objects', () => {
    const byId = new Map(ru.map((c) => [c.id, c]));
    for (const mode of ['name', 'find'] as const) {
      for (const q of makeQuiz([ru], mode, ru.length)) {
        const card = byId.get(q.cardId)!;
        expect(q.options).toHaveLength(4);
        expect(q.options[q.correct].cardId).toBe(card.id);
        if (mode === 'find') expect(q.prompt.text).toBe(card.name);
        else expect(q.options.map((o) => o.text)).toEqual(q.options.map((o) => byId.get(o.cardId)!.name));
      }
    }
  });

  it('localizes capitals and deck names, keeping English verb forms for practice', () => {
    for (const d of decks) expect(deckName(d, true)).toMatch(/[а-яё]/i);
    for (const c of decks.find((d) => d.id === 'world-capitals')!.cards) {
      expect(localCard(c, true).name).toMatch(/[а-яё]/i);
      expect(localCard(c, true).description).toMatch(/[а-яё]/i);
    }
    const verbs = decks.find((d) => d.id === 'irregular-verbs')!;
    expect(localCard(verbs.cards[0], true)).toMatchObject({name: 'be', description: 'was, were; been'});
  });
});

it('a code typed on a Russian keyboard: the same letters by sight on a phone, the same keys on a computer', () => {
  expect(latin('27МХNN', true)).toBe('27mxNN'); expect(latin('9кпв3ц', false)).toBe('9rgd3w'); expect(latin('9KGD3W', false)).toBe('9KGD3W');
});
