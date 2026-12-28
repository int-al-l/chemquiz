// Formulas typed on a keyboard get small digits; everything that only looks like one stays.
import {describe, expect, it} from 'vitest';
import {smallIn, withSmall} from '../client/src/formulas.ts';

const FORMULAS = [
  ['H2SO4', 'H₂SO₄'], ['H2O', 'H₂O'], ['2H2 + O2 = 2H2O', '2H₂ + O₂ = 2H₂O'], ['2H2+O2=2H2O', '2H₂+O₂=2H₂O'], ['Ca(OH)2', 'Ca(OH)₂'], ['Al2(SO4)3', 'Al₂(SO₄)₃'],
  ['CuSO4*5H2O', 'CuSO₄·5H₂O'], ['CuSO4·5H2O', 'CuSO₄·5H₂O'], ['K4[Fe(CN)6]', 'K₄[Fe(CN)₆]'], ['[Cu(NH3)4]2+', '[Cu(NH₃)₄]²⁺'], ['Ca2+', 'Ca²⁺'],
  ['Fe3+ и Fe2+', 'Fe³⁺ и Fe²⁺'], ['Na+', 'Na⁺'], ['Cl-', 'Cl⁻'], ['SO42-', 'SO₄²⁻'], ['SO4 2-', 'SO₄²⁻'], ['SO4^2-', 'SO₄²⁻'], ['PO43-', 'PO₄³⁻'], ['NH4+', 'NH₄⁺'],
  ['H3O+', 'H₃O⁺'], ['MnO4-', 'MnO₄⁻'], ['NO3-', 'NO₃⁻'], ['OH-', 'OH⁻'], ['H+ + OH- = H2O', 'H⁺ + OH⁻ = H₂O'], ['Ca2+ + 2OH- = Ca(OH)2', 'Ca²⁺ + 2OH⁻ = Ca(OH)₂'],
  ['Н2О', 'H₂O'], ['СО2', 'CO₂'], ['Углекислый газ СО2.', 'Углекислый газ CO₂.'], ['Н2SO4', 'H₂SO₄'], ['C6H12O6', 'C₆H₁₂O₆'], ['C12H22O11', 'C₁₂H₂₂O₁₁'],
  ['CO2-лазер', 'CO₂-лазер'], ['10^-3', '10⁻³'], ['x^2', 'x²'], ['3 м3/кг', '3 м³/кг'], ['моль/дм3', 'моль/дм³'], ['г/см3', 'г/см³'],
  ['N2 + 3H2 <=> 2NH3', 'N₂ + 3H₂ ⇌ 2NH₃'], ['CaCO3 -> CaO + CO2', 'CaCO₃ → CaO + CO₂'], ['CH3COO-', 'CH₃COO⁻'], ['CH3-CH2-OH', 'CH₃-CH₂-OH'],
  ['(NH4)2SO4', '(NH₄)₂SO₄'], ['CO2 - газ', 'CO₂ - газ'], ['HCO3-', 'HCO₃⁻'], ['Fe2O3, Fe3O4', 'Fe₂O₃, Fe₃O₄'], ['Cr2O72-', 'Cr₂O₇²⁻'], ['HClO4', 'HClO₄'],
  ['CH3COOH', 'CH₃COOH'], ['«NaHCO3»', '«NaHCO₃»'], ['KMnO4+HCl', 'KMnO₄+HCl'], ['O2-', 'O²⁻'], ['H2O2', 'H₂O₂'], ['PH3', 'PH₃'], ['K2Cr2O7', 'K₂Cr₂O₇'], ['S2-', 'S²⁻'],
  ['C2H5OH', 'C₂H₅OH'], ['Zn + 2HCl = ZnCl2 + H2', 'Zn + 2HCl = ZnCl₂ + H₂'], ['CO2, SO2 и NO2', 'CO₂, SO₂ и NO₂'], ['[Fe(CN)6]4-', '[Fe(CN)₆]⁴⁻'],
  ['[Fe(CN)6]3-', '[Fe(CN)₆]³⁻'], ['Al3+', 'Al³⁺'], ['H2SO4(конц.)', 'H₂SO₄(конц.)'], ['MgSO4 x 7H2O', 'MgSO₄ x 7H₂O'], ['BaSO4↓', 'BaSO₄↓'], ['CO2↑', 'CO₂↑']
];
const OTHERS = [
  'B12', 'C4', 'K2', 'PS5', 'GTA5', 'H1N1', 'COVID-19', 'COP26', 'B2B', 'P2P', 'I2C', 'A2', 'C1', 'B2', '2020-2021', 'Тема 2', 'Вода', 'HCl', 'NaCl', 'CO', 'No',
  'Iron Man 2', 'A4', 'F16', 'R2D2', 'MP3', 'MP4', '15 июля', '5-7', 'A+', 'B-', 'C++', 'USB2', 'sin2x', 'Windows 10', 'go went gone', 'M2', 'T2 вирус', 'S1',
  'https://a.b/H2O', 'C - углерод', '8 м', 'м. 2', 'Cu', 'III', 'OS2', 'IPv4', '1-2', 'a+b', 'I - я', 'Не 2', 'Ответ 1', 'НК4', 'кабинет 32', 'В2', 'К700', 'РС3',
  'ОСАГО2', 'Pb-Sn', 'т2', '1 м', 'Na - натрий', 'CSS3', 'HTML5', 'G7', 'E5'
];
describe('small digits', () => {
  it.each(FORMULAS)('%s is %s', (from, to) => { expect(withSmall(from)).toBe(to); expect(withSmall(to)).toBe(to); });
  it('leaves other words', () => { for (const x of OTHERS) expect(withSmall(x)).toBe(x); });
  it('leaves links, files and marks of right answers', () => {
    const table = 'Вода\thttps://a.b/x-H2O.png\t*H2O\tCO2*\nФото\tH2O-1.png\t+ O2';
    expect(withSmall(table)).toBe('Вода\thttps://a.b/x-H2O.png\t*H₂O\tCO₂*\nФото\tH2O-1.png\t+ O₂');
  });
  it('names what would change', () => { expect(smallIn('*H2SO4, «CO2» и вода H₂O')).toEqual(['H₂SO₄', 'CO₂']); expect(smallIn('H₂O')).toEqual([]); });
  it('is quick on a long table', () => { const t = 'Серная кислота\tH2SO4 + 2NaOH = Na2SO4 + 2H2O\n'.repeat(12000) + 'CHNO'.repeat(20000), at = Date.now(); withSmall(t); expect(Date.now() - at).toBeLessThan(3000); });
});
