// One card in a window: in the editor of a deck and in the middle of Study.
import {useEffect, useRef, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {ImageSource} from '../ImageSource.tsx';
import {takePhoto, usePhotosIn} from '../photo.tsx';
import type {Card} from '../api.ts';
import {useI18n} from '../i18n.tsx';
import {sayLeft} from '../toast.tsx';
import {PicturePlus} from '../icons.ts';
import {PhotoTools} from '../PhotoTools.tsx';
import {Main, Panel, Pic, Second} from '../ui.tsx';
import type {Draft} from './editor.tsx';

const MAX_PHOTOS = 10;
export const okCard = (c: Card) => c.images.length > 0 || (!!c.name.trim() && !!c.description.trim());
/** What the card was before the window was closed and opened again. */
type Left = Draft & {was?: Draft};
export function CardPanel({card, mark, onHistory, onDelete, onClose, onAgain, onDone}: {/** Opens the window with the text that has been left in it. */ onAgain: (c: Draft) => void; card: Draft | null; mark: boolean; onHistory?: () => void; onDelete?: () => void; onClose: () => void; onDone: (c: Draft) => void}) {
  const {t, errorText} = useI18n();
  const [c, setC] = useState<Draft | null>(card);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  /** The window with the ways to get a photo: for the main one or for one more. */
  const [choosing, setChoosing] = useState<'' | 'main' | 'more'>(''), way = useRef<'main' | 'more'>('main');
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (card) { setChoosing(''); setC(card); setError(undefined); } }, [card]);
  const put = (image: string, more: boolean) => setC((x) => x && x.id === card?.id ? {...x, images: more ? [...x.images, image].slice(0, MAX_PHOTOS) : [image, ...x.images.slice(1)]} : x);
  const load = async (files: File[], more: boolean) => {
    if (!files.length) return;
    setBusy(true); setError(undefined);
    // Photos chosen together go one after another; the first of them takes an empty place.
    try { for (const [i, f] of files.slice(0, MAX_PHOTOS).entries()) put(await takePhoto(f), more || i > 0); } catch (e) { setError(e as Error); }
    setBusy(false);
  };
  const first = (i: number) => setC((x) => x && {...x, images: [x.images[i], ...x.images.filter((_, k) => k !== i)]});
  usePhotosIn(!!card && !busy, (files, at) => { const more = !!c?.images.length && (files.length > 1 || !!at?.closest('.card-shots')); setChoosing(''); void load(files, more); }, {spot: (at, n) => (c?.images.length && (n > 1 || at?.closest('.card-shots')) && document.querySelector('.panel .add-shot')) || document.querySelector('.panel .card-pic')});
  const leave = () => {
    const was = (card as Left | null)?.was ?? card, now = c;
    onClose();
    if (was && now && (now.name !== was.name || now.description !== was.description || now.images.join() !== was.images.join())) sayLeft(t('Changes are not saved', 'Правка не сохранена'), () => onAgain({...now, was} as Left));
  };
  const done = () => { const {was: _, ...x} = c as Left; onDone(x); };
  return <Panel tall kind="two-part" open={!!card} title={t('Card', 'Карточка')} onClose={leave} foot={<Main disabled={!c || !okCard(c) || busy} onClick={done}>{t('Done', 'Готово')}</Main>}>{c && <>
    <div className="card-photo"><div className={c.images.length ? 'card-pic' : 'card-pic empty'}>
      <button type="button" className="card-image" disabled={busy} onClick={() => setChoosing('main')}
        aria-label={c.images.length ? t('Change photo', 'Изменить фото') : t('Add photo', 'Добавить фото')}>
        {c.images.length ? <Pic src={c.images[0]} alt={c.name} /> : <><Icon data={PicturePlus} size={32} />{t('Add photo', 'Добавить фото')}</>}
      </button>
    </div>
    {c.images.length > 0 && <PhotoTools image={c.images[0]} disabled={busy} onImage={(image) => { setError(undefined); put(image, false); }} onReplace={() => setChoosing('main')} onRemove={() => setC({...c, images: c.images.slice(1)})} />}
    {c.images.length > 0 && <div className="card-shots">{c.images.slice(1).map((src, i) => <button type="button" key={src} title={t('Make it the main photo', 'Сделать главным')} aria-label={t(`Photo ${i + 2}: make it the main one`, `Фото ${i + 2}: сделать главным`)} onClick={() => first(i + 1)}><Pic src={src} /></button>)}
      {c.images.length < MAX_PHOTOS && <button type="button" className="add-shot" disabled={busy} onClick={() => setChoosing('more')}><Icon data={PicturePlus} size={20} />{c.images.length > 1 ? <span className="sr">{t('One more photo', 'Ещё фото')}</span> : t('One more photo', 'Ещё фото')}</button>}</div>}</div>
    {choosing && <ImageSource image={choosing === 'main' ? c.images[0] : undefined} onClose={() => setChoosing('')} onUpload={() => { way.current = choosing; file.current!.multiple = choosing === 'more' || !c.images.length; file.current!.click(); }}
      onDraw={(image) => { setError(undefined); put(image, choosing === 'more'); }} />}
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load([...e.target.files ?? []], way.current === 'more'); e.target.value = ''; }} />
    <div className="part" data-item={mark ? c.id : undefined}>{error && <p className="error" role="alert">{errorText(error)}</p>}
    <input className="field strong" placeholder={t('Name', 'Название')} aria-label={t('Name', 'Название')} maxLength={200} value={c.name} onChange={(e) => setC({...c, name: e.target.value})} />
    <textarea className="field" rows={3} placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => setC({...c, description: e.target.value})} />
    {onDelete && <div className="two card-tools">{onHistory ? <Second onClick={onHistory}>{t('History', 'История')}</Second> : <span />}<Second danger onClick={onDelete}>{t('Delete', 'Удалить')}</Second></div>}</div></>}</Panel>;
}
