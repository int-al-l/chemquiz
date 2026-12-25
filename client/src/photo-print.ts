// Photos are recognised by how they look: the same picture is saved a little differently every time it is loaded.
import {openPhoto} from './api.ts';

const SIDE = 24, CLOSE = 6;
const known = new Map<string, Promise<Uint8ClampedArray | null>>(), files = new WeakMap<Blob, Promise<Uint8ClampedArray | null>>();

async function draw(src: string | Blob): Promise<Uint8ClampedArray | null> {
  try {
    const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
    const {img, close} = await openPhoto(blob);
    const c = document.createElement('canvas');
    c.width = c.height = SIDE;
    const g = c.getContext('2d', {willReadFrequently: true})!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, SIDE, SIDE); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, SIDE, SIDE);
    close();
    return g.getImageData(0, 0, SIDE, SIDE).data;
  } catch { return null; }
}
function print(src: string | Blob) {
  const old = typeof src === 'string' ? known.get(src) : files.get(src);
  if (old) return old;
  const p = draw(src);
  if (typeof src === 'string') known.set(src, p); else files.set(src, p);
  return p;
}
export async function samePicture(a: string | Blob, b: string | Blob) {
  if (a === b) return true;
  const [x, y] = await Promise.all([print(a), print(b)]);
  if (!x || !y) return false;
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += Math.abs(x[i] - y[i]);
  // The alpha channel is always equal, so three channels of four are counted.
  return sum / (x.length * 0.75) < CLOSE;
}
