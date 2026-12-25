// The examples of the import guides. A test reads every one of them, so that a guide never shows what the window would not understand.
type Tr = (en: string, ru: string) => string;
export interface Example {name: string; text: string; /** A part shown as highlighted in Word. */ look?: string}

export const testExamples = (tr: Tr): Example[] => {
  const q = tr('Formula of water?', 'Формула воды?'), a = tr('a', 'а'), b = tr('b', 'б');
  return [
    {name: tr('A star', 'Звёздочка'), text: `1. ${q}\n${a}) *H₂O\n${b}) CO₂`},
    {name: tr('Plus and minus', 'Плюс и минус'), text: `${q}\n+ H₂O\n− CO₂`},
    {name: tr('Answers at the end', 'Ответы в конце'), text: `1. ${q}\n${a}) H₂O  ${b}) CO₂\n${tr('Answers', 'Ответы')}: 1-${a}`},
    {name: tr('Highlight in .docx', 'Выделение в .docx'), text: `1. ${q}\n${a}) H₂O\n${b}) CO₂`, look: 'H₂O'},
  ];
};
export const listExamples = (tr: Tr): Example[] => {
  const water = tr('Water', 'Вода'), salt = tr('Salt', 'Соль');
  return [
    {name: tr('With a dash', 'Через тире'), text: `${water} — H₂O\n${salt} — NaCl`},
    {name: tr('With a colon', 'Через двоеточие'), text: `${water}: H₂O\n${salt}: NaCl`},
    {name: tr('With numbers', 'С номерами'), text: `1. ${water} — H₂O\n2. ${salt} — NaCl`},
    {name: tr('On two lines', 'В две строки'), text: `${water}\nH₂O\n\n${salt}\nNaCl`},
  ];
};
