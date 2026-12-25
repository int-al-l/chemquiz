// One card in a window: in the editor of a deck and in the middle of Study.
import {useEffect, useRef, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {ImageSource} from '../ImageSource.tsx';
import {takePhoto, usePhotosIn} from '../photo.tsx';
import type {Card} from '../api.ts';
import {useI18n} from '../i18n.tsx';
import {PicturePlus, Xmark} from '../icons.ts';
import {IconButton, Main, Panel, Pic, Second} from '../ui.tsx';
import type {Draft} from './editor.tsx';

export const okCard = (c: Card) => c.images.length > 0 || (!!c.name.trim() && !!c.description.trim());
export function CardPanel({card, mark, onHistory, onDelete, onClose, onDone}: {card: Draft | null; mark: boolean; onHistory?: () => void; onDelete?: () => void; onClose: () => void; onDone: (c: Draft) => void}) {
  const {t, errorText} = useI18n();
  const [c, setC] = useState<Draft | null>(card);
  const [error, setError] = useState<Error>();
  const [busy, setBusy] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (card) { setChoosing(false); setC(card); setError(undefined); } }, [card]);
  const load = async (f?: File) => { if (!f) return; setBusy(true); setError(undefined); try { const image = await takePhoto(f); setC(x => x && x.id === card?.id ? {...x, images: [image, ...x.images.slice(1)]} : x); } catch (e) { setError(e as Error); } setBusy(false); };
  usePhotosIn(!!card && !busy, ([f]) => { setChoosing(false); void load(f); });
  return <Panel tall kind="two-part" open={!!card} title={t('Card', 'Карточка')} onClose={onClose} foot={<Main disabled={!c || !okCard(c) || busy} onClick={() => onDone(c!)}>{t('Done', 'Готово')}</Main>}>{c && <>
    <div className={c.images.length ? 'card-pic' : 'card-pic empty'}>
      <button type="button" className="card-image" disabled={busy} onClick={() => setChoosing(true)}
        aria-label={c.images.length ? t('Change image', 'Заменить фото') : t('Add image', 'Добавить фото')}>
        {c.images.length ? <Pic src={c.images[0]} alt={c.name} /> : <><Icon data={PicturePlus} size={32} />{t('Add image', 'Добавить фото')}</>}
      </button>
      {c.images.length > 0 && <IconButton className="remove-picture" label={t('Remove image', 'Удалить фото')} icon={Xmark} onClick={() => setC({...c, images: c.images.slice(1)})} />}
    </div>
    {choosing && <ImageSource image={c.images[0]} onClose={() => setChoosing(false)} onUpload={() => file.current?.click()}
      onDraw={image => { setError(undefined); setC({...c, images: [image, ...c.images.slice(1)]}); }} />}
    <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
    <div className="part" data-item={mark ? c.id : undefined}>{error && <p className="error" role="alert">{errorText(error)}</p>}
    <input className="field strong" placeholder={t('Name', 'Название')} aria-label={t('Name', 'Название')} maxLength={200} value={c.name} onChange={(e) => setC({...c, name: e.target.value})} />
    <textarea className="field" rows={3} placeholder={t('Description', 'Описание')} aria-label={t('Description', 'Описание')} maxLength={2000} value={c.description} onChange={(e) => setC({...c, description: e.target.value})} />
    {onDelete && <div className="two card-tools">{onHistory ? <Second onClick={onHistory}>{t('History', 'История')}</Second> : <span />}<Second danger onClick={onDelete}>{t('Delete', 'Удалить')}</Second></div>}</div></>}</Panel>;
}
