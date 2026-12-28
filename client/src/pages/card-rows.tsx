import {useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import type {Card} from '../../../shared/quiz.ts';
import {matches} from '../api.ts';
import type {DeckFull} from '../api.ts';
import {ChevronDown} from '../icons.ts';
import {tr} from '../i18n.tsx';
import type {Mark} from '../sync.ts';
import {CardPhotos, langOf, LessonNote, Pic, rich, soft} from '../ui.tsx';
import {Viewer} from '../zoom.tsx';
import {EditingNow} from './group-parts.tsx';

/** The cards of a deck on a phone, as names. The description opens in place, so a person can first recall it. A small photo opens in full by itself. */
export function CardRows({deck, editing, show, q}: {deck: DeckFull; editing: Mark[]; show: (c: Card) => boolean; q: string}) {
  const [picked, setPicked] = useState<Record<string, boolean>>({}), [photo, setPhoto] = useState<{src: string; alt: string}>();
  const row = (c: Card, i: number) => {
    const name = c.name || tr(`Card ${i + 1}`, `Карточка ${i + 1}`), src = c.images[0];
    // A search that has found the description shows it.
    const open = picked[c.id] ?? (!!q.trim() && !matches(c.name, q)), more = !!(c.description || src || c.lesson?.note);
    return <div className={`word-row ${src ? 'with-photo' : ''} ${open ? 'open' : ''}`} key={c.id}>
      <button type="button" className="word-name" disabled={!more} aria-expanded={more ? open : undefined} onClick={() => setPicked({...picked, [c.id]: !open})}>
        <span className="grow"><b lang={langOf(name)}>{soft(name)}</b><EditingNow marks={editing} item={c.id} /></span>{more && <Icon data={ChevronDown} size={18} />}</button>
      {src && !open && <button type="button" className="word-photo" aria-label={tr(`Photo: ${name}`, `Фото: ${name}`)} aria-haspopup="dialog" onClick={() => setPhoto({src, alt: name})}><Pic lazy src={src} /></button>}
      {open && <div className="word-more">{src && <div className="info-pic"><CardPhotos c={c} alt={name} /></div>}{c.description && <p className="descr" lang={langOf(c.description)}>{rich(c.description)}</p>}{c.lesson && <LessonNote lesson={c.lesson} />}</div>}
    </div>;
  };
  return <><div className="word-rows">{deck.cards.map((c, i) => show(c) && row(c, i))}</div>
    {photo && <Viewer {...photo} onClose={() => setPhoto(undefined)} />}</>;
}
