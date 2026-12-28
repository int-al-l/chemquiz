import {useEffect, useRef, useState} from 'react';
import {api, uploadPhoto} from './api.ts';
import {ZOOM, centred, drawCloseup, freeCorner, glass, layout} from './closeup.ts';
import type {Look} from './closeup.ts';
import {useI18n} from './i18n.tsx';
import {Failed, Main, Panel, Second, Waiting} from './ui.tsx';

/** Photos with a close-up and what they were made of: such a photo is changed from its original and not marked twice. null: made before the site began to remember it. */
interface Made {from: string; look: Look}
const made = new Map<string, Made | null>();
export const isCloseup = (image: string) => /-zoom\.\w+$/.test(image);
export async function originalOf(image: string): Promise<Made | null> {
  if (!isCloseup(image)) return null;
  if (!made.has(image)) { const r = await api<Made | {from: null}>(`/api/closeups/${image.split('/').pop()}`); made.set(image, r.from ? r as Made : null); }
  return made.get(image)!;
}

export function Closeup({image, onClose, onDone}: {image: string; onClose: () => void; onDone: (image: string) => void}) {
  const {t, errorText} = useI18n();
  const [first, setFirst] = useState<Made | null | undefined>(() => (isCloseup(image) ? made.get(image) : null)), src = first === undefined ? undefined : first?.from ?? image;
  const [img, setImg] = useState<HTMLImageElement>();
  const [look, setLook] = useState<Look>();
  const [failed, setFailed] = useState(0), [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false), [error, setError] = useState<Error>();
  const canvas = useRef<HTMLCanvasElement>(null), held = useRef<'' | 'spot' | 'glass'>(''), tap = useRef<{x: number; y: number} | null>(null);
  /** The corner was chosen by the person and stays. */
  const fixed = useRef(false);
  useEffect(() => { if (first === undefined) void originalOf(image).then(setFirst, () => setFailed(turn + 1)); }, [image, turn]);
  useEffect(() => {
    if (!src) return;
    fixed.current = !!first;
    const i = new Image(); i.src = src;
    i.decode().then(() => { const start = {x: 0.5, y: 0.5, zoom: 4}; setImg(i); const corner = freeCorner(i, i.naturalWidth, i.naturalHeight, start); setLook(first?.look ?? {...start, ...centred(i, i.naturalWidth, i.naturalHeight, {...start, corner}), corner}); }, () => setFailed(turn + 1));
  }, [src, turn]);
  useEffect(() => { if (img && look && canvas.current) drawCloseup(canvas.current, img, img.naturalWidth, img.naturalHeight, look); }, [img, look]);
  const change = (part: Partial<Look>) => setLook((l) => {
    if (!l || !img) return l;
    const next = {...l, ...part};
    return fixed.current || 'corner' in part ? next : {...next, corner: freeCorner(img, img.naturalWidth, img.naturalHeight, next)};
  });
  /** Where the pointer is on the picture. */
  const at = (e: React.PointerEvent) => { const c = canvas.current!, b = c.getBoundingClientRect(); return {x: (e.clientX - b.left) * c.width / b.width, y: (e.clientY - b.top) * c.height / b.height}; };
  const l = img && layout(img.naturalWidth, img.naturalHeight), part = (v: number, side: number) => Math.min(1, Math.max(0, v / side));
  const move = (e: React.PointerEvent) => {
    if (!held.current || !l || !look) return;
    const p = at(e);
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 6) tap.current = null;
    if (held.current === 'spot') return change({x: part(p.x, l.w), y: part(p.y, l.h)});
    const corner = p.y < l.H / 2 ? (p.x < l.W / 2 ? 0 : 1) : p.x < l.W / 2 ? 3 : 2;
    if (corner !== look.corner) { fixed.current = true; change({corner}); }
  };
  const key = (e: React.KeyboardEvent) => {
    const by = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key];
    if (!by || !look) return;
    e.preventDefault(); change({x: part(look.x + by[0] * 0.01, 1), y: part(look.y + by[1] * 0.01, 1)});
  };
  const save = async () => {
    setBusy(true); setError(undefined);
    try {
      const blob = await new Promise<Blob | null>((ok) => canvas.current!.toBlob(ok, 'image/jpeg', 0.95));
      if (!blob) throw new Error('This photo cannot be opened');
      const done = await uploadPhoto(new File([blob], 'photo.jpg', {type: 'image/jpeg'}), false, undefined, true);
      made.set(done, {from: src!, look: look!}); void api('/api/closeups', 'POST', {image: done, from: src, look}).catch(() => {}); onDone(done); onClose();
    } catch (e) { setError(e as Error); setBusy(false); }
  };
  return <Panel open tall kind="closeup" title={t('Close-up', 'Крупный план')} onClose={onClose} foot={<>{error && <p className="error" role="alert">{errorText(error)}</p>}{first && <Second onClick={() => { onDone(first.from); onClose(); }}>{t('Remove the close-up', 'Убрать крупный план')}</Second>}<Main disabled={!look || busy} onClick={() => void save()}>{t('Done', 'Готово')}</Main></>}>
    {failed > turn ? <Failed again={() => setTurn(failed)} /> : !look ? <Waiting slow /> : <>
      <p className="note">{t('Tap the part to enlarge. Drag the glass to move it to another corner.', 'Нажмите на деталь, которую нужно увеличить. Лупу можно перетащить в другой угол.')}</p>
      <div className="closeup-box"><canvas ref={canvas} tabIndex={0} role="img" aria-label={t('Photo with a close-up. Arrow keys move the part', 'Фото с крупным планом. Стрелки сдвигают деталь')} onKeyDown={key}
        onPointerDown={(e) => { if (e.button !== 0 || !l) return; const p = at(e), g = glass(l, look); held.current = Math.hypot(p.x - g.x, p.y - g.y) < g.R ? 'glass' : 'spot'; tap.current = {x: e.clientX, y: e.clientY}; e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
        onPointerMove={move} onPointerUp={() => { if (held.current === 'spot' && tap.current && img && look) change(centred(img, img.naturalWidth, img.naturalHeight, look)); held.current = ''; }} onPointerCancel={() => { held.current = ''; }} /></div>
      <label className="closeup-zoom"><span>{t('Zoom', 'Увеличение')}</span><input type="range" {...ZOOM} value={look.zoom} onChange={(e) => change({zoom: e.target.valueAsNumber})} /><b>{look.zoom}×</b></label></>}</Panel>;
}
