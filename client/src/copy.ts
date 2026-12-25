import {say} from './toast.tsx';
import {tr} from './i18n.tsx';

/** Pages opened inside messengers often have no new clipboard, so the old way is tried too. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* closed for this page */ }
  const from = document.activeElement as HTMLElement | null, box = document.createElement('textarea');
  box.value = text; box.readOnly = true; box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
  // Inside the open window: it does not let the focus out.
  (from?.closest('[role=dialog]') ?? document.body).append(box);
  box.select(); box.setSelectionRange(0, text.length);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* not allowed either */ }
  box.remove(); from?.focus({preventScroll: true});
  return ok;
}
/** Copies and says so. */
export const copyAndSay = async (text: string) => {
  const ok = await copyText(text);
  say(ok ? tr('Copied', 'Скопировано') : tr('Could not copy', 'Не удалось скопировать'));
  return ok;
};
