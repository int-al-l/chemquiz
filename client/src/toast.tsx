// A short message at the bottom. It outlives the page it came from: a deck is gone, and its Undo is still here.
import {useEffect, useState} from 'react';
import {tr} from './i18n.tsx';

interface Said {text: string; undo?: () => void | Promise<unknown>; n: number}
let show: ((s: Said) => void) | null = null, n = 0;
export const say = (text: string, undo?: Said['undo']) => show?.({text, undo, n: ++n});
export function Toast() {
  const [s, set] = useState<Said | null>(null);
  useEffect(() => { show = set; return () => { show = null; }; }, []);
  useEffect(() => { if (!s) return; const t = setTimeout(() => set(null), s.undo ? 8000 : 2500); return () => clearTimeout(t); }, [s]);
  if (!s) return null;
  return <div className={`undo toast ${s.undo ? '' : 'plain'}`} role="status">{s.text}{s.undo && <button type="button" onClick={() => { set(null); void s.undo!(); }}>{tr('Undo', 'Вернуть')}</button>}</div>;
}
