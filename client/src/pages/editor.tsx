import {ImageSource} from '../ImageSource.tsx';
import {CircleInfo} from '../icons.ts';
import {useGot, useGuide} from '../guide.tsx';
import {CoverPicker} from '../CoverPicker.tsx';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Navigate, useNavigate, useParams} from 'react-router-dom';
import {Button, Checkbox, Icon} from '@gravity-ui/uikit';
import {Check, FileArrowDown, Funnel, Layers, Picture, PicturePlus, Plus, Xmark} from '../icons.ts';
import {tr, ruPlural, useI18n} from '../i18n.tsx';
import {api, store, matches, newId, uploadPhoto} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import type {ApiError} from '../api.ts';
import {DeckImport, importTips, twiceText} from './deck-import.tsx';
import type {Imported} from './deck-import.tsx';
import {ConflictWindow, EditingNow, History, run, showCard, useBase} from './group-parts.tsx';
import {useSync} from '../sync.ts';
import {say} from '../toast.tsx';
import {fmt, Ask, Failed, IconButton, Main, Page, Panel, Pic, Search, Second, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';

/** A photo that did not get to the site. The card waits for another one: until then the deck cannot be saved. */
export interface FailedPhoto {name: string; reason: string; /** The file is here and can be sent once more. */ again?: File}
export interface Draft extends Card {wide?: boolean; /** Its version in a deck of a group. */ v?: number; failed?: FailedPhoto}

const ok = (c: Draft) => !c.failed && okCard(c);
const okCard = (c: Draft) => c.images.length > 0 || (!!c.name.trim() && !!c.description.trim());

export function Editor() {
  const {t} = useI18n();
  const {id} = useParams();
  const {user} = useSession();
  const base = useBase();
  useHush(true);
  const l = useLoad(() => (id ? api<DeckFull>(`/api/decks/${id}`) : Promise.resolve(null)), id ?? 'new');
  if (!user) return <Navigate to="/decks" replace />;
  if (l.data === undefined) return <Page wide back={id ? `/d/${id}` : '/decks'} title={id ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')}>{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (l.data && !l.data.edit) return <Navigate to={`${base}/d/${id}`} replace />;
  return <Form deck={l.data} />;
}

function Form({deck}: {deck: DeckFull | null}) {
  const {t, cards, lang, errorText} = useI18n();
  const go = useNavigate();
  const g = useGuide();
  const {online, refresh, user} = useSession();
  const base = useBase(), back = deck ? `${base}/d/${deck.id}` : '/decks';
  // A deck of a group has no Save: every card is saved on its own.
  const shared = !!deck?.owned && deck.groups.length > 0;
  const [initialIcon] = useState(() => deck?.icon ?? Math.floor(Math.random() * 8));
  const [icon, setIcon] = useState(initialIcon);
  const [name, setName] = useState(deck?.name ?? '');
  const [list, setList] = useState<Draft[]>(() => (deck?.cards ?? []).map((c) => ({...c, wide: !!c.description})));
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState<{cause: Error; file?: string}>();
  const [panel, setPanel] = useState<'' | 'library' | 'import'>('');
  const [edit, setEdit] = useState<Draft | null>(null);
  const start = useRef(JSON.stringify([deck?.name ?? '', (deck?.cards ?? []).map((c) => [c.id, c.name, c.description, c.images])]));
  const [issues, setIssues] = useState<string[]>([]);
  // The first time a deck is made, the guide to Import starts; during guide A it comes after the name.
  useEffect(() => { if (!deck && user && !user.importGuideDone && !g.step) g.start('import', 'imp-btn'); }, []);
  const next = () => g.go(user && !user.importGuideDone ? 'imp-btn' : list.length ? 'a-ready' : 'a-add');
  useGot('a-name', () => { if (!g.replay && !name.trim()) setName(t('My deck','Моя колода')); if (!g.replay) next(); });
  useGot('imp-btn', () => { g.done('import'); if (g.flow === 'A') g.go(list.length ? 'a-ready' : 'a-add'); else g.end(); });
  // The first card ends the step with the buttons; Save is shown again after every new card.
  const count = useRef(list.length);
  useEffect(() => {
    if (!g.replay && list.length > count.current) { if (g.step === 'a-add') g.go('a-ready'); else if (g.step === 'a-ready') g.bump(); }
    count.current = list.length;
  }, [list.length]);
  const sync = useSync<Draft, {name: string; icon: number | string}>({kind: 'deck', id: deck?.id ?? '', on: shared, at: deck?.at ?? 0, items: list, setItems: setList, extra: {name, icon}, setExtra: (e) => { setName(e.name); setIcon(e.icon); }, history: true,
    load: async () => { const d = await api<DeckFull>(`/api/decks/${deck!.id}`); return {items: d.cards.map((c) => ({...c, wide: !!c.description})), extra: {name: d.name, icon: d.icon}, at: d.at}; },
    version: (c) => c.v, key: (c) => JSON.stringify([c.name.trim(), c.description.trim(), c.images]), ready: ok,
    wire: (c, v) => ({id: c.id, v, name: c.name, description: c.description, images: c.images}), take: (id, theirs) => { const c = theirs as Card; return {...c, id, wide: !!c.description}; }});
  const [history, setHistory] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const drop = (c: Draft) => {
    const at = list.findIndex((x) => x.id === c.id), known = sync.known(c.id), back = () => setList((s) => (s.some((x) => x.id === c.id) ? s : s.toSpliced(at, 0, c)));
    setList((s) => s.filter((x) => x.id !== c.id));
    if (!shared || !ok(c)) return;
    say(t('Card deleted', 'Карточка удалена'), async () => {
      if (!known) return back();
      // The deletion may not have been sent yet.
      await sync.flush();
      if (await run(() => api(`/api/cards/${c.id}/restore`, 'POST', {}))) { await sync.pull().catch(() => {}); dispatchEvent(new Event('groups-changed')); }
      else back();
    });
  };
  const leave = async () => { setLeaving(true); const saved = await sync.flush(); setLeaving(false); if (saved && !sync.unfinished) go(back); else setAsk(true); };
  const dirty = useMemo(() => icon !== initialIcon || JSON.stringify([name, list.map((c) => [c.id, c.name, c.description, c.images])]) !== start.current, [name, list, icon, initialIcon]);
  // Cards made from the photos chosen last: shows how many of them are here.
  const [batch, setBatch] = useState<string[]>([]);
  const last = list.filter((c) => batch.includes(c.id)), arrived = last.filter((c) => !c.failed).length;
  const [notice, setNotice] = useState('');
  const [addingImage, setAddingImage] = useState(false);
  const photos = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const focus = useRef('');
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty && !shared) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const add = (c: Partial<Draft>[], scroll = true, focusOne = true) => {
    if (c.length && g.replay && g.step === 'a-add') g.go('a-ready');
    const fresh = c.map((x) => ({id: newId(), name: '', description: '', images: [], ...x, wide: !!x.description}));
    setList((s) => [...s, ...fresh]);
    if (focusOne && fresh.length === 1) focus.current = fresh[0].id;
    if (scroll) setTimeout(() => end.current?.scrollIntoView({block: 'end', behavior: 'smooth'}), 30);
    return fresh.map((x) => x.id);
  };
  const set = (id: string, o: Partial<Draft>) => setList((s) => s.map((c) => (c.id === id ? {...c, ...o} : c)));
  const ready = !!name.trim() && list.length > 0 && list.every(ok);
  const save = async () => {
    setBusy('save'); setError(undefined);
    try {
      const body = {icon, name: name.trim(), cards: list.map(({id, name: n, description, images}) => ({id, name: n, description, images}))};
      const r = await api<{id: string; firstDeck?: boolean}>(deck ? `/api/decks/${deck.id}` : '/api/decks', deck ? 'PUT' : 'POST', body);
      go(`/d/${r.id}`, {replace: true, state: deck ? undefined : {firstDeck: r.firstDeck}});
      refresh();
    } catch (e) { setError({cause: e as Error}); setBusy(''); }
  };
  /** Sends a photo and says what went wrong, if anything. */
  const send = async (f: File): Promise<Pick<Draft, 'images' | 'failed'>> => {
    try { return {images: [await uploadPhoto(f)], failed: undefined}; } catch (e) {
      const {status} = e as ApiError;
      // Sending the same file again helps only when the file itself is fine.
      return {images: [], failed: {name: f.name, reason: errorText(e as Error), again: status === undefined || status === 400 || status === 413 ? undefined : f}};
    }
  };
  const addPhotos = async (files: File[]) => {
    if (!files.length) return;
    setBusy('photos'); setError(undefined); setBatch([]);
    for (const f of files) { const [id] = add([await send(f)], true, files.length === 1); setBatch((b) => [...b, id]); }
    setBusy('');
  };
  const replacing = useRef('');
  const other = useRef<HTMLInputElement>(null);
  const resend = async (id: string, f?: File) => {
    if (!f) return;
    setBusy('photos');
    const got = await send(f);
    setList((s) => s.map((c) => (c.id === id ? {...c, ...got} : c)));
    setBusy('');
  };
  const saveBtn = shared ? <span className={`save-state ${sync.status === 'failed' ? 'error' : ''}`} role="status">{sync.status === 'saved' ? t('Saved', 'Сохранено') : sync.status === 'wait' ? t('Saving…', 'Сохраняем…') : t('Not saved', 'Не сохранено')}</span> : <Main disabled={!ready || !!busy || !online} onClick={save}>{t('Save', 'Сохранить')} {cards(list.length, true)}</Main>;
  const openImport = () => {
    setPanel('import');
    if (g.replay) g.replayOf(importTips);
    else if (g.step === 'imp-btn' || g.step === 'a-add') g.go('imp-1');
    else if (g.step) g.end();
  };
  const finishImport = (added: boolean) => {
    setPanel('');
    if (!g.step?.startsWith('imp-')) return;
    if (g.replay) return g.end();
    if (added) g.done('import');
    if (g.flow === 'A') g.go(added || list.length ? 'a-ready' : 'a-add');
    else g.end();
  };
  const addBtn = (t: string, icon: typeof Plus, f: () => void) => <button type="button" className="add" data-tour={icon === FileArrowDown ? "import" : undefined} disabled={!!busy}
    onDragOver={icon === Picture ? e => e.preventDefault() : undefined}
    onDrop={icon === Picture ? e => { e.preventDefault(); if (!busy) void addPhotos([...e.dataTransfer.files]); } : undefined}
    onClick={f}><Icon data={icon} size={20} />{t}</button>;
  const failure = (c: Draft) => {
    const {name: file, reason, again} = c.failed!;
    return <div className="photo-failed"><span className="grow"><b>{file}</b><small className="error">{reason}</small></span>
      {again ? <Button view="outlined" size="xl" disabled={!!busy} onClick={() => void resend(c.id, again)}>{t('Try again', 'Повторить')}</Button>
        : <Button view="outlined" size="xl" disabled={!!busy} onClick={() => { replacing.current = c.id; other.current?.click(); }}>{t('Replace', 'Заменить')}</Button>}
      {(c.name || c.description) && <Button view="flat" size="xl" onClick={() => set(c.id, {failed: undefined})}>{t('No photo', 'Без фото')}</Button>}</div>;
  };
  const finish = ({added, updated, same, twice, issues: bad}: Imported) => {
    add(added); setIssues(bad);
    if (updated.size) setList((s) => s.map((c) => { const o = updated.get(c.id); return o ? {...c, ...o, wide: !!(o.description ?? c.description)} : c; }));
    setNotice([same > 0 && t(`${cards(same)} already in the deck, not added again.`, `Уже в колоде, повторно не добавлено: ${cards(same)}.`), twiceText(twice)].filter(Boolean).join(' '));
    finishImport(added.length + updated.size > 0);
  };
  return <Page wide className="editor" title={deck ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')} back={() => (shared ? !leaving && void leave() : dirty ? setAsk(true) : go(back))} right={<div className={shared ? 'save-shown' : 'save-top'}>{saveBtn}</div>} foot={shared ? undefined : <div className="save-bottom">{saveBtn}</div>}>
    <div className="cover-name"><CoverPicker value={icon} onChange={setIcon} /><input className="field deck-name" placeholder={t('Deck name', 'Название колоды')} aria-label={t('Deck name', 'Название колоды')} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && g.step === 'a-name') g.got(); }} />
      {!deck && <IconButton label={t('How it works','Как это работает')} icon={CircleInfo} onClick={() => g.replayOf(['a-name','a-add','a-ready'])} />}</div>
    <div className="adds">{addBtn(t('Card', 'Карточка'), Plus, () => add([{}]))}{addBtn(t('Photos', 'Фото'), Picture, () => setAddingImage(true))}{addBtn(t('Catalog', 'Каталог'), Layers, () => setPanel('library'))}{addBtn(t('Import', 'Импорт'), FileArrowDown, openImport)}</div>
    {addingImage && <ImageSource onClose={() => setAddingImage(false)} onUpload={() => photos.current?.click()} onDraw={image => add([{images: [image]}])} />}
    <input ref={photos} type="file" accept="image/*" multiple hidden onChange={(e) => { void addPhotos([...e.target.files ?? []]); e.target.value = ''; }} />
    <input ref={other} type="file" accept="image/*" hidden onChange={(e) => { void resend(replacing.current, e.target.files?.[0]); e.target.value = ''; }} />
    {arrived < last.length && <p className="error photos-n" role="status">{t(`${arrived} of ${last.length} photos added`, `Добавлено ${arrived} из ${last.length} фото`)}</p>}
    {notice && <p className="note" role="status">{notice}</p>}
    {issues.length > 0 && <div className="issues" role="status"><div><b>{issues.length === 1 ? tr("1 row needs a look", "Проверьте одну строку") : tr(`${fmt(issues.length)} rows need a look`, `Проверьте строки (${fmt(issues.length)})`)}</b><IconButton label="Close" icon={Xmark} onClick={() => setIssues([])} /></div><ul>{issues.slice(0, 50).map((t) => <li key={t}>{t}</li>)}</ul>{issues.length > 50 && <small>+{fmt(issues.length - 50)}</small>}</div>}
    {error && <p className="error" role="alert">{error.file && `${error.file} — `}{errorText(error.cause)}</p>}
    <div className="edit-list">{list.map((c) => { const bare = c.failed && !c.name && !c.description; return <div className={`edit-row ${c.failed ? 'failed' : ''} ${c.failed && !bare ? 'with-text' : ''}`} key={c.id} data-item={shared ? c.id : undefined}>
      {bare ? <><span className="slot bad" aria-hidden="true">!</span>{failure(c)}</> : <><button type="button" className={c.failed ? 'slot bad' : c.images.length ? 'slot' : 'slot empty'} aria-label={c.images.length ? t(`Open card ${c.name}`, `Открыть карточку «${c.name}»`) : t('Add a picture', 'Добавить изображение')} onClick={() => setEdit(c)}>{c.images.length ? <Pic src={c.images[0]} /> : c.failed ? '!' : <><Icon data={PicturePlus} size={28} /><i>+</i></>}</button>
      <div className={`pair ${c.images.length ? 'has-pic' : ''}`}><input placeholder={t('Name', 'Название')} aria-label={t('Card name', 'Название карточки')} maxLength={200} autoFocus={focus.current === c.id} value={c.name} onChange={(e) => set(c.id, {name: e.target.value})} />
        {c.wide ? <input className="descr" placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} autoFocus={focus.current === `${c.id}d`} onChange={(e) => set(c.id, {description: e.target.value})} />
          : <><input className="descr desk" placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => set(c.id, {description: e.target.value})} />
            <button type="button" className="descr more" onClick={() => { focus.current = `${c.id}d`; set(c.id, {wide: true}); }}><Icon data={Plus} size={16} />{t('Description', 'Описание')}</button></>}<EditingNow marks={sync.editing} item={c.id} /></div></>}
      <IconButton label={t('Delete card', 'Удалить карточку')} icon={Xmark} onClick={() => drop(c)} />{c.failed && !bare && failure(c)}</div>; })}<div ref={end} /></div>
    <Ask open={ask} title={t('Discard changes?', 'Выйти без сохранения?')} note={shared ? sync.unfinished ? t(`${cards(sync.unfinished)} without a name and a picture or a description`, `Не заполнено: ${cards(sync.unfinished)}`) : t('The last changes are not saved', 'Последние изменения не сохранены') : undefined} yes={t('Discard', 'Выйти')} no={t('Keep editing', 'Остаться')} onNo={() => setAsk(false)} onYes={() => go(back)} />
    {sync.conflicts[0] && <ConflictWindow key={sync.conflicts[0].id} c={sync.conflicts[0]} show={showCard} onChoose={(mine) => sync.resolve(sync.conflicts[0], mine)} />}
    {history && <History card={history} onClose={() => setHistory(null)} onDone={() => { setHistory(null); setEdit(null); void sync.pull().catch(() => {}); }} />}
    <CardPanel mark={shared} onHistory={shared && edit && sync.known(edit.id) ? async () => { if (await sync.flush()) setHistory(edit.id); } : undefined} onDelete={shared && edit ? () => { drop(edit); setEdit(null); } : undefined} card={edit} onClose={() => setEdit(null)} onDone={(c) => { set(c.id, {...c, wide: !!c.description, failed: c.images.length ? undefined : c.failed}); setEdit(null); }} />
    <Library key={lang} open={panel === 'library'} onClose={() => setPanel('')} onAdd={(c) => { add(c.map(({name: n, description, images}) => ({name: n, description, images}))); setPanel(''); }} />
    {panel === 'import' && <DeckImport deck={list} onClose={() => finishImport(false)} onDone={finish} />}
  </Page>;
}

function CardPanel({card, mark, onHistory, onDelete, onClose, onDone}: {card: Draft | null; mark: boolean; onHistory?: () => void; onDelete?: () => void; onClose: () => void; onDone: (c: Draft) => void}) {
  const {t, errorText} = useI18n();
  const [c, setC] = useState<Draft | null>(card);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (card) { setChoosing(false); setC(card); setError(undefined); } }, [card]);
  const load = async (f?: File) => { if (!f) return; setBusy(true); setError(undefined); try { const image = await uploadPhoto(f); setC(x => x && x.id === card?.id ? {...x, images: [image, ...x.images.slice(1)]} : x); } catch (e) { setError(e as Error); } setBusy(false); };
  return <Panel tall kind="two-part" open={!!card} title={t('Card', 'Карточка')} onClose={onClose} foot={<Main disabled={!c || !okCard(c) || busy} onClick={() => onDone(c!)}>{t('Done', 'Готово')}</Main>}>{c && <>
    <div className={c.images.length ? 'card-pic' : 'card-pic empty'}>
      <button type="button" className="card-image" disabled={busy} onClick={() => setChoosing(true)}
        aria-label={c.images.length ? t('Change image', 'Заменить изображение') : t('Add image', 'Добавить изображение')}>
        {c.images.length ? <Pic src={c.images[0]} alt={c.name} /> : <><Icon data={PicturePlus} size={32} />{t('Add image', 'Добавить изображение')}</>}
      </button>
      {c.images.length > 0 && <IconButton className="remove-picture" label={t('Remove image', 'Удалить изображение')} icon={Xmark} onClick={() => setC({...c, images: c.images.slice(1)})} />}
    </div>
    {choosing && <ImageSource image={c.images[0]} onClose={() => setChoosing(false)} onUpload={() => file.current?.click()}
      onDraw={image => { setError(undefined); setC({...c, images: [image, ...c.images.slice(1)]}); }} />}
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="part" data-item={mark ? c.id : undefined}>{error && <p className="error" role="alert">{errorText(error)}</p>}
    <input className="field strong" placeholder={t('Name', 'Название')} aria-label={t('Name', 'Название')} maxLength={200} value={c.name} onChange={(e) => setC({...c, name: e.target.value})} />
    <textarea className="field" rows={3} placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => setC({...c, description: e.target.value})} />
    {onDelete && <div className="two card-tools">{onHistory ? <Second onClick={onHistory}>{t('History', 'История')}</Second> : <span />}<Second danger onClick={onDelete}>{t('Delete', 'Удалить')}</Second></div>}</div></>}</Panel>;
}

type LibCard = Card & {topic: string; otherName?: string};
function Library({open, onClose, onAdd}: {open: boolean; onClose: () => void; onAdd: (c: LibCard[]) => void}) {
  const {t, cards, lang} = useI18n();
  const {user} = useSession();
  const g = useGuide();
  const hintKey = `library-tip:${user?.id}`;
  const [hint, setHint] = useState(false);
  const dismiss = () => { setHint(false); store.set(hintKey, true); };
  const [all, setAll] = useState<LibCard[]>([]);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState('');
  const [on, setOn] = useState<string[]>([]);
  const [topics, setTopics] = useState<string[]>([]);
  const [filter, setFilter] = useState<string[] | null>(null);
  const wide = useWide();
  const load = () => { setFailed(false); api<{cards: LibCard[]}>('/api/library').then((r) => setAll(r.cards), () => setFailed(true)); };
  useEffect(() => { if (open) {
    setHint(g.step === 'a-add' || !store.get(hintKey, false));
    setOn([]);
    if (!all.length) load();
  } else setFilter(null); }, [open]);
  const names = [...new Set(all.map((c) => c.topic))].sort((a, b) => a.localeCompare(b, lang));
  const show = all.filter((c) => matches(c.name, q, c.otherName) && (!topics.length || topics.includes(c.topic)));
  const picked = show.length > 0 && show.every((c) => on.includes(c.id));
  const title = `${topics.length === 1 ? topics[0] : topics.length ? t(`${topics.length} topics`, `${topics.length} ${ruPlural(topics.length, 'тема', 'темы', 'тем')}`) : t('All topics', 'Все темы')} · ${cards(show.length)}`;
  return <><Panel tall kind="library" open={open} aside={<IconButton className="info" icon={CircleInfo} label={t('How to use the catalog', 'Как пользоваться каталогом')} onClick={() => { if (hint) dismiss(); else setHint(true); }} />} title={t('Catalog', 'Каталог карточек')} onClose={onClose} foot={<Main disabled={!on.length} onClick={() => onAdd(all.filter((c) => on.includes(c.id)))}>{on.length ? `${t('Add', 'Добавить')} ${cards(on.length, true)}` : t('Add cards', 'Добавить карточки')}</Main>}>
    {wide && <div className="topics" role="group" aria-label={t('Topics', 'Темы')}><label><span>{t('All topics', 'Все темы')}</span><small>{all.length}</small><Checkbox size="l" checked={!topics.length} onUpdate={() => setTopics([])} /></label>{names.map((t) => <label key={t}><span>{t}</span><small>{all.filter((c) => c.topic === t).length}</small><Checkbox size="l" checked={topics.includes(t)} onUpdate={(v) => setTopics(v ? [...topics, t] : topics.filter((x) => x !== t))} /></label>)}</div>}
    <div className="lib-main"><div className="with-filter"><Search value={q} onChange={setQ} label={t('Search cards', 'Поиск карточек')} />{!wide && <button type="button" className={`icon-btn filter ${topics.length ? 'on' : ''}`} aria-label={topics.length ? t(`Topics, ${topics.length} selected`, `Выбрано тем — ${topics.length}`) : t('Topics', 'Темы')} onClick={() => setFilter(topics)}><Icon data={Funnel} size={20} />{topics.length > 0 && <i>{topics.length}</i>}</button>}</div>
    {hint && <div className="library-hint" role="note">
      <span>{t('Build your own deck from other people’s cards. Search or filter by topic, select the cards you want, then tap Add cards.', 'Соберите свою колоду из карточек других авторов. Найдите их через поиск или выберите тему, отметьте нужные карточки и нажмите «Добавить».')}</span>
      <button type="button" className="link" onClick={dismiss}>{t('Got it', 'Понятно')}</button>
    </div>}
    {failed ? <Failed again={load} /> : <><div className="lib-head"><span>{title}</span>{show.length > 0 && <button type="button" className="link" onClick={() => setOn(picked ? on.filter((id) => !show.some((c) => c.id === id)) : [...new Set([...on, ...show.map((c) => c.id)])])}>{picked ? t('Clear', 'Снять выделение') : t('Select all', 'Выбрать все')}</button>}</div>
      <div className="lib">{show.map((c) => { const s = on.includes(c.id); return <button type="button" key={c.id} aria-pressed={s} onClick={() => setOn(s ? on.filter((x) => x !== c.id) : [...on, c.id])}><span>{c.images[0] ? <img className="pic" loading="lazy" src={c.images[0]} alt="" /> : c.description}{s && <i><Icon data={Check} size={14} /></i>}</span><b>{c.name}</b></button>; })}</div>{all.length > 0 && !show.length && <p className="nothing">{t('Nothing found', 'Ничего не найдено')}</p>}</>}</div>
  </Panel>
  <Panel open={open && filter !== null} title={t('Topics', 'Темы')} onClose={() => setFilter(null)} foot={<Main onClick={() => { setTopics(filter!); setFilter(null); }}>{t('Done', 'Готово')}</Main>}>
    <label className="pick-row all"><span>{t('All topics', 'Все темы')}</span><Checkbox size="l" checked={!filter?.length} onUpdate={() => setFilter([])} /></label>
    <div className="rows">{names.map((t) => <label className="pick-row" key={t}><span className="grow"><b>{t}</b><small>{cards(all.filter((c) => c.topic === t).length)}</small></span><Checkbox size="l" checked={!!filter?.includes(t)} onUpdate={(v) => setFilter(v ? [...filter!, t] : filter!.filter((x) => x !== t))} /></label>)}</div></Panel></>;
}
