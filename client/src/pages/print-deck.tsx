// A deck on paper: cards to cut out and fold, or a list.
import {useState} from 'react';
import {createPortal} from 'react-dom';
import type {Card} from '../../../shared/quiz.ts';
import {tr} from '../i18n.tsx';
import {Main, Panel, Segments} from '../ui.tsx';
import {usePaper} from './paper.ts';

const size = (s: string) => (s.length > 220 ? 'tiny' : s.length > 60 ? 'small' : '');

export function PrintDeck({name, cards, onClose}: {name: string; cards: Card[]; onClose: () => void}) {
  const [kind, setKind] = useState<'cards' | 'list'>('cards'), [sheet, setSheet] = useState<Card[] | null>(null);
  const box = usePaper(sheet, () => setSheet(null));
  const label = tr('Print', 'Распечатать');
  return <><Panel open kind="group-window" title={label} onClose={onClose} foot={<Main disabled={!!sheet} onClick={() => setSheet([...cards])}>{label}</Main>}>
    <Segments label={label} value={kind} options={[['cards', tr('Cards', 'Карточки')], ['list', tr('List', 'Список')]]} onChange={setKind} />
    <p className="note">{kind === 'cards' ? tr('Cut along the lines and fold each strip in half.', 'Разрежьте по линиям и сложите каждую полоску пополам.') : tr('Photo, name and description in one table.', 'Фото, название и описание одной таблицей.')}</p></Panel>
    {sheet && createPortal(<div className="print-test" ref={box}>
      {kind === 'cards' ? sheet.map((c) => { const pic = c.images[0], back = pic ? c.description : c.description || c.name;
        return <div className="strip" key={c.id}><div>{pic ? <img src={pic} alt="" /> : <b className={size(c.name)}>{c.name}</b>}</div>
          <div>{pic && c.name && <b className={size(c.name)}>{c.name}</b>}{(back !== c.name || pic) && <p className={size(back)}>{back}</p>}</div></div>; })
        : <><h1>{name}</h1><table><tbody>{sheet.map((c) => <tr key={c.id}>{sheet.some((x) => x.images[0]) && <td className="shot">{c.images[0] && <img src={c.images[0]} alt="" />}</td>}<td><b>{c.name}</b></td><td>{c.description}</td></tr>)}</tbody></table></>}
    </div>, document.body)}</>;
}
