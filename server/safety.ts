import scenarios from '../data/safety.json' with {type: 'json'};
import signs from '../data/ghs.json' with {type: 'json'};

const topics: Record<string, {ru: string; en: string}> = {
  prep: {ru: 'До начала работы', en: 'Before you start'},
  hood: {ru: 'Вытяжной шкаф и рабочее место', en: 'Fume hood and work area'},
  handling: {ru: 'Реактивы и посуда', en: 'Reagents and glassware'},
  heat: {ru: 'Нагревание и реакции', en: 'Heating and reactions'},
  incident: {ru: 'Аварийные ситуации и отходы', en: 'Emergencies and waste'},
  sds: {ru: 'Паспорт безопасности', en: 'Safety data sheet'},
  ghs: {ru: 'Знаки опасности', en: 'Hazard pictograms'},
};

// Each exercise points to the relevant clause. The MSU instructions are a local example.
const msu = 'https://www.chem.msu.ru/img/docs/bezopas/instr/14-instruktsiya-po-tehnike-bezopasnosti-dlya-studentov--aspirantov--sotrudnikov-i-stazherov.pdf';
const fireRules = 'https://www.consultant.ru/document/cons_doc_LAW_363263/';
// Paragraph anchors in the linked editions of the regulations.
const labourAnchors: Record<string, number> = {
  43: 100144, 45: 100147, 47: 100149, 48: 100150, 52: 100157, 54: 100160, 56: 100165,
  60: 100172, 61: 100173, 64: 100178, 66: 100182, 67: 100184, 72: 100189, 74: 100192,
  75: 100193, 76: 100194, 77: 100197, 83: 100206, 93: 100225, 100: 100240,
};
function reference(source: string, clause: string, ru: boolean) {
  const section = ru ? (clause.includes('–') ? 'пп. ' : 'п. ') : (clause.includes('–') ? '§§ ' : '§ ');
  const first = clause.split('–')[0];
  switch (source) {
    case 'work':
      return {ref: (ru ? 'Приказ Минтруда России № 834н, ' : 'Russian Ministry of Labour Order 834n, ') + section + clause,
        url: 'https://www.consultant.ru/document/cons_doc_LAW_371869/104e539f76c41a9c2b46d3c6d1a64a906085cc2c/#dst' + labourAnchors[first]};
    case 'msu': {
      const page = Number(first) >= 23 ? 12 : Number(first) >= 16 ? 11 : 10;
      return {ref: (ru ? 'Инструкция химфака МГУ, ' : 'MSU Faculty of Chemistry lab rules, ') + section + clause + (ru ? ', с. ' : ', p. ') + page,
        url: msu + '#page=' + page};
    }
    case 'fire':
    case 'labfire':
      return {ref: (ru ? 'Постановление Правительства РФ № 1479, ' : 'Russian Government Resolution 1479, ') + section + clause,
        url: fireRules + (source === 'fire' ? 'b11c1bbb813db6f4226f2a435e143d8a55401128/#dst100012'
          : '2ae3266f2aa987ceaf71d5917c618992c0129b15/#dst' + (first === '89' ? 100257 : 100259))};
    case 'sds':
      return {ref: (ru ? 'ГОСТ 30333–2007, п. 4.1.1, раздел ' : 'GOST 30333–2007, § 4.1.1, section ') + clause,
        url: 'https://meganorm.ru/Data2/1/4293833/4293833225.htm#i53117'};
    case 'ghs':
      return {ref: clause.toUpperCase() + (ru ? ' · ГОСТ 31340–2022, табл. В.1' : ' · GOST 31340–2022, table В.1'),
        url: 'https://meganorm.ru/mega_doc/norm/gost_gosudarstvennyj-standart/13/gost_31340-2022_mezhgosudarstvennyy_standart.html#Par1515'};
    default: throw new Error('Unknown safety reference ' + source);
  }
}

const pictograms = signs.map((c) => ({...c, topic: 'ghs', source: 'ghs', clause: c.id}));
const items = new Map([...scenarios, ...pictograms].map((c) => [c.id, c]));
export function safetyText(id: string, ru: boolean) {
  const c = items.get(id);
  if (!c) return;
  const lang = ru ? 'ru' : 'en';
  const {name, description, note, ...options} = c[lang];
  const topic = topics[c.topic][lang];
  const citation = reference(c.source, c.clause, ru);
  return {name, description, topic, lesson: {note, ...options, ...citation}};
}

export const safetyDecks = [
  {id: 'safety-ru', name: 'Chemical lab safety in Russia', icon: 21,
    cards: scenarios.map(({id, en, topic}) => ({id, name: en.name, description: en.description, topic: topics[topic].en}))},
  {id: 'ghs', name: 'Chemical hazard pictograms', icon: 22,
    cards: signs.map(({id, en}) => ({id, name: en.name, description: en.description, topic: topics.ghs.en, images: ['/img/' + id + '.webp']}))},
];
