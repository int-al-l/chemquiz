import scenarios from '../data/safety.json' with {type: 'json'};
import signs from '../data/ghs.json' with {type: 'json'};

const topics: Record<string, {ru: string; en: string}> = {
  prep: {ru: 'До начала работы', en: 'Before you start'},
  hood: {ru: 'Вытяжной шкаф и рабочее место', en: 'Fume hood and work area'},
  handling: {ru: 'Реактивы и посуда', en: 'Reagents and glassware'},
  heat: {ru: 'Нагревание и реакции', en: 'Heating and reactions'},
  incident: {ru: 'Аварийные ситуации и отходы', en: 'Emergencies and waste'},
  ghs: {ru: 'Знаки опасности', en: 'Hazard pictograms'},
};

const pictograms = signs.map(c => ({...c, topic: 'ghs'}));
const items = new Map([...scenarios, ...pictograms].map((c) => [c.id, c]));
export function safetyText(id: string, ru: boolean) {
  const c = items.get(id);
  if (!c) return;
  const lang = ru ? 'ru' : 'en';
  const {name, description, note, ...options} = c[lang];
  const topic = topics[c.topic][lang];
  const citation = c.topic === 'ghs' ? {
    ref: id.toUpperCase() + (ru ? ' · ГОСТ 31340–2022, табл. В.1' : ' · GOST 31340–2022, table В.1'),
    url: 'https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/13/gost_31340-2022_mezhgosudarstvennyy_standart.html#Par1515',
  } : {};
  return {name, description, topic, lesson: {note, ...options, ...citation}};
}

export const safetyDecks = [
  {id: 'safety-ru', name: 'Chemical lab safety', icon: 21,
    cards: scenarios.map(({id, en, topic}) => ({id, name: en.name, description: en.description, topic: topics[topic].en}))},
  {id: 'ghs', name: 'Chemical hazard pictograms', icon: 22,
    cards: signs.map(({id, en}) => ({id, name: en.name, description: en.description, topic: topics.ghs.en, images: ['/img/' + id + '.webp']}))},
];
