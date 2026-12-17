import {elementNameText} from './elementNames.ts';
import {safetyText} from './safety.ts';
import lab from '../data/lab.ru.json' with {type: 'json'};

import catalog from '../data/decks.json' with {type: 'json'};

const decks = new Map([
  ['lab-glassware', 'Лабораторная посуда и оборудование'],
  ['safety-ru', 'Техника безопасности в химической лаборатории'],
  ['ghs', 'Знаки опасности на этикетках реактивов'],
  ['element-names', 'Происхождение названий элементов'],
  ['irregular-verbs', 'Неправильные глаголы английского языка'],
  ['world-capitals', 'Столицы мира'],
]);

const topics = new Map([
  ['Flasks & vessels', 'Колбы и сосуды'],
  ['Condensers', 'Холодильники'],
  ['Funnels & filtration', 'Воронки и фильтрование'],
  ['Adapters', 'Переходники и насадки'],
  ['Distillation', 'Перегонка'],
  ['Vacuum & Schlenk', 'Вакуум и линия Шленка'],
  ['Chromatography', 'Хроматография'],
  ['Stoppers & stopcocks', 'Пробки и краны'],
  ['Tubes, vials & dishes', 'Пробирки, виалы и чашки'],
  ['Measuring', 'Измерения'],
  ['Heating, stirring & support', 'Нагревание, перемешивание и крепление'],
  ['Bench tools & safety', 'Инструменты и средства защиты'],
  ['Instruments', 'Приборы'],
]);

for (const d of catalog.decks) {
  const translated = topics.get(d.name);
  if (translated && d.folder === 'lab-glassware') decks.set(d.id, translated);
}

export function localFolder<T extends {id: string; name: string}>(f: T, ru: boolean) {
  const name = deckName(f, ru), otherName = deckName(f, !ru);
  return {...f, name, ...(otherName !== name && {otherName})};
}

// The English verb forms are the subject of the exercise in both languages.
const cards = new Map(Object.entries(lab));
const capitals = [
  ['argentina', 'Аргентина', 'Буэнос-Айрес'], ['australia', 'Австралия', 'Канберра'],
  ['austria', 'Австрия', 'Вена'], ['brazil', 'Бразилия', 'Бразилиа'],
  ['canada', 'Канада', 'Оттава'], ['china', 'Китай', 'Пекин'],
  ['czechia', 'Чехия', 'Прага'], ['egypt', 'Египет', 'Каир'],
  ['finland', 'Финляндия', 'Хельсинки'], ['france', 'Франция', 'Париж'],
  ['germany', 'Германия', 'Берлин'], ['greece', 'Греция', 'Афины'],
  ['hungary', 'Венгрия', 'Будапешт'], ['india', 'Индия', 'Нью-Дели'],
  ['italy', 'Италия', 'Рим'], ['japan', 'Япония', 'Токио'],
  ['kenya', 'Кения', 'Найроби'], ['mexico', 'Мексика', 'Мехико'],
  ['norway', 'Норвегия', 'Осло'], ['poland', 'Польша', 'Варшава'],
  ['portugal', 'Португалия', 'Лиссабон'], ['spain', 'Испания', 'Мадрид'],
  ['sweden', 'Швеция', 'Стокгольм'], ['turkey', 'Турция', 'Анкара'],
];
for (const [id, name, description] of capitals) cards.set('capital-' + id, {name, description});
cards.set('verb-get', {name: 'get', description: 'got, got (в США также gotten)'});

// Translate only built-in IDs. User cards (including editable copies) have their own UUIDs.
// The same IDs, images, positions and review schedule are shared by both languages.
export function deckName(deck: {id: string; name: string}, ru: boolean) {
  return ru ? decks.get(deck.id) ?? deck.name : deck.name;
}

export function localCard<T extends {id: string; name: string; description: string; topic?: string}>(card: T, ru: boolean): T {
  const lesson = safetyText(card.id, ru) ?? elementNameText(card.id, ru);
  if (lesson) return {...card, ...lesson};
  const text = ru && cards.get(card.id);
  if (!text) return card;
  return {...card, ...text, ...(card.topic && {topic: topics.get(card.topic) ?? card.topic})};
}

export function libraryCard<T extends {id: string; name: string; description: string; topic: string}>(card: T, ru: boolean) {
  return {...localCard(card, ru), otherName: localCard(card, !ru).name};
}
