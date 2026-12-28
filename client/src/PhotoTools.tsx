// What can be done with a photo, right under it: a close-up of a part, another photo, no photo.
import {useEffect, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {Closeup, isCloseup, originalOf} from './Closeup.tsx';
import {tr} from './i18n.tsx';
import {ArrowsSwap, Bin, Magnifier} from './icons.ts';
import './photo-tools.css';

export function PhotoTools({image, small, disabled, onImage, onReplace, onRemove}: {image: string; /** Little room: one word, the rest are icons. */ small?: boolean; disabled?: boolean; onImage: (image: string) => void; onReplace: () => void; onRemove: () => void}) {
  const [near, setNear] = useState(false), [from, setFrom] = useState<string | null>(null);
  useEffect(() => { let live = true; setFrom(null); void originalOf(image).then((x) => { if (live && x) setFrom(x.from); }, () => {}); return () => { live = false; }; }, [image]);
  const zoomed = isCloseup(image) && !!from;
  const tool = (icon: string, name: string, act: () => void, word = !small) => <button type="button" disabled={disabled} aria-label={word ? undefined : name} title={word ? undefined : name} onClick={act}><Icon data={icon} size={20} />{word && <span>{name}</span>}</button>;
  return <><div className={`photo-tools ${small ? 'small' : ''}`}>
    {tool(Magnifier, zoomed && !small ? tr('Change the close-up', 'Изменить крупный план') : tr('Close-up', 'Крупный план'), () => setNear(true), true)}
    {tool(ArrowsSwap, tr('Replace', 'Заменить'), onReplace)}
    {zoomed && !small ? tool(Bin, tr('Remove the close-up', 'Убрать крупный план'), () => onImage(from)) : tool(Bin, tr('Remove image', 'Удалить фото'), onRemove)}</div>
    {near && <Closeup image={image} onClose={() => setNear(false)} onDone={onImage} />}</>;
}
