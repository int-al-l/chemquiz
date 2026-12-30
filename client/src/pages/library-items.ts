// What stands in My materials and in the catalogue: folders, decks and quizzes in one list. Without the interface, so that tests can use it.
import {fits} from '../narrow.ts';
import {matches} from '../../../shared/search.ts';
import {tagsOf} from '../../../shared/tags.ts';
import type {Tag} from '../../../shared/tags.ts';
import type {AllDecks, AllTests, ExploreDeck, ExploreFolder, ExploreTest, Marks, MyDeck, FolderBrief, QuizFolder, TestBrief} from '../api.ts';

/** All, decks or quizzes. */
export type Show = 'all' | 'decks' | 'quizzes';
/** ready: a folder of quizzes that lives in the code of the site. in: the folder a thing lies in, when it stands in the list by itself. */
export type MineItem = {k: 'folder'; f: FolderBrief} | {k: 'ready'; f: QuizFolder} | {k: 'deck'; d: MyDeck; in?: string} | {k: 'quiz'; x: TestBrief | ExploreTest; in?: string};
export type CatalogItem = {k: 'folder'; f: ExploreFolder} | {k: 'ready'; f: QuizFolder} | {k: 'deck'; d: ExploreDeck} | {k: 'quiz'; x: ExploreTest};
export const itemId = (i: MineItem | CatalogItem) => `${i.k}-${i.k === 'deck' ? i.d.id : i.k === 'quiz' ? i.x.id : i.f.id}`;

/** Quizzes of a ready folder. In a saved one the person's changed copy stands in the place of the original. */
export const insideOf = (f: QuizFolder, all: AllTests): (TestBrief | ExploreTest)[] => f.quizzes.flatMap((id) => (f.saved && all.mine.find((m) => m.source === id && !m.folder)) || all.explore.find((x) => x.id === id) || []);
/** The person's own things; those of groups have a list of their own. */
export const isOwn = (d: MyDeck) => d.own || !d.group;

/** A folder has the tags its author picked, and one that nobody has marked those of what is in it. */
export function tagsOfFolder(f: FolderBrief, decks: AllDecks, tests: AllTests): Tag[] {
  if (f.tags.length) return f.tags;
  return tagsOf([...decks.mine.filter((d) => f.decks.includes(d.id)).flatMap((d) => d.tags), ...[...tests.mine, ...tests.explore].filter((x) => f.quizzes.includes(x.id)).flatMap((x) => x.tags ?? [])]);
}
const tagsOfMine = (i: MineItem, decks: AllDecks, tests: AllTests) => (i.k === 'folder' ? tagsOfFolder(i.f, decks, tests) : i.k === 'ready' ? i.f.tags : i.k === 'deck' ? i.d.tags : i.x.tags ?? []);
/** How many cards of the folder wait for today. */
export const dueIn = (f: FolderBrief, decks: AllDecks) => decks.mine.reduce((n, d) => n + (f.decks.includes(d.id) ? d.due : 0), 0);

interface Asked {show: Show; q: string; tags: Tag[]}
/** My materials. In All the things of a folder are inside it; under Decks and Quizzes, and in a search, they stand by themselves with its name. */
export function mineItems(decks: AllDecks, tests: AllTests, {show, q, tags}: Asked): MineItem[] {
  const idle = !q.trim(), whole = show === 'all' && idle;
  const folders = decks.folders.filter((f) => !f.group), ready = tests.folders.filter((f) => f.saved), own = decks.mine.filter(isOwn);
  const holder = (d: MyDeck) => folders.find((f) => f.decks.includes(d.id));
  const copies = new Set(ready.flatMap((f) => f.quizzes));
  const loose = tests.mine.filter((x) => !(x.source && !x.folder && copies.has(x.source)));
  const list: MineItem[] = [
    ...(show === 'all' ? [...folders.filter((f) => matches(f.name, q, f.otherName)).map((f) => ({k: 'folder' as const, f})), ...ready.filter((f) => matches(f.name, q)).map((f) => ({k: 'ready' as const, f}))] : []),
    ...(show === 'quizzes' ? [] : own.filter((d) => (whole ? !holder(d) : matches(d.name, q, d.otherName))).map((d) => ({k: 'deck' as const, d, in: holder(d)?.name}))),
    ...(show === 'decks' ? [] : [
      ...loose.filter((x) => (whole ? !x.folder : matches(x.name, q, x.folder))).map((x) => ({k: 'quiz' as const, x, in: x.folder})),
      ...(whole ? [] : ready.flatMap((f) => insideOf(f, tests).filter((x) => matches(x.name, q, f.name)).map((x) => ({k: 'quiz' as const, x, in: f.name})))),
    ]),
  ];
  // First what waits for today, then what was used last.
  const due = (i: MineItem) => (i.k === 'deck' ? i.d.due : i.k === 'folder' ? dueIn(i.f, decks) : 0) > 0 ? 1 : 0;
  const at = (i: MineItem) => (i.k === 'deck' ? i.d.at : i.k === 'quiz' ? ('at' in i.x ? i.x.at ?? 0 : 0) : i.k === 'ready' ? 0 : Math.max(i.f.at ?? 0, ...decks.mine.filter((d) => i.f.decks.includes(d.id)).map((d) => d.at), ...tests.mine.filter((x) => i.f.quizzes.includes(x.id)).map((x) => x.at ?? 0)));
  return list.filter((i) => !tags.length || tagsOfMine(i, decks, tests).some((t) => tags.includes(t))).sort((a, b) => due(b) - due(a) || at(b) - at(a));
}
/** What the person has through groups. */
export function groupItems(decks: AllDecks, tests: AllTests, {show, q}: Omit<Asked, 'tags'>): MineItem[] {
  const folders = decks.folders.filter((f) => f.group), inside = new Set(show === 'all' && !q.trim() ? folders.flatMap((f) => f.decks) : []);
  return [...(show === 'all' ? folders.filter((f) => matches(f.name, q, f.otherName)).map((f) => ({k: 'folder' as const, f})) : []),
    ...(show === 'quizzes' ? [] : decks.mine.filter((d) => !isOwn(d) && !inside.has(d.id) && matches(d.name, q, d.otherName)).map((d) => ({k: 'deck' as const, d}))),
    ...(show === 'decks' ? [] : tests.groups.filter((x) => matches(x.name, q)).map((x) => ({k: 'quiz' as const, x})))];
}

export interface Choice {sort: 'popular' | 'new'; ours: boolean; tags: Tag[]}
const marksOf = (i: CatalogItem): Marks => (i.k === 'deck' ? i.d : i.k === 'quiz' ? i.x : i.f);
/** The catalogue. Without a search the things of a folder are found inside it. Popular: more saves first, then the newer one. */
export function catalogItems(decks: AllDecks, tests: AllTests, show: Show, q: string, choice: Choice): CatalogItem[] {
  const idle = !q.trim(), fit = fits(choice);
  const folders = decks.exploreFolders.filter((f) => fit(f) && (show === 'all' || f[show].length > 0)), ready = show === 'decks' ? [] : tests.folders.filter(fit);
  const inDecks = new Set(idle ? folders.flatMap((f) => f.decks) : []), inQuizzes = new Set(idle ? [...folders, ...ready].flatMap((f) => f.quizzes) : []);
  const list: CatalogItem[] = [
    ...folders.filter((f) => matches(f.name, q, f.otherName, f.author)).map((f) => ({k: 'folder' as const, f})),
    ...ready.filter((f) => matches(f.name, q, f.author)).map((f) => ({k: 'ready' as const, f})),
    ...(show === 'quizzes' ? [] : decks.explore.filter((d) => fit(d) && !inDecks.has(d.id) && matches(d.name, q, d.otherName, d.author)).map((d) => ({k: 'deck' as const, d}))),
    ...(show === 'decks' ? [] : tests.explore.filter((x) => fit(x) && !inQuizzes.has(x.id) && matches(x.name, q, x.folder, x.author)).map((x) => ({k: 'quiz' as const, x}))),
  ];
  return list.sort((a, b) => { const x = marksOf(a), y = marksOf(b); return (choice.sort === 'popular' ? y.saves - x.saves : 0) || y.shownAt - x.shownAt; });
}
/** Every tag that something in the list has, with the number of such things. */
export const countTags = (lists: Tag[][]): [Tag, number][] => tagsOf(lists.flat()).map((t) => [t, lists.filter((x) => x.includes(t)).length]);
export const mineTags = (decks: AllDecks, tests: AllTests, show: Show, q: string) => countTags(mineItems(decks, tests, {show, q, tags: []}).map((i) => tagsOfMine(i, decks, tests)));
export const catalogTags = (decks: AllDecks, tests: AllTests, show: Show, q: string, ours: boolean) => countTags(catalogItems(decks, tests, show, q, {sort: 'popular', ours, tags: []}).map((i) => marksOf(i).tags));
/** What a search of the lists knows, for a word typed with a mistake. */
export const namesOf = (decks: AllDecks, tests: AllTests) => [...[...decks.mine, ...decks.folders].flatMap((x) => [x.name, x.otherName]), ...[...decks.explore, ...decks.exploreFolders].flatMap((x) => [x.name, x.otherName, x.author]),
  ...[...tests.mine, ...tests.groups].flatMap((x) => [x.name, x.folder]), ...tests.explore.flatMap((x) => [x.name, x.folder, x.author]), ...tests.folders.flatMap((x) => [x.name, x.author])];
