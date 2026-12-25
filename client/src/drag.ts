// Changing the order of rows by dragging a handle, or with the arrow keys on it. Rows are the children of `box` with data-drag.
import {useRef, useState} from 'react';
import type {CSSProperties, KeyboardEvent, PointerEvent, RefObject} from 'react';

interface Drag {from: number; to: number; dy: number; h: number}
/** What scrolls when the row is near an edge: the nearest box with its own scroll, or the page. */
const scrollerOf = (el: HTMLElement) => {
  for (let x = el.parentElement; x && x !== document.body; x = x.parentElement) if (x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)) return x;
  return document.scrollingElement as HTMLElement;
};
export function useDrag(box: RefObject<HTMLElement | null>, move: (from: number, to: number) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const last = useRef(drag);
  last.current = drag;
  const grab = (e: PointerEvent, from: number) => {
    if (e.button) return;
    e.preventDefault();
    const rows = [...box.current!.children].filter((r): r is HTMLElement => r instanceof HTMLElement && r.dataset.drag !== undefined), row = rows[from];
    const tops = rows.map((r) => r.offsetTop + r.offsetHeight / 2), page = scrollerOf(row), whole = page === document.scrollingElement;
    const gap = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop - rows[0].offsetHeight : 0;
    const y = e.clientY, scroll = page.scrollTop, h = row.offsetHeight + gap;
    let clientY = y;
    const place = () => {
      const dy = clientY - y + page.scrollTop - scroll, middle = tops[from] + dy;
      let to = from;
      while (to + 1 < rows.length && middle > tops[to + 1]) to++;
      while (to > 0 && middle < tops[to - 1]) to--;
      setDrag({from, to, dy, h});
    };
    const onMove = (m: globalThis.PointerEvent) => { clientY = m.clientY; place(); };
    const roll = setInterval(() => {
      const r = whole ? {top: 0, bottom: innerHeight} : page.getBoundingClientRect();
      const by = clientY < r.top + 50 ? -10 : clientY > r.bottom - 50 ? 10 : 0;
      if (by) { page.scrollTop += by; place(); }
    }, 30);
    const end = (u: globalThis.PointerEvent) => {
      clearInterval(roll);
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      const d = last.current;
      setDrag(null);
      if (u.type === 'pointerup' && d && d.from !== d.to) move(d.from, d.to);
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    setDrag({from, to: from, dy: 0, h});
  };
  const key = (e: KeyboardEvent, i: number) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (by) { e.preventDefault(); move(i, i + by); }
  };
  const style = (i: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    const y = i === drag.from ? drag.dy : drag.from < i && i <= drag.to ? -drag.h : drag.to <= i && i < drag.from ? drag.h : 0;
    return {transform: `translateY(${y}px)`};
  };
  return {grab, key, style, held: drag?.from, on: !!drag};
}
