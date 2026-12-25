import {Icon, Modal} from '@gravity-ui/uikit';
import {useEffect, useRef, useState, type PointerEvent, type ReactNode} from 'react';
import {Magnifier, Plus, Xmark} from './icons.ts';
import {tr} from './i18n.tsx';
import {useBackStep} from './trail.ts';
import {Photo} from './photo.tsx';
import './zoom.css';

type Picture = {src: string; alt?: string};
type Point = {x: number; y: number};
const fit = {x: 0, y: 0, scale: 1};
const limit = (v: number, max: number) => Math.min(max, Math.max(-max, v));

function ViewerBody({src, alt, close}: Picture & {close: () => void}) {
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const fingers = useRef(new Map<number, Point>());
  const [view, setView] = useState(fit);

  // Keep the content under the pointer (or the midpoint of two fingers) stationary during zoom.
  function move(factor: number, from?: Point, to = from) {
    const rect = stage.current!.getBoundingClientRect();
    const img = image.current!;
    if (!img.naturalWidth || !rect.width || !rect.height) return;
    const ratio = Math.min(1, rect.width / img.naturalWidth, rect.height / img.naturalHeight);
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    setView(prev => {
      const scale = Math.max(1, Math.min(8, prev.scale * factor));
      const k = scale / prev.scale;
      const x = ((to?.x ?? cx) - cx) + (prev.x - ((from?.x ?? cx) - cx)) * k;
      const y = ((to?.y ?? cy) - cy) + (prev.y - ((from?.y ?? cy) - cy)) * k;
      return {scale,
        x: limit(x, Math.max(0, (img.naturalWidth * ratio * scale - rect.width) / 2)),
        y: limit(y, Math.max(0, (img.naturalHeight * ratio * scale - rect.height) / 2))};
    });
  }

  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      move(Math.exp(-Math.sign(e.deltaY) * .17), {x: e.clientX, y: e.clientY});
    };
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === '+' || e.key === '=') move(1.5);
      else if (e.key === '-') move(1 / 1.5);
      else if (e.key === '0') setView(fit);
      else if (!['1', '2', '3', '4', 'Enter', ' ', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      // Do not answer, advance the quiz or flip a flashcard behind the dialog.
      e.stopPropagation();
    };
    const resize = () => setView(fit);
    el.addEventListener('wheel', wheel, {passive: false});
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', resize);
    return () => {
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const pressed = useRef<Point & {mouse: boolean} | null>(null);
  const toggle = (at: Point) => move(view.scale > 1 ? 1 / view.scale : 2, at);
  function drag(e: PointerEvent<HTMLDivElement>) {
    const points = fingers.current;
    const prev = points.get(e.pointerId);
    if (!prev) return;
    const next = {x: e.clientX, y: e.clientY};
    points.set(e.pointerId, next);
    const other = [...points.values()].find(p => p !== next);
    if (!other) return move(1, prev, next);
    const distance = (p: Point) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
    const middle = (p: Point) => ({x: (p.x + other.x) / 2, y: (p.y + other.y) / 2});
    move(distance(next) / distance(prev), middle(prev), middle(next));
  }

  return <>
    <div className="zoom-controls">
      <button type="button" aria-label={tr('Zoom out', 'Уменьшить')} disabled={view.scale <= 1} onClick={() => move(1 / 1.5)}>−</button>
      <button type="button" aria-label={tr('Fit image', 'Вписать фото')} onClick={() => setView(fit)}>{Math.round(view.scale * 100)}%</button>
      <button type="button" aria-label={tr('Zoom in', 'Увеличить')} disabled={view.scale >= 8} onClick={() => move(1.5)}><Icon data={Plus} size={22} /></button>
      <button type="button" autoFocus aria-label={tr('Close', 'Закрыть')} onClick={close}><Icon data={Xmark} size={26} /></button>
    </div>
    <div className="zoom-stage" ref={stage} style={{cursor: view.scale > 1 ? 'grab' : 'zoom-in'}}
      onClick={e => {
        // The cursor promises it: a mouse click on the picture enlarges it. Beside the picture any tap closes the viewer.
        const from = pressed.current, img = image.current!, box = e.currentTarget.getBoundingClientRect(), {clientX: x, clientY: y} = e;
        if (!from || Math.hypot(x - from.x, y - from.y) > 6 || !img.naturalWidth) return;
        const ratio = Math.min(1, box.width / img.naturalWidth, box.height / img.naturalHeight);
        const beside = Math.abs(x - box.left - box.width / 2) > img.naturalWidth * ratio / 2 + 16 || Math.abs(y - box.top - box.height / 2) > img.naturalHeight * ratio / 2 + 16;
        if (beside && view.scale === 1) close();
        else if (from.mouse) toggle({x, y});
      }}
      onDoubleClick={e => { if (!pressed.current?.mouse) toggle({x: e.clientX, y: e.clientY}); }}
      onPointerDown={e => {
        if (e.button !== 0 || fingers.current.size >= 2) return;
        // Two fingers are never a tap.
        pressed.current = fingers.current.size ? null : {x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse'};
        e.currentTarget.setPointerCapture(e.pointerId);
        fingers.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
      }}
      onPointerMove={drag} onLostPointerCapture={e => fingers.current.delete(e.pointerId)}>
      <Photo ref={image} alt={alt ?? ''} src={src}
        style={{transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`}} />
    </div>
  </>;
}

/** The photo over the whole page. */
export function Viewer({src, alt, onClose}: Picture & {onClose: () => void}) {
  useBackStep(true, onClose);
  return <Modal open onOpenChange={(on) => { if (!on) onClose(); }} aria-label={tr('Image viewer', 'Просмотр фото')} className="zoom-modal" contentClassName="zoom-viewer"><ViewerBody src={src} alt={alt} close={onClose} /></Modal>;
}

function Trigger({src, alt, compact}: Picture & {compact?: boolean}) {
  const [open, setOpen] = useState(false);
  const label = tr('Enlarge image', 'Увеличить фото');
  return <>
    <button className={compact ? 'zoom-trigger' : 'pic zoom-photo'} type="button" aria-haspopup="dialog"
      aria-label={alt ? label + ' — ' + alt : label} onClick={() => setOpen(true)}>
      {!compact && <Photo src={src} alt={alt ?? ''} />}
      <span className="zoom-symbol"><Icon data={Magnifier} size={19} /></span>
    </button>
    {open && <Viewer src={src} alt={alt} onClose={() => setOpen(false)} />}
  </>;
}

export const ZoomPic = (p: Picture) => <Trigger key={p.src} {...p} />;
export const ZoomButton = (p: Picture) => <Trigger key={p.src} {...p} compact />;

// The zoom control is a sibling of the answer button so neither action triggers the other.
export function ZoomChoice({src, alt, children}: {src?: string; alt: string; children: ReactNode}) {
  return src ? <div className="zoom-choice">{children}<ZoomButton src={src} alt={alt} /></div> : <>{children}</>;
}
