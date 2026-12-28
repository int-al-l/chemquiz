// Chemical formulas typed on a keyboard: H2SO4 is offered as H₂SO₄, Ca2+ as Ca²⁺, 10^-3 as 10⁻³. Nothing is changed without the person's click.
const map = (from: string, to: string) => { const m = new Map([...from].map((c, i) => [c, [...to][i]!])); return (s: string) => [...s].map((c) => m.get(c) ?? c).join(''); };
export const low = map('0123456789', '₀₁₂₃₄₅₆₇₈₉'), high = map('0123456789+-−–', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻⁻');

// Without Uuo and the like. Two letters come first: Co is cobalt, CO is carbon and oxygen.
const ELEMENT = '(?:A[cglmrstu]|B[aehikr]|C[adeflmnorsu]|D[bsy]|E[rsu]|F[elmr]|G[ade]|H[efgos]|I[nr]|Kr|L[airuv]|M[cdgnot]|N[abdehiop]|O[gs]|P[abdmortu]|R[abefghnu]|S[bcegimnr]|T[abceihlms]|Xe|Yb|Z[nr]|[BCFHIKNOPSUVWY])';
const GROUP = `(?:${ELEMENT}\\d{0,2}|\\((?:${ELEMENT}\\d{0,2})+\\)\\d{0,2})`;
const FORMULA = new RegExp(`(^|[^\\p{L}\\p{N}₀-₉⁰-⁹.,^_/\\\\])(\\d{0,2})((?:\\[(?:${GROUP})+\\]\\d{0,2}|${GROUP})+)(?:( ?|\\^)([2-9]?[+\\-−–]|[+\\-−–][2-9]))?(?![\\p{L}\\p{N}^_/\\\\])`, 'gu');
/** One element with a number is a formula only for these: «B12», «C4» and «K2» are something else. */
const SIMPLE = new Set(['H2', 'O2', 'O3', 'N2', 'F2', 'Cl2', 'Br2', 'I2', 'P4', 'S8', 'D2']);
/** Looks like a formula and is not. */
const OTHER = /^(PS[1-6]|USB?\d|SOS\d*|CSS\d|I2C|COP\d+|UN\d+|IP\d+|BIOS\d*|OS\d+|HI\d|NBC\d|CNN\d|SW\d|NW\d)$/;
/** Ions whose charge is typed right after the last number: SO42- is SO₄²⁻. */
const CHARGES: Record<string, string> = {SO4: '2-', SO3: '2-', CO3: '2-', SiO3: '2-', CrO4: '2-', Cr2O7: '2-', S2O3: '2-', C2O4: '2-', HPO4: '2-', MnO4: '2-', PO4: '3-', PO3: '3-', AsO4: '3-'};
/** Ions with a single charge: «K+» is one, «A+» and «B-» are marks. */
const SINGLE = /^(?:H|Li|Na|K|Rb|Cs|Ag|Cu|Tl|NH4|H3O|F|Cl|Br|I|OH|CN|SCN|NCS|HS|NO[23]|ClO[2-4]?|BrO3|IO[34]|MnO4|H2PO4|HCO3|HSO[34]|CH3COO|HCOO|BF4|PF6|AlO2|\[.+\])$/;
/** Russian letters that look like Latin ones: «Н2О» typed in the Russian layout. */
const latin = map('АВЕКМНОРСТХаеорсху', 'ABEKMHOPCTXaeopcxy');
const ALIKE = /(^|[^\p{L}\p{N}])(\d{0,2}[АВЕКМНОРСТХаеорсхуA-Za-z\d()[\]]*\d[АВЕКМНОРСТХаеорсхуA-Za-z\d()[\]]*)(?![\p{L}\p{N}])/gu;
/** Capitals and a number are often a room or a group; only these are taken for a formula. */
const RUSSIAN = new Set('H2 O2 O3 H2O H2O2 CO2 CO3 HCO3 H2CO3 K2O K2CO3 KHCO3 PH3 PO4 P2O3 P2O5 H3PO4 H2PO4 HPO4 K3PO4 K2HPO4 KH2PO4 H3BO3 B2O3 CH4 CH3 C2H2 C2H4 C2H6 C3H8 C6H6 CH3OH C2H5OH CH3COOH C6H12O6 CO(OH)2 B(OH)3 KO2 K2O2'.split(' '));
const fromRussian = (all: string, before: string, s: string) => {
  const t = latin(s); if (t === s) return all;
  const mixed = /[A-Za-z]/.test(s), small = /[а-я]/.test(s);
  return (mixed || small ? new RegExp(`^\\d{0,2}(?:${GROUP}|\\[(?:${GROUP})+\\])+$`, 'u').test(t) && t.replace(FORMULA, formula) !== t : RUSSIAN.has(t.replace(/^\d+(?=[A-Z])/, ''))) ? before + t : all;
};

const parts = (body: string) => [...body.matchAll(new RegExp(ELEMENT, 'gu'))].map((x) => x[0]);
function formula(all: string, before: string, number: string, body: string, gap: string | undefined, charge: string | undefined) {
  const n = before + number;
  if (/(^|\D)([01](?!\d)|0)/.test(body) || OTHER.test(body)) return all;
  const elements = parts(body), digits = /\d/.test(body);
  // «B2B» and «P2P» are not compounds.
  if (/^([A-Z][a-z]?)\d\1$/.test(body)) return all;
  if (charge) {
    const sign = charge.includes('+') ? '+' : '-', size = charge.replace(/\D/g, ''), last = /^(.*?[^\d])(\d*)([2-9])$/.exec(body);
    // SO4 2-, SO4^2-, Ca 2+
    if (size) { if (gap !== '' || !digits) return n + low(body) + high(size + sign); }
    // Ca2+, SO42-, [Fe(CN)6]4-: the last number is the charge. NO3-, NH4+: it is not.
    else if (gap !== ' ' && SINGLE.test(body)) return n + low(body) + high(sign);
    else if (gap === '' && last) {
      const core = last[1]! + last[2]!;
      if (CHARGES[core] === last[3] + sign || /^\[.+\]$/.test(core) || (/^[A-Z][a-z]?$/.test(core) && !(SIMPLE.has(body) && core !== 'O'))) return n + low(core) + high(last[3] + sign);
    }
    // The sign belongs to the text: «H2 + O2», «CO2 - gas».
    const alone = plain(body, elements, digits);
    return alone ? n + low(body) + (gap ?? '') + charge : all;
  }
  return plain(body, elements, digits) ? n + low(body) : all;
}
const plain = (body: string, elements: string[], digits: boolean) => digits && (new Set(elements).size > 1 || SIMPLE.has(body) || /[)\]]\d/.test(body));

/** Links and names of files stay as they are. */
const LINK = /https?:|data:|www\.|\.(?:png|jpe?g|webp|gif|svg|avif|heic)/i;
/** The same text with small digits. */
export function withSmall(text: string) {
  if (!/\d|\^|[A-Za-z\])][+\-−–]|->|<=>/.test(text)) return text;
  if (!LINK.test(text)) return change(text);
  let out = '', part = '';
  for (const word of text.split(/(\s+)/)) { if (LINK.test(word)) { out += change(part) + word; part = ''; } else part += word; }
  return out + change(part);
}
const change = (text: string) => text
  .replace(ALIKE, fromRussian)
  .replace(FORMULA, formula)
  // CuSO₄·5H2O and CuSO₄*5H2O
  .replace(/([\p{L}₀-₉)\]])(?: ?[•∙⋅·] ?(?=\d{0,2}H₂O)|(?:\*| \* )(?=\d{1,2}H₂O))/gu, '$1·')
  .replace(/([\p{L}\p{N}₀-₉)\]])\^\(?([+\-−–]?\d{1,3}[+\-−–]?)\)?(?![\p{L}\p{N}.,]\d)/gu, (_, before: string, x: string) => before + high(x))
  .replace(/(^|[^\p{L}])(мм|см|дм|км|м|mm|cm|dm|km|m)([23])(?![\p{L}\p{N}])/gu, (_, before: string, unit: string, x: string) => before + unit + high(x))
  .replace(/([\p{L}\p{N}₀-₉⁺⁻)\]]\s?)(?:<=>|<->)(?=\s?[\p{L}\p{N}([])/gu, '$1⇌').replace(/([₀-₉⁺⁻)\]]\s?|[A-Z][a-z]?\s)-+>(?=\s?[\p{L}\p{N}([↑↓])/gu, '$1→');
/** What would change, word by word. */
export function smallIn(text: string) {
  const to = withSmall(text);
  return to === text ? [] : [...new Set(to.match(/\S*[₀-₉⁰¹²³⁴-⁹⁺⁻⇌→]\S*/gu) ?? [])].filter((x) => !text.includes(x)).map((x) => x.replace(/^(?:[«"*+]|\((?![^)]*\)))+|[»",.;:!?*]+$/g, ''));
}
