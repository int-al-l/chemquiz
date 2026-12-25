// Joint editing of a deck or a quiz of a group. Every card and question is saved on its own, a moment after the person
// stops typing or leaves it. If somebody else has changed the same one, the person chooses between two versions.
import {useCallback, useEffect, useRef, useState} from 'react';
import {api, newId} from './api.ts';
import type {ApiError} from './api.ts';
import {tr} from './i18n.tsx';

/** A deck or a quiz of one person has been open in two places, see shared/merge.ts. */
export const mergedText = () => tr('Changes from another device have been added', 'Добавлены изменения с другого устройства');

const TYPING = 2500, SOON = 500, POLL = 4000;
export interface Mark {item: string; name: string; avatar: number}
export interface Conflict<T> {id: string; v: number; /** null: it was deleted. */ theirs: T | null; by: string | null; mine: T}
export type SyncStatus = 'saved' | 'wait' | 'failed';
interface Answer {conflicts: {id: string; v?: number; theirs: unknown; by: string | null}[]; versions: Record<string, number>; ids?: Record<string, string>; prev: number; at: number}

/** Marks what is being edited: the nearest data-item around the field in use. */
export function useFocusedItem(on: boolean) {
  const [item, setItem] = useState<string>();
  useEffect(() => {
    if (!on) return;
    const look = () => setTimeout(() => { const el = document.activeElement; setItem(el && el !== document.body && document.hasFocus() ? el.closest<HTMLElement>('[data-item]')?.dataset.item : undefined); });
    document.addEventListener('focusin', look); document.addEventListener('focusout', look); addEventListener('blur', look); addEventListener('focus', look);
    return () => { document.removeEventListener('focusin', look); document.removeEventListener('focusout', look); removeEventListener('blur', look); removeEventListener('focus', look); };
  }, [on]);
  return item;
}

/** Asks again and again who is editing and whether something has changed since `at`. */
export function usePresence(kind: 'deck' | 'quiz', id: string | undefined, on: boolean, item: string | undefined, changed: (at: number) => void) {
  const [editing, setEditing] = useState<Mark[]>([]);
  const page = useRef('');
  page.current ||= newId();
  const tell = useRef(changed);
  tell.current = changed;
  useEffect(() => {
    if (!on || !id) return;
    let live = true;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const r = await api<{at: number; editing: Mark[]}>('/api/presence', 'POST', {kind, id, page: page.current, ...(item && {item})});
        if (!live) return;
        setEditing((old) => (JSON.stringify(old) === JSON.stringify(r.editing) ? old : r.editing));
        tell.current(r.at);
      } catch (e) { if (live && (e as ApiError).status === 404) tell.current(-1); }
    };
    void ask();
    const t = setInterval(() => void ask(), POLL);
    const back = () => { if (!document.hidden) void ask(); };
    document.addEventListener('visibilitychange', back);
    return () => { live = false; clearInterval(t); document.removeEventListener('visibilitychange', back); };
  }, [kind, id, on, item]);
  return editing;
}

export interface SyncOf<T, E extends object> {
  kind: 'deck' | 'quiz'; id: string; on: boolean; at: number;
  items: T[]; setItems: (f: (now: T[]) => T[]) => void;
  /** The name and the like: the last one saved stands. */ extra: E; setExtra: (e: E) => void;
  /** What the server has now, with versions. */ load: () => Promise<{items: T[]; extra: E; at: number}>;
  version: (t: T) => number | undefined;
  /** Two equal keys: nothing to save. */ key: (t: T) => string;
  /** An unfinished card waits. `known`: the server has it already. */ ready: (t: T, known: boolean) => boolean;
  /** What goes to the server. */ wire: (t: T, v: number) => object;
  /** Whether the order is changed here too. */ ordered?: boolean;
  /** Another person's version, as an item of the list. */ take: (id: string, theirs: unknown, mine: T) => T;
  /** Whether a text that was not chosen is kept in the history. */ history?: boolean;
}
export function useSync<T extends {id: string}, E extends object>(o: SyncOf<T, E>) {
  const [status, setStatus] = useState<SyncStatus>('saved');
  // 403 or 404: the server will not take anything from this person any more.
  const [shut, setShut] = useState(0), closed = useRef(false);
  const [conflicts, setConflicts] = useState<Conflict<T>[]>([]);
  const opt = useRef(o), now = useRef(o.items), extra = useRef(o.extra);
  opt.current = o; now.current = o.items; extra.current = o.extra;
  // What the server is known to have.
  const base = useRef<Map<string, {v: number; key: string}>>(null!), baseExtra = useRef(o.extra), order = useRef<string[]>([]), at = useRef(o.at);
  if (!base.current) { base.current = new Map(o.items.map((t) => [t.id, {v: o.version(t) ?? 1, key: o.key(t)}])); order.current = o.items.map((t) => t.id); }
  const held = useRef(new Set<string>()), lost = useRef<object[]>([]);
  const running = useRef<Promise<boolean> | null>(null);
  const dirty = (t: T) => base.current.get(t.id)?.key !== opt.current.key(t);

  const pending = () => {
    const p = opt.current, list = now.current;
    const set = list.filter((t) => dirty(t) && p.ready(t, base.current.has(t.id)) && !held.current.has(t.id)), drop = [...base.current.keys()].filter((id) => !list.some((t) => t.id === id));
    const saved = list.filter((t) => base.current.has(t.id) || set.includes(t)).map((t) => t.id);
    const moved = p.ordered && saved.join() !== order.current.join() ? saved : undefined;
    const more = Object.fromEntries(Object.entries(extra.current).filter(([k, v]) => v !== (baseExtra.current as Record<string, unknown>)[k] && (typeof v !== 'string' || k !== 'name' || v.trim())));
    if (!set.length && !drop.length && !moved && !Object.keys(more).length && !lost.current.length) return null;
    return {set, drop, moved, more, lost: lost.current, extra: extra.current};
  };
  const pull = useCallback(async () => {
    const p = opt.current, got = await p.load();
    if (got.at < at.current) return;
    const local = now.current, old = base.current, mine = new Map(local.map((t) => [t.id, t])), server = new Set(got.items.map((t) => t.id));
    const fresh = got.items.filter((t) => mine.has(t.id) || !old.has(t.id)).map((t) => { const m = mine.get(t.id); return m && dirty(m) ? m : t; });
    const known = local.filter((t) => old.has(t.id)).map((t) => t.id);
    let next = fresh;
    const after = (list: T[], from: T[], extras: T[]) => { for (const t of extras) { const i = from.indexOf(t), before = from.slice(0, i).reverse().find((x) => list.some((y) => y.id === x.id)); list.splice(before ? list.findIndex((y) => y.id === before.id) + 1 : 0, 0, t); } return list; };
    if (p.ordered && known.join() !== order.current.join()) {
      // The person has moved something and it is not saved yet: their order stays, new questions find their places.
      const byId = new Map(fresh.map((t) => [t.id, t]));
      next = after(local.flatMap((t) => byId.get(t.id) ?? []), fresh, fresh.filter((t) => !mine.has(t.id)));
    }
    // New here, or changed here and deleted there.
    next = after([...next], local, local.filter((t) => !server.has(t.id) && (!old.has(t.id) || dirty(t))));
    const versions = new Map(got.items.map((t) => [t.id, {v: p.version(t) ?? 1, key: p.key(t)}]));
    for (const t of local) if (old.has(t.id) && dirty(t)) versions.set(t.id, old.get(t.id)!);
    const same = JSON.stringify(extra.current) === JSON.stringify(baseExtra.current);
    base.current = versions; order.current = got.items.map((t) => t.id); at.current = got.at; baseExtra.current = got.extra;
    now.current = next; p.setItems(() => next);
    if (same) { extra.current = got.extra; p.setExtra(got.extra); }
  }, []);
  const flush = useCallback((): Promise<boolean> => running.current ??= (async () => {
    for (;;) {
      if (closed.current) return false;
      const p = opt.current, out = pending();
      if (!out) { setStatus('saved'); return true; }
      const keys = new Map(out.set.map((t) => [t.id, p.key(t)]));
      let r: Answer;
      try {
        r = await api<Answer>(`/api/${p.kind === 'deck' ? 'decks' : 'tests'}/${p.id}/sync`, 'POST', {...out.more, ...(out.set.length && {set: out.set.map((t) => p.wire(t, base.current.get(t.id)?.v ?? 0))}),
          ...(out.drop.length && {drop: out.drop}), ...(out.moved && {order: out.moved}), ...(out.lost.length && {lost: out.lost})});
      } catch (e) { const s = (e as ApiError).status; if (s === 403 || s === 404) { closed.current = true; setShut(s); } setStatus('failed'); return false; }
      lost.current = lost.current.filter((x) => !out.lost.includes(x));
      for (const id of out.drop) base.current.delete(id);
      const more: Conflict<T>[] = [];
      let stuck = false;
      for (const t of out.set) {
        const id = r.ids?.[t.id] ?? t.id, c = r.conflicts.find((x) => x.id === t.id);
        if (id !== t.id) { now.current = now.current.map((x) => (x.id === t.id ? {...x, id} : x)); const list = now.current; p.setItems(() => list); }
        if (c) { const mine = now.current.find((x) => x.id === t.id) ?? t; held.current.add(t.id); more.push({id: t.id, v: c.v ?? (c.theirs as {v?: number} | null)?.v ?? 0, theirs: c.theirs ? p.take(t.id, c.theirs, mine) : null, by: c.by, mine}); }
        else if (r.versions[id]) base.current.set(id, {v: r.versions[id], key: keys.get(t.id)!});
        else stuck = true;
      }
      if (out.moved) order.current = out.moved; else order.current = now.current.filter((t) => base.current.has(t.id)).map((t) => t.id);
      baseExtra.current = {...baseExtra.current, ...out.more};
      if (more.length) setConflicts((x) => [...x, ...more]);
      // Somebody else has saved something in between.
      const missed = r.prev !== at.current;
      at.current = r.at;
      if (missed) await pull().catch(() => {});
      if (stuck) { setStatus('failed'); return false; }
    }
  })().finally(() => { running.current = null; }), []);

  const item = useFocusedItem(o.on);
  const editing = usePresence(o.kind, o.id, o.on, item, (t) => { if (t > at.current && !running.current) void pull().catch(() => {}); });
  const state = JSON.stringify([o.items.map((t) => [t.id, o.key(t)]), o.extra]);
  useEffect(() => {
    if (!o.on || !pending()) return;
    setStatus((s) => (s === 'failed' ? s : 'wait'));
    const t = setTimeout(() => void flush(), item ? TYPING : SOON);
    return () => clearTimeout(t);
  }, [state, item, o.on, conflicts]);
  useEffect(() => {
    if (!o.on) return;
    const leave = (e: BeforeUnloadEvent) => { if (pending() && !closed.current) { void flush(); e.preventDefault(); } };
    const hide = () => { if (document.hidden && pending()) void flush(); };
    const again = setInterval(() => { if (status === 'failed' && pending()) void flush(); }, 5000);
    addEventListener('beforeunload', leave); document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(again); removeEventListener('beforeunload', leave); document.removeEventListener('visibilitychange', hide); };
  }, [o.on, status]);
  useEffect(() => () => { if (opt.current.on && pending()) void flush(); }, []);

  /** The person has chosen. The other text goes to the history. */
  const resolve = (c: Conflict<T>, keepMine: boolean) => {
    held.current.delete(c.id);
    const p = opt.current;
    if (keepMine) {
      if (c.theirs) base.current.set(c.id, {v: c.v, key: p.key(c.theirs)});
      else if (c.v) base.current.set(c.id, {v: c.v, key: ''});
      else base.current.delete(c.id);
      if (!now.current.some((t) => t.id === c.id)) p.setItems((l) => [...l, c.mine]);
    } else {
      if (p.history && c.theirs) lost.current = [...lost.current, p.wire(now.current.find((t) => t.id === c.id) ?? c.mine, c.v)];
      if (c.theirs) { const {theirs} = c; base.current.set(c.id, {v: c.v, key: p.key(theirs)}); now.current = now.current.map((t) => (t.id === c.id ? theirs : t)); }
      else { base.current.delete(c.id); now.current = now.current.filter((t) => t.id !== c.id); }
      const next = now.current;
      p.setItems(() => next);
    }
    setConflicts((x) => x.filter((y) => y.id !== c.id));
  };
  /** Items that cannot be saved yet because something is missing in them. */
  const unfinished = o.on ? o.items.filter((t) => dirty(t) && !o.ready(t, base.current.has(t.id))).length : 0;
  return {/** It is on the server already. */ known: (id: string) => base.current.has(id), status, shut, flush, pull, conflicts, resolve, editing, unfinished};
}
