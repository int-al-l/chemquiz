// A quiz made from the cards of one or several decks. It opens in the editor and no longer depends on them.
import {useEffect, useMemo, useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {fromDecks, sample} from '../../../shared/fromDecks.ts';
import type {AskWith} from '../../../shared/fromDecks.ts';
import {MAX_TEST_QUESTIONS, TEST_NAME} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {Check, ChevronRight, Layers} from '../icons.ts';
import {api, newId} from '../api.ts';
import type {DeckFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {DeckIcon, Failed, Main, Panel, Pic, Pick, Segments, Waiting, cards, groupsOf, useDecks, useSession, useWide, soft} from '../ui.tsx';

const ALL = 9999, WAYS: AskWith[] = ['photo', 'description', 'name'];
export function QuizFromDecks({start = [], group, room = MAX_TEST_QUESTIONS, onAdd, onClose}: {start?: string[]; group?: string; /** The questions go to the quiz that is open, as many as it can take. */ onAdd?: (q: TestQuestion[]) => void; room?: number; onClose: () => void}) {
  const {lang, errorText} = useI18n();
  const {online} = useSession();
  const wide = useWide();
  const go = useNavigate();
  const l = useDecks();
  const [value, setValue] = useState(start);
  const [full, setFull] = useState<Record<string, DeckFull>>({});
  const [way, setWay] = useState<AskWith | null>(null);
  const [count, setCount] = useState(ALL);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const need = value.filter((id) => !full[id]);
  const load = () => {
    setError('');
    for (const id of need) api<DeckFull>(`/api/decks/${id}`).then((d) => setFull((x) => ({...x, [id]: d})), (e: Error) => setError(errorText(e)));
  };
  useEffect(load, [value]);
  const all = l.data ? [...l.data.mine, ...l.data.explore] : [];
  // In the order of the list, not of the clicks.
  const chosen = all.filter((d) => value.includes(d.id));
  const decks = need.length ? null : chosen.map((d) => full[d.id]);
  const lists = useMemo(() => {
    const words = {what: tr('What is this?', 'Что это?'), find: (n: string) => tr(`Find: ${n}`, `Найдите: ${n}`)};
    return decks && Object.fromEntries(WAYS.map((w) => [w, fromDecks(decks.map((d) => d.cards), w, words, newId)])) as Record<AskWith, TestQuestion[]>;
  }, [decks?.map((d) => d.id).join(), lang]);
  // Until the person chooses, the way that suits these cards is on: photos, or descriptions where there are none.
  const by = way ?? (lists && !lists.photo.length && lists.description.length ? 'description' : 'photo');
  const list = lists?.[by] ?? [], max = Math.min(list.length, room), n = Math.min(count, max);
  const total = chosen.reduce((s, d) => s + d.total, 0);
  const create = async () => {
    if (onAdd) return onAdd(sample(list, n));
    setBusy(true); setError('');
    try {
      const r = await api<{id: string}>('/api/tests', 'POST', {name: chosen.map((d) => d.name).join(', ').slice(0, TEST_NAME).trim(), questions: sample(list, n)});
      // From a deck of a group: the quiz belongs to the group too.
      if (group) { await api(`/api/groups/${group}/add`, 'POST', {kind: 'quiz', item: r.id, give: true}); return go(`/groups/${group}/q/${r.id}/edit`); }
      go(`/q/${r.id}/edit`);
    } catch (e) { setError(errorText(e as Error)); setBusy(false); }
  };
  // Scenarios bring their own questions, so they say little about the chosen way.
  const example = list.find((q) => (by === 'photo' ? q.image : by === 'name' ? q.photos : !q.explanation)) ?? list[0];
  const pick = l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} />
    : <Pick label={tr('Search decks', 'Поиск колод')} groups={groupsOf(l.data)} value={value} onChange={setValue} note={(d) => cards(d.total)} />;
  const options = <div className="from-options">
    {!wide && <button type="button" className="chosen" onClick={() => setChoosing(true)}><span className="icons">{chosen.length === 1 ? <DeckIcon icon={chosen[0].icon} size={52} /> : <Icon data={Layers} size={26} />}</span>
      <span className="grow"><b>{!chosen.length ? tr('Choose decks', 'Выберите колоды') : chosen.length === 1 ? chosen[0].name : currentLabels().decks(chosen.length)}</b>{chosen.length > 0 && <small>{cards(total)}</small>}</span><Icon data={ChevronRight} size={18} /></button>}
    <section><h3>{tr('Ask with', 'В вопросе')}</h3><Segments label={tr('Ask with', 'В вопросе')} value={by} options={[['photo', tr('Photo', 'Фото')], ['description', tr('Description', 'Описание')], ['name', tr('Name', 'Название')]]} onChange={setWay} /></section>
    <section><h3>{tr('Questions', 'Вопросы')}</h3><Segments key={max} label={tr('Questions', 'Вопросы')} value={!max || count >= max ? ALL : count} options={[...(max > 10 ? [[10, '10'] as [number, string]] : []), [ALL, tr('All', 'Все')]]} custom={{min: 1, max: Math.max(max, 1)}} onChange={setCount} /></section>
    {example ? <section><h3>{tr('Example', 'Пример')}</h3><div className="from-example">{example.image && <span className="pic-box"><Pic src={example.image} /></span>}
      <div className="grow"><b>{soft(example.text)}</b><div className={example.photos ? 'photos' : ''}>{example.answers.map((a, i) => <span key={i} className={a.ok ? 'ok' : ''}>{example.photos ? <Pic src={a.image} /> : <span className="grow">{a.text}</span>}{a.ok && <Icon data={Check} size={16} />}</span>)}</div></div></div></section>
      : lists && chosen.length > 0 && <p className="note">{tr('No questions can be made from these cards', 'Из этих карточек вопросы не составить')}</p>}
  </div>;
  const foot = <>{error && <p className="error" role="alert">{error}{need.length > 0 && <button type="button" className="link" onClick={load}>{tr('Try again', 'Попробовать ещё раз')}</button>}</p>}
    <Main disabled={!n || busy || !online} onClick={() => void create()}>{onAdd ? `${tr('Add', 'Добавить')}${n > 0 ? ` ${currentLabels().questions(n)}` : ''}` : <>{tr('Create quiz', 'Создать квиз')}{n > 0 && `, ${currentLabels().questions(n)}`}</>}</Main></>;
  return <><Panel tall open kind="two-part from-decks" title={onAdd ? tr('From decks', 'Из колод') : tr('Quiz from decks', 'Квиз из колод')} onClose={() => { if (!busy) onClose(); }} foot={foot}>
    {wide && <div className="part">{pick}</div>}{options}</Panel>
    {!wide && <Panel tall open={choosing} title={tr('Decks', 'Колоды')} onClose={() => setChoosing(false)} foot={<Main disabled={!value.length} onClick={() => setChoosing(false)}>{tr('Done', 'Готово')}</Main>}>{pick}</Panel>}</>;
}
