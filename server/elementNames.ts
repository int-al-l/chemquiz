import questions from '../data/element-names.json' with {type: 'json'};

const topics: Record<string, {ru: string; en: string}> = {
  places: {ru: 'География названий', en: 'Places on the map'},
  people: {ru: 'Люди и лаборатории', en: 'People and laboratories'},
  words: {ru: 'Языковые загадки', en: 'Word puzzles'},
  metals: {ru: 'Руды и металлы', en: 'Ores and metals'},
  lab: {ru: 'История открытий', en: 'Stories of discovery'},
  myths: {ru: 'Мифы и космос', en: 'Myths and space'},
  chgk: {ru: 'По мотивам «Что? Где? Когда?»', en: 'Inspired by What? Where? When?'},
};

const byId = new Map(questions.map(q => [q.id, q]));
export function elementNameText(id: string, ru: boolean) {
  const q = byId.get(id);
  if (!q) return;
  const lang = ru ? 'ru' : 'en';
  const {name, description, note, wrong} = q[lang];
  const round = q.topic === 'chgk' ? q.topic : undefined;
  return {name, description, topic: topics[q.topic][lang], lesson: {note, wrong, ref: q.ref, url: q.url, easy: q.easy, round}};
}

export const elementNames = {
  id: 'element-names', name: 'How the elements got their names', icon: 3,
  cards: questions.map(({id, en, topic}) => ({id, name: en.name, description: en.description, topic: topics[topic].en})),
};
