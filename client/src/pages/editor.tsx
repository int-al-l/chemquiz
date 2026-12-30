import {MAX_CARDS} from '../../../shared/quiz.ts';
import {ImageSource} from '../ImageSource.tsx';
import {CircleInfo} from '../icons.ts';
import {useGot, useGuide} from '../guide.tsx';
import {CoverPicker} from '../CoverPicker.tsx';
import {memo, useEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {useLocation, useNavigate, useParams, Navigate} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {Check, FileArrowDown, Grip, Layers, Picture, PicturePlus, Plus, Xmark} from '../icons.ts';
import {tr, useI18n} from '../i18n.tsx';
import {api, away, store, matches, meant, newId, spliced} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import type {ApiError} from '../api.ts';
import {CardPanel, okCard} from './card-panel.tsx';
import {DeckImport, importTips, twiceText} from './deck-import.tsx';
import type {Imported} from './deck-import.tsx';
import {ConflictWindow, EditingNow, History, run, showCard, useBase} from './group-parts.tsx';
import {useDrag} from '../drag.ts';
import {useSync, mergedText} from '../sync.ts';
import {since} from '../../../shared/merge.ts';
import {say, useUndo} from '../toast.tsx';
import {SEARCH_FROM, MoreShots, GrowingField, fmt, Ask, Failed, IconButton, Main, Page, Pic, Search, Shut, SignInFirst, Waiting, useHush, useLoad, useSession, soft} from '../ui.tsx';
import {Shelf} from './shelf.tsx';
import {retreat, useBackStep} from '../trail.ts';
import {pastedCards} from '../import.ts';
import {photoName} from '../photo-name.ts';
import {Photo, takePhoto, usePhotosIn} from '../photo.tsx';

/** A photo that did not get to the site. The card waits for another one: until then the deck cannot be saved. */
export interface FailedPhoto {name: string; reason: string; /** The file is here and can be sent once more. */ again?: File}
export interface Draft extends Card {wide?: boolean; /** Its version in a deck of a group. */ v?: number; failed?: FailedPhoto}

const ok = (c: Draft) => !c.failed && okCard(c);

/** A row nobody has filled in is not saved and does not stop the others. */
const blank = (c: Draft) => !c.failed && !c.images.length && !c.name.trim() && !c.description.trim();
/** Drawn again only when something in `on` has changed: typing stays quick in a deck of a thousand cards. */
const Row = memo(({draw}: {on: unknown[]; draw: () => ReactNode}) => draw(), (a, b) => a.on.every((x, i) => Object.is(x, b.on[i])));
/** `from`: the deck as it was opened, so that cards added on another device meanwhile are not taken for deleted ones. */
interface Unsaved {name: string; icon: number | string; list: Draft[]; from?: Opened}
interface Opened {name: string; icon: number | string; cards: Card[]}
/** What is being written also lives in the tab: a phone may drop a page in the background, and a reload does not ask there. */
const tab = {
  get(key: string): Unsaved | null { try { const v = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Unsaved | null; return v && Array.isArray(v.list) ? v : null; } catch { return null; } },
  // A photo that has not been sent cannot be kept: its file is gone with the page.
  set(key: string, u: Unsaved) { try { sessionStorage.setItem(key, JSON.stringify({...u, list: u.list.map(({failed: _, ...c}) => c)})); } catch { /* full or blocked */ } },
  del(key: string) { try { sessionStorage.removeItem(key); } catch { /* blocked */ } },
};

export function Editor() {
  const {t} = useI18n();
  const {id} = useParams();
  const {user} = useSession();
  const base = useBase();
  useHush(true);
  const l = useLoad(() => (id ? api<DeckFull>(`/api/decks/${id}`) : Promise.resolve(null)), id ?? 'new');
  if (!user) return <SignInFirst kind="decks" title={id ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')} back={id ? `/d/${id}` : '/library'}>{id ? t('Sign in to edit the deck', 'Войдите, чтобы изменить колоду') : t('Sign in to make decks', 'Войдите, чтобы создавать колоды')}</SignInFirst>;
  if (l.data === undefined) return <Page wide back={id ? `/d/${id}` : '/library'} title={id ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')}>{l.error ? <Failed list={base ? '/groups' : '/library'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (l.data && !l.data.edit) return <Navigate to={`${base}/d/${id}`} replace />;
  return <Form deck={l.data} />;
}

function Form({deck}: {deck: DeckFull | null}) {
  const {t, cards, lang, errorText} = useI18n();
  const go = useNavigate();
  const g = useGuide();
  const {online, refresh, user} = useSession();
  const base = useBase(), back = deck ? `${base}/d/${deck.id}` : '/library';
  // A deck of a group has no Save: every card is saved on its own.
  const shared = !!deck?.owned && deck.groups.length > 0;
  const loc = useLocation();
  // What was not saved when the page was left, if the person asked for it back.
  const tabKey = `editor-${user!.id}-${deck?.id ?? 'new'}`;
  const [found] = useState(() => (shared ? null : tab.get(tabKey)));
  const asked = (loc.state as {unsaved?: Unsaved} | null)?.unsaved, unsaved = found ?? asked;
  const [initialIcon] = useState(() => deck?.icon ?? Math.floor(Math.random() * 8));
  const [icon, setIcon] = useState(unsaved?.icon ?? initialIcon);
  const [name, setName] = useState(unsaved?.name ?? deck?.name ?? '');
  const first = (): Draft[] => deck?.cards.map((c) => ({...c, wide: !!c.description})) ?? [{id: newId(), name: '', description: '', images: []}]; // a new deck opens with a row to fill in
  const [list, setList] = useState<Draft[]>(() => unsaved?.list ?? first());
  const full = list.filter((c) => !blank(c));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{cause: Error; file?: string}>();
  const [panel, setPanel] = useState<'' | 'library' | 'import'>('');
  /** A table or a list pasted into a card. */
  const [pasted, setPasted] = useState<{text: string | File; card?: string} | null>(null);
  const [edit, setEdit] = useState<Draft | null>(null);
  const opened = useRef<Opened | undefined>(unsaved?.from ?? deck ?? undefined);
  const content = (name: string, cards: Card[]) => JSON.stringify([name, cards.map((c) => [c.id, c.name, c.description, c.images])]);
  const [issues, setIssues] = useState<string[]>([]);
  // The first time a deck is made, the guide to Import starts; during guide A it comes after the name.
  useEffect(() => { if (!deck && user && !user.importGuideDone && !g.step) g.start('import', 'imp-btn'); }, []);
  const next = () => g.go(user && !user.importGuideDone ? 'imp-btn' : full.length ? 'a-ready' : 'a-add');
  useGot('a-name', () => { if (!g.replay && !name.trim()) setName(t('My deck','Моя колода')); if (!g.replay) next(); });
  useGot('imp-btn', () => { g.done('import'); if (g.flow === 'A') g.go(full.length ? 'a-ready' : 'a-add'); else g.end(); });
  // The first card ends the step with the buttons; Save is shown again after every new card.
  const count = useRef(full.length);
  useEffect(() => {
    if (!g.replay && full.length > count.current) { if (g.step === 'a-add') g.go('a-ready'); else if (g.step === 'a-ready') g.bump(); }
    count.current = full.length;
  }, [full.length]);
  const sync = useSync<Draft, {name: string; icon: number | string}>({kind: 'deck', id: deck?.id ?? '', on: shared, at: deck?.at ?? 0, items: list, setItems: setList, extra: {name, icon}, setExtra: (e) => { setName(e.name); setIcon(e.icon); }, history: true,
    load: async () => { const d = await api<DeckFull>(`/api/decks/${deck!.id}`); return {items: d.cards.map((c) => ({...c, wide: !!c.description})), extra: {name: d.name, icon: d.icon}, at: d.at}; },
    version: (c) => c.v, key: (c) => JSON.stringify([c.name.trim(), c.description.trim(), c.images]), ready: ok, ordered: true,
    wire: (c, v) => ({id: c.id, v, name: c.name, description: c.description, images: c.images}), take: (id, theirs) => { const c = theirs as Card; return {...c, id, wide: !!c.description}; }});
  const [history, setHistory] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false), [shut, setShut] = useState(0);
  const undoable = useUndo();
  const drop = (c: Draft) => {
    const at = list.findIndex((x) => x.id === c.id), known = sync.known(c.id), back = () => setList((s) => (s.some((x) => x.id === c.id) ? s : spliced(s, at, 0, c)));
    setList((s) => s.filter((x) => x.id !== c.id));
    if (blank(c) || (shared && !ok(c))) return;
    // A card that others already see comes back from its history, also from another page.
    if (!shared || !known) return undoable(t('Card deleted', 'Карточка удалена'), back);
    say(t('Card deleted', 'Карточка удалена'), async () => {
      // The deletion may not have been sent yet.
      await sync.flush();
      if (await run(() => api(`/api/cards/${c.id}/restore`, 'POST', {}))) { await sync.pull().catch(() => {}); dispatchEvent(new Event('groups-changed')); }
      else back();
    });
  };
  const leave = async () => { setLeaving(true); const saved = await sync.flush(); setLeaving(false); if (saved && !sync.unfinished) retreat(go, back, {replace: true}); else setAsk(true); };
  const dirty = useMemo(() => icon !== (opened.current?.icon ?? initialIcon) || content(name, full) !== content(opened.current?.name ?? '', opened.current?.cards ?? []), [name, list, icon, initialIcon]);
  // Back asks before leaving. A link at the top does not, so the unsaved deck can be brought back.
  useBackStep(dirty && !shared, () => setAsk(true));
  const done = useRef(false), kept = useRef<Unsaved | null>(null);
  kept.current = dirty && !shared && (!!name.trim() || full.length > 0) ? {name, icon, list, from: opened.current && {name: opened.current.name, icon: opened.current.icon, cards: opened.current.cards}} : null;
  useEffect(() => () => { const state = kept.current; if (state && !done.current) say(t('The deck is not saved', 'Колода не сохранена'), () => go(deck ? `/d/${deck.id}/edit` : '/new', {state: {unsaved: state}})); }, []);
  useEffect(() => {
    if (shared) return;
    const save = () => { if (done.current) return; if (kept.current) tab.set(tabKey, kept.current); else tab.del(tabKey); };
    const t = setTimeout(save, 400), hide = () => { if (document.hidden) save(); };
    document.addEventListener('visibilitychange', hide);
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', hide); };
  }, [name, icon, list]);
  useEffect(() => { if (found && !asked) say(t('Unsaved changes are back', 'Несохранённое восстановлено'), () => { opened.current = deck ?? undefined; setName(deck?.name ?? ''); setIcon(initialIcon); setList(first()); }, t('Start over', 'Сбросить')); }, []);
  const forget = () => { done.current = true; tab.del(tabKey); };
  // Cards made from the photos chosen last: shows how many of them are here.
  const [batch, setBatch] = useState<string[]>([]);
  const last = list.filter((c) => batch.includes(c.id)), arrived = last.filter((c) => !c.failed).length;
  const [notice, setNotice] = useState('');
  const [addingImage, setAddingImage] = useState(false);
  const photos = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const drag = useDrag(rows, (from, to) => { if (to >= 0 && to < list.length) setList((s) => { const next = [...s]; next.splice(to, 0, ...next.splice(from, 1)); return next; }); });
  const focus = useRef('');
  // The rows found stay while they are being changed: only another search hides them.
  const [typed, setQ] = useState(''), q = useMemo(() => meant(typed, () => list.map((c) => `${c.name} ${c.description}`)), [typed]);
  const hits = useMemo(() => (q.trim() ? new Set(list.filter((c) => matches(`${c.name} ${c.description}`, q)).map((c) => c.id)) : null), [q]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty && !shared && !away.on) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const add = (c: Partial<Draft>[], scroll = true, focusOne = true) => {
    if (c.length && g.replay && g.step === 'a-add') g.go('a-ready');
    setQ('');
    const fresh = c.map((x) => ({id: newId(), name: '', description: '', images: [], ...x, wide: !!x.description}));
    // Cards that come ready take the place of the only empty row.
    setList((s) => [...(s.length === 1 && blank(s[0]) && fresh.some((x) => !blank(x)) ? [] : s), ...fresh]);
    if (focusOne && fresh.length === 1) focus.current = fresh[0].id;
    if (scroll) setTimeout(() => end.current?.scrollIntoView({block: 'end', behavior: 'smooth'}), 30);
    return fresh.map((x) => x.id);
  };
  /** Enter goes on: from the name to the description, from there to the next card or to a new one. */
  const onward = (el: HTMLElement | null, c: Draft, from: 'name' | 'text') => {
    const row = el?.closest('.edit-row');
    if (from === 'name' && !c.images.length) {
      const field = [...row?.querySelectorAll<HTMLElement>('.descr') ?? []].find((x) => x.offsetParent);
      if (field?.matches('button')) { focus.current = `${c.id}d`; set(c.id, {wide: true}); } else field?.focus();
      return;
    }
    let next = row?.nextElementSibling;
    while (next instanceof HTMLElement && next.hidden) next = next.nextElementSibling; // a search leaves out some rows
    if (next?.matches('.edit-row')) next.querySelector<HTMLElement>('.card-name')?.focus();
    else if (!blank(c) && !hits) add([{}]);
  };
  const set = (id: string, o: Partial<Draft>) => setList((s) => s.map((c) => (c.id === id ? {...c, ...o} : c)));
  const [tried, setTried] = useState(false);
  const over = full.length > MAX_CARDS && t(`A deck holds up to ${fmt(MAX_CARDS)} cards. Extra cards: ${fmt(full.length - MAX_CARDS)}. Put them into another deck`, `В колоде помещается до ${fmt(MAX_CARDS)} карточек. Лишних: ${fmt(full.length - MAX_CARDS)}. Добавьте их в другую колоду`);
  const save = async () => {
    if (over) return say(over);
    if (!name.trim() || !full.length || !full.every(ok)) {
      setTried(true); setQ('');
      // Cards that wait for a photo hold the deck back: the button says so, and lets it go on without them.
      const stuck = full.filter((c) => c.failed).length;
      if (stuck && name.trim()) undoable(t(`Photos that did not open: ${stuck}. Replace or remove them`, `Фото не открылись: ${stuck}. Замените их или уберите`), () => setList((s) => { const rest = s.flatMap((c) => (!c.failed ? [c] : c.name.trim() || c.description.trim() ? [{...c, failed: undefined}] : [])); return rest.length ? rest : [{id: newId(), name: '', description: '', images: []}]; }), t('Remove', 'Убрать'));
      setTimeout(() => { const el = document.querySelector<HTMLElement>('.editor .bad-name, .editor .lacks, .editor .edit-row.failed'); el?.scrollIntoView({block: 'center', behavior: 'smooth'}); el?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus({preventScroll: true}); });
      return;
    }
    setBusy('save'); setError(undefined);
    try {
      const body = {icon, name: name.trim(), cards: full.map(({id, name: n, description, images}) => ({id, name: n, description, images})),
        ...(opened.current && {since: since(opened.current.cards, full, (c: Card) => JSON.stringify([c.name.trim(), c.description.trim(), c.images]), name.trim() === opened.current.name && icon === opened.current.icon)})};
      const r = await api<{id: string; firstDeck?: boolean; more?: boolean}>(deck ? `/api/decks/${deck.id}` : '/api/decks', deck ? 'PUT' : 'POST', body);
      forget();
      if (r.more) say(mergedText());
      if (deck) retreat(go, `/d/${r.id}`, {replace: true}); else go(`/d/${r.id}`, {replace: true, state: {firstDeck: r.firstDeck}});
      refresh();
    } catch (e) { const {status} = e as ApiError; if (deck && (status === 403 || status === 404)) setShut(status); else { setError({cause: e as Error}); /* The line at the top may be out of sight. */ if (status !== 401) say(errorText(e as Error)); } setBusy(''); }
  };
  const keep = () => { forget(); go('/new', {replace: true, state: {unsaved: {name, icon, list: full.map(({v: _, ...c}) => ({...c, id: newId()}))}}}); };
  /** Sends a photo and says what went wrong, if anything. */
  const send = async (f: File): Promise<Pick<Draft, 'images' | 'failed'>> => {
    try { return {images: [await takePhoto(f)], failed: undefined}; } catch (e) {
      const {status} = e as ApiError;
      // Sending the same file again helps only when the file itself is fine.
      return {images: [], failed: {name: f.name, reason: errorText(e as Error), again: status === undefined || status === 400 || status === 413 ? undefined : f}};
    }
  };
  const addPhotos = async (files: File[]) => {
    if (!files.length) return;
    setBusy('photos'); setError(undefined); setBatch([]);
    for (const f of files) { const [id] = add([{...await send(f), name: photoName(f.name)}], true, files.length === 1); setBatch((b) => [...b, id]); }
    setBusy('');
  };
  const replacing = useRef('');
  const other = useRef<HTMLInputElement>(null);
  const resend = async (id: string, f?: File) => {
    if (!f) return;
    setBusy('photos');
    const got = await send(f);
    setList((s) => s.map((c) => (c.id === id ? {...c, ...got, name: c.name || (c.description ? '' : photoName(f.name))} : c)));
    setBusy('');
  };
  // A photo pasted into a card without one goes there, any other makes a new card.
  // Dropped right on the photo of a card, it takes its place.
  const cardAt = (at: Element | null, n: number) => {
    const row = addingImage ? null : at?.closest('.edit-row'), c = row ? list[[...rows.current!.children].indexOf(row)] : undefined;
    return c && n === 1 && (!c.images.length || at?.closest('.slot')) ? c : undefined;
  };
  usePhotosIn(!busy && !edit && !panel && !ask && !history && !shut && !sync.shut && !sync.conflicts.length, (files, at, dropped) => {
    const c = cardAt(at, files.length), was = c?.images;
    setAddingImage(false);
    if (!c || (was!.length && !dropped)) return void addPhotos(files);
    void resend(c.id, files[0]).then(() => { if (was!.length) undoable(t('Photo replaced', 'Фото заменено'), () => set(c.id, {images: was})); });
  }, {
    table: (file) => { setPasted({text: file}); setPanel('import'); },
    text: (text) => { if (!pastedCards(text)) return false; setPasted({text}); setPanel('import'); return true; },
    spot: (at, n) => { const c = cardAt(at, n); return c ? rows.current!.children[list.indexOf(c)].querySelector('.slot') : document.querySelector('.adds [data-photos-add]'); },
    // To a card without a photo it moves; two cards with photos exchange them.
    move: (from, to) => {
      const a = list.find((c) => c.id === from), b = list.find((c) => c.id === to);
      if (!a || !b) return;
      const put = (x: string[], y: string[]) => setList((s) => s.map((c) => (c.id === from ? {...c, images: x} : c.id === to ? {...c, images: y, failed: undefined} : c)));
      put(b.images.length ? [b.images[0], ...a.images.slice(1)] : a.images.slice(1), [a.images[0], ...b.images.slice(1)]);
      undoable(b.images.length ? t('Photos exchanged', 'Фото поменялись местами') : t('Photo moved', 'Фото перенесено'), () => put(a.images, b.images));
    },
  });
  const saveBtn = shared ? <span className={`save-state ${sync.status === 'failed' ? 'error' : ''}`} role="status">{sync.status === 'saved' ? t('Saved', 'Сохранено') : sync.status === 'wait' ? t('Saving…', 'Сохраняем…') : t('Not saved', 'Не сохранено')}</span> : <Main disabled={(!name.trim() && !full.length) || !!busy || !online} onClick={save}>{t('Save', 'Сохранить')}{full.length > 0 && ` ${cards(full.length, true)}`}</Main>;
  const openImport = () => {
    setPanel('import');
    if (g.replay) g.replayOf(importTips);
    else if (g.step === 'imp-btn' || g.step === 'a-add') g.go('imp-1');
    else if (g.step) g.end();
  };
  const pasteRows = (c: Draft, text: string, table: boolean) => {
    if ((table && !/\t/.test(text)) || !pastedCards(text)) return false;
    setPasted({text, card: c.id}); setPanel('import');
    return true;
  };
  const finishImport = (added: boolean) => {
    setPanel(''); setPasted(null);
    if (!g.step?.startsWith('imp-')) return;
    if (g.replay) return g.end();
    if (added) g.done('import');
    if (g.flow === 'A') g.go(added || full.length ? 'a-ready' : 'a-add');
    else g.end();
  };
  const addBtn = (t: string, icon: typeof Plus, f: () => void) => <button type="button" className="add" data-tour={icon === FileArrowDown ? "import" : undefined} data-photos-add={icon === Picture || undefined} data-table-add={icon === FileArrowDown || undefined} disabled={!!busy} onClick={f}><Icon data={icon} size={20} />{t}</button>;
  const failure = (c: Draft) => {
    const {name: file, reason, again} = c.failed!;
    return <div className="photo-failed"><span className="grow"><b>{file}</b><small className="error">{reason}</small></span>
      {again ? <Button view="outlined" size="xl" disabled={!!busy} onClick={() => void live.current.resend(c.id, again)}>{t('Try again', 'Повторить')}</Button>
        : <Button view="outlined" size="xl" disabled={!!busy} onClick={() => { replacing.current = c.id; other.current?.click(); }}>{t('Replace', 'Заменить')}</Button>}
      {(c.name || c.description) && <Button view="flat" size="xl" onClick={() => set(c.id, {failed: undefined})}>{t('No photo', 'Без фото')}</Button>}</div>;
  };
  const finish = ({added, updated, same, twice, issues: bad}: Imported) => {
    // The empty card that the list was pasted into is not needed any more.
    if (pasted && added.length) setList((s) => (s.length > 1 ? s.filter((c) => c.id !== pasted.card || !blank(c)) : s));
    add(added); setIssues(bad);
    if (updated.size) setList((s) => s.map((c) => { const o = updated.get(c.id); return o ? {...c, ...o, wide: !!(o.description ?? c.description)} : c; }));
    setNotice([same > 0 && t(`${cards(same)} already in the deck, not added again.`, `Уже в колоде, повторно не добавлено: ${cards(same)}.`), twiceText(twice)].filter(Boolean).join(' '));
    finishImport(added.length + updated.size > 0);
  };
  // A row that has not changed keeps its old functions, so it calls the newest ones from here.
  const live = useRef({onward, drop, drag, resend, pasteRows});
  live.current = {onward, drop, drag, resend, pasteRows};
  return <Page wide className="editor" title={deck ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')} back={() => (shared ? !leaving && void leave() : dirty ? setAsk(true) : retreat(go, back, {replace: true}))} right={<div className={shared ? 'save-shown' : 'save-top'}>{saveBtn}</div>} foot={shared ? undefined : <div className="save-bottom">{saveBtn}</div>}>
    <div className={`cover-name ${tried && !name.trim() ? 'bad-name' : ''}`}><CoverPicker value={icon} onChange={setIcon} /><GrowingField oneLine className={`field deck-name ${tried && !name.trim() ? 'bad' : ''}`} invalid={tried && !name.trim()} placeholder={t('Deck name', 'Название колоды')} aria-label={t('Deck name', 'Название колоды')} maxLength={80} value={name} onChange={setName} onEnter={() => { if (g.step === 'a-name') g.got(); }} />
      {!deck && <IconButton label={t('How it works','Как это работает')} icon={CircleInfo} onClick={() => g.replayOf(['a-name','a-add','a-ready'])} />}</div>
    {tried && !name.trim() && <p className="error name-error" role="alert">{t('Enter a deck name', 'Введите название колоды')}</p>}
    <div className="adds">{addBtn(t('Card', 'Карточка'), Plus, () => add([{}]))}{addBtn(t('Photos', 'Фото'), Picture, () => setAddingImage(true))}{addBtn(t('Catalog', 'Каталог'), Layers, () => setPanel('library'))}{addBtn(t('Import', 'Импорт'), FileArrowDown, openImport)}</div>
    {addingImage && <ImageSource onClose={() => setAddingImage(false)} onUpload={() => photos.current?.click()} onDraw={image => add([{images: [image]}])} />}
    <input ref={photos} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos([...e.target.files ?? []]); e.target.value = ''; }} />
    <input ref={other} type="file" accept="image/*" hidden onChange={(e) => { void resend(replacing.current, e.target.files?.[0]); e.target.value = ''; }} />
    {tried && !full.length && <p className="error" role="alert">{t('Add at least one card', 'Добавьте хотя бы одну карточку')}</p>}
    {over && <p className="error" role="alert">{over}</p>}
    {arrived < last.length && <p className="error photos-n" role="status">{t(`${arrived} of ${last.length} photos added`, `Добавлено ${arrived} из ${last.length} фото`)}</p>}
    {notice && <p className="note" role="status">{notice}</p>}
    {issues.length > 0 && <div className="issues" role="status"><div><b>{issues.length === 1 ? tr("1 row needs a look", "Проверьте одну строку") : tr(`${fmt(issues.length)} rows need a look`, `Проверьте строки (${fmt(issues.length)})`)}</b><IconButton label={t("Close", "Закрыть")} icon={Xmark} onClick={() => setIssues([])} /></div><ul>{issues.slice(0, 50).map((t) => <li key={t}>{t}</li>)}</ul>{issues.length > 50 && <small>+{fmt(issues.length - 50)}</small>}</div>}
    {error && <p className="error" role="alert">{error.file && `${error.file} — `}{errorText(error.cause)}</p>}
    {list.length > SEARCH_FROM && <Search value={typed} onChange={setQ} label={t('Search cards', 'Поиск карточек')} near={q !== typed} />}
    {hits && !list.some((c) => hits.has(c.id)) && <p className="nothing">{t('Nothing found', 'Ничего не найдено')}</p>}
    <div className={`edit-list ${drag.on ? 'dragging' : ''} ${hits ? 'found' : ''}`} ref={rows}>{list.map((c, i) => { const bare = c.failed && !c.name && !c.description, lacks = tried && !shared && !c.failed && !blank(c) && !okCard(c), noName = lacks && !c.name.trim(), noText = lacks && !noName, style = drag.style(i); return <Row key={c.id} on={[c, i, drag.held === i, JSON.stringify(style), noName, noText, lacks, busy, lang, list.length > 1, sync.editing, !!hits && !hits.has(c.id)]} draw={() => <div hidden={!!hits && !hits.has(c.id)} className={`edit-row ${c.failed ? 'failed' : ''} ${c.failed && !bare ? 'with-text' : ''} ${drag.held === i ? 'held' : ''}`} data-drag style={style} data-item={shared ? c.id : undefined}>
      {bare ? <><span className="slot bad" aria-hidden="true">!</span>{failure(c)}</> : <><button type="button" data-photo={c.id} draggable={!!c.images.length} className={c.failed ? 'slot bad' : c.images.length ? 'slot' : 'slot empty'} aria-label={c.images.length ? t(`Open card ${c.name}`, `Открыть карточку «${c.name}»`) : t('Add a picture', 'Добавить фото')} onClick={() => setEdit(c)}>{c.images.length ? <><Pic lazy src={c.images[0]} /><MoreShots n={c.images.length} /></> : c.failed ? '!' : <Icon data={PicturePlus} size={28} />}</button>
      <div className={`pair ${c.images.length ? 'has-pic' : ''} ${lacks ? 'lacks' : ''}`}><GrowingField className="card-name" oneLine invalid={noName} placeholder={t('Name', 'Название')} aria-label={t('Card name', 'Название карточки')} maxLength={200} autoFocus={focus.current === c.id} value={c.name} onChange={(name) => set(c.id, {name})} onEnter={(el) => live.current.onward(el, c, 'name')} onLines={(text) => live.current.pasteRows(c, text, false)} />
        {c.wide || noText ? <GrowingField className="descr" invalid={noText} placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} autoFocus={focus.current === `${c.id}d`} onChange={(description) => set(c.id, {description})} onEnter={(el) => live.current.onward(el, c, 'text')} onLines={(text) => live.current.pasteRows(c, text, true)} />
          : <><GrowingField className="descr desk" placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(description) => set(c.id, {description})} onEnter={(el) => live.current.onward(el, c, 'text')} onLines={(text) => live.current.pasteRows(c, text, true)} />
            <button type="button" className="descr more" onClick={() => { focus.current = `${c.id}d`; set(c.id, {wide: true}); }}><Icon data={Plus} size={16} />{t('Description', 'Описание')}</button></>}{lacks && <small className="error">{noName ? t('Enter a card name', 'Введите название карточки') : t('Add a description or a picture', 'Добавьте описание или фото')}</small>}<EditingNow marks={sync.editing} item={c.id} /></div></>}
      <span className="row-tools"><IconButton label={t('Delete card', 'Удалить карточку')} icon={Xmark} onClick={() => live.current.drop(c)} />
        {list.length > 1 && <button type="button" className="grip" aria-label={t(`Move card ${i + 1}`, `Переместить карточку ${i + 1}`)} onPointerDown={(e) => live.current.drag.grab(e, i)} onKeyDown={(e) => live.current.drag.key(e, i)}><Icon data={Grip} size={16} /></button>}</span>{c.failed && !bare && failure(c)}</div>} />; })}<div ref={end} /></div>
    <Shut status={shut || sync.shut} onKeep={keep} onLeave={() => { forget(); go(base || '/library', {replace: true}); }} />
    <Ask open={ask} title={t('Discard changes?', 'Выйти без сохранения?')} note={shared ? sync.unfinished ? t(`${cards(sync.unfinished)} without a name and a picture or a description`, `Не заполнено: ${cards(sync.unfinished)}`) : t('The last changes are not saved', 'Последние изменения не сохранены') : undefined} yes={t('Discard', 'Выйти')} no={t('Keep editing', 'Остаться')} onNo={() => setAsk(false)} onYes={() => { forget(); retreat(go, back, {replace: true}); }} />
    {sync.conflicts[0] && <ConflictWindow key={sync.conflicts[0].id} c={sync.conflicts[0]} show={showCard} onChoose={(mine) => sync.resolve(sync.conflicts[0], mine)} />}
    {history && <History card={history} onClose={() => setHistory(null)} onDone={() => { setHistory(null); setEdit(null); void sync.pull().catch(() => {}); }} />}
    <CardPanel mark={shared} onHistory={shared && edit && sync.known(edit.id) ? async () => { if (await sync.flush()) setHistory(edit.id); } : undefined} onDelete={shared && edit ? () => { drop(edit); setEdit(null); } : undefined} card={edit} onClose={() => setEdit(null)} onAgain={setEdit} onDone={(c) => { set(c.id, {...c, wide: !!c.description, failed: c.images.length ? undefined : c.failed}); setEdit(null); }} />
    {panel === 'library' && <Library key={lang} now={deck?.id} onClose={() => setPanel('')} onAdd={(c) => { add(c.map(({name: n, description, images}) => ({name: n, description, images}))); setPanel(''); }} />}
    {panel === 'import' && <DeckImport start={pasted?.text} deck={list} onClose={() => finishImport(false)} onAgain={(text) => { setPasted({text}); setPanel('import'); }} onDone={finish} />}
  </Page>;
}


/** `mine`: a card of the person's own deck, its topic is the name of that deck. */
type LibCard = Card & {topic: string; otherName?: string; mine?: boolean};
function Library({now, onClose, onAdd}: {/** The deck that is open: its own cards are not offered. */ now?: string; onClose: () => void; onAdd: (c: LibCard[]) => void}) {
  const {t, cards, lang} = useI18n();
  const {user} = useSession();
  const g = useGuide();
  const hintKey = `library-tip:${user?.id}`;
  const [hint, setHint] = useState<boolean>(() => g.step === 'a-add' || !store.get(hintKey, false));
  const dismiss = () => { setHint(false); store.set(hintKey, true); };
  const l = useLoad(() => api<{cards: LibCard[]}>(`/api/library${now ? `?but=${now}` : ''}`), 'library' + lang);
  const all = l.data?.cards, own = t('My decks', 'Мои колоды'), ready = t('Ready cards', 'Готовые карточки');
  const names = useMemo(() => { const part = (mine: boolean) => [...new Set(all?.filter((c) => !!c.mine === mine).map((c) => c.topic))].sort((a, b) => a.localeCompare(b, lang)).map((name) => ({name, part: mine ? own : ready})), a = part(true), b = part(false); return a.length ? [...a, ...b] : b.map(({name}) => ({name})); }, [all, lang]);
  return <Shelf title={t('Catalog', 'Каталог карточек')} search={t('Search cards', 'Поиск карточек')} all={t('All topics', 'Все темы')} topicsName={t('Topics', 'Темы')} topics={names} topicOf={(c) => c.topic} words={(c) => [c.name, c.otherName]}
    items={all} failed={!!l.error && !all} again={l.again} count={(n) => cards(n)} button={(n) => (n ? `${t('Add', 'Добавить')} ${cards(n, true)}` : t('Add cards', 'Добавить карточки'))} onClose={onClose} onAdd={onAdd}
    aside={<IconButton className="info" icon={CircleInfo} label={t('How to use the catalog', 'Как пользоваться каталогом')} onClick={() => { if (hint) dismiss(); else setHint(true); }} />}
    hint={hint && <div className="library-hint" role="note">
      <span>{t('Build your deck from ready cards and from cards of your other decks. Search or filter by topic, select the cards you want, then tap Add cards.', 'Соберите колоду из готовых карточек и из карточек других своих колод. Найдите их через поиск или выберите тему, отметьте нужные и нажмите «Добавить».')}</span>
      <button type="button" className="link" onClick={dismiss}>{t('Got it', 'Понятно')}</button>
    </div>}
    row={(c, on, tap) => <button type="button" key={c.id} aria-pressed={on} onClick={tap}><span>{c.images[0] ? <Photo className="pic" loading="lazy" src={c.images[0]} /> : c.description}{on && <i><Icon data={Check} size={14} /></i>}</span><b>{soft(c.name)}</b></button>} />;
}
