// Under a field with H2SO4 there is a button that makes it H₂SO₄. The focus stays in the field, and Ctrl+Z takes it back.
import {useEffect, useState} from 'react';
import {smallIn, withSmall} from './formulas.ts';
import {tr} from './i18n.tsx';
import {say} from './toast.tsx';

type Field = HTMLTextAreaElement | HTMLInputElement;
/** Fields of cards and questions; the name of a deck too. */
const FIELDS = 'textarea.growing, .part > .field:not(.paste)';
/** All cards of a deck, or all fields of the open question. */
const all = () => [...document.querySelectorAll<Field>('.edit-list textarea.growing, .test-form textarea.growing')].filter((x) => withSmall(x.value) !== x.value);
const put = (el: Field, to: string) => {
  if (!el.isConnected || to === el.value) return;
  Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(el, to);
  el.dispatchEvent(new Event('input', {bubbles: true}));
};
/** One after another: every change of a question is made from the one before it. */
const each = (list: (readonly [Field, string])[]) => { setTimeout(() => list.forEach(([el, to]) => put(el, to))); };
export function FormulaHint() {
  const [on, setOn] = useState<{el: Field; words: string[]; others: number} | null>(null), [, draw] = useState(0);
  useEffect(() => {
    let t = 0;
    const look = () => {
      const el = document.activeElement;
      if (!(el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) || !el.matches(FIELDS)) return setOn(null);
      const words = smallIn(el.value);
      setOn(words.length ? {el, words, others: all().filter((x) => x !== el).length} : null);
    };
    // Not in the middle of a formula: after a short pause.
    const later = () => { clearTimeout(t); t = window.setTimeout(look, 250); }, move = () => draw((n) => n + 1);
    document.addEventListener('focusin', later); document.addEventListener('focusout', later); document.addEventListener('input', later);
    addEventListener('scroll', move, true); addEventListener('resize', move);
    return () => { clearTimeout(t); document.removeEventListener('focusin', later); document.removeEventListener('focusout', later); document.removeEventListener('input', later); removeEventListener('scroll', move, true); removeEventListener('resize', move); };
  }, []);
  if (!on || !on.el.isConnected) return null;
  const r = on.el.getBoundingClientRect(), words = on.words.slice(0, 3).join(', ') + (on.words.length > 3 ? '…' : '');
  const one = () => { const {el} = on, to = withSmall(el.value); el.focus(); el.select(); if (!document.execCommand('insertText', false, to)) put(el, to); setOn(null); };
  const every = () => { const was = all().map((el) => [el, el.value] as const); setOn(null); each(was.map(([el, old]) => [el, withSmall(old)])); say(tr('Formulas changed', 'Формулы исправлены'), () => each(was), tr('Undo', 'Отменить')); };
  // A press must not take the focus away from the field.
  return <div className="formula-hint" style={{top: r.bottom + 4, ...(r.left + 340 > innerWidth ? {right: 8} : {left: r.left})}} onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }} onMouseDown={(e) => e.preventDefault()}>
    <button type="button" onClick={one}>{tr('Change to', 'Заменить на')} <b>{words}</b></button>{on.others > 0 && <button type="button" onClick={every}>{tr('Everywhere', 'Везде')}</button>}</div>;
}
