import {MoveTo, ShareWindow} from './folders.tsx';
import {insideOf} from './library-items.ts';
import {useLists} from './lists.ts';
import {ToGroup, ToGroupLine} from './to-group.tsx';
import {PrintTest} from './print-test.tsx';
import {CatalogRow, Facts} from './catalog.tsx';
import {TagsWindow} from './tags.tsx';
// Quizzes with the author's own questions: the page of one quiz and of a ready folder.
import {useEffect, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {TEST_ICON} from '../../../shared/test.ts';
import {Bookmark, BookmarkFill, Check, CircleQuestion, Ellipsis, Pencil, Share} from '../icons.ts';
import {ApiError, api, matches, meant, newId} from '../api.ts';
import type {AllTests, ExploreTest, TestBrief, TestFull} from '../api.ts';
import {currentLabels, tr, useI18n} from '../i18n.tsx';
import {NEVER, decksN, numbered, SEARCH_FROM, useRestored, cards, Ask, DeckIcon, Failed, FolderIcon, IconButton, Main, Page, Panel, Pic, Search, Second, Veil, Waiting, signIn, useFresh, useLoad, useSession, soft} from '../ui.tsx';
import {above, retreat} from '../trail.ts';
import {saveTable, sayDeleted, CopyLine, LinkLine, ExploreLine, OnlyAuthor, OwnerLines, OwnerPlaces, TableLine, editedBy, takeOut, useBase, useGroupsChanged} from './group-parts.tsx';
import {usePresence} from '../sync.ts';
import {say} from '../toast.tsx';
import {problemOf, testQuestion} from '../../../shared/test.ts';
import type {TestQuestion} from '../../../shared/test.ts';
import {problemText} from './test-problems.ts';
import {ChooseQuestions} from './question-choice.tsx';
import './tests.css';

export const useTests = (on = true) => useRestored(useFresh(useLoad(() => (on ? api<AllTests>('/api/tests') : NEVER as Promise<AllTests>), `tests${on}${useI18n().lang}`)));
export const testName = (name: string) => name || tr('New quiz', 'Новый квиз');
export const questionsN = (n: number) => currentLabels().questions(n);
const Draft = () => <span className="draft">{tr('Draft', 'Черновик')}</span>;
/** My quizzes without the copies that are seen inside a saved ready folder. */
export const ownQuizzes = (all?: AllTests) => { const inside = new Set((all?.folders ?? []).filter((f) => f.saved).flatMap((f) => f.quizzes)); return (all?.mine ?? []).filter((m) => m.folder || !m.source || !inside.has(m.source)); };
/** Played alone to the end: the best result. */
export const Best = ({x}: {x: Pick<TestBrief, 'best'>}) => x.best ? <span className={`best ${x.best.right === x.best.total ? 'full' : ''}`} title={tr('Best result', 'Лучший результат')}>{tr('Result', 'Результат')} {x.best.right} / {x.best.total}</span> : null;
const Row = ({x}: {x: TestBrief}) => <Link className="side-deck" to={`/q/${x.id}`}><DeckIcon icon={TEST_ICON} size={44} /><span className="grow"><b>{soft(testName(x.name))}</b><small>{questionsN(x.total)}{!x.ready && <Draft />}<Best x={x} /></small></span></Link>;
const ExploreRow = ({x}: {x: ExploreTest}) => <CatalogRow to={`/q/${x.id}`} icon={<DeckIcon icon={TEST_ICON} size={44} />} name={testName(x.name)} count={questionsN(x.total)} m={x} note={<Best x={x} />} />;
export const quizzesN = (n: number) => currentLabels().quizzes(n);
/** What is in a folder: “3 decks · 2 quizzes”. */
export const inFolder = (decks: number, quizzes: number) => [...(decks || !quizzes ? [decksN(decks)] : []), ...(quizzes ? [quizzesN(quizzes)] : [])].join(' · ');
/** A ready folder of quizzes: it is saved as a whole and has its own number, the quizzes inside keep theirs. */
export function QuizFolderPage() {
  const l = useTests(), both = useLists();
  const {id} = useParams();
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const [p, setP] = useSearchParams();
  const [asked, setAsked] = useState(false);
  const go = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const all = l.data, f = all?.folders.find((x) => x.id === id);
  const save = async (on: boolean) => {
    setBusy(true); setError('');
    l.setData({...all!, folders: all!.folders.map((x) => (x.id === id ? {...x, saved: on, saves: Math.max(0, x.saves + (on ? 1 : -1))} : x))});
    try { await api(`/api/quiz-folders/${id}/saved`, on ? 'PUT' : 'DELETE', {}); } catch (e) { l.setData(all!); setError(errorText(e as Error)); }
    l.again(); both?.again(); setBusy(false);
  };
  // Back from the sign-in: the folder is saved by itself.
  useEffect(() => { if (user && f && p.get('save')) { setP({}, {replace: true}); if (!f.saved) void save(true); } }, [user, f?.id]);
  if (!all) return <Page wide back="/library" title="">{l.error ? <Failed list="/library" error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  if (!f) return <Page wide back="/library" title=""><Failed list="/library" error={new ApiError(404, 'Folder not found')} again={l.again} /></Page>;
  return <Page wide className="test-page quiz-folder-page" back={() => retreat(go, above(location.pathname, '/library'))} title={<span className="deck-title"><FolderIcon size={64} /><span><span className="t">{soft(f.name)}</span><Facts count={quizzesN(f.quizzes.length)} author={f.author} more ours={f.ours} saves={f.saves} /></span></span>} right={<LinkLine className="link" path={`/quizzes/f/${f.id}`} />}>
    <div className="deck-actions"><SaveButton saved={f.saved} disabled={!online || busy} onClick={() => (user ? void save(!f.saved) : setAsked(true))} /></div>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="test-rows">{insideOf(f, all).map((x) => ('saves' in x ? <ExploreRow key={x.id} x={x} /> : <Row key={x.id} x={x} />))}</div>
    <Panel open={asked} title={tr('Sign in to save quizzes', 'Войдите, чтобы сохранять квизы')} onClose={() => setAsked(false)}><Main disabled={!online} onClick={() => signIn(`/quizzes/f/${f.id}?save=1`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></Panel>
  </Page>;
}
const SaveButton = ({saved, disabled, label, onClick}: {saved: boolean; disabled: boolean; label?: string; onClick: () => void}) => <Button className="second-btn deck-save" view="outlined" size="xl" width="max" disabled={disabled} selected={saved} title={label} onClick={onClick}>
  <Icon data={saved ? BookmarkFill : Bookmark} size={20} />{saved ? tr('Saved', 'Сохранено') : tr('Save', 'Сохранить')}</Button>;

/** The list right after Save or Saved, before the server has answered. */
const withSave = (all: AllTests, id: string, on: boolean, copy: string | null): AllTests => ({...all, mine: on ? all.mine : all.mine.filter((x) => x.id !== copy),
  explore: all.explore.map((x) => (x.id === id && x.saved !== on ? {...x, saved: on, saves: Math.max(0, x.saves + (on ? 1 : -1))} : x))});
export function Test() {
  const {id} = useParams();
  const l = useFresh(useLoad(() => api<TestFull>(`/api/tests/${id}`), id! + useI18n().lang));
  const list = useLists()?.tests, both = useLists();
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [p, setP] = useSearchParams();
  const [panel, setPanel] = useState<'' | 'menu' | 'delete' | 'remove' | 'signin' | 'file' | 'share' | 'group' | 'print' | 'places' | 'tags' | 'deck'>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [typed, setTyped] = useState(''), [answers, setAnswers] = useState<TestQuestion[] | null>(null);
  const d = l.data;
  const base = useBase();
  const again = () => { l.again(); both?.again(); };
  usePresence('quiz', d?.id, !!d?.groups.length, undefined, (at) => { if (at < 0 || at > d!.at) again(); });
  useGroupsChanged(again);
  useEffect(() => { setPanel(''); setError(''); setTyped(''); setAnswers(null); }, [id]);
  const run = async (what: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await what(); } catch (e) { setError(errorText(e as Error)); setPanel(''); }
    setBusy(false);
  };
  /** The page moves to the copy: it is what is played from now on. */
  const save = (on = true) => run(async () => {
    const was = d!, before = list?.data, source = was.source ?? was.id;
    // The button and the number change at once and go back if the server refuses.
    l.setData({...was, saved: on ? was.id : null, saves: was.public || was.source ? Math.max(0, was.saves + (on ? 1 : -1)) : was.saves});
    if (list && before) list.setData(withSave(before, source, on, was.saved));
    try {
      if (on) go(`/q/${(await api<{id: string}>(`/api/tests/${id}/saved`, 'PUT', {})).id}`, {replace: true});
      else { await api(`/api/tests/${id}/saved`, 'DELETE', {}); if (was.source) go(`/q/${was.source}`, {replace: true}); else l.again(); }
    } catch (e) { l.setData(was); if (list && before) list.setData(before); throw e; } finally { both?.again(); }
  });
  // Back from the sign-in: the quiz is saved by itself.
  useEffect(() => { if (user && d && p.get('save')) { setP({}, {replace: true}); if (!d.own && !d.saved && !d.groups.length) void save(); } }, [user, d?.id]);
  if (!d || l.error?.status === 404) return <Page wide back={base || '/library'} title="">{l.error ? <Failed list={base ? '/groups' : '/library'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const remove = (what: string) => run(async () => { await api(`/api/tests/${what}`, 'DELETE', {});
    // Remove the quiz from the current list while the fresh data loads.
    if (list?.data) list.setData({...list.data, mine: list.data.mine.filter((x) => x.id !== what)});
    both?.again(); go('/library', {replace: true}); if (what === d.id && d.own) sayDeleted(tr('Quiz deleted', 'Квиз удалён'), `/api/tests/${what}`); });
  const place = d.groups.find((g) => base.endsWith(`/${g.id}`)) ?? d.groups[0], here = !!place && place.role !== 'member', member = !d.own && !!place, home = base || (d.folderId ? `/f/${d.folderId}` : '/library');
  const gone = (text?: string) => { setPanel(''); void takeOut(place, 'quiz', d.id, () => { both?.again(); go(home, {replace: true}); }, text); };
  const about = place && (d.owned ? editedBy(d) : member ? `${tr('by', 'автор')} ${d.author}` : undefined);
  const all = (q: typeof d.questions[number]) => `${q.text} ${(q.answers ?? []).map((a) => a.text).join(' ')}`, found = d.total > SEARCH_FROM ? meant(typed, () => d.questions.map(all)) : '', show = (q: typeof d.questions[number]) => !found.trim() || matches(all(q), found);
  const copy = d.saved === d.id, filing = d.own || copy;
  const move = filing && <button type="button" onClick={() => setPanel('file')}>{tr('Move to folder', 'Переместить в папку')}</button>;
  // The question and its right answer make a card. A student does not get the answers of a quiz of the class.
  const toDeck = async (only: string[]) => { await run(async () => { const x = await api<{id: string; group: string | null; cards: number}>(`/api/tests/${d.id}/deck`, 'POST', {only}); setPanel(''); say(tr(`Deck created, ${cards(x.cards)}`, `Колода создана, ${cards(x.cards)}`)); go(`${x.group ? `/groups/${x.group}` : ''}/d/${x.id}`); }); };
  const deck = d.total > 0 && !!user && (d.own || copy || (d.owned && here) || !place) && <button type="button" disabled={busy || !online} onClick={() => setPanel('deck')}>{tr('Create a deck', 'Создать колоду')}</button>;
  const group = d.total > 0 && !!user && (d.own || copy || !place || (d.owned && here)) && (d.own || d.ready) && <ToGroupLine onClick={() => setPanel('group')} />;
  const copyLine = d.total > 0 && <CopyLine kind="quiz" name={d.name} body={{questions: d.questions.map((q) => testQuestion({...q, id: newId()}))}} onDone={() => { setPanel(''); both?.again(); }} />;
  const printed = <button type="button" onClick={() => setPanel('print')}>{tr('Print', 'Распечатать')}</button>;
  // A saved quiz shows no answers on its page. Its paper and its table need them, so they are asked for only then.
  const whole = async (then: (list: TestQuestion[]) => void) => { setPanel(''); await run(async () => then((await api<TestFull>(`/api/tests/${d.id}?edit=1`)).questions as TestQuestion[])); };
  const taken = d.edit && !d.own && !d.owned && d.ready && !!user && <>
    <button type="button" disabled={busy || !online} onClick={() => void whole((list) => saveTable(testName(d.name), (x, ru) => x.quizRows(list, ru)))}>{tr('Download as a table', 'Скачать таблицу')}</button>
    <button type="button" disabled={busy || !online} onClick={() => void whole((list) => { setAnswers(list); setPanel('print'); })}>{tr('Print', 'Распечатать')}</button></>;
  // The address of a quiz of one's own is in Share; here is that of a quiz of Explore.
  const link = !d.own && !place && <LinkLine path={`/q/${d.source ?? d.id}`} onDone={() => setPanel('')} />;
  const menu = (d.own || here || copy || deck || link) && <span className="menu-wrap"><IconButton label={tr('More', 'Ещё')} icon={Ellipsis} onClick={() => setPanel('menu')} />
    {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className={`menu ${place ? 'wide-menu' : ''}`} aria-label={tr('Quiz menu', 'Меню квиза')}>{d.own || copy ? <>{link}{move}{group}{deck}{d.own && copyLine}{d.own && d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.quizRows(d.questions as TestQuestion[], ru)} onDone={() => setPanel('')} />}{d.own && d.ready && printed}{taken}{d.own && d.groups.length > 0 && <OwnerLines kind="quiz" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} onMany={() => setPanel('places')} />}{d.own && <button type="button" className="danger" onClick={() => setPanel('delete')}>{tr('Delete', 'Удалить')}</button>}</>
      : d.owned ? <>{group}{deck}{here && copyLine}{!!place && here && d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.quizRows(d.questions as TestQuestion[], ru)} onDone={() => setPanel('')} />}{here && d.ready && printed}{place.role === 'owner' && <ExploreLine url={`/api/tests/${d.id}`} on={d.public} disabled={!d.public && !d.ready} onAsk={() => setPanel('tags')} onOff={() => l.setData({...d, public: false})} again={l.again} />}
          <button type="button" className="danger" onClick={() => gone(tr('Quiz deleted', 'Квиз удалён'))}>{tr('Delete', 'Удалить')}</button></>
        : !place ? <>{link}{group}{deck}{taken}</> : <button type="button" className="danger" onClick={() => gone()}>{place.kind === 'class' ? tr('Remove from the class', 'Убрать из класса') : tr('Remove from the group', 'Убрать из группы')}</button>}</nav></>}</span>;
  return <Page wide className="test-page" back={() => retreat(go, above(location.pathname, home))} right={(d.own || menu) && <span className="acts">{d.own && <button type="button" className="link" title={tr('Share', 'Поделиться')} onClick={() => setPanel('share')}><Icon data={Share} size={18} /><span className="act-word">{tr('Share', 'Поделиться')}</span></button>}{menu}</span>}
    title={<span className="test-title"><span className="t">{soft(testName(d.name))}</span><Facts count={questionsN(d.total)} author={d.own || member ? undefined : d.author} more ours={d.ours} saves={d.saves}>{!d.ready && <Draft />}</Facts>{about && <small className="about">{about}</small>}{d.best && <small className="about">{tr(`Best result ${d.best.right} / ${d.best.total}`, `Лучший результат ${d.best.right} / ${d.best.total}`)}</small>}</span>}>
    {panel === 'print' && <PrintTest name={testName(d.name)} questions={answers ?? d.questions as TestQuestion[]} onClose={() => setPanel('')} />}
    {panel === 'places' && <OwnerPlaces kind="quiz" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} />}
    {panel === 'group' && <ToGroup kind="quiz" id={d.id} own={d.own} here={d.groups.map((g) => g.id)} onClose={() => setPanel('')} onDone={() => { if (d.own) l.again(); both?.again(); }} />}
    {panel === 'file' && <MoveTo kind="tests" id={d.id} now={d.folderId ?? null} onClose={() => setPanel('')} onDone={() => { setPanel(''); again(); }} />}
    {(d.total > 0 || !d.edit) && <div className="deck-actions"><Main disabled={!d.ready} to={`/play?quiz=${d.id}`}><Icon data={CircleQuestion} size={20} />{tr('Play', 'Играть')}</Main>
      {(d.edit || d.saved) && <Second to={`${base}/q/${d.edit ? d.id : d.saved}/edit`}><Icon data={Pencil} size={20} />{tr('Edit', 'Изменить')}</Second>}
      {/* A copy that outlived its quiz cannot be saved again, so there the person is asked first. */}
      {!d.own && !d.owned && !member && <SaveButton saved={!!d.saved || d.inFolder} label={d.inFolder ? tr('Saved with the folder', 'Сохранено вместе с папкой') : undefined} disabled={!online || busy || d.inFolder} onClick={() => (!user ? setPanel('signin') : d.saved === d.id && !d.source ? setPanel('remove') : void save(!d.saved))} />}</div>}
    {d.own && d.total > 0 && !d.ready && <p className="note">{d.name.trim() ? tr('Finish at least one question to play', 'Чтобы играть, закончите хотя бы один вопрос') : tr('Add a quiz name to play', 'Чтобы играть, добавьте название квиза')}</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {here && member && !d.owned && <OnlyAuthor name={d.author} />}
    {!d.total && <div className="center"><h2>{tr('No questions yet', 'Пока нет вопросов')}</h2>{d.edit && <Main to={`${base}/q/${d.id}/edit`}>{tr('Add questions', 'Добавить вопросы')}</Main>}</div>}
    {d.total > SEARCH_FROM && <Search value={typed} onChange={setTyped} label={tr('Search questions', 'Поиск вопросов')} near={found !== typed} />}
    {d.total > SEARCH_FROM && !d.questions.some(show) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}
    {d.total > 0 && <ol className="test-questions" tabIndex={0} style={numbered(d.total)}>{d.questions.map((q, i) => show(q) && <li key={q.id}><span>{i + 1}</span><div className="grow">{d.edit && (d.own || d.owned) ? <b><Link to={`${base}/q/${d.id}/edit?n=${i + 1}`}>{soft(q.text || (q.image ? tr('Image question', 'Вопрос с фото') : tr('New question', 'Новый вопрос')))}</Link></b> : q.text ? <b>{soft(q.text)}</b> : !q.image && <span className="note">{tr('New question', 'Новый вопрос')}</span>}{(d.owned || d.own) && d.edit && problemOf(q as TestQuestion) && <small className="error">{problemText(problemOf(q as TestQuestion)!, q as TestQuestion)}{d.ready && `. ${tr('Skipped in games', 'В играх пропускается')}`}</small>}
      {q.photos ? <span className="ok-line">{q.answers?.filter((a) => a.ok && a.image).map((a) => <span className="mini" key={a.image}><Pic lazy src={a.image} alt={a.description} /></span>)}</span>
        : q.answers?.filter((a) => a.ok && a.text).map((a, n) => <span className="ok-line" key={n}><Icon data={Check} size={16} />{a.text}</span>)}</div>{q.image && <span className="mini"><Pic lazy src={q.image} /></span>}</li>)}</ol>}
    {d.own && <ShareWindow open={panel === 'share'} kind="quiz" ready={d.ready} path={`/q/${d.id}`} api={`/api/tests/${d.id}`} isPublic={d.public} tags={d.tags} linked={d.linked} inGroups={d.groups.length > 0} onLinked={(v) => l.setData({...d, linked: v})} onClose={() => setPanel('')} onChange={(v, tags) => l.setData({...d, public: v, tags})} again={again} />}
    {d.owned && <TagsWindow open={panel === 'tags'} url={`/api/tests/${d.id}`} tags={d.tags} onClose={() => setPanel('')} onDone={(tags) => { l.setData({...d, public: true, tags}); setPanel(''); }} />}
    {panel === 'deck' && <ChooseQuestions id={d.id} busy={busy} title={tr('Deck from a quiz', 'Колода из квиза')} button={(n) => `${tr('Create a deck', 'Создать колоду')}${n ? `, ${cards(n)}` : ''}`} onClose={() => setPanel('')} onDone={(ids) => void toDeck(ids)} />}
    <Ask open={panel === 'delete'} title={tr('Delete quiz?', 'Удалить квиз?')} note={questionsN(d.total)} yes={tr('Delete', 'Удалить')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => remove(d.id)} />
    <Ask open={panel === 'remove'} title={tr('Remove from My materials?', 'Убрать из «Моих материалов»?')} yes={tr('Remove', 'Убрать')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={() => remove(d.saved!)} />
    <Panel open={panel === 'signin'} title={tr('Sign in to save quizzes', 'Войдите, чтобы сохранять квизы')} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/q/${d.id}?save=1`)}>{tr('Continue with Odan', 'Войти через Odan')}</Main></Panel>
  </Page>;
}
