// A sheet that is made only to be printed: everything else on the page is hidden meanwhile.
import {useEffect, useRef} from 'react';

/** Prints `sheet` as soon as it is on the page with its photos, then calls `done`. */
export function usePaper(sheet: object | null, done: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sheet) return;
    let on = true;
    const root = document.documentElement, after = () => { root.classList.remove('printing-test'); done(); };
    addEventListener('afterprint', after);
    // The sheet waits for its photos, but not for ever.
    const photos = Promise.all([...box.current!.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
    void Promise.race([photos, new Promise((ok) => setTimeout(ok, 5000))]).then(() => { if (!on) return; root.classList.add('printing-test'); print(); });
    return () => { on = false; removeEventListener('afterprint', after); root.classList.remove('printing-test'); };
  }, [sheet]);
  return box;
}
