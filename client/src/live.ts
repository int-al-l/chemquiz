import type {WagerView} from '../../shared/wagerGame.ts';
import type {Choice} from '../../shared/test.ts';
import type {Card} from '../../shared/quiz.ts';
import {tr} from './i18n.tsx';
import {useEffect, useRef, useState} from 'react';
import {startCountdown} from './playTimer.ts';

export interface Row {id: number; name: string; avatar: number; avatarNumber?: number; score: number; place: number}
export interface Live {
  /** Absent in standard rooms, null in a wager lobby. */
  wager?: WagerView | null;
  phase: 'lobby' | 'countdown' | 'question' | 'result' | 'final'; title: string; icon: number | string; count: number; paused: boolean; leftMs: number; totalMs: number; seconds: number;
  i: number; n: number; answered: number; revealed: boolean; at: number;
  q: {kind: 'name' | 'find' | 'test'; prompt: {text?: string; image?: string}; options: {text?: string; image?: string}[]; /** Several right answers. */ multi?: boolean} | null;
  /** One number in games with cards, a list in quizzes. */
  correct?: Choice; explanation?: string;
  review?: Pick<Card, 'name' | 'description' | 'lesson'>;
  // board
  pin?: string; players?: (Row & {/** At the end: points for every question. */ gains?: number[]})[];
  standings?: (Row & {gained: number})[]; right?: number;
  /** After a question: how many people chose each option, and what is said about it. */
  counts?: number[]; about?: ({name: string; description: string; lesson?: Card['lesson']} | null)[];
  // player
  alternatives?: (Pick<Card, 'name' | 'description' | 'lesson'> & {index: number; image?: string})[];
  me?: {id: number; name: string; avatar: number; avatarNumber?: number; score: number; choice: Choice | null; gained: number; right: number; ok: boolean | null; place: number};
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
        if (m.t === 'state') { wait = 500; setLine('open'); setState({...m, at: performance.now()}); return; }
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
const remaining = (s: Live) => Math.max(0, s.leftMs - (s.paused ? 0 : performance.now() - s.at));

/** Milliseconds left. Align updates with the next displayed second even after a player answers. */
export function useLeft(s: Live | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!s || s.paused || (s.phase !== 'countdown' && s.phase !== 'question')) return;
    const stop = startCountdown(remaining(s), () => tick((n) => n + 1));
    return () => { stop(); };
  }, [s]);
  return s ? remaining(s) : 0;
}
export const place = (n: number) => tr(`${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`, `${n}-е`);
