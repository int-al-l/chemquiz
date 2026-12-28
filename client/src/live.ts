import type {WagerView} from '../../shared/wagerGame.ts';
import type {Choice} from '../../shared/test.ts';
import type {Card} from '../../shared/quiz.ts';
import type {SavedQuestion} from '../../shared/history.ts';
import {tr} from './i18n.tsx';
import {useEffect, useRef, useState} from 'react';
import {startCountdown} from './playTimer.ts';
import {api, fetchPhotos} from './api.ts';

export interface Row {id: number; name: string; avatar: number; avatarNumber?: number; score: number; place: number}
export interface Live {
  /** Absent in standard rooms, null in a wager lobby. */
  wager?: WagerView | null;
  phase: 'lobby' | 'countdown' | 'question' | 'result' | 'final'; title: string; icon: number | string; count: number; paused: boolean; leftMs: number; totalMs: number; seconds: number;
  i: number; n: number; answered: number; revealed: boolean; at: number;
  q: {kind: 'name' | 'find' | 'test'; prompt: {text?: string; image?: string}; options: {text?: string; image?: string}[]; /** Several right answers. */ multi?: boolean} | null;
  /** Photos of the question that is about to start. */
  early?: string[];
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
  me?: {id: number; name: string; avatar: number; avatarNumber?: number; score: number; choice: Choice | null; gained: number; right: number; ok: boolean | null; place: number; /** Came during the review: plays from the next question. */ waits?: boolean};
  others?: string[]; wrong?: {id: string; name: string; description: string; images: string[]}[]; /** After a quiz: what this player got wrong. */ missed?: {i: number; q: SavedQuestion; choice: Choice | null}[]; table?: Row[];
}
/** The screen does not go dark in the middle of a game: a phone that falls asleep loses the connection. */
function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null, stop = false;
    // The browser takes the lock back whenever the page is hidden. In the power-saving mode it may refuse.
    const ask = () => { if (!document.hidden && !stop) navigator.wakeLock.request('screen').then((x) => { if (stop) void x.release(); else lock = x; }, () => {}); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { stop = true; document.removeEventListener('visibilitychange', ask); void lock?.release().catch(() => {}); };
  }, [on]);
}
/** What may be said twice: the server looks at the number of the question or at the phase. */
const TWICE = new Set(['answer', 'next', 'skip', 'start', 'finish', 'shown', 'again', 'kick']);
/** Nothing has been heard for QUIET_MS: ask whether the line is alive, and wait PONG_MS. After a tap the answer comes sooner. */
const QUIET_MS = 5000, PONG_MS = 5000, TAP_MS = 3000, OPEN_MS = 10_000;
/** A connection that repairs itself. `hello` is sent every time the line opens. */
export function useLive(hello: object | null, onMessage?: (m: {t: string; token?: string; error?: string; free?: string}) => void) {
  const [state, setState] = useState<Live | null>(null);
  const [line, setLine] = useState<'wait' | 'open' | 'lost' | 'over'>('wait');
  // The site answers and the game does not: networks of schools and offices often close this kind of connection.
  const [blocked, setBlocked] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  // Said into a line that may have been dead: it is said again when the next one opens.
  const kept = useRef<{m: object; s: WebSocket | null} | null>(null), check = useRef((_ms: number) => {});
  const cb = useRef(onMessage);
  cb.current = onMessage;
  const say = useRef(hello);
  say.current = hello;
  const on = hello !== null, [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!on) return;
    let stop = false, wait = 500, timer = 0, silent = 0, tries = 0, heard = performance.now(), due = 0, asked = 0, trip = 0;
    const open = () => {
      const s = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      ws.current = s;
      // Without a network the browser may try to connect for minutes.
      const late = window.setTimeout(() => s.close(), OPEN_MS);
      s.onopen = () => { clearTimeout(late); s.send(JSON.stringify(say.current)); s.send('{"t":"ping"}'); asked = performance.now(); };
      s.onmessage = (e) => {
        if (ws.current !== s) return; // a newer line is open already
        const m = JSON.parse(e.data);
        clearTimeout(silent); silent = 0; heard = performance.now(); // the line is alive
        if (m.t === 'pong') { if (asked) trip = heard - asked; asked = 0; return; }
        // Somebody else has answered: only the numbers change.
        if (m.t === 'count') { setState((x) => (x && x.phase === 'question' && x.i === m.i ? {...x, answered: m.answered, count: m.count} : x)); return; }
        if (m.t === 'state') { const k = kept.current; kept.current = null; if (k && k.s !== s) s.send(JSON.stringify(k.m)); wait = 500; tries = -Infinity; setLine('open'); setBlocked(false); if (m.early) fetchPhotos(m.early); setState({...m, at: performance.now()}); return; }
        if (m.t === 'error' || m.t === 'moved' || m.t === 'ended' || m.t === 'kicked') { stop = true; setLine('over'); s.close(); }
        cb.current?.(m);
      };
      s.onclose = () => { clearTimeout(late); if (stop || ws.current !== s) return; setLine('lost'); timer = window.setTimeout(open, wait); wait = Math.min(wait * 1.7, 5000);
        if (++tries === 4) api('/api/me').then(() => { if (!stop && tries > 0) setBlocked(true); }, () => { tries = 0; }); };
    };
    open();
    const now = () => { if (ws.current?.readyState === 3 && !stop) { clearTimeout(timer); open(); } };
    check.current = (ms) => {
      // Several taps in a row do not put the deadline off.
      if (stop || ws.current?.readyState !== 1 || (silent && due <= performance.now() + ms)) return;
      ws.current.send('{"t":"ping"}');
      asked ||= performance.now(); ms = Math.max(ms, trip * 3); // a slow line is not a dead one
      clearTimeout(silent); due = performance.now() + ms;
      silent = window.setTimeout(() => { silent = 0; if (stop) return; const old = ws.current; clearTimeout(timer); setLine('lost'); open(); old?.close(); }, ms);
    };
    // Wi-Fi can vanish without a word: the line looks open, and the page would wait for the next question for ever.
    const beat = setInterval(() => { if (!document.hidden && !silent && performance.now() - heard > QUIET_MS) check.current(PONG_MS); }, 1000);
    // A phone comes back from the background with a line that looks open and may be dead: ask, and do not wait long.
    const back = () => {
      if (document.hidden || stop) return;
      if (ws.current?.readyState !== 1) return now();
      check.current(2500);
    };
    addEventListener('online', now); document.addEventListener('visibilitychange', back);
    return () => { stop = true; clearTimeout(timer); clearTimeout(silent); clearInterval(beat); removeEventListener('online', now); document.removeEventListener('visibilitychange', back); ws.current?.close(); };
  }, [on, turn]);
  useAwake(on && state !== null && line !== 'over');
  return {state, line, blocked, /** The game has been opened on another screen and is wanted here again. */ here: () => { setLine('wait'); setTurn((n) => n + 1); }, send: (m: object) => {
    const s = ws.current;
    if (TWICE.has((m as {t: string}).t)) kept.current = {m, s};
    if (s?.readyState !== 1) return;
    s.send(JSON.stringify(m)); check.current(TAP_MS);
  }};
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
export const MOVED = () => tr('This game is on another screen', 'Игра открыта на другом экране'), HERE = () => tr('Continue here', 'Продолжить здесь');
export const place = (n: number) => tr(`${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`, `${n}-е`);
export const BLOCKED = () => tr('This network blocks the game', 'Сеть не пускает в игру'), BLOCKED_NOTE = () => tr('Try mobile data or another Wi-Fi', 'Попробуйте мобильный интернет или другой\u00a0Wi-Fi');
