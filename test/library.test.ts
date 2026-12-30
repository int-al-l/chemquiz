import {describe, expect, it} from 'vitest';
import {catalogItems, catalogTags, groupItems, itemId, mineItems, mineTags} from '../client/src/pages/library-items.ts';
import type {AllDecks, AllTests} from '../client/src/api.ts';

const deck = (id: string, more = {}) => ({id, name: id, icon: 0, total: 5, play: {}, learned: 0, learning: 0, due: 0, pace: 0, ruled: false, own: true, copy: false, movable: true, tags: [], at: 1, ...more});
const quiz = (id: string, more = {}) => ({id, name: id, total: 3, author: 'A', own: true, ready: true, tags: [], at: 1, ...more});
const folder = (id: string, decks: string[], quizzes: string[], more = {}) => ({id, name: id, icon: 29, author: 'A', own: true, update: false, tags: [], at: 1, decks, quizzes, ...more});
const marks = (saves: number, tags: string[], more = {}) => ({saves, ours: false, shownAt: 1, saved: false, tags, ...more});
const decks = {perDay: 0, mine: [deck('перегонка', {due: 2, at: 1, tags: ['chemistry']}), deck('алканы', {at: 9}), deck('в папке', {at: 5, tags: ['physics']}), deck('чужая', {own: false, group: '201'})],
  folders: [folder('экзамен', ['в папке'], ['кислоты'], {at: 2}), folder('папка группы', ['чужая'], [], {own: false, group: '201'})],
  explore: [{...deck('столицы'), author: 'OdanQuiz', ...marks(4, ['geography'], {ours: true})}, {...deck('клетка'), author: 'Павел', ...marks(1, ['biology'])}],
  exploreFolders: [{...folder('биология', ['клетка'], ['проверка']), author: 'Павел', ...marks(7, ['biology'])}, {...folder('одни колоды', ['столицы'], []), ...marks(0, ['geography'])}]} as unknown as AllDecks;
const tests = {mine: [quiz('кислоты', {folder: 'экзамен', folderId: 'экзамен', at: 3, tags: ['chemistry']}), quiz('ньютон', {at: 7, tags: ['physics']}), quiz('правка', {own: false, source: 'тб-1'})], groups: [quiz('квиз группы', {own: false, group: '201'})],
  explore: [{...quiz('проверка'), author: 'Павел', ...marks(2, ['biology'])}, {...quiz('тб-1', {folder: 'ТБ'}), author: 'OdanQuiz', ...marks(1, ['chemistry'], {ours: true})}, {...quiz('элементы'), author: 'OdanQuiz', ...marks(3, ['chemistry'], {ours: true})}],
  folders: [{id: 'тб', name: 'ТБ', author: 'OdanQuiz', quizzes: ['тб-1'], ...marks(5, ['chemistry'], {ours: true, saved: true})}]} as unknown as AllTests;
const names = (list: Parameters<typeof itemId>[0][]) => list.map((i) => (i.k === 'deck' ? i.d.name : i.k === 'quiz' ? i.x.name : i.f.name));
const all = {show: 'all', q: '', tags: []} as const, any = {sort: 'popular', ours: false, tags: []} as const;

describe('my materials', () => {
  it('in All the things of folders are inside them; first what waits for today, then the last used', () => {
    expect(names(mineItems(decks, tests, {...all, tags: []}))).toEqual(['перегонка', 'алканы', 'ньютон', 'экзамен', 'ТБ']);
  });
  it('under Decks and Quizzes everything is seen at once, with the name of the folder', () => {
    const d = mineItems(decks, tests, {show: 'decks', q: '', tags: []}), q = mineItems(decks, tests, {show: 'quizzes', q: '', tags: []});
    expect(names(d)).toEqual(['перегонка', 'алканы', 'в папке']); expect(d.map((i) => 'in' in i && i.in)).toEqual([undefined, undefined, 'экзамен']);
    // The person's changed copy stands in the place of the original of a saved folder.
    expect(names(q)).toEqual(['ньютон', 'кислоты', 'правка']); expect(q.map((i) => 'in' in i && i.in)).toEqual([undefined, 'экзамен', 'ТБ']);
  });
  it('a search looks into folders; things of groups are apart', () => {
    expect(names(mineItems(decks, tests, {show: 'all', q: 'кисл', tags: []}))).toEqual(['кислоты']);
    expect(names(groupItems(decks, tests, {show: 'all', q: ''}))).toEqual(['папка группы', 'квиз группы']);
    expect(names(groupItems(decks, tests, {show: 'decks', q: ''}))).toEqual(['чужая']);
  });
  it('a folder without tags of its own has those of what is in it', () => {
    expect(names(mineItems(decks, tests, {...all, tags: ['physics']}))).toEqual(['ньютон', 'экзамен']);
    expect(mineTags(decks, tests, 'all', '')).toEqual([['chemistry', 3], ['physics', 2]]);
  });
});
describe('the catalogue', () => {
  it('folders, decks and quizzes in one list by the number of saves; what is in a folder is not seen twice', () => {
    expect(names(catalogItems(decks, tests, 'all', '', {...any, tags: []}))).toEqual(['биология', 'ТБ', 'элементы', 'одни колоды']);
    expect(names(catalogItems(decks, tests, 'decks', '', {...any, tags: []}))).toEqual(['биология', 'одни колоды']);
    expect(names(catalogItems(decks, tests, 'quizzes', '', {...any, tags: []}))).toEqual(['биология', 'ТБ', 'элементы']);
  });
  it('a search looks into folders and at authors', () => {
    expect(names(catalogItems(decks, tests, 'all', 'Павел', {...any, tags: []}))).toEqual(['биология', 'проверка', 'клетка']);
  });
  it('numbers beside the tags are those of what is shown', () => {
    expect(catalogTags(decks, tests, 'all', '', false)).toEqual([['chemistry', 2], ['biology', 1], ['geography', 1]]);
    expect(catalogTags(decks, tests, 'all', '', true)).toEqual([['chemistry', 2], ['geography', 1]]);
    for (const [t, n] of catalogTags(decks, tests, 'quizzes', '', false)) expect(catalogItems(decks, tests, 'quizzes', '', {...any, tags: [t]})).toHaveLength(n);
  });
});
