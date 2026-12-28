import {useEffect, useState} from 'react';

/** A hundred SVG pictures in motion are redrawn at every step, bitmaps are not.
 *  Where many avatars move at once, each one is drawn here once and then only moved. */
const SIZE = 256;
const ready = new Map<string, string>(), started = new Map<string, Promise<void>>();
async function draw(src: string) {
  const picture = new Image(SIZE, SIZE);
  picture.src = src;
  await picture.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d')!.drawImage(picture, 0, 0, SIZE, SIZE);
  ready.set(src, canvas.toDataURL());
}
/** The bitmap of a picture; until it is drawn, or if it cannot be, the picture itself. */
export function useStamp(src: string) {
  const [, redraw] = useState(0);
  useEffect(() => {
    if (ready.has(src)) return;
    let open = true;
    if (!started.has(src)) started.set(src, draw(src).catch(() => { started.delete(src); }));
    void started.get(src)!.then(() => { if (open) redraw((n) => n + 1); });
    return () => { open = false; };
  }, [src]);
  return ready.get(src) ?? src;
}
