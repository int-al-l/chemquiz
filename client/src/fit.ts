import {useLayoutEffect, useRef} from 'react';

const TEXT = ':scope > :is(h1, span:not(.share, .under, .answer-symbol))', ROOM = 10;
/** Font sizes on the big screen come from the length of the text. Where a text is still taller than its tile, all the tiles of the question go down together until everything is seen. */
export function useFit<T extends HTMLElement = HTMLDivElement>(key: unknown) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The tiles are taken anew each time: one that has left the page has no height and would seem too small.
    const over = () => (el.matches('.asked') ? [el] : [...el.children] as HTMLElement[]).some((t) => { const text = t.querySelector<HTMLElement>(TEXT); return !!text && text.offsetHeight > t.clientHeight - ROOM; });
    const fit = () => { for (let k = 1; el.style.setProperty('--fit', k.toFixed(2)), k > .6 && over(); k -= .04); };
    fit();
    // The page may be measured before its font has come.
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fit(); });
    return () => { live = false; };
  }, [key]);
  return ref;
}
