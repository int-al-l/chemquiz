import {useEffect, useMemo, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {ArrowsSwap, CircleInfo, Picture} from '../icons.ts';
import {useGuide} from '../guide.tsx';
import type {Step} from '../guide.tsx';
import {tr, useI18n} from '../i18n.tsx';
import {diffImport} from '../import-diff.ts';
import {looksLikeQuiz} from '../import-quiz.ts';
import {deckMoreColumns, deckPhotoColumn, parseRows, swapRows, usable as ready} from '../import.ts';
import {samePicture} from '../photo-print.ts';
import {IconButton, Main, Panel, Pic, fmt, useSession, soft} from '../ui.tsx';
import type {Draft} from './editor.tsx';
import {CellPic, ImportInput, LatexHint, LocalPic, TableExample, isLink, photoError, photoNames, takeFiles, takeLinks, useImportFiles} from './import-files.tsx';
import {hasLatex} from '../latex.ts';

export const importTips: Step[] = ['imp-1', 'imp-list', 'imp-table', 'imp-files', 'imp-ai'];
const LIMIT = 1000;
const isPhotoName = (s: string) => /\.(jpe?g|png|webp|gif|bmp|svg|avif|heic|tiff?)$/i.test(s);
type Row = ReturnType<typeof parseRows>[number];
type Photo = File | string | undefined;
type Choice = 'update' | 'new' | 'skip';
export interface Imported {added: Partial<Draft>[]; /** By the id of a card that stays in the deck with its progress. */ updated: Map<string, Partial<Draft>>; same: number; twice: number; issues: string[]}
interface Repeats {/** Photos that have come by links. */ links: Map<string, string | null>; rows: Row[]; photos: Photo[]; added: number[]; same: number; twice: number; changed: {row: number; card: Draft}[]; issues: string[]}

export function DeckImport({deck, start, onClose, onAgain, onDone}: {/** Opens the window with what has been left in it. */ onAgain: (start: string | File) => void; /** What has been pasted into a card. */ start?: string | File; deck: Draft[]; onClose: () => void; onDone: (r: Imported) => void}) {
  const {cards, errorText} = useI18n();
  const {online} = useSession();
  const g = useGuide();
  const files = useImportFiles(deckPhotoColumn, LIMIT, start, deckMoreColumns);
  const {text, local, setBad} = files;
  const [busy, setBusy] = useState<{done: number; of: number} | null>(null);
  const [repeats, setRepeats] = useState<Repeats | null>(null);
  const locked = files.reading || !!busy;
  const quiz = useMemo(() => !parseRows(text).some((r) => r.more) && looksLikeQuiz(text), [text]);
  // In a table with more columns the third one is a photo only when it looks like one.
  const [swapped, setSwapped] = useState(false);
  const read = useMemo(() => {
    const all = parseRows(text), words = (r: Row) => !!r.image && !isLink(r.image) && !isPhotoName(r.image) && !local(r.image);
    // Word, transcription, translation: a third column of words goes on with the description.
    if (!quiz && all.every((r) => !r.image || (r.loose && words(r)))) return all.map((r) => (r.image ? {...r, description: `${r.description}\n${r.image}`.trim().slice(0, 2000), image: ''} : r));
    return all.map((r) => (quiz && words(r) ? {...r, image: ''} : r));
  }, [text, quiz, files.embedded]);
  const rows = useMemo(() => (swapped ? swapRows(read) : read), [read, swapped]);
  useEffect(() => { if (!read.length) setSwapped(false); }, [!read.length]);
  const missing = (r: Row) => !!r.image && !isLink(r.image) && !local(r.image);
  const good = rows.filter(ready), wrong = rows.length - good.length, lost = good.filter(missing).length;
  const many = rows.length > LIMIT;
  // Rows in the field: the guide moves to the button that adds them.
  useEffect(() => { if (good.length && !g.replay && [...importTips, 'imp-wait'].includes(g.step ?? '')) g.go('imp-add'); }, [good.length > 0]);

  /** Photos go to the site only for the cards that are really added or changed. */
  const finish = async (r: Repeats, choices: Choice[]) => {
    const take = [...r.added, ...r.changed.flatMap((c, i) => (choices[i] === 'skip' ? [] : [c.row]))];
    const own = new Map(take.flatMap((i) => { const p = r.photos[i]; return [...(p instanceof File ? [[r.rows[i].image, p] as const] : []), ...(r.rows[i].more ?? []).flatMap((x) => { const f = !isLink(x) && local(x); return f ? [[x, f] as const] : []; })]; }));
    setBusy({done: 0, of: own.size}); setBad('');
    try {
      const got = await takeFiles(own, (n) => setBusy({done: n, of: own.size}));
      const draft = (i: number): Partial<Draft> => {
        const {name, description, image} = r.rows[i], p = r.photos[i], url = p instanceof File ? got.get(image)! : p;
        // The first photo and the others; those that did not load are left out.
        const more = (r.rows[i].more ?? []).map((x) => got.get(x) ?? r.links.get(x)).filter((x) => typeof x === 'string');
        if (typeof url === 'string' || more.length) return {name, description, images: [...new Set([...(typeof url === 'string' ? [url] : []), ...more])]};
        if (!image) return {name, description, images: []};
        const reason = url ? errorText(url) : isLink(image) ? tr('The photo did not load', 'Фото не загрузилось') : tr('Photo not found', 'Фото не найдено');
        return {name, description, images: [], failed: {name: image, reason}};
      };
      const updated = new Map<string, Partial<Draft>>(), added: number[] = [...r.added];
      r.changed.forEach(({row, card}, i) => {
        if (choices[i] === 'new') added.push(row);
        if (choices[i] !== 'update') return;
        const d = draft(row);
        // What the table leaves empty stays as it is in the card.
        updated.set(card.id, {...(d.description && {description: d.description}), ...(d.images!.length ? {images: d.images, failed: undefined} : d.failed && !card.images.length && {failed: d.failed})});
      });
      onDone({added: added.sort((a, b) => a - b).map(draft), updated, same: r.same, twice: r.twice, issues: r.issues});
    } catch (e) { setBad(errorText(e as Error)); setRepeats(null); setBusy(null); }
  };
  const addAll = async () => {
    const links = photoNames(good.flatMap((r) => [r.image, ...(r.more ?? [])])).filter(isLink);
    setBusy({done: 0, of: links.length}); setBad('');
    try {
      const got = await takeLinks(links, (n) => setBusy({done: n, of: links.length}));
      const photos = good.map((r): Photo => (isLink(r.image) ? got.get(r.image) : r.image && local(r.image)) || undefined);
      const issues = rows.filter((r) => !ready(r) || r.cut).map((r) => (r.cut ? tr(`Row ${r.line}: a long text is cut, a name holds 200 characters and a description 2,000`, `Строка ${r.line}: длинный текст обрезан, в названии помещается 200 знаков, в описании 2000`) : tr(`Row ${r.line}: no name and no photo, not added`, `Строка ${r.line} пропущена, нет названия и фото`)));
      const verdicts = await diffImport(deck, good, (i) => !!photos[i], async (i, o) => {
        if ('row' in o) return samePicture(photos[i]!, photos[o.row]!);
        for (const x of deck[o.card].images) if (await samePicture(photos[i]!, x)) return true;
        return false;
      });
      const r: Repeats = {links: got, rows: good, photos, issues, added: [], same: 0, twice: 0, changed: []};
      verdicts.forEach((v, i) => { if (v.kind === 'added') r.added.push(i); else if (v.kind !== 'changed') r[v.kind]++; else r.changed.push({row: i, card: deck[v.with]}); });
      if (r.changed.length || !r.added.length) { setRepeats(r); setBusy(null); } else await finish(r, []);
    } catch (e) { setBad(errorText(e as Error)); setBusy(null); }
  };
  const loading = busy && (busy.of ? tr(`Loading pictures ${busy.done} / ${busy.of}`, `Загружаем фото ${busy.done} / ${busy.of}`) : tr('Adding…', 'Добавляем…'));
  if (repeats) return <RepeatsWindow r={repeats} loading={loading} onClose={() => { if (!busy) setRepeats(null); }} onDone={(c) => void finish(repeats, c)} />;
  const label = loading ?? (good.length && !many ? tr('Add', 'Добавить') + ' ' + cards(good.length, true) : tr('Add cards', 'Добавить карточки'));
  return <Panel tall kind="two-part import" open title={tr('Import', 'Импорт')} onClose={() => { if (busy) return; onClose(); files.leave(onAgain); }} aside={<IconButton label={tr('How it works', 'Как это работает')} icon={CircleInfo} className="info" onClick={() => g.replayOf(importTips)} />}
    foot={<Main disabled={!good.length || many || locked || !online} onClick={() => void addAll()}>{label}</Main>}>
    <ImportInput anki files={files} label={tr('List of cards', 'Список карточек')} hint={tr('Paste a table or a list: term — meaning', 'Вставьте таблицу или список «термин — описание»')} locked={locked} wrong={many ? tr(`${fmt(rows.length)} rows, the limit is ${fmt(LIMIT)}`, `Строк в таблице ${fmt(rows.length)}, максимум ${fmt(LIMIT)}`) : ''} />
    {rows.length > 0 && !many ? <div className="preview"><p className="preview-n"><span className="grow">{rows.length === 1 ? tr('1 row', '1 строка') : tr(`${fmt(rows.length)} rows`, `Строк в таблице: ${fmt(rows.length)}`)}{wrong > 0 && <span className="error">, {tr(`${wrong} without a name or a photo`, `без названия и фото: ${wrong}`)}</span>}{lost > 0 && <span className="error">, {tr(`${lost} without the photo`, `фото не найдено: ${lost}`)}</span>}</span>{read.some((r) => r.description) && <button type="button" className="link" aria-pressed={swapped} onClick={() => setSwapped(!swapped)}><Icon data={ArrowsSwap} size={18} />{tr('Swap columns', 'Поменять местами')}</button>}</p>
      {quiz && <p className="quiz-hint">{tr('Only the first three columns are used here. To import questions with answers, open Quizzes, Create quiz, Import.', 'Здесь используются только первые три столбца. Вопросы с вариантами импортируйте в разделе «Квизы», «Создать квиз», «Импорт».')}</p>}
      {rows.some((r) => hasLatex(r.name + ' ' + r.description)) && <LatexHint />}
      {rows.slice(0, 200).map((r, i) => { const file = !isLink(r.image) && local(r.image), pic = isLink(r.image) || !!file;
        return <div key={i} className={ready(r) ? '' : 'off'}><b>{soft(r.name || (pic ? tr('Picture', 'Фото') : '—'))}</b><span>{r.description}{missing(r) && <small className="error">{photoError(r.image)}</small>}</span>{file ? <span className="mini"><LocalPic file={file} /></span> : pic && <Icon data={Picture} size={16} />}</div>; })}{rows.length > 200 && <div><span>+{fmt(rows.length - 200)}</span></div>}</div>
      : <TableExample file="deck" head={[tr('Name', 'Название'), tr('Description', 'Описание'), tr('Photo', 'Фото')]}
        rows={[[tr('Separatory funnel', 'Делительная воронка'), tr('Separates two liquids that do not mix.', 'Разделяет две несмешивающиеся жидкости.'), <CellPic name="separatory-funnel-1" />], [tr('Condenser', 'Холодильник'), tr('Cools vapor and turns it into a liquid.', 'Охлаждает пар и превращает его в жидкость.'), '']]}
        note={tr('One row is one card. Photos are optional. The row with column names is optional too: without it, keep the columns in this order.', 'Одна строка — одна карточка. Фото необязательны. Строка с названиями столбцов тоже: без неё оставьте столбцы в этом порядке.')} />}
  </Panel>;
}

export const twiceText = (n: number) => n > 0 && tr(`${n} repeated ${n === 1 ? 'row is' : 'rows are'} not added.`, `Повторы в таблице пропущены: ${fmt(n)}.`);
const CHOICES = (): [Choice, string][] => [['update', tr('Update', 'Обновить')], ['new', tr('Add as new', 'Как новую')], ['skip', tr('Skip', 'Пропустить')]];
function Choose({label, value, onChange}: {label: string; value: Choice | null; onChange: (v: Choice) => void}) {
  return <div className="seg" role="radiogroup" aria-label={label}>{CHOICES().map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{t}</button>)}</div>;
}
/** Cards that are in the deck already but say something else in the table. */
function RepeatsWindow({r, loading, onClose, onDone}: {r: Repeats; loading: string | null; onClose: () => void; onDone: (c: Choice[]) => void}) {
  const {cards} = useI18n();
  const {online} = useSession();
  const [list, setList] = useState<Choice[]>(() => r.changed.map(() => 'update'));
  const count = (c: Choice) => list.filter((x) => x === c).length;
  const add = r.added.length + count('new'), update = count('update'), n = r.changed.length;
  const label = add && update ? tr(`Add ${cards(add)}, update ${update}`, `Добавить ${cards(add, true)}, обновить ${update}`) : add ? `${tr('Add', 'Добавить')} ${cards(add, true)}` : update ? `${tr('Update', 'Обновить')} ${cards(update, true)}` : tr('Done', 'Готово');
  const all = list.every((x) => x === list[0]) ? list[0] : null;
  return <Panel tall kind="two-part import repeats" open title={tr('Import', 'Импорт')} onClose={onClose} foot={<Main disabled={!!loading || !online} onClick={() => onDone(list)}>{loading ?? label}</Main>}>
    <div className="repeats-list">
      <p>{[r.added.length > 0 && tr(`${fmt(r.added.length)} new ${r.added.length === 1 ? 'card' : 'cards'}.`, `Новых карточек: ${fmt(r.added.length)}.`), r.same > 0 && tr(`${cards(r.same)} ${r.same === 1 ? 'is' : 'are'} already in the deck and ${r.same === 1 ? 'stays' : 'stay'} as ${r.same === 1 ? 'it is' : 'they are'}.`, `Уже есть в колоде и не изменится: ${cards(r.same)}.`), twiceText(r.twice)].filter(Boolean).join(' ')}</p>
      {n > 0 && <div className="repeat"><b className="grow">{tr(`${cards(n)} ${n === 1 ? 'differs' : 'differ'}`, `Отличается: ${cards(n)}`)}</b>{n > 1 && <Choose label={tr('All cards', 'Все карточки')} value={all} onChange={(v) => setList(list.map(() => v))} />}</div>}
      {r.changed.map(({row, card}, i) => { const x = r.rows[row], p = r.photos[row], other = !!x.description && x.description !== card.description;
        return <div className="repeat" key={row}><div className="grow"><b>{soft(card.name)}</b>{other && <>{card.description && <s>{card.description}</s>}<span>{x.description}</span></>}
          {p && <PhotoChange card={card} photo={p} />}</div><Choose label={card.name} value={list[i]} onChange={(v) => setList(list.map((x, n) => (n === i ? v : x)))} /></div>; })}</div>
  </Panel>;
}
/** Shown only when the photo is another one. */
function PhotoChange({card, photo}: {card: Draft; photo: File | string}) {
  const [same, setSame] = useState(true);
  useEffect(() => { void Promise.all(card.images.map((x) => samePicture(photo, x))).then((r) => setSame(r.includes(true))); }, []);
  if (same) return null;
  return <span className="photo-change">{card.images[0] && <span className="mini old"><Pic src={card.images[0]} alt={tr('Old photo', 'Прежнее фото')} /></span>}<span className="mini">{typeof photo === 'string' ? <Pic src={photo} alt={tr('New photo', 'Новое фото')} /> : <LocalPic file={photo} />}</span></span>;
}
