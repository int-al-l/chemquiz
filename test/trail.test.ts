import {describe, expect, it} from 'vitest';
import {behind, depthOf, descend, returns, sectionOf, step} from '../client/src/trail.ts';

const walk = (...paths: string[]) => paths.reduce((list, p) => step(list, ...p.split('?') as [string, string?]), [] as ReturnType<typeof step>);
describe('the way back', () => {
  it('goes to the section before, on the same page', () => {
    expect(walk('/', '/library', '/d/x', '/groups', '/groups/g').map((x) => x.url)).toEqual(['/d/x', '/groups/g']);
    // A section seen before cuts the trail: there are no circles.
    expect(walk('/', '/library', '/groups/g', '/q/x').map((x) => x.section)).toEqual(['library']);
    expect(walk('/library', '/')).toEqual([]);
  });
  it('Play, Study and editors are not places to return to', () => {
    expect(walk('/f/x', '/play', '/study', '/d/x/edit', '/profile').map((x) => x.url)).toEqual(['/f/x']);
    expect([sectionOf('/groups/g/d/x'), sectionOf('/quizzes/f/a'), sectionOf('/quizzes/new'), sectionOf('/new'), sectionOf('/groupsy')]).toEqual(['groups', 'library', null, null, null]);
  });
  it('from a deck leads to the list or the folder it was opened from', () => {
    const go = (...paths: string[]) => paths.reduce((list, p) => descend(list, p.split('?')[0], p.includes('?') ? '?' + p.split('?')[1] : ''), [] as ReturnType<typeof descend>).map((x) => x.url);
    expect(go('/library', '/library/catalog?q=a', '/d/x')).toEqual(['/library', '/library/catalog?q=a', '/d/x']);
    expect(go('/library/catalog', '/f/x', '/d/x', '/d/x/edit', '/d/copy')).toEqual(['/library/catalog', '/f/x', '/d/copy']);
    expect(go('/library', '/library/mine', '/f/x', '/q/x', '/library', '/d/y')).toEqual(['/library', '/d/y']);
    expect(go('/library', '/d/x', '/groups', '/groups/g?tab=people', '/groups/g/f/x', '/groups/g/d/y')).toEqual(['/groups', '/groups/g?tab=people', '/groups/g/f/x', '/groups/g/d/y']);
    expect([['/d/x/cards/7', '/d/x'], ['/d/x', '/library/catalog'], ['/library', '/d/x'], ['/d/x', '/groups'], ['/d/x', '/d/y']].map(([a, b]) => returns(a, b))).toEqual([true, true, false, false, false]);
    expect(['/library', '/library/mine', '/quizzes/f/b', '/q/x', '/d/x/cards/2', '/study'].map(depthOf)).toEqual([1, 2, 3, 4, 0, 0]);
  });
  it('a page that is behind is a step back, not a new page', () => {
    const list = ['/', '/groups/g', '/groups/g/q/x', '/play?quiz=x'];
    expect(behind(list, 3, '/groups/g/q/x')).toBe(2); expect(behind(list, 2, '/groups/g')).toBe(1);
    // What lies ahead does not count, nor does the page itself.
    expect(behind(list, 2, '/play?quiz=x')).toBe(-1); expect(behind(list, 2, '/groups/g/q/x')).toBe(-1);
    expect(behind(['/library', '/d/a', '/library', '/d/b'], 3, '/library')).toBe(2);
  });
});
