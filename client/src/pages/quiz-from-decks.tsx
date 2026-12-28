// A quiz made from the cards of one or several decks. It opens in the editor and no longer depends on them.
import {useEffect, useMemo, useState} from 'react';
import type {FormEvent} from 'react';
import {useNavigate} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {FORMS, canAsk, draftQuiz, face, questionsOf, rivals} from '../../../shared/fromDecks.ts';
import type {AskWith, Drafted, Wrong} from '../../../shared/fromDecks.ts';
import {TEXT} from '../../../shared/proposals.ts';
import {norm} from '../../../shared/quiz.ts';
import {MAX_TEST_QUESTIONS, TEST_NAME, problemOf} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {ArrowsSwap, Check, ChevronRight, Layers, Xmark} from '../icons.ts';
import {api, newId} from '../api.ts';
import type {DeckFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {say} from '../toast.tsx';
import {DeckIcon, Failed, IconButton, Main, Panel, Pic, Pick, Second, Segments, Waiting, cards, fmt, groupsOf, langOf, soft, useDecks, useSession, useWide} from '../ui.tsx';
import {CardTicks} from './card-picker.tsx';
import {problemText} from './test-problems.ts';
import './quiz-from-decks.css';

/** What is seen beside the settings, or in a window over them on a phone. */
type View = 'quiz' | 'decks' | 'cards';
type Swaps = Record<string, Record<number, Wrong>>;
const formName = (f: AskWith) => ({photo: tr('Photo → name', 'Фото → название'), description: tr('Description → name', 'Описание → название'), about: tr('Name → description', 'Название → описание'), name: tr('Name → photo', 'Название → фото')})[f];
/** So many cards are offered in place of a wrong answer: the most similar ones. */
const OFFERED = 24;

export function QuizFromDecks({start = [], group, room = MAX_TEST_QUESTIONS, onAdd, onClose}: {start?: string[]; group?: string; /** The questions go to the quiz that is open, as many as it can take. */ onAdd?: (q: TestQuestion[]) => void; room?: number; onClose: () => void}) {
  const {lang, errorText} = useI18n();
  const {online} = useSession();
  const wide = useWide();
  const go = useNavigate();
  const l = useDecks();
  const [value, setValue] = useState(start), [full, setFull] = useState<Record<string, DeckFull>>({});
  const [view, setView] = useState<View>(start.length ? 'quiz' : 'decks'), [checking, setChecking] = useState(false);
  const [picked, setPicked] = useState<AskWith[] | null>(null), [size, setSize] = useState(4), [near, setNear] = useState(true);
  const [only, setOnly] = useState<Set<string> | null>(null), [dropped, setDropped] = useState<ReadonlySet<string>>(new Set()), [swaps, setSwaps] = useState<Swaps>({});
  const [open, setOpen] = useState<{card: string; at: number} | null>(null);
  const [seed] = useState(() => Math.floor(Math.random() * 1e9));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const need = value.filter((id) => !full[id]);
  const load = () => {
    setError('');
    for (const id of need) api<DeckFull>(`/api/decks/${id}`).then((d) => setFull((x) => ({...x, [id]: d})), (e: Error) => setError(errorText(e)));
  };
  useEffect(load, [value]);
  const all = l.data ? [...l.data.mine, ...l.data.explore] : [];
  // In the order of the list, not of the clicks. A deck opened by its link may be in no list.
  const ids = [...all.filter((d) => value.includes(d.id)).map((d) => d.id), ...value.filter((id) => !!l.data && !all.some((d) => d.id === id))], key = ids.join();
  const decks = useMemo(() => (need.length || !ids.length ? null : ids.map((id) => full[id])), [key, need.length]);
  const every = useMemo(() => decks?.flatMap((d) => d.cards.map((c) => c.id)) ?? [], [decks]), chosen = useMemo(() => only ?? new Set(every), [only, every]);
  // How many of the chosen cards can be asked in each form.
  const fits = useMemo(() => Object.fromEntries(FORMS.map((f) => [f, decks?.reduce((n, d) => n + d.cards.filter((c) => chosen.has(c.id) && canAsk(c, d.cards, f)).length, 0) ?? 0])) as Record<AskWith, number>, [decks, chosen]);
  // Until the person chooses: photos and descriptions, whichever these cards have.
  const forms = FORMS.filter((f) => fits[f] > 0 && (picked ? picked.includes(f) : f === 'photo' || f === 'description'));
  const list = useMemo(() => {
    const words = {what: tr('What is this?', 'Что это?'), find: (n: string) => tr(`Find: ${n}`, `Найдите: ${n}`)};
    return decks && forms.length ? draftQuiz(decks.map((d) => d.cards), {forms, size, near, words, only: only ?? undefined, dropped, swaps, most: room, seed}) : [];
  }, [decks, forms.join(), size, near, only, dropped, swaps, room, seed, lang]);
  const n = list.length, asked = Math.max(0, ...forms.map((f) => fits[f]));
  const chooseCards = (v: Set<string>) => { setOnly(v.size === every.length ? null : v); setDropped(new Set()); };
  const create = async () => {
    const questions = questionsOf(list, newId);
    if (onAdd) return onAdd(questions);
    setBusy(true); setError('');
    try {
      const r = await api<{id: string}>('/api/tests', 'POST', {name: decks!.map((d) => d.name).join(', ').slice(0, TEST_NAME).trim(), questions});
      // From a deck of a group: the quiz belongs to the group too.
      if (group) { await api(`/api/groups/${group}/add`, 'POST', {kind: 'quiz', item: r.id, give: true}); return go(`/groups/${group}/q/${r.id}/edit`); }
      go(`/q/${r.id}/edit`);
    } catch (e) { setError(errorText(e as Error)); setBusy(false); }
  };
  const flip = (f: AskWith) => { setPicked(forms.includes(f) ? forms.filter((x) => x !== f) : [...forms, f]); setOpen(null); };
  const drop = (id: string) => { const was = dropped; setDropped(new Set([...dropped, id])); setOpen(null); say(tr('Question removed', 'Вопрос убран'), () => setDropped(was)); };
  const put = (w: Wrong) => { setSwaps({...swaps, [open!.card]: {...swaps[open!.card], [open!.at]: w}}); setOpen(null); };

  const pickDecks = l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} />
    : <Pick label={tr('Search decks', 'Поиск колод')} groups={groupsOf(l.data)} value={value} onChange={(v) => { setValue(v); setOnly(null); setDropped(new Set()); }} note={(d) => cards(d.total)} />;
  const pickCards = decks ? <CardTicks decks={decks} selected={chosen} onChange={chooseCards} some={every.length > 10 ? 10 : undefined} /> : <Waiting slow />;
  const settings = <div className="from-options">
    <button type="button" className="chosen" onClick={() => setView('decks')}><span className="icons">{decks?.length === 1 ? <DeckIcon icon={decks[0].icon} size={48} /> : <Icon data={Layers} size={26} />}</span>
      <span className="grow"><b>{!ids.length ? tr('Choose decks', 'Выберите колоды') : decks?.length === 1 ? soft(decks[0].name) : currentLabels().decks(ids.length)}</b></span><Icon data={ChevronRight} size={18} /></button>
    {!!decks && <Second onClick={() => setView('cards')}>{only ? tr(`Cards · ${fmt(chosen.size)} of ${fmt(every.length)}`, `Карточки · ${fmt(chosen.size)} из ${fmt(every.length)}`) : `${tr('Choose cards', 'Выбрать карточки')} · ${fmt(every.length)}`}</Second>}
    <section><h3>{tr('Question → answers', 'Вопрос → ответы')}</h3><div className="from-forms">{FORMS.map((f) => { const on = forms.includes(f); return <button type="button" key={f} aria-pressed={on} disabled={!fits[f]} onClick={() => flip(f)}><i>{on && <Icon data={Check} size={14} />}</i><b className="grow">{formName(f)}</b>{!!decks && <small>{fmt(fits[f])}</small>}</button>; })}</div></section>
    <section><h3>{tr('Answers in a question', 'Вариантов в вопросе')}</h3><Segments label={tr('Answers in a question', 'Вариантов в вопросе')} value={size} options={[3, 4, 5, 6].map((x): [number, string] => [x, String(x)])} onChange={(v) => { setSize(v); setOpen(null); }} /></section>
    <section><h3>{tr('Wrong answers', 'Неверные варианты')}</h3><Segments label={tr('Wrong answers', 'Неверные варианты')} value={near ? 'near' : 'any'} options={[['near', tr('Similar', 'Похожие')], ['any', tr('Random', 'Случайные')]]} onChange={(v) => { setNear(v === 'near'); setSwaps({}); setOpen(null); }} /></section>
  </div>;
  const quiz = !ids.length ? <p className="nothing">{tr('Choose a deck', 'Выберите колоду')}</p> : !decks ? error ? null : <Waiting slow /> : !n && !dropped.size ? <p className="nothing">{forms.length ? tr('No questions can be made from these cards', 'Из этих карточек вопросы не составить') : tr('Choose what to ask', 'Выберите, что будет в вопросе')}</p>
    : <>{asked > room && <p className="note" role="status">{tr(`Up to ${fmt(room)} questions fit, they are taken at random`, `Вопросов поместится до ${fmt(room)}, они взяты случайно`)}</p>}
      {list.map((d, i) => <Drawn key={d.card.id} d={d} n={i + 1} open={open?.card === d.card.id ? open.at : undefined} seed={seed} onOpen={(at) => setOpen(at === undefined ? null : {card: d.card.id, at})} onPut={put} onDrop={() => drop(d.card.id)} />)}</>;
  const problem = error && <p className="error" role="alert">{error}{need.length > 0 && <button type="button" className="link" onClick={load}>{tr('Try again', 'Попробовать ещё раз')}</button>}</p>;
  const make = <Main disabled={!n || busy || !online} onClick={() => void create()}>{onAdd ? `${tr('Add', 'Добавить')}${n > 0 ? ` ${currentLabels().questions(n)}` : ''}` : <>{tr('Create quiz', 'Создать квиз')}{n > 0 && `, ${currentLabels().questions(n)}`}</>}</Main>;
  const ready = <Main disabled={view === 'decks' ? !value.length : !chosen.size} onClick={() => setView('quiz')}>{view === 'cards' && decks ? tr(`Done · ${fmt(chosen.size)} of ${fmt(every.length)}`, `Готово · ${fmt(chosen.size)} из ${fmt(every.length)}`) : tr('Done', 'Готово')}</Main>;
  const title = onAdd ? tr('From decks', 'Из колод') : tr('Quiz from decks', 'Квиз из колод'), close = () => { if (!busy) onClose(); };
  if (wide) return <Panel tall open kind="two-part from-decks" title={title} onClose={close} foot={<>{problem}{view === 'quiz' ? make : ready}</>}>{settings}
    <div className={`part from-side ${view}`} key={view}>{view === 'decks' ? pickDecks : view === 'cards' ? pickCards : quiz}</div></Panel>;
  return <><Panel tall open kind="from-decks" title={title} onClose={close} foot={<>{problem}<Main disabled={!n} onClick={() => setChecking(true)}>{tr('Next', 'Далее')}</Main></>}>{settings}</Panel>
    <Panel tall open={view === 'decks'} title={tr('Decks', 'Колоды')} onClose={() => (value.length ? setView('quiz') : close())} foot={ready}>{pickDecks}</Panel>
    <Panel tall open={view === 'cards'} title={tr('Choose cards', 'Выбрать карточки')} onClose={() => setView('quiz')} foot={ready}>{pickCards}</Panel>
    <Panel tall open={checking} kind="from-check" title={tr('Check the answers', 'Проверьте варианты')} onClose={() => { if (!busy) { setChecking(false); setOpen(null); } }} foot={<>{problem}{make}</>}>{quiz}</Panel></>;
}

/** One question as it will be. A wrong answer is a button: another card or own words can be put in its place. */
function Drawn({d, n, open, seed, onOpen, onPut, onDrop}: {d: Drafted; n: number; open?: number; seed: number; onOpen: (at?: number) => void; onPut: (w: Wrong) => void; onDrop: () => void}) {
  const {question: q} = d, problem = problemOf(q);
  return <article className="from-q"><span className="n">{n}</span><div className="grow">
    <div className="from-asked">{q.image && <span className="shot"><Pic lazy src={q.image} /></span>}<b lang={langOf(q.text)}>{soft(q.text)}</b></div>
    {problem && <p className="error">{problemText(problem, q)}</p>}
    <div className={`from-answers n${q.answers.length} ${q.photos ? 'photos' : ''}`}>{q.answers.map((a, i) => { const at = d.places[i], inner = <>{q.photos ? <Pic lazy src={a.image} /> : <span className="grow" lang={langOf(a.text)}>{soft(a.text)}</span>}<Icon data={a.ok ? Check : ArrowsSwap} size={18} /></>, name = q.photos ? a.description : a.text;
      return a.ok || !d.form ? <div key={i} className={a.ok ? 'ok' : 'own'}>{a.ok || q.photos ? inner : <span className="grow">{soft(a.text)}</span>}</div>
        : <button type="button" key={i} aria-expanded={open === at} aria-label={tr(`Replace “${name}”`, `Заменить «${name}»`)} title={tr('Replace', 'Заменить')} onClick={() => onOpen(open === at ? undefined : at)}>{inner}</button>; })}</div>
    {open !== undefined && d.form && <Swap d={d} at={open} seed={seed} onPut={onPut} onClose={() => onOpen()} />}
  </div><IconButton label={tr(`Remove question ${n}`, `Убрать вопрос ${n}`)} icon={Xmark} onClick={onDrop} /></article>;
}
function Swap({d, at, seed, onPut, onClose}: {d: Drafted; at: number; seed: number; onPut: (w: Wrong) => void; onClose: () => void}) {
  const [text, setText] = useState(''), {question: q} = d, form = d.form!;
  const list = useMemo(() => {
    const used = new Set(q.answers.map((a) => (q.photos ? a.image : norm(a.text)))), out: {id: string; text: string; image: string}[] = [];
    for (const c of rivals(d.card, d.deck, form, true, seed)) {
      const a = face(c, d.deck, form), key = q.photos ? a.image : norm(a.text);
      if (!key || used.has(key)) continue;
      used.add(key); out.push({id: c.id, text: q.photos ? a.description : a.text, image: a.image});
      if (out.length === OFFERED) break;
    }
    return out;
  }, [d, at]);
  const twice = q.answers.some((a) => norm(a.text) === norm(text) && !!text.trim());
  const own = (e: FormEvent) => { e.preventDefault(); if (text.trim() && !twice) onPut({own: text.trim()}); };
  return <div className="from-swap"><div className="row"><b>{tr('Replace the answer', 'Заменить вариант')}</b><IconButton label={tr('Close', 'Закрыть')} icon={Xmark} onClick={onClose} /></div>
    <div className="offers">{list.map((x) => <button type="button" key={x.id} onClick={() => onPut({card: x.id})}>{q.photos && <Pic lazy src={x.image} />}<span>{soft(x.text)}</span></button>)}</div>
    {!q.photos && <form onSubmit={own}><input className="field" maxLength={TEXT.answer} placeholder={tr('Own answer', 'Свой вариант')} aria-label={tr('Own answer', 'Свой вариант')} value={text} onChange={(e) => setText(e.target.value)} /><button type="submit" className="link" disabled={!text.trim() || twice}>{tr('Insert', 'Вставить')}</button></form>}
    {twice && <p className="error" role="alert">{tr('This answer is already here', 'Такой вариант уже есть')}</p>}</div>;
}
