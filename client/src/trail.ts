// Where a person came from. The site has sections with their own lists (Library, Groups), and one section leads to another.
// The arrow of a section returns to the section before it, on the same page; Play, Study and Profile return to the page they were opened from.
import {useEffect, useLayoutEffect, useRef} from 'react';
import {type NavigateFunction, useLocation, useNavigationType} from 'react-router-dom';

type Section = 'library' | 'groups';
interface Stop {section: Section; url: string}
const KEY = 'trail';
const read = (): Stop[] => { try { const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
let trail: Stop[] = read();

export function sectionOf(path: string): Section | null {
  if (/\/(edit|new|new-cards)$/.test(path)) return null;
  return /^\/groups(\/|$)/.test(path) ? 'groups' : /^\/library(\/|$)|^\/quizzes\/f\/|^\/[dfq]\//.test(path) ? 'library' : null;
}
/** The trail after opening a page: the main page starts it anew, a section seen before cuts it. */
export function step(list: Stop[], path: string, search = ''): Stop[] {
  if (path === '/') return [];
  const section = sectionOf(path);
  if (!section) return list;
  const at = list.findIndex((x) => x.section === section);
  return [...(at < 0 ? list : list.slice(0, at)), {section, url: path + search}];
}
/** How deep a page lies: the Library and the groups, a list or a group, a folder, a deck or a quiz. Editors and cards are not counted. */
export function depthOf(path: string): number {
  if (/^\/(library|groups)$/.test(path)) return 1;
  if (/^\/library\/(mine|catalog)$|^\/groups\/[^/]+$/.test(path)) return 2;
  const p = path.replace(/^\/groups\/[^/]+/, '');
  return /^\/f\/[^/]+$|^\/quizzes\/f\/[^/]+$/.test(p) ? 3 : /^\/[dq]\/[^/]+$/.test(p) ? 4 : 0;
}
interface Level {depth: number; section: Section; url: string}
/** The pages above the one that is open, as the person went through them: Explore with its search, a folder, a deck. */
export function descend(list: Level[], path: string, search = ''): Level[] {
  const depth = depthOf(path), section = sectionOf(path);
  return depth && section ? [...list.filter((x) => x.section === section && x.depth < depth), {depth, section, url: path + search}] : list;
}
const LEVELS = 'levels';
let levels: Level[] = (() => { try { const v = JSON.parse(sessionStorage.getItem(LEVELS) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })();
/** Where the arrow of a deck, a folder or a quiz leads. Opened by its link, the page has only `or`. */
export const above = (path: string, or: string) => levels.filter((x) => x.section === sectionOf(path) && x.depth < depthOf(path)).at(-1)?.url ?? or;

// ---- Back of the browser and of the phone. An open window is closed by it; a game asks before it is left.
type Handler = {current: () => void};
const layers: Handler[] = [];
const place = () => (history.state as {idx?: number} | null)?.idx ?? 0;
let here = 0, returning = false, leaving = 0;
// Addresses of the pages in the history of the tab, by their numbers. A page loaded anew may have other pages behind it.
const STEPS = 'steps';
let steps: (string | null)[] | null = null;
/** The step in the history with this address, the nearest one behind. */
export const behind = (list: (string | null)[], at: number, url: string) => list.slice(0, at).lastIndexOf(url);
/** The arrow and the cross: when the page they lead to is behind, it is a step back and not a new page. Otherwise Back of the phone would open what has just been closed. */
export function retreat(go: NavigateFunction, url: string, o?: {replace: boolean}) {
  if (leaving) return;
  const at = place(), to = behind(steps ?? [], at, url);
  if (to < 0) return void go(url, o);
  leaving = window.setTimeout(() => { leaving = 0; }, 700);
  history.go(to - at);
}
/** Must be called before the router starts: the router does not see a step back that only closes a window. */
export function watchBack() {
  here = place();
  addEventListener('popstate', (e) => {
    if (leaving) { clearTimeout(leaving); leaving = 0; return; }
    if (returning) { e.stopImmediatePropagation(); returning = false; layers.at(-1)?.current(); return; }
    const back = place() - here;
    if (!layers.length || back >= 0) return;
    e.stopImmediatePropagation(); returning = true; history.go(-back);
  }, {capture: true});
}
/** While `on`, a step back calls `f` instead of leaving the page. The last one opened goes first. */
export function useBackStep(on: boolean, f: () => void) {
  const now = useRef(f);
  now.current = f;
  useEffect(() => {
    if (!on) return;
    layers.push(now);
    return () => void layers.splice(layers.indexOf(now), 1);
  }, [on]);
}

export function useTrail() {
  const at = useLocation(), {pathname, search} = at;
  useEffect(() => {
    const url = pathname + search;
    here = place();
    if (!steps) { try { steps = JSON.parse(sessionStorage.getItem(STEPS) ?? '[]') as string[]; } catch { steps = []; } if (steps[here] !== url) steps = []; }
    steps[here] = url; steps.length = here + 1;
    try { sessionStorage.setItem(STEPS, JSON.stringify(steps)); } catch { /* storage is off: the steps live until a reload */ }
  }, [at]);
  useEffect(() => {
    levels = descend(levels, pathname, search);
    try { sessionStorage.setItem(LEVELS, JSON.stringify(levels)); } catch { /* storage is off */ }
    trail = step(trail, pathname, search);
    try { sessionStorage.setItem(KEY, JSON.stringify(trail)); } catch { /* storage is off: the trail lives until a reload */ }
  }, [pathname, search]);
}
/** The page to return to from Play, Study and Profile. */
export const lastPlace = () => trail.at(-1)?.url ?? '/';
/** The page to return to from the first page of a section. */
export const before = (section: Section) => { const at = trail.findIndex((x) => x.section === section); return trail[at - 1]?.url ?? (at < 0 ? trail.at(-1)?.url : undefined) ?? '/'; };

// ---- the place on a long page. Returning to a list or a deck shows what was on the screen before.
interface Spot {page: number; boxes: Record<string, number>}
const spots = new Map<string, Spot>();
/** Back in the browser, the arrow, or a card that is closed: not a new visit. */
export const returns = (from: string, to: string) => from.startsWith(to + '/') || (depthOf(to) > 0 && sectionOf(from) === sectionOf(to) && depthOf(to) < depthOf(from));
export function useScrollPlace() {
  const {pathname, search} = useLocation(), type = useNavigationType(), url = pathname + search;
  const now = useRef({url, path: pathname});
  useEffect(() => {
    // `scroll` does not bubble, so it is caught on the way down. On a computer the boxes of the right side scroll by themselves.
    const f = (e: Event) => {
      const spot = spots.get(now.current.url) ?? {page: 0, boxes: {}}, el = e.target;
      if (el === document) spot.page = scrollY;
      else if (el instanceof HTMLElement && el.closest('.pane') && el.classList[0]) spot.boxes[el.classList[0]] = el.scrollTop;
      else return;
      spots.set(now.current.url, spot);
    };
    document.addEventListener('scroll', f, {capture: true, passive: true});
    return () => document.removeEventListener('scroll', f, {capture: true});
  }, []);
  useLayoutEffect(() => {
    const from = now.current.path, same = now.current.url === url;
    now.current = {url, path: pathname};
    const spot = spots.get(url);
    if (same || !spot || !(type === 'POP' || returns(from, pathname))) { if (!same) spots.delete(url); return; }
    const {page, boxes} = spot, want = {...boxes};
    let left = 40;
    const stop = () => { clearInterval(timer); for (const e of ['wheel', 'touchstart', 'keydown']) removeEventListener(e, stop); };
    // The page is asked from the server again, so it grows for a moment.
    const put = () => {
      if (page && document.documentElement.scrollHeight >= page + innerHeight) scrollTo(0, page);
      for (const [name, top] of Object.entries(want)) { const el = document.querySelector(`.pane .${CSS.escape(name)}`); if (el && el.scrollHeight >= top + el.clientHeight) { el.scrollTop = top; delete want[name]; } }
      if (!--left || ((!page || Math.abs(scrollY - page) < 2) && !Object.keys(want).length)) stop();
    };
    const timer = setInterval(put, 40);
    for (const e of ['wheel', 'touchstart', 'keydown']) addEventListener(e, stop, {passive: true});
    return stop;
  }, [url]);
}
