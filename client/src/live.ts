import {tr} from './i18n.tsx';
import {useEffect, useRef, useState} from 'react';

export interface Row {id: number; name: string; avatar: number; score: number; gained: number; place: number}
export interface Live {
  phase: 'lobby' | 'countdown' | 'question' | 'result' | 'final'; title: string; icon: number; count: number; paused: boolean; leftMs: number; totalMs: number; seconds: number;
  i: number; n: number; answered: number; revealed: boolean; at: number;
  q: {kind: 'name' | 'find'; prompt: {text?: string; image?: string}; options: {text?: string; image?: string}[]} | null;
  correct?: number | null;
  // board
  pin?: string; players?: Row[]; right?: number;
  // player
  me?: {id: number; name: string; avatar: number; score: number; choice: number | null; gained: number; right: number; ok: boolean | null; place: number};
  others?: string[]; wrong?: {id: string; name: string; description: string; images: string[]}[]; table?: Row[];
}
/** A connection that repairs itself. `hello` is sent every time the line opens. */
export function useLive(hello: object | null, onMessage?: (m: {t: string; token?: string; error?: string}) => void) {
  const [state, setState] = useState<Live | null>(null);
  const [line, setLine] = useState<'wait' | 'open' | 'lost' | 'over'>('wait');
  const ws = useRef<WebSocket | null>(null);
  const cb = useRef(onMessage);
  cb.current = onMessage;
  const say = useRef(hello);
  say.current = hello;
  const on = hello !== null;
  useEffect(() => {
    if (!on) return;
    let stop = false, wait = 500, timer = 0;
    const open = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.current = s;
      s.onopen = () => s.send(JSON.stringify(say.current));
      s.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.t === 'state') { wait = 500; setLine('open'); setState({...m, at: Date.now()}); return; }
        if (m.t === 'error' || m.t === 'moved' || m.t === 'ended') { stop = true; setLine('over'); s.close(); }
        cb.current?.(m);
      };
      s.onclose = () => { if (stop) return; setLine('lost'); timer = window.setTimeout(open, wait); wait = Math.min(wait * 1.7, 5000); };
    };
    open();
    const now = () => { if (ws.current?.readyState === 3 && !stop) { clearTimeout(timer); open(); } };
    addEventListener('online', now);
    return () => { stop = true; clearTimeout(timer); removeEventListener('online', now); ws.current?.close(); };
  }, [on]);
  return {state, line, send: (m: object) => { if (ws.current?.readyState === 1) ws.current.send(JSON.stringify(m)); }};
}
/** Seconds left, counted between the server's messages. */
export function useLeft(s: Live | null) {
  const [, tick] = useState(0);
  useEffect(() => { if (!s || s.paused || s.phase === 'lobby' || s.phase === 'final') return; const t = setInterval(() => tick((n) => n + 1), 200); return () => clearInterval(t); }, [s]);
  return s ? Math.max(0, s.leftMs - (s.paused ? 0 : Date.now() - s.at)) : 0;
}
export const place = (n: number) => tr(`${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`, `${n}-е`);
