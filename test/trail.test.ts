import {describe, expect, it} from 'vitest';
import {behind, depthOf, descend, returns, sectionOf, step} from '../client/src/trail.ts';

const walk = (...paths: string[]) => paths.reduce((list, p) => step(list, ...p.split('?') as [string, string?]), [] as ReturnType<typeof step>);
describe('the way back', () => {
  it('goes to the section before, on the same page', () => {
    expect(walk('/', '/decks', '/d/x', '/groups', '/groups/g').map((x) => x.url)).toEqual(['/d/x', '/groups/g']);
    // A section seen before cuts the trail: there are no circles.
    expect(walk('/', '/decks', '/groups/g', '/quizzes').map((x) => x.section)).toEqual(['library']);
    expect(walk('/decks', '/')).toEqual([]);
  });
  it('Play, Study and editors are not places to return to', () => {
    expect(walk('/f/x', '/play', '/study', '/d/x/edit', '/profile').map((x) => x.url)).toEqual(['/f/x']);
    expect([sectionOf('/groups/g/d/x'), sectionOf('/quizzes/my/A'), sectionOf('/new'), sectionOf('/groupsy')]).toEqual(['groups', 'library', null, null]);
  });
  it('from a deck leads to the list or the folder it was opened from', () => {
    const go = (...paths: string[]) => paths.reduce((list, p) => descend(list, p.split('?')[0], p.includes('?') ? '?' + p.split('?')[1] : ''), [] as ReturnType<typeof descend>).map((x) => x.url);
    expect(go('/decks', '/decks/explore?q=a', '/d/x')).toEqual(['/decks/explore?q=a', '/d/x']);
    expect(go('/decks/explore', '/f/x', '/d/x', '/d/x/edit', '/d/copy')).toEqual(['/decks/explore', '/f/x', '/d/copy']);
    expect(go('/decks', '/f/x', '/d/x', '/decks', '/d/y')).toEqual(['/decks', '/d/y']);
    expect(go('/decks', '/d/x', '/groups', '/groups/g?tab=people', '/groups/g/f/x', '/groups/g/d/y')).toEqual(['/groups', '/groups/g?tab=people', '/groups/g/f/x', '/groups/g/d/y']);
    expect([['/d/x/cards/7', '/d/x'], ['/d/x', '/decks/explore'], ['/decks', '/d/x'], ['/d/x', '/groups'], ['/d/x', '/d/y']].map(([a, b]) => returns(a, b))).toEqual([true, true, false, false, false]);
    expect(['/quizzes/my/A', '/quizzes/f/b', '/q/x', '/d/x/cards/2', '/study'].map(depthOf)).toEqual([3, 3, 4, 0, 0]);
  });
  it('a page that is behind is a step back, not a new page', () => {
    const list = ['/', '/groups/g', '/groups/g/q/x', '/play?quiz=x'];
    expect(behind(list, 3, '/groups/g/q/x')).toBe(2); expect(behind(list, 2, '/groups/g')).toBe(1);
    // What lies ahead does not count, nor does the page itself.
    expect(behind(list, 2, '/play?quiz=x')).toBe(-1); expect(behind(list, 2, '/groups/g/q/x')).toBe(-1);
    expect(behind(['/decks', '/d/a', '/decks', '/d/b'], 3, '/decks')).toBe(2);
  });
});
