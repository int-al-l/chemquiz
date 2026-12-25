/** The keyboard of a phone lies over the page: over a window at its bottom, and over the button under the name of a player. They go up by what is hidden: `--kb` and `data-kb`, see style.css. */
export function watchKeyboard() {
  const v = window.visualViewport;
  if (!v || !matchMedia('(pointer: coarse)').matches) return;
  // The bottom of the page as the browser counts it: the bars of the browser may change it.
  const floor = document.createElement('i');
  floor.style.cssText = 'position:fixed;bottom:0;visibility:hidden';
  document.body.append(floor);
  let now = 0;
  const f = () => {
    const under = v.scale < 1.01 ? Math.round(floor.getBoundingClientRect().bottom - v.offsetTop - v.height) : 0, kb = under > 8 ? under : 0;
    if (kb === now) return;
    const more = kb > now, root = document.documentElement;
    now = kb;
    root.style.setProperty('--kb', `${kb}px`); root.toggleAttribute('data-kb', kb > 100);
    // There is less room now, and the field may be out of sight.
    if (more) requestAnimationFrame(() => document.activeElement?.closest('.panel, .nick') && document.activeElement.scrollIntoView({block: 'center'}));
  };
  v.addEventListener('resize', f); v.addEventListener('scroll', f);
}
