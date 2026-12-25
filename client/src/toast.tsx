// A short message at the bottom. It outlives the page it came from: a deck is gone, and its Undo is still here.
import {useCallback, useEffect, useRef, useState} from 'react';
import {tr} from './i18n.tsx';

interface Said {text: string; undo?: () => void | Promise<unknown>; /** The word on the button; Undo when there is none. */ word?: string; n: number}
let show: ((s: Said) => void) | null = null, hide: ((n: number) => void) | null = null, n = 0;
export const say = (text: string, undo?: Said['undo'], word?: string) => show?.({text, undo, word, n: ++n});
/** An Undo that only the open page can do: it leaves together with the page. */
export function useUndo() {
  const last = useRef(0);
  useEffect(() => () => hide?.(last.current), []);
  return useCallback((text: string, undo: () => void) => { say(text, undo); last.current = n; }, []);
}
export function Toast() {
  const [s, set] = useState<Said | null>(null);
  useEffect(() => { show = set; hide = (x) => set((s) => (s?.n === x ? null : s)); return () => { show = hide = null; }; }, []);
  useEffect(() => { if (!s) return; const t = setTimeout(() => set(null), s.undo ? 8000 : s.text.length > 30 ? 4500 : 2500); return () => clearTimeout(t); }, [s]);
  if (!s) return null;
  return <div className={`undo toast ${s.undo ? '' : 'plain'}`} role="status">{s.text}{s.undo && <button type="button" onClick={() => { set(null); void s.undo!(); }}>{s.word ?? tr('Undo', 'Вернуть')}</button>}</div>;
}
