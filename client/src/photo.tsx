// Photos as they are shown: a light drawing without a background gets a plate, a small photo is not stretched more than twice.
import {createContext, useContext, useEffect, useRef, useState} from 'react';
import type {ComponentProps} from 'react';
import {uploadPhoto} from './api.ts';
import {tr} from './i18n.tsx';
import {isPale} from './pale.ts';
import {say} from './toast.tsx';

/** How much the page around is enlarged: the big screen is drawn at one size and scaled. */
export const PhotoScale = createContext(1);
const pale = new Map<string, boolean>();
const seeThrough = (src: string) => /^blob:|\.(png|webp|gif|svg|avif)(\?|$)/i.test(src);
/** Told to the browser as a picture of half the density, a photo counts as twice as big; `object-fit: scale-down` goes no further. */
const twice = (src: string, scale: number) => `${src.replaceAll(' ', '%20').replaceAll(',', '%2C')} ${+(scale / 2).toFixed(3)}x`;

export function Photo({src, alt = '', className = '', ...rest}: Omit<ComponentProps<'img'>, 'src'> & {src: string}) {
  const scale = useContext(PhotoScale);
  const [, draw] = useState(0);
  return <img {...rest} alt={alt} draggable={false} className={`${className} ${pale.get(src) ? 'pale' : ''}`.trim() || undefined}
    {...(src.startsWith('data:') ? {src} : {srcSet: twice(src, scale)})}
    onLoad={(e) => {
      if (pale.has(src) || !seeThrough(src)) return;
      const img = e.currentTarget, yes = isPale(img, img.naturalWidth, img.naturalHeight);
      pale.set(src, yes);
      if (yes) draw((n) => n + 1);
    }} />;
}
/** Sends a photo to the site. A very small one is taken too, with a warning. */
export const takePhoto = (file: File) => uploadPhoto(file, false, () => say(tr('This photo is small and may look blurry.', 'Фото маленькое и может выглядеть размытым.')));

/** Photos copied somewhere and pasted, or dragged to the page. `at` is the field with the cursor or the place under the mouse. */
export function usePhotosIn(on: boolean, take: (files: File[], at: Element | null) => void) {
  const now = useRef(take);
  now.current = take;
  useEffect(() => {
    if (!on) return;
    const photos = (d: DataTransfer | null) => [...d?.files ?? []].filter((f) => f.type.startsWith('image/'));
    const paste = (e: ClipboardEvent) => {
      const files = photos(e.clipboardData);
      // Cells of Excel come both as words and as their picture: the words are meant.
      if (!files.length || e.clipboardData!.types.includes('text/plain') || document.querySelector('.sketch')) return;
      e.preventDefault();
      now.current(files, document.activeElement);
    };
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const files = photos(e.dataTransfer);
      if (!files.length || e.defaultPrevented) return;
      e.preventDefault();
      now.current(files, e.target as Element);
    };
    document.addEventListener('paste', paste); document.addEventListener('dragover', over); document.addEventListener('drop', drop);
    return () => { document.removeEventListener('paste', paste); document.removeEventListener('dragover', over); document.removeEventListener('drop', drop); };
  }, [on]);
}
/** A file dropped past its place must not open instead of the site: what is on the page would be gone. */
export function keepPage() {
  const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !e.defaultPrevented;
  addEventListener('dragover', (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'none'; } });
  addEventListener('drop', (e) => { if (files(e)) e.preventDefault(); });
}
