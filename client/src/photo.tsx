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

/** A photo of the page itself on its way to another place. */
const MOVED = 'application/x-odanquiz-photo';
interface Places {
  /** A table or a document: it goes to the import. */ table?: (file: File) => void;
  /** The same as text; true when it is a list. */ text?: (text: string) => boolean;
  /** The place that will take what is over this element: it is marked while a photo is held above the page. `n` is the number of photos. */ spot: (at: Element | null, n: number) => Element | null | undefined;
  /** A photo dragged from one place of the page to another. Places have `data-photo` with their names; those with a photo are draggable. */ move?: (from: string, to: string) => void;
}
/** Photos copied somewhere and pasted, or dragged to the page. `at` is the field with the cursor or the place under the mouse. */
export function usePhotosIn(on: boolean, take: (files: File[], at: Element | null, dropped: boolean) => void, places?: Places) {
  const now = useRef({take, places});
  now.current = {take, places};
  useEffect(() => {
    if (!on) return;
    const page = document.documentElement;
    let marked: Element | null = null;
    const mark = (el: Element | null) => { if (el === marked) return; marked?.classList.remove('photo-here'); marked = el; el?.classList.add('photo-here'); };
    const clear = () => { mark(null); delete page.dataset.photos; };
    const photos = (d: DataTransfer | null) => [...d?.files ?? []].filter((f) => f.type.startsWith('image/'));
    const paste = (e: ClipboardEvent) => {
      const files = photos(e.clipboardData), text = e.clipboardData?.getData('text/plain') ?? '';
      // A table pasted when no field is open.
      if (text.trim() && !e.defaultPrevented && !document.activeElement?.matches('input, textarea, [contenteditable]') && now.current.places?.text?.(text)) return e.preventDefault();
      // Cells of Excel come both as words and as their picture: the words are meant.
      if (!files.length || e.clipboardData!.types.includes('text/plain') || document.querySelector('.sketch')) return;
      e.preventDefault();
      now.current.take(files, document.activeElement, false);
    };
    const start = (e: DragEvent) => {
      const from = (e.target as Element).closest?.('[data-photo][draggable=true]');
      if (!from || !now.current.places?.move) return;
      e.dataTransfer!.setData(MOVED, from.getAttribute('data-photo')!);
      e.dataTransfer!.effectAllowed = 'move';
      // The marks change the page, and a page changed in this very moment ends the drag.
      setTimeout(() => { page.dataset.photos = 'move'; });
    };
    const over = (e: DragEvent) => {
      const d = e.dataTransfer, moved = !!d?.types.includes(MOVED), at = e.target as Element;
      if (!moved && !d?.types.includes('Files')) return;
      const n = Math.max(1, [...d!.items ?? []].filter((x) => x.kind === 'file').length), table = !moved && n === 1 && !!now.current.places?.table && !!d?.items?.[0] && !d.items[0].type.startsWith('image/');
      const spot = moved ? at.closest?.('[data-photo]') : table ? document.querySelector('[data-table-add]') : now.current.places?.spot(at, n);
      if (!moved || spot) { e.preventDefault(); d!.dropEffect = moved ? 'move' : 'copy'; }
      page.dataset.photos ??= table ? 'table' : 'file';
      mark(spot ?? null);
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) clear(); };
    const drop = (e: DragEvent) => {
      const from = e.dataTransfer?.getData(MOVED), files = photos(e.dataTransfer);
      clear();
      if (e.defaultPrevented) return;
      if (from) {
        const to = (e.target as Element).closest?.('[data-photo]')?.getAttribute('data-photo');
        e.preventDefault();
        if (to && to !== from) now.current.places?.move?.(from, to);
      } else if (files.length) { e.preventDefault(); now.current.take(files, e.target as Element, true); }
      else if (now.current.places?.table && e.dataTransfer?.files.length === 1 && /\.(xlsx|csv|tsv|txt|md|gift|docx|apkg|colpkg)$/i.test(e.dataTransfer.files[0].name)) { e.preventDefault(); now.current.places.table(e.dataTransfer.files[0]); }
      else if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); say(tr('Only photos can be dropped here. For a table or a text use Import.', 'Сюда можно перетащить только фото. Для таблицы или текста есть «Импорт».')); }
    };
    const all: [string, (e: never) => void][] = [['paste', paste], ['dragstart', start], ['dragover', over], ['dragleave', leave], ['drop', drop], ['dragend', clear]];
    for (const [name, f] of all) document.addEventListener(name, f as EventListener);
    return () => { clear(); for (const [name, f] of all) document.removeEventListener(name, f as EventListener); };
  }, [on]);
}
/** A file dropped past its place must not open instead of the site: what is on the page would be gone. */
export function keepPage() {
  const files = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files') && !e.defaultPrevented;
  addEventListener('dragover', (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'none'; } });
  addEventListener('drop', (e) => { if (files(e)) e.preventDefault(); });
}
