// The two lists of the Library. They are read once and stay while the person goes from a list to a deck and back.
import {createContext, useContext} from 'react';
import type {useLibrary} from '../ui.tsx';
import type {useTests} from './tests.tsx';

export interface Lists {decks: ReturnType<typeof useLibrary>; tests: ReturnType<typeof useTests>; /** Both are asked for again: a folder holds things of both. */ again: () => void}
export const ListsCtx = createContext<Lists | null>(null);
/** Nothing on the pages of groups: they have a list of their own. */
export const useLists = () => useContext(ListsCtx);
