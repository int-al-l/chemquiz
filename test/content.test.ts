import {describe, expect, it} from 'vitest';
import {hasLatex} from '../client/src/latex.ts';
import {paleShare} from '../client/src/pale.ts';

/** `n` pixels of one colour. */
const px = (n: number, ...rgba: number[]) => Array.from({length: n}, () => rgba).flat();

describe('light drawings without a background', () => {
  it('are white lines on nothing', () => {
    expect(paleShare([...px(80, 0, 0, 0, 0), ...px(20, 255, 255, 255, 255)])).toBe(true);
    expect(paleShare([...px(80, 0, 0, 0, 0), ...px(20, 230, 240, 235, 120)])).toBe(true);
  });
  it('are not dark or coloured lines, photos on white and empty pictures', () => {
    expect(paleShare([...px(80, 0, 0, 0, 0), ...px(20, 40, 80, 140, 255)])).toBe(false);
    expect(paleShare([...px(80, 0, 0, 0, 0), ...px(15, 255, 255, 255, 255), ...px(5, 20, 20, 20, 255)])).toBe(false);
    expect(paleShare(px(100, 255, 255, 255, 255))).toBe(false);
    expect(paleShare(px(100, 0, 0, 0, 0))).toBe(false);
  });
});

describe('formulas in LaTeX', () => {
  it.each(['$x^2$', '$$E = mc^2$$', '\\(a+b\\)', '\\[a\\]', 'Вода \\ce{H2O}', '\\frac{1}{2}', '[$]x_1[/$]', '[latex]x[/latex]', 'масса $m = \\rho V$'])('%s', (t) => expect(hasLatex(t)).toBe(true));
  it.each(['H₂O', 'цена $5 и $10', 'C:\\temp\\new', 'a_b', 'x^2', '5 \\ 6', '100 %', 'US$ 20'])('is not %s', (t) => expect(hasLatex(t)).toBe(false));
});
