import {useEffect, useMemo, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {CircleInfo, Picture} from '../icons.ts';
import {useGuide} from '../guide.tsx';
import type {Step} from '../guide.tsx';
import {tr, useI18n} from '../i18n.tsx';
import {diffImport} from '../import-diff.ts';
import {looksLikeQuiz} from '../import-quiz.ts';
import {deckPhotoColumn, parseRows, usable as ready} from '../import.ts';
import {samePicture} from '../photo-print.ts';
import {IconButton, Main, Panel, Pic, fmt, useSession} from '../ui.tsx';
import type {Draft} from './editor.tsx';
import {ImportInput, LocalPic, TableExample, isLink, photoError, photoNames, takeFiles, takeLinks, useImportFiles} from './import-files.tsx';

export const importTips: Step[] = ['imp-1', 'imp-2', 'imp-3', 'imp-4'];
const LIMIT = 1000;
const isPhotoName = (s: string) => /\.(jpe?g|png|webp|gif|bmp|svg|avif|heic|tiff?)$/i.test(s);
type Row = ReturnType<typeof parseRows>[number];
type Photo = File | string | undefined;
type Choice = 'update' | 'new' | 'skip';
export interface Imported {added: Partial<Draft>[]; /** By the id of a card that stays in the deck with its progress. */ updated: Map<string, Partial<Draft>>; same: number; twice: number; issues: string[]}
interface Repeats {rows: Row[]; photos: Photo[]; added: number[]; same: number; twice: number; changed: {row: number; card: Draft}[]; issues: string[]}

export function DeckImport({deck, initialZip, onClose, onDone}: {deck: Draft[]; initialZip?: File; onClose: () => void; onDone: (r: Imported) => void}) {
  const {cards, errorText} = useI18n();
  const {online} = useSession();
  const g = useGuide();
  const files = useImportFiles(deckPhotoColumn, initialZip);
  const {text, local, setBad} = files;
  const [busy, setBusy] = useState<{done: number; of: number} | null>(null);
  const [repeats, setRepeats] = useState<Repeats | null>(null);
  const locked = files.reading || !!busy;
  const quiz = useMemo(() => looksLikeQuiz(text), [text]);
  // In a table with more columns the third one is a photo only when it looks like one.
  const rows = useMemo(() => parseRows(text).map((r) => (quiz && r.image && !isLink(r.image) && !isPhotoName(r.image) && !local(r.image) ? {...r, image: ''} : r)), [text, quiz, files.zip]);
  const missing = (r: Row) => !!r.image && !isLink(r.image) && !local(r.image);
  const good = rows.filter(ready), wrong = rows.length - good.length, lost = good.filter(missing).length;
  const many = rows.length > LIMIT;
  // Rows in the field: the guide moves to the button that adds them.
  useEffect(() => { if (good.length && !g.replay && ['imp-1', 'imp-2', 'imp-3', 'imp-4', 'imp-wait'].includes(g.step ?? '')) g.go('imp-add'); }, [good.length > 0]);

  /** Photos go to the site only for the cards that are really added or changed. */
  const finish = async (r: Repeats, choices: Choice[]) => {
    const take = [...r.added, ...r.changed.flatMap((c, i) => (choices[i] === 'skip' ? [] : [c.row]))];
    const own = new Map(take.flatMap((i) => { const p = r.photos[i]; return p instanceof File ? [[r.rows[i].image, p] as const] : []; }));
    setBusy({done: 0, of: own.size}); setBad('');
    try {
      const got = await takeFiles(own, (n) => setBusy({done: n, of: own.size}));
      const draft = (i: number): Partial<Draft> => {
        const {name, description, image} = r.rows[i], p = r.photos[i], url = p instanceof File ? got.get(image)! : p;
        if (typeof url === 'string') return {name, description, images: [url]};
        if (!image) return {name, description, images: []};
        const reason = url ? errorText(url) : isLink(image) ? tr('The photo did not load', 'Фото не загрузилось') : local(image) === null ? photoError(image, local) : tr('Photo not found', 'Фото не найдено');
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
    const links = photoNames(good.map((r) => r.image)).filter(isLink);
    setBusy({done: 0, of: links.length}); setBad('');
    try {
      const got = await takeLinks(links, (n) => setBusy({done: n, of: links.length}));
      const photos = good.map((r): Photo => (isLink(r.image) ? got.get(r.image) : r.image && local(r.image)) || undefined);
      const issues = rows.filter((r) => !ready(r)).map((r) => tr(`Row ${r.line}: no term and no picture, not added`, `Строка ${r.line} пропущена, нет термина и картинки`));
      const verdicts = await diffImport(deck, good, (i) => !!photos[i], async (i, o) => {
        if ('row' in o) return samePicture(photos[i]!, photos[o.row]!);
        for (const x of deck[o.card].images) if (await samePicture(photos[i]!, x)) return true;
        return false;
      });
      const r: Repeats = {rows: good, photos, issues, added: [], same: 0, twice: 0, changed: []};
      verdicts.forEach((v, i) => { if (v.kind === 'added') r.added.push(i); else if (v.kind !== 'changed') r[v.kind]++; else r.changed.push({row: i, card: deck[v.with]}); });
      if (r.changed.length || !r.added.length) { setRepeats(r); setBusy(null); } else await finish(r, []);
    } catch (e) { setBad(errorText(e as Error)); setBusy(null); }
  };
  const loading = busy && (busy.of ? tr(`Loading pictures ${busy.done} / ${busy.of}`, `Загружаем картинки ${busy.done} / ${busy.of}`) : tr('Adding…', 'Добавляем…'));
  if (repeats) return <RepeatsWindow r={repeats} loading={loading} onClose={() => { if (!busy) setRepeats(null); }} onDone={(c) => void finish(repeats, c)} />;
  const label = loading ?? (good.length && !many ? tr('Add', 'Добавить') + ' ' + cards(good.length, true) : tr('Add cards', 'Добавить карточки'));
  return <Panel tall kind="two-part import" open title={tr('Import', 'Импорт')} onClose={() => { if (!busy) onClose(); }} aside={<IconButton label={tr('How it works', 'Как это работает')} icon={CircleInfo} className="info" onClick={() => g.replayOf(importTips)} />}
    foot={<Main disabled={!good.length || many || locked || !online} onClick={() => void addAll()}>{label}</Main>}>
    <ImportInput files={files} label={tr('List of cards', 'Список карточек')} locked={locked} wrong={many ? tr(`${fmt(rows.length)} rows, the limit is ${fmt(LIMIT)}`, `Строк в таблице ${fmt(rows.length)}, максимум ${fmt(LIMIT)}`) : ''} />
    {rows.length > 0 && !many ? <div className="preview"><p className="preview-n">{rows.length === 1 ? tr('1 row', '1 строка') : tr(`${fmt(rows.length)} rows`, `Строк в таблице — ${fmt(rows.length)}`)}{wrong > 0 && <span className="error">, {tr(`${wrong} without a term or a picture`, `без термина и картинки — ${wrong}`)}</span>}{lost > 0 && <span className="error">, {tr(`${lost} without the photo`, `фото не найдено — ${lost}`)}</span>}</p>
      {quiz && <p className="quiz-hint">{tr('Only the first three columns are used here. To import questions with answers, open Quizzes, New quiz, Import.', 'Здесь используются только первые три столбца. Вопросы с вариантами импортируйте в разделе «Квизы», «Новый квиз», «Импорт».')}</p>}
      {rows.slice(0, 200).map((r, i) => { const pic = isLink(r.image) || !!local(r.image);
        return <div key={i} className={ready(r) ? '' : 'off'}><b>{r.name || (pic ? tr('Picture', 'Картинка') : '—')}</b><span>{r.description}{missing(r) && <small className="error">{photoError(r.image, local)}</small>}</span>{pic && <Icon data={Picture} size={16} />}</div>; })}{rows.length > 200 && <div><span>+{fmt(rows.length - 200)}</span></div>}</div>
      : <TableExample file="deck" head={[tr('Name', 'Название'), tr('Description', 'Описание'), tr('Photo', 'Фото')]}
        rows={[[tr('Separatory funnel', 'Делительная воронка'), tr('Separates two liquids that do not mix.', 'Разделяет две несмешивающиеся жидкости.'), 'funnel.jpg'], [tr('Condenser', 'Холодильник'), tr('Cools vapor and turns it into a liquid.', 'Охлаждает пар и превращает его в жидкость.'), '']]}
        note={tr('One row is one card. Photos are optional. The row with column names is optional too: without it, keep the columns in this order.', 'Одна строка — одна карточка. Фото необязательны. Строка с названиями столбцов тоже: без неё оставьте столбцы в этом порядке.')} />}
  </Panel>;
}

export const twiceText = (n: number) => n > 0 && tr(`${n} repeated ${n === 1 ? 'row is' : 'rows are'} not added.`, `Повторы в таблице пропущены: ${n}.`);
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
      <p>{[r.added.length > 0 && tr(`${r.added.length} new ${r.added.length === 1 ? 'card' : 'cards'}.`, `Новых карточек: ${r.added.length}.`), r.same > 0 && tr(`${cards(r.same)} ${r.same === 1 ? 'is' : 'are'} already in the deck and ${r.same === 1 ? 'stays' : 'stay'} as ${r.same === 1 ? 'it is' : 'they are'}.`, `Уже есть в колоде и не изменится: ${cards(r.same)}.`), twiceText(r.twice)].filter(Boolean).join(' ')}</p>
      {n > 0 && <div className="repeat"><b className="grow">{tr(`${cards(n)} ${n === 1 ? 'differs' : 'differ'}`, `Отличается: ${cards(n)}`)}</b>{n > 1 && <Choose label={tr('All cards', 'Все карточки')} value={all} onChange={(v) => setList(list.map(() => v))} />}</div>}
      {r.changed.map(({row, card}, i) => { const x = r.rows[row], p = r.photos[row], other = !!x.description && x.description !== card.description;
        return <div className="repeat" key={row}><div className="grow"><b>{card.name}</b>{other && <>{card.description && <s>{card.description}</s>}<span>{x.description}</span></>}
          {p && <PhotoChange card={card} photo={p} />}</div><Choose label={card.name} value={list[i]} onChange={(v) => setList(list.with(i, v))} /></div>; })}</div>
  </Panel>;
}
/** Shown only when the photo is another one. */
function PhotoChange({card, photo}: {card: Draft; photo: File | string}) {
  const [same, setSame] = useState(true);
  useEffect(() => { void Promise.all(card.images.map((x) => samePicture(photo, x))).then((r) => setSame(r.includes(true))); }, []);
  if (same) return null;
  return <span className="photo-change">{card.images[0] && <span className="mini old"><Pic src={card.images[0]} alt={tr('Old photo', 'Прежнее фото')} /></span>}<span className="mini">{typeof photo === 'string' ? <Pic src={photo} alt={tr('New photo', 'Новое фото')} /> : <LocalPic file={photo} />}</span></span>;
}
