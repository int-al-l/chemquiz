import {levelOf} from '../shared/level.ts';
import {describe, expect, it} from 'vitest';
import {dayOf, grade, preview} from '../server/srs.ts';
import {points} from '../shared/points.ts';
import {badName, cleanName} from '../server/names.ts';
import {safePath} from '../server/auth.ts';
import {clampInt, makeQuestion, makeQuiz, playable} from '../shared/quiz.ts';
import {parseRows, usable} from '../client/src/import.ts';

const card = (n: number, pic = true, description = `text ${n}`) => ({id: `c${n}`, name: `Card ${n}`, description, images: pic ? [`/img/c${n}.webp`] : []});
const list = (n: number, pic = true) => Array.from({length: n}, (_, i) => card(i, pic));

describe('study day', () => {
  const at = (s: string) => dayOf(Date.parse(s), 'Europe/Moscow');
  it('starts at 4:00 local time', () => {
    expect(at('2026-12-16T03:59:00+03:00')).toBe(at('2026-12-15T20:00:00+03:00'));
    expect(at('2026-12-16T04:00:00+03:00')).toBe(at('2026-12-15T20:00:00+03:00') + 1);
  });
  it('depends on the time zone', () => expect(dayOf(Date.parse('2026-12-16T05:00:00Z'), 'America/New_York')).toBe(dayOf(Date.parse('2026-12-16T05:00:00Z'), 'Asia/Tokyo') - 1));
  it('copes with a change of the clocks', () => {
    const d = (s: string) => dayOf(Date.parse(s), 'Europe/Berlin');
    expect(d('2026-03-30T12:00:00+02:00') - d('2026-03-28T12:00:00+01:00')).toBe(2);
  });
});
describe('intervals', () => {
  it('match the mock-ups for a new card', () => expect(preview(null, 20000)).toEqual([0, 2, 3, 8]));
  it('grow after Good and fall after Again', () => {
    const a = grade(null, 3, 20000), b = grade(a.state, 3, a.due), c = grade(b.state, 1, b.due);
    expect(b.interval).toBeGreaterThan(a.interval); expect(c.interval).toBeLessThan(b.interval);
  });
  it('the buttons never go down from left to right', () => {
    let s: string | null = null, day = 20000;
    for (let i = 0; i < 8; i++) { const p = preview(s, day); expect([...p].sort((x, y) => x - y)).toEqual(p); const g = grade(s, 3, day); s = g.state; day = g.due; }
  });
});
describe('questions', () => {
  it('have four different options with one right answer', () => {
    for (const q of makeQuiz([list(30)], 'mix', 30)) {
      expect(q.options).toHaveLength(4); expect(new Set(q.options.map((o) => o.cardId)).size).toBe(4); expect(q.options[q.correct].cardId).toBe(q.cardId);
    }
  });
  it('a small deck gives as many options as it has cards', () => expect([1, 2, 3].map((n) => makeQuestion(card(0), list(n), 'name').options.length)).toEqual([1, 2, 3]));
  it('pictures are never mixed with words among the options', () => {
    const deck = [...list(5), ...Array.from({length: 5}, (_, i) => card(10 + i, false))];
    for (const q of makeQuiz([deck], 'find', 10)) expect(new Set(q.options.map((o) => !!o.image)).size).toBe(1);
  });
  it('a card with the same name or the same description is not a wrong option', () => {
    const deck = [card(0, false, 'same'), card(1, false, 'same'), {...card(2, false), name: 'card 0'}, card(3, false)];
    expect(makeQuestion(deck[0], deck, 'name').options.map((o) => o.cardId).sort()).toEqual(['c0', 'c3']);
  });
  it('options come from the deck of the question', () => {
    const other = list(5).map((c) => ({...c, id: `x${c.id}`, name: `Other ${c.name}`}));
    for (const q of makeQuiz([list(5), other], 'name', 10)) expect(new Set(q.options.map((o) => o.cardId[0])).size).toBe(1);
  });
  it('custom numbers are kept inside the limits', () => expect([clampInt('0', 5, 120, 20), clampInt('999', 5, 120, 20), clampInt('', 5, 120, 20), clampInt('abc', 5, 120, 20)]).toEqual([5, 120, 20, 20]));
});
it('points go from 1000 down to 500', () => expect([points(20000, 20000), points(10000, 20000), points(0, 20000)]).toEqual([1000, 750, 500]));
it.each([[10, 1000], [9, 950], [5, 750], [1, 550]])('a correct answer with %i of 10 seconds left earns %i points', (left, score) => {
  expect(points(left * 1000, 10_000)).toBe(score);
});
it('nicknames are filtered, ordinary ones are not', () => {
  expect(['fuck', 'сука', 'f u c k', 'sh1t'].filter((n) => !badName(n))).toEqual([]);
  expect(['Anna', 'Scunthorpe', 'Классик', 'Cassandra', 'Хлебников', 'Петя'].filter(badName)).toEqual([]);
});
it('sign-in returns only to this site', () => expect(['//evil.com', 'https://evil.com', '/\\evil.com', undefined, '/decks?x=1'].map(safePath)).toEqual(['/', '/', '/', '/', '/decks?x=1']));
describe('import', () => {
  it.each([
    ['tabs', 'go\twent, gone\r\nsee\tsaw', [['go', 'went, gone'], ['see', 'saw']]],
    ['semicolons', 'a;b, c\n', [['a', 'b, c']]],
    ['commas and quotes', '"a, ""x""","b\nc"\nd,e', [['a, "x"', 'b\nc'], ['d', 'e']]],
    ['a quote inside the text', '5" pipe\tshort "one"', [['5" pipe', 'short "one"']]],
    ['an open quote does not swallow the rest', '"a\tb\nc\td', [['"a', 'b'], ['c', 'd']]],
    ['empty lines and a lonely word', '\n\na\tb\n\nword', [['a', 'b'], ['word', '']]],
  ])('%s', (_n, text, want) => expect(parseRows(text).map((r) => [r.name, r.description])).toEqual(want));
});

describe('levels', () => {
  it.each([[0, 1, 0, 20], [19, 1, 19, 20], [20, 2, 0, 40], [60, 3, 0, 60], [821, 9, 101, 180], [900, 10, 0, 200], [1100, 11, 0, 220], [3800, 20, 0, 400]])('%i XP', (xp, level, have, need) => expect(levelOf(xp)).toEqual({level, have, need}));
});

it('adds 10% per consecutive correct answer up to 30% and rounds once after the bonus', () => {
  expect([1, 2, 3, 4, 5].map(streak => points(10, 10, streak))).toEqual([1000, 1100, 1200, 1300, 1300]);
  expect(points(1, 10, 4)).toBe(715);
  expect(points(0, 10, 4)).toBe(650);
});
describe('import, more', () => {
  const pick = (t: string) => parseRows(t).map((r) => [r.name, r.description, r.image]);
  it('a table pasted from a spreadsheet, with pictures in C', () => expect(pick('Beaker\tGlass for mixing\thttps://x.org/b.png\nFlask\tRound\t')).toEqual([['Beaker', 'Glass for mixing', 'https://x.org/b.png'], ['Flask', 'Round', '']]));
  it('.csv with semicolons and quotes', () => expect(pick('"Beaker; big";"Glass ""A"""\r\nFlask;Round;https://x.org/f.jpg\r\n')).toEqual([['Beaker; big', 'Glass "A"', ''], ['Flask', 'Round', 'https://x.org/f.jpg']]));
  it('a header row is skipped', () => expect(pick('Term;Definition;Picture\nBeaker;Glass')).toEqual([['Beaker', 'Glass', '']]));
  it('front and back as a header too', () => expect(pick('FRONT\tBack\na\tb')).toEqual([['a', 'b', '']]));
  it('Quizlet: tabs, one card a line', () => expect(pick('acid\tgives H+\nbase\ttakes H+')).toEqual([['acid', 'gives H+', ''], ['base', 'takes H+', '']]));
  it('Anki: # lines, its separator and html', () => expect(pick('#separator:Semicolon\n#html:true\n#notetype column:1\nBasic;H<sub>2</sub>O;water<br>liquid\nBasic;"&lt;b&gt;";tag')).toEqual([['H2O', 'water\nliquid', ''], ['<b>', 'tag', '']]));
  it('a picture without a term is a card, a row with neither is not', () => {
    const r = parseRows('\t\thttps://x.org/p.png\n\tonly a definition\n');
    expect(r.map(usable)).toEqual([true, false]);
    expect(r.map((x) => x.line)).toEqual([1, 2]);
  });
});

it('keeps picture-only cards out of quiz prompts and answers', () => {
  const picture = {id: 'photo', name: '', description: '', images: ['/img/beaker.webp']};
  const named = {...picture, id: 'named', name: 'Beaker'};
  // A question with one option is not a question.
  expect(makeQuiz([[picture, named]], 'name', 2)).toEqual([]);
  const other = {...named, id: 'other', name: 'Flask', images: ['/img/flask.webp']};
  const quiz = makeQuiz([[picture, named, other]], 'name', 3);
  expect(quiz.map(q => q.cardId).sort()).toEqual(['named', 'other']);
  for (const q of quiz) expect(q.options.map(o => o.text).sort()).toEqual(['Beaker', 'Flask']);
  expect(playable([picture, named, other])).toEqual({mix: 2, name: 2, find: 2, noName: 1});
});

it('counts the cards that can be asked and uses the only direction a card has', () => {
  const c = (id: string, name: string, description = '', image = '') => ({id, name, description, images: image ? [image] : []});
  expect(playable([1, 2, 3, 4].map((i) => c(`p${i}`, '', '', `/p${i}.webp`)))).toEqual({mix: 0, name: 0, find: 0, noName: 4});
  // One photo card among text cards can be named, but there are no other photos to find it among.
  const mixed = [c('a', 'A', 'one', '/a.webp'), c('b', 'B', 'two'), c('c', 'C', 'three')];
  expect(playable(mixed)).toEqual({mix: 3, name: 3, find: 2, noName: 0});
  for (let i = 0; i < 20; i++) for (const q of makeQuiz([mixed], 'mix', 3)) { expect(q.options.length).toBeGreaterThan(1); if (q.cardId === 'a') expect(q.kind).toBe('name'); }
  // One picture on two cards is never shown as two answers.
  const twins = [c('a', 'A', '', '/x.webp'), c('b', 'B', '', '/x.webp'), c('c', 'C', '', '/y.webp')];
  for (let i = 0; i < 20; i++) for (const q of makeQuiz([twins], 'find', 3)) { const s = q.options.map((o) => o.image); expect(new Set(s).size).toBe(s.length); }
  expect(playable([c('a', 'A', 'one')])).toMatchObject({mix: 0, noName: 0});
});

it('asks only selected cards and keeps the full deck for distractors', () => {
  const deck = [card(1), card(2), card(3)];
  expect(playable(deck, new Set(['c2']))).toMatchObject({mix: 1, name: 1, find: 1});
  const qs = makeQuiz([deck], 'mix', 10, ['c2']);
  expect(qs.map(q => q.cardId)).toEqual(['c2']);
  expect(qs[0].options.length).toBeGreaterThan(1);
});

it('shows names of players as they can be read by everyone', () => {
  const c = (x: string) => cleanName(x, 15);
  expect([c('  Аня   Б '), c('\u200b\u3164'), c('\u202eabc'), c('1\n2')]).toEqual(['Аня Б', '', 'abc', '1 2']);
  expect(c('Z\u0337\u0321\u0322\u0347\u0325a')).toBe('Z\u0337\u0321a');
  expect(c('👨‍👩‍👧 семья')).toBe('👨‍👩‍👧 семья');
  expect(c('😀'.repeat(9))).toBe('😀'.repeat(7));
});

it('keeps to what the browsers of older phones understand', async () => {
  const {readFileSync, readdirSync} = await import('node:fs'), dir = new URL('../client/src/', import.meta.url);
  const files = readdirSync(dir, {recursive: true}).map(String).filter((f) => /\.tsx?$/.test(f) && !f.includes('sketch'));
  // iOS 15: a lookbehind stops the whole site, and these functions stop the button that calls them.
  const newer = /\(\?<[=!]|\.(with|toSorted|toReversed|toSpliced|groupBy)\(|structuredClone\(/;
  expect(files.flatMap((f) => (newer.test(readFileSync(new URL(f, dir), 'utf8')) ? [f] : []))).toEqual([]);
});
