// The search of Library also looks inside: a card is found by its name, a question by its words; when there is nothing, by descriptions and by the answers of one's own quizzes.
import {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {TEST_ICON} from '../../../shared/test.ts';
import {searchText} from '../../../shared/search.ts';
import {api} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {DeckIcon, fmt, soft} from '../ui.tsx';

interface Hit {id: string; name: string; icon?: number | string; /** The place of the first card or question found, its text and how many more there are. */ at: number; text: string; more: number; /** Found by its description or by an answer: the piece with the words. */ by?: string}
export interface Found {decks: Hit[]; quizzes: Hit[]}
const NONE: Found = {decks: [], quizzes: []};

export function useInside(q: string): Found {
  const {lang} = useI18n();
  const [found, setFound] = useState(NONE);
  const asks = searchText(q).length > 2;
  useEffect(() => {
    if (!asks) return setFound(NONE);
    let on = true;
    // Asked when the person stops typing for a moment.
    const t = setTimeout(() => void api<Found>(`/api/find?q=${encodeURIComponent(q.trim().slice(0, 100))}`).then((x) => { if (on) setFound(x); }, () => {}), 250);
    return () => { on = false; clearTimeout(t); };
  }, [q, asks, lang]);
  return asks ? found : NONE;
}

export function Inside({d}: {d: Found}) {
  const part = (kind: 'decks' | 'quizzes', title: string) => d[kind].length > 0 && <><h2>{title}</h2><div className="inside-rows">{d[kind].map((x) => <Link key={x.id} className="side-deck" to={kind === 'decks' ? `/d/${x.id}/cards/${x.at + 1}` : `/q/${x.id}`}>
    <DeckIcon icon={x.icon ?? TEST_ICON} size={36} /><span className="grow"><b>{soft(x.text)}</b>{x.by && <small className="by">{soft(x.by)}</small>}<small>{x.name || tr('New quiz', 'Новый квиз')}{x.more > 0 && ` · ${tr(`${fmt(x.more)} more`, `ещё ${fmt(x.more)}`)}`}</small></span></Link>)}</div></>;
  return d.decks.length + d.quizzes.length ? <div className="inside">{part('decks', tr('In cards', 'В карточках'))}{part('quizzes', tr('In questions', 'В вопросах'))}</div> : null;
}
