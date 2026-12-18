import {CircleInfo} from '../icons.ts';
import {useGot, useGuide, type Step} from '../guide.tsx';
import {CoverPicker} from '../CoverPicker.tsx';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Navigate, useNavigate, useParams} from 'react-router-dom';
import {Checkbox, Icon} from '@gravity-ui/uikit';
import {Camera, Check, FileArrowDown, Funnel, Layers, Picture, PicturePlus, Plus, Xmark} from '../icons.ts';
import {tr, ruPlural, useI18n} from '../i18n.tsx';
import {api, store, matches, newId, uploadPhoto} from '../api.ts';
import type {Card, DeckFull} from '../api.ts';
import {matchPhoto, zipPhotos, type Photos} from '../import-photos.ts';
import {parseRows, sheetRows, usable, isLink} from '../import.ts';
import {fmt, Ask, Failed, IconButton, Main, Page, Panel, Pic, Search, Waiting, useHush, useLoad, useSession, useWide} from '../ui.tsx';

interface Draft extends Card {wide?: boolean}
const LIMIT = 1000;
const importTips: Step[] = ['imp-1', 'imp-2', 'imp-3', 'imp-4'];
const ok = (c: Draft) => c.images.length > 0 || (!!c.name.trim() && !!c.description.trim());

export function Editor() {
  const {t} = useI18n();
  const {id} = useParams();
  const {user} = useSession();
  useHush(true);
  const l = useLoad(() => (id ? api<DeckFull>(`/api/decks/${id}`) : Promise.resolve(null)), id ?? 'new');
  if (!user) return <Navigate to="/decks" replace />;
  if (l.data === undefined) return <Page wide back={id ? `/d/${id}` : '/decks'} title={id ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')}>{l.error ? <Failed error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (l.data && !l.data.own) return <Navigate to={`/d/${id}`} replace />;
  return <Form deck={l.data} />;
}

function Form({deck}: {deck: DeckFull | null}) {
  const {t, cards, lang, errorText} = useI18n();
  const go = useNavigate();
  const g = useGuide();
  const {online, refresh, user} = useSession();
  const back = deck ? `/d/${deck.id}` : '/decks';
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
  const dirty = useMemo(() => icon !== initialIcon || JSON.stringify([name, list.map((c) => [c.id, c.name, c.description, c.images])]) !== start.current, [name, list, icon, initialIcon]);
  const [initialZip, setInitialZip] = useState<File>();
  const photos = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const focus = useRef('');
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  const add = (c: Partial<Card>[], scroll = true) => {
    if (c.length && g.replay && g.step === 'a-add') g.go('a-ready');
    const fresh = c.map((x) => ({id: newId(), name: '', description: '', images: [], ...x, wide: !!x.description}));
    setList((s) => [...s, ...fresh]);
    if (fresh.length === 1) focus.current = fresh[0].id;
    if (scroll) setTimeout(() => end.current?.scrollIntoView({block: 'end', behavior: 'smooth'}), 30);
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
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const zip = Array.from(files).find(f => /\.zip$/i.test(f.name));
    if (zip) {
      if (files.length > 1) return setIssues([t('Choose one ZIP at a time.', 'Выберите один ZIP за раз.')]);
      setInitialZip(zip);
      openImport();
      return;
    }
    setBusy('photos'); setError(undefined);
    for (const f of files) { try { const image = await uploadPhoto(f); add([{images: [image]}]); } catch (e) { setError({cause: e as Error, file: f.name}); } }
    setBusy('');
  };
  const saveBtn = <Main disabled={!ready || !!busy || !online} onClick={save}>{t('Save', 'Сохранить')} {cards(list.length, true)}</Main>;
  const openImport = () => {
    setPanel('import');
    if (g.replay) g.replayOf(importTips);
    else if (g.step === 'imp-btn' || g.step === 'a-add') g.go('imp-1');
    else if (g.step) g.end();
  };
  const finishImport = (added: boolean) => {
    setPanel('');
    setInitialZip(undefined);
    if (!g.step?.startsWith('imp-')) return;
    if (g.replay) return g.end();
    if (added) g.done('import');
    if (g.flow === 'A') g.go(added || list.length ? 'a-ready' : 'a-add');
    else g.end();
  };
  const addBtn = (t: string, icon: typeof Plus, f: () => void) => <button type="button" className="add" data-tour={icon === FileArrowDown ? "import" : undefined} disabled={!!busy}
    onDragOver={icon === Picture ? e => e.preventDefault() : undefined}
    onDrop={icon === Picture ? e => { e.preventDefault(); if (!busy) void addPhotos(e.dataTransfer.files); } : undefined}
    onClick={f}><Icon data={icon} size={20} />{t}</button>;
  return <Page wide className="editor" title={deck ? t('Edit deck', 'Изменить колоду') : t('New deck', 'Новая колода')} back={() => (dirty ? setAsk(true) : go(back))} right={<div className="save-top">{saveBtn}</div>} foot={<div className="save-bottom">{saveBtn}</div>}>
    <div className="cover-name"><CoverPicker value={icon} onChange={setIcon} /><input className="field deck-name" placeholder={t('Deck name', 'Название колоды')} aria-label={t('Deck name', 'Название колоды')} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && g.step === 'a-name') g.got(); }} />
      {!deck && <IconButton label={t('How it works','Как это работает')} icon={CircleInfo} onClick={() => g.replayOf(['a-name','a-add','a-ready'])} />}</div>
    <div className="adds">{addBtn(t('Card', 'Карточка'), Plus, () => add([{}]))}{addBtn(t('Photos', 'Фото'), Picture, () => photos.current?.click())}{addBtn(t('Library', 'Каталог'), Layers, () => setPanel('library'))}{addBtn(t('Import', 'Импорт'), FileArrowDown, openImport)}</div>
    <input ref={photos} type="file" accept="image/*,.zip" multiple hidden onChange={(e) => { void addPhotos(e.target.files); e.target.value = ''; }} />
    {issues.length > 0 && <div className="issues" role="status"><div><b>{issues.length === 1 ? tr("1 row needs a look", "Проверьте одну строку") : tr(`${fmt(issues.length)} rows need a look`, `Проверьте строки (${fmt(issues.length)})`)}</b><IconButton label="Close" icon={Xmark} onClick={() => setIssues([])} /></div><ul>{issues.slice(0, 50).map((t) => <li key={t}>{t}</li>)}</ul>{issues.length > 50 && <small>+{fmt(issues.length - 50)}</small>}</div>}
    {error && <p className="error" role="alert">{error.file && `${error.file} — `}{errorText(error.cause)}</p>}
    <div className="edit-list">{list.map((c) => <div className="edit-row" key={c.id}>
      <button type="button" className={c.images.length ? 'slot' : 'slot empty'} aria-label={c.images.length ? t(`Open card ${c.name}`, `Открыть карточку «${c.name}»`) : t('Add a picture', 'Добавить изображение')} onClick={() => setEdit(c)}>{c.images.length ? <Pic src={c.images[0]} /> : <><Icon data={PicturePlus} size={28} /><i>+</i></>}</button>
      <div className={`pair ${c.images.length ? 'has-pic' : ''}`}><input placeholder={t('Name', 'Название')} aria-label={t('Card name', 'Название карточки')} maxLength={200} autoFocus={focus.current === c.id} value={c.name} onChange={(e) => set(c.id, {name: e.target.value})} />
        {c.wide ? <input className="descr" placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} autoFocus={focus.current === `${c.id}d`} onChange={(e) => set(c.id, {description: e.target.value})} />
          : <><input className="descr desk" placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => set(c.id, {description: e.target.value})} />
            <button type="button" className="descr more" onClick={() => { focus.current = `${c.id}d`; set(c.id, {wide: true}); }}><Icon data={Plus} size={16} />{t('Description', 'Описание')}</button></>}</div>
      <IconButton label={t('Delete card', 'Удалить карточку')} icon={Xmark} onClick={() => setList((s) => s.filter((x) => x.id !== c.id))} /></div>)}<div ref={end} /></div>
    <Ask open={ask} title={t('Discard changes?', 'Выйти без сохранения?')} yes={t('Discard', 'Выйти')} no={t('Keep editing', 'Остаться')} onNo={() => setAsk(false)} onYes={() => go(back)} />
    <CardPanel card={edit} onClose={() => setEdit(null)} onDone={(c) => { set(c.id, {...c, wide: !!c.description}); setEdit(null); }} />
    <Library key={lang} open={panel === 'library'} onClose={() => setPanel('')} onAdd={(c) => { add(c.map(({name: n, description, images}) => ({name: n, description, images}))); setPanel(''); }} />
    {panel === 'import' && <Import initialZip={initialZip} open onClose={() => finishImport(false)}
      onAdd={(c, bad) => { add(c); setIssues(bad); finishImport(c.length > 0); }} />}

  </Page>;
}

function CardPanel({card, onClose, onDone}: {card: Draft | null; onClose: () => void; onDone: (c: Draft) => void}) {
  const {t, errorText} = useI18n();
  const [c, setC] = useState<Draft | null>(card);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (card) { setC(card); setError(undefined); } }, [card]);
  const load = async (f?: File) => { if (!f) return; setBusy(true); setError(undefined); try { const image = await uploadPhoto(f); setC((x) => ({...x!, images: [image]})); } catch (e) { setError(e as Error); } setBusy(false); };
  return <Panel tall kind="two-part" open={!!card} title={t('Card', 'Карточка')} onClose={onClose} foot={<Main disabled={!c || !ok(c) || busy} onClick={() => onDone(c!)}>{t('Done', 'Готово')}</Main>}>{c && <>
    <div className={`card-pic ${c.images.length ? '' : 'empty'}`}>{c.images.length ? <Pic src={c.images[0]} alt={c.name} /> : <Icon data={Picture} size={48} />}<IconButton label={c.images.length ? t('Change picture', 'Заменить изображение') : t('Add a picture', 'Добавить изображение')} icon={c.images.length ? Camera : Plus} onClick={() => file.current?.click()} /></div>
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="part">{error && <p className="error" role="alert">{errorText(error)}</p>}
    <input className="field strong" placeholder={t('Name', 'Название')} aria-label={t('Name', 'Название')} maxLength={200} value={c.name} onChange={(e) => setC({...c, name: e.target.value})} />
    <textarea className="field" rows={3} placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => setC({...c, description: e.target.value})} /></div></>}</Panel>;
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
  return <><Panel tall kind="library" open={open} aside={<IconButton className="info" icon={CircleInfo} label={t('How to use the library', 'Как пользоваться каталогом')} onClick={() => { if (hint) dismiss(); else setHint(true); }} />} title={t('Library', 'Каталог карточек')} onClose={onClose} foot={<Main disabled={!on.length} onClick={() => onAdd(all.filter((c) => on.includes(c.id)))}>{on.length ? `${t('Add', 'Добавить')} ${cards(on.length, true)}` : t('Add cards', 'Добавить карточки')}</Main>}>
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

function Import({open, onClose, onAdd, initialZip}: {initialZip?: File; open: boolean; onClose: () => void; onAdd: (c: Partial<Card>[], issues: string[]) => void}) {
  const [text, setText] = useState('');
  const [bad, setBad] = useState('');
  const [busy, setBusy] = useState<{done: number; of: number} | null>(null);
  const {cards} = useI18n();
  const {online} = useSession();
  const g = useGuide();
  const file = useRef<HTMLInputElement>(null);
  const archive = useRef<HTMLInputElement>(null);
  const [zip, setZip] = useState<{name: string; photos: Photos}>();
  const [embedded, setEmbedded] = useState<Photos>(new Map());
  const [reading, setReading] = useState(false);
  const locked = reading || !!busy;
  const rows = useMemo(() => parseRows(text), [text]);
  const local = (name: string) => matchPhoto(embedded, name) ?? (zip && matchPhoto(zip.photos, name));
  const ready = (r: typeof rows[number]) => usable(r) || !!local(r.image);
  const good = rows.filter(ready), wrong = rows.length - good.length;
  const missing = rows.find(r => r.image && !isLink(r.image) && !local(r.image));
  const many = rows.length > LIMIT;
  // Rows in the field: the guide moves to the button that adds them.
  useEffect(() => { if (good.length && !missing && !g.replay && ['imp-1', 'imp-2', 'imp-3', 'imp-4', 'imp-wait'].includes(g.step ?? '')) g.go('imp-add'); }, [good.length > 0, !!missing]);
  const load = async (f?: File) => {
    if (!f || locked) return;
    if (!/\.(xlsx|csv|tsv|txt|zip)$/i.test(f.name)) return setBad(tr('Choose a table or ZIP.', 'Выберите таблицу или ZIP.'));
    const isZip = /\.zip$/i.test(f.name);
    setReading(true); setBad('');
    try {
      if (isZip) setZip({name: f.name, photos: await zipPhotos(f)});
      else {
        const photos: Photos = new Map();
        setText(await sheetRows(f, photos));
        setEmbedded(photos);
      }
    } catch {
      setBad(isZip ? tr('Cannot read ZIP. Check that it contains photos and is under 100 MB.', 'Проверьте, что ZIP содержит фото и весит до 100 МБ.') : tr('Cannot read the table.', 'Не удалось прочитать таблицу.'));
    } finally { setReading(false); }
  };
  useEffect(() => { if (initialZip) void load(initialZip); }, []);
  const drop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files.length === 1) void load(e.dataTransfer.files[0]);
    else if (e.dataTransfer.files.length) setBad(tr('Drop one file at a time.', 'Перетащите файлы по одному.'));
  };
  const addAll = async () => {
    const names = [...new Set(good.map(r => r.image).filter(Boolean))];
    const links = names.filter(isLink);
    const got = new Map<string, string | null>();
    setBusy({done: 0, of: names.length}); setBad('');
    try {
      for (let i = 0; i < links.length; i += 20) {
        const part = links.slice(i, i + 20);
        const r = await api<{images: (string | null)[]}>('/api/import/images', 'POST', {urls: part});
        part.forEach((u, k) => got.set(u, r.images[k]));
        setBusy({done: Math.min(i + 20, links.length), of: names.length});
      }
      const uploaded = new Map<File, string>();
      for (const name of names) {
        if (isLink(name)) continue;
        const f = local(name);
        if (!f) continue;
        const url = uploaded.get(f) ?? await uploadPhoto(f);
        uploaded.set(f, url);
        got.set(name, url);
        setBusy({done: got.size, of: names.length});
      }
    } catch (e) { setBad((e as Error).message); setBusy(null); return; }
    const issues: string[] = [], out: Partial<Card>[] = [];
    for (const r of rows) {
      const pic = got.get(r.image);
      if (r.image && !pic) issues.push(tr(`Row ${r.line}: the picture did not load`, `Строка ${r.line} — картинка не загрузилась`));
      if (!r.name && !pic) { if (!r.image) issues.push(tr(`Row ${r.line}: no term and no picture, not added`, `Строка ${r.line} пропущена, нет термина и картинки`)); else issues[issues.length - 1] += tr(", not added", ", строка пропущена"); continue; }
      out.push({name: r.name, description: r.description, images: pic ? [pic] : []});
    }
    onAdd(out, issues);
  };
  const label = busy ? (busy.of ? tr(`Loading pictures ${busy.done} / ${busy.of}`, `Загружаем картинки ${busy.done} / ${busy.of}`) : tr("Adding…", "Добавляем…")) : good.length && !many ? tr('Add','Добавить') + ' ' + cards(good.length, true) : tr("Add cards", "Добавить карточки");
  return <Panel tall kind="two-part import" open={open} title={tr('Import','Импорт')} onClose={() => { if (!busy) onClose(); }} aside={<IconButton label={tr('How it works','Как это работает')} icon={CircleInfo} className="info" onClick={() => g.replayOf(importTips)} />}
    foot={<Main disabled={!good.length || many || !!missing || locked || !online} onClick={() => void addAll()}>{label}</Main>}>
    <div className="part" onDragOver={e => e.preventDefault()} onDrop={drop}><textarea className={`field paste ${many || bad ? 'bad' : ''}`} aria-label={tr('List of cards','Список карточек')} aria-invalid={many || !!bad} placeholder={tr('Paste from a spreadsheet','Вставьте строки из таблицы')} value={text} disabled={locked} onChange={(e) => { setText(e.target.value); setBad(''); }} />
    {(many || bad) && <p className="error" role="alert">{bad || tr(`${fmt(rows.length)} rows, the limit is ${fmt(LIMIT)}`, `Строк в таблице ${fmt(rows.length)}, максимум ${fmt(LIMIT)}`)}</p>}
    {missing && !bad && <p className="error" role="status">{local(missing.image) === null
      ? tr(`Row ${missing.line} — duplicate filename. Include the folder, e.g. photos/${missing.image}`, `Строка ${missing.line} — имя повторяется. Укажите папку, например photos/${missing.image}`)
      : tr(`Row ${missing.line} — check the ZIP and filename: ${missing.image}`, `Строка ${missing.line} — проверьте ZIP и имя файла «${missing.image}»`)}</p>}
    <div className="import-files"><button type="button" className="add line-btn" disabled={locked} onClick={() => file.current?.click()}><Icon data={FileArrowDown} size={20} />{tr("Choose table", "Таблица")}</button>
    <button type="button" className="add line-btn zip-btn" disabled={locked} onClick={() => archive.current?.click()}><Icon data={Picture} size={20} /><span>{zip?.name ?? tr('Photos (ZIP)', 'Фото (ZIP)')}</span></button></div>
    <input ref={archive} type="file" accept=".zip" hidden onChange={e => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <input ref={file} type="file" accept=".csv,.txt,.tsv,.xlsx,.zip" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></div>
    {!(rows.length > 0 && !many) && <div className="preview none" />}{rows.length > 0 && !many && <div className="preview"><p className="preview-n">{rows.length === 1 ? tr("1 row", "1 строка") : tr(`${fmt(rows.length)} rows`, `Строк в таблице — ${fmt(rows.length)}`)}{wrong > 0 && <span className="error">, {tr(`${wrong} without a term or a picture`, `без термина и картинки — ${wrong}`)}</span>}</p>
      {rows.slice(0, 200).map((r, i) => <div key={i} className={ready(r) ? '' : 'off'}><b>{r.name || ((isLink(r.image) || !!local(r.image)) ? tr("Picture", "Картинка") : '—')}</b><span>{r.description}</span>{(isLink(r.image) || !!local(r.image)) && <Icon data={Picture} size={16} />}</div>)}{rows.length > 200 && <div><span>+{fmt(rows.length - 200)}</span></div>}</div>}
  </Panel>;
}
