import {useGuide} from '../guide.tsx';
import {PaceLine, PaceWindow, askNow, deckPaceText, folderPaceText} from './pace.tsx';
import type {Ask as Asking} from './pace.tsx';
import {currentLabels, tr, useI18n, LanguageSwitch} from '../i18n.tsx';
import {above, retreat} from '../trail.ts';
import {useContext, useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import {Link, Navigate, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Button, Icon} from '@gravity-ui/uikit';
import {Book, Bookmark, BookmarkFill, ChevronDown, ChevronLeft, ChevronRight, Cards as CardsIcon, CircleQuestion, Ellipsis, Pencil, Share, Shuffle, Xmark} from '../icons.ts';
import {api, matches, meant, release} from '../api.ts';
import {CardPanel, saveCard} from './one-card.tsx';
import {ToGroup, ToGroupLine} from './to-group.tsx';
import {say} from '../toast.tsx';
import {CardRows} from './card-rows.tsx';
import {onlyCards} from './stages.ts';
import {mixed} from '../mixed.ts';
import type {Card} from '../../../shared/quiz.ts';
import type {AllDecks, DeckBrief, DeckFull, FolderFull, Stats} from '../api.ts';
import {Facts, SortBy} from './catalog.tsx';
import {MoveTo, ShareWindow} from './folders.tsx';
import {useLists} from './lists.ts';
import {TagsWindow} from './tags.tsx';
import {sayDeleted, CopyLine, LinkLine, DeletedCards, EditingNow, ExploreLine, MoveInGroup, OnlyAuthor, OwnerLines, OwnerPlaces, TableLine, editedBy, takeOut, useBase, useGroupsChanged} from './group-parts.tsx';
import {usePresence} from '../sync.ts';
import type {Mark} from '../sync.ts';
import {QuizFromDecks} from './quiz-from-decks.tsx';
import {PrintDeck} from './print-deck.tsx';
import {SidesButton, useSides, MoreShots, Named, SEARCH_FROM, CardInfo, InfoButton, paceNote, LessonCard, Ask, Bar, DeckIcon, Due, CardLeft, CardRight, Failed, Flip, IconButton, InFrame, Main, Page, Panel, Pic, Search, Second, StatsLine, Veil, Waiting, cards, signIn, useHush, useProgress, useSession, useWide, useSwipe, langOf, plainUrls, soft} from '../ui.tsx';

const Tag = ({mark}: {mark?: 'new' | 'gone'}) => (mark ? <span className={`tag ${mark}`}>{mark === 'new' ? tr("New", "Новая") : tr("Removed", "Удалена")}</span> : null);
export const Mine = ({d, mark}: {d: DeckBrief & Stats; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`${useBase()}/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{soft(d.name)}</b>{mark ? <Tag mark={mark} /> : <Due n={d.due} />}</span>{d.verifiedAuthor && <Facts still count="" verifiedAuthor={d.verifiedAuthor} />}{!mark && <small>{paceNote(d)}{'group' in d && !!d.group && ` · ${d.group}`}</small>}<span className="deck-bar"><Bar s={d} /><small>{d.learned} / {d.total}</small></span></span></Link>;
export const Other = ({d, mark}: {d: DeckBrief; mark?: 'new' | 'gone'}) => <Link className={`deck ${mark ?? ''}`} to={`/d/${d.id}`}><DeckIcon icon={d.icon} /><span className="grow"><span className="deck-top"><b>{soft(d.name)}</b><Tag mark={mark} /></span><small>{cards(d.total)}</small></span></Link>;
const useDeck = () => { const {id} = useParams(); const {lang} = useI18n(); return useProgress<DeckFull>(`/api/decks/${id}`, lang + id); };

function PictureCards({deck, editing, show, tail}: {deck: DeckFull; editing: Mark[]; show: (c: Card) => boolean; tail: string}) {
  const base = useBase();
  const [selected, setSelected] = useState<DeckFull['cards'][number] | null>(null);
  return <>
    <div className="cards">{deck.cards.map((c, i) => show(c) && <div className="picture-card" key={c.id}>
      <Link to={`${base}/d/${deck.id}/cards/${i + 1}${tail}`}>
        <span>{c.images[0] ? <Pic lazy src={c.images[0]} /> : <em>{soft(c.description)}</em>}<MoreShots n={c.images.length} /></span>
        <b>{soft(c.name)}</b><EditingNow marks={editing} item={c.id} />
      </Link>
      <InfoButton label={tr(`Description of ${c.name}`, `Описание карточки «${c.name}»`)} onClick={() => setSelected(c)} />
    </div>)}</div>
    <CardInfo card={selected} onClose={() => setSelected(null)} />
  </>;
}

function QuestionTopics({deck}: {deck: DeckFull}) {
  const {t} = useI18n();
  const topics = new Map<string, number[]>();
  deck.cards.forEach((card, i) => {
    const topic = card.topic || t('Other questions', 'Другие вопросы');
    if (!topics.has(topic)) topics.set(topic, []);
    topics.get(topic)!.push(i);
  });
  return <div className="question-topics">{[...topics].map(([topic, indices]) =>
    <section key={topic}>
      <h2>{topic}</h2>
      <ol>{indices.map((i) => <li key={deck.cards[i].id}>
        <Link to={`/d/${deck.id}/cards/${i + 1}`}><small>{i + 1}</small><span>{deck.cards[i].name}</span><Icon data={ChevronRight} size={16} /></Link>
      </li>)}</ol>
    </section>)}</div>;
}

export function DeckActions({item, total, onPace, onInfo, onStudy, onSave, onSignIn, edit, onPlay}: {
  item: DeckFull | FolderFull; total: number; onPace: () => void; onInfo: () => void; onStudy: () => void; onSave: (on: boolean) => Promise<void>; onSignIn: () => void; /** Where the deck is changed, if this person may do it. */ edit?: string; /** A folder with quizzes: there is a choice of what to play by. */ onPlay?: () => void;
}) {
  const {user, online} = useSession();
  const {t, errorText} = useI18n();
  const inFolder = 'inFolder' in item && item.inFolder;
  // People of a group have its things as they are, there is nothing to save.
  const member = 'groups' in item ? item.groups.length > 0 : !!item.group;
  const saved = item.saved || inFolder, copy = 'source' in item && !!item.source;
  const quiz = 'decks' in item ? `/play?folder=${item.id}` : `/play?decks=${item.id}`;
  const label = inFolder ? t('Saved with the folder', 'Сохранено вместе с папкой')
    : saved ? t('Saved, remove from My materials', 'Сохранено, убрать из моих материалов') : t('Save to My materials', 'Сохранить в мои материалы');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 2200);
    return () => clearTimeout(timer);
  }, [message]);
  const toggle = async () => {
    if (!user) return onSignIn();
    setBusy(true);
    setMessage('');
    try {
      await onSave(!saved);
      setMessage(saved ? t('Removed from My materials', 'Убрано из «Моих материалов»') : t('Saved to My materials', 'Сохранено в «Мои материалы»'));
    } catch (e) { setMessage(errorText(e as Error)); }
    finally { setBusy(false); }
  };
  const wide = useWide();
  const pace = item.pace;
  const daily = pace && ('folder' in pace ? pace.folder?.n ?? pace.n : pace.n || pace.sum);
  const detail = pace && ('folder' in pace ? deckPaceText(pace) : folderPaceText(pace, item.own || member));
  const paceLabel = t(`New cards per day: ${detail}. Change`, `Новых карточек в день: ${detail}. Изменить`);
  const empty = !total;
  const study = <Main onClick={onStudy} disabled={!total}><Icon data={Book} size={20} />{t('Study', 'Учить')}</Main>;
  return <><div className="deck-actions">
    {empty && onPlay ? null : wide && pace && !empty ? <div className="study-split">
      {study}
      <button type="button" className="study-rate" data-tour="pace-line" onClick={onPace} aria-label={paceLabel} title={paceLabel}>
        {daily ? t(`${daily}/day`, `${daily}/день`) : t('Set pace', 'Настроить')}
        <Icon data={ChevronDown} size={14} />
      </button>
    </div> : study}
    <Second {...(onPlay ? {onClick: onPlay} : {to: quiz, disabled: total < 2})}><Icon data={CircleQuestion} size={20} />{t('Play', 'Играть')}</Second>
    {edit && <Second to={edit}><Icon data={Pencil} size={20} />{t('Edit', 'Изменить')}</Second>}
    {(copy || (!item.own && !member)) && <Button data-tour={saved ? undefined : "save-deck"} className="second-btn deck-save" view="outlined" size="xl" width="max" selected={saved}
        disabled={!online || inFolder || busy} aria-label={label} title={label} onClick={toggle}>
        <Icon data={saved ? BookmarkFill : Bookmark} size={20} />
        {saved ? t('Saved', 'Сохранено') : t('Save', 'Сохранить')}
      </Button>}
    <span className="deck-message" role="status">{message}</span>
  </div>
  {!wide && detail && !empty && <PaceLine text={detail} onInfo={onInfo} onChange={onPace} />}</>;
}

/** The list right after Save or Saved, before the server has answered. */
const withSave = (all: AllDecks, id: string, on: boolean, copy: string | null): AllDecks => ({...all, mine: on ? all.mine : all.mine.filter((x) => x.id !== copy),
  explore: all.explore.map((x) => (x.id === id && x.saved !== on ? {...x, saved: on, saves: Math.max(0, x.saves + (on ? 1 : -1))} : x))});
export function Deck() {
  const l = useDeck();
  const wide = useWide();
  const list = useLists()?.decks, both = useLists();
  const d = l.data;
  const {id} = useParams();
  const {user, online} = useSession();
  const {errorText} = useI18n();
  const go = useNavigate();
  const [panel, setPanel] = useState<'' | 'print' | 'share' | 'menu' | 'move' | 'group' | 'quiz' | 'delete' | 'signin' | 'signin-study' | 'trash' | 'reset' | 'places' | 'tags'>('');
  const base = useBase();
  const again = () => { l.again(); both?.again(); };
  // A deck of a group changes under the eyes of those who look at it.
  const editing = usePresence('deck', d?.id, !!d?.groups.length, undefined, (at) => { if (at < 0 || at > d!.at) again(); });
  useGroupsChanged(again);
  const [p, setP] = useSearchParams();
  const g = useGuide();
  const [ask, setAsk] = useState<Asking | null>(null);
  const [saveError, setSaveError] = useState('');
  const loc = useLocation();
  const afterSave = (firstDeck: boolean, then = false) => {
    if (firstDeck) g.start('save', 'how');
    else g.end();
    setAsk({how: firstDeck, guided: firstDeck, then});
  };
  const change = () => { if (g.step === 'c-row' && !g.replay) { g.go('pick'); setAsk({how: false, guided: true}); } else setAsk({how: false}); };
  // Open the pace window on the new deck, once its own settings have loaded.
  useEffect(() => {
    const state = loc.state as {firstDeck?: boolean; then?: boolean} | null;
    if (!d || d.id !== id || typeof state?.firstDeck !== 'boolean') return;
    if (d.pace?.n || d.pace?.folder) {
      if (state.then) return void go(`/study?decks=${d.id}`, {replace: true});
    } else afterSave(state.firstDeck, state.then);
    go(loc.pathname + loc.search, {replace: true, state: null});
  }, [loc.state, id, d?.id]);
  const [typed, setQ] = useState('');
  useEffect(() => setQ(''), [id]);
  const save = async (on: boolean, then = false) => {
    const path = `/api/decks/${d!.id}/saved`, was = d!, before = list?.data;
    setSaveError('');
    // The button and the number change at once and go back if the server refuses.
    l.setData({...was, saved: on, saves: !was.source && !was.public ? was.saves : Math.max(0, was.saves + (on ? 1 : -1))});
    if (list && before) list.setData(withSave(before, was.source ?? was.id, on, was.source ? was.id : was.libraryId));
    try {
      if (on) {
        const {id: savedId, firstDeck} = await api<{id: string; firstDeck: boolean}>(path, 'PUT', {});
        if (savedId !== d!.id) {
          setAsk(null);
          setPanel('');
          return go(`/d/${savedId}`, {state: {firstDeck, then}});
        }
        afterSave(firstDeck, then);
      } else {
        await api(path, 'DELETE', {});
        if (was.source) return go(`/d/${was.source}`, {replace: true});
      }
    } catch (e) { l.setData(was); if (list && before) list.setData(before); throw e; }
    finally { l.again(); both?.again(); }
  };
  const saveAndReport = (then = false) => void save(true, then).catch((e) => setSaveError(errorText(e)));
  // Back from the sign-in: the deck is saved by itself.
  useEffect(() => {
    if (user && d && d.id === id && p.get('save')) {
      setP({}, {replace: true});
      if (d.libraryId) go(`/d/${d.libraryId}`, {replace: true});
      else if (!d.own && !d.groups.length && !d.saved && !d.inFolder) saveAndReport();
    }
  }, [user, id, d?.id]);
  if (!d || l.error?.status === 404) return <Page wide back={base || '/library'} title="">{l.error ? <Failed list={base ? '/groups' : '/library'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const study = () => {
    if (!user) return setPanel('signin-study');
    if (d.libraryId) return go(`/d/${d.libraryId}`, {state: {firstDeck: false, then: true}});
    if (!d.pace) return saveAndReport(true);
    if (d.pace.folder || d.pace.n) return go(`/study?decks=${d.id}`);
    setAsk(askNow(user, true));
  };
  const pace = async (n: number) => { await api(`/api/decks/${d.id}/pace`, 'PUT', {n}); if (ask?.guided && n && g.step && !g.replay) { g.go('s-modal'); return void go('/study'); } if (ask?.then && n) return void go(`/study?decks=${d.id}`); setAsk(null); l.again(); both?.again(); };
  // On a phone a tile is too narrow for a text, so there tiles are only for decks where every card has a photo.
  const pics = wide ? d.cards.some((c) => c.images.length) : d.total > 0 && d.cards.every((c) => c.images.length);
  const part = onlyCards(d, p.get('only'));
  const find = d.cards.length > SEARCH_FROM && !d.cards[0].lesson?.wrong, q = meant(typed, () => d.cards.map((c) => `${c.name} ${c.description}`)), show = (c: Card) => !find || matches(`${c.name} ${c.description}`, q);
  const place = d.groups.find((g) => base.endsWith(`/${g.id}`)) ?? d.groups[0], here = !!place && place.role !== 'member', member = !d.own && !!place;
  const home = base && place ? (d.folder?.group ? `${base}/f/${d.folder.id}` : base) : d.folder ? `/f/${d.folder.id}` : '/library';
  const about = place && (d.owned ? editedBy(d) : member ? `${tr('by', 'автор')} ${d.author}` : undefined);
  // What anybody with the deck can do.
  const quizLine = !!user && d.total > 0 && <button type="button" onClick={() => setPanel('quiz')}>{tr('Create a quiz', 'Создать квиз')}</button>;
  const groupLine = !!user && d.total > 0 && (d.own || !place || (d.owned && here)) && <ToGroupLine onClick={() => setPanel('group')} />;
  const printLine = d.total > 0 && !d.cards[0].lesson && <button type="button" onClick={() => setPanel('print')}>{tr('Print', 'Распечатать')}</button>;
  const copyLine = d.total > 0 && <CopyLine kind="deck" name={d.name} folder={d.own && d.folder?.own ? d.folder.id : undefined} body={{icon: d.icon, cards: d.cards.map(({name, description, images}) => ({name, description, images}))}} onDone={() => { setPanel(''); both?.again(); }} />;
  const resetLine = !!d.stats && d.stats.learned + d.stats.learning > 0 && <button type="button" onClick={() => setPanel('reset')}>{tr('Start over', 'Начать заново')}</button>;
  const menu = (lines: ReactNode) => <span className="menu-wrap"><IconButton label={tr("More", "Ещё")} icon={Ellipsis} onClick={() => setPanel('menu')} />
    {panel === 'menu' && <><Veil onClose={() => setPanel('')} /><nav className={`menu ${place ? 'wide-menu' : ''}`} aria-label={tr("Deck menu", "Меню колоды")}>{lines}</nav></>}</span>;
  return <Page wide className="deck-page" back={() => retreat(go, above(loc.pathname, home))} title={<span className="deck-title"><DeckIcon icon={d.icon} size={64} /><span><span className="t">{soft(d.name)}</span>{(d.own || member) && d.stats ? <><StatsLine s={d.stats} />{(d.verifiedAuthor || d.ours || d.saves > 0) && <Facts count="" verifiedAuthor={d.verifiedAuthor} ours={d.ours} saves={d.saves} />}</> : <Facts count={cards(d.total)} verifiedAuthor={d.verifiedAuthor} author={d.own ? undefined : d.author} more ours={d.ours} saves={d.saves} />}{about && <small className="about">{about}</small>}</span></span>}
    right={d.own ? <span className="acts"><button className="link" title={tr("Share", "Поделиться")} onClick={() => setPanel('share')}><Icon data={Share} size={18} /><span className="act-word">{tr("Share", "Поделиться")}</span></button>{menu(<><button type="button" onClick={() => setPanel('move')}>{tr("Move to folder", "Переместить в папку")}</button>{groupLine}{quizLine}{copyLine}{d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.deckRows(d.cards, ru)} onDone={() => setPanel('')} />}{printLine}{d.groups.length > 0 && <OwnerLines kind="deck" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} onMany={() => setPanel('places')} />}{resetLine}<button type="button" className="danger" onClick={() => setPanel('delete')}>{tr("Delete", "Удалить")}</button></>)}</span>
      : here ? <span className="acts">{menu(d.owned ? <><button type="button" onClick={() => setPanel('move')}>{tr("Move to folder", "Переместить в папку")}</button>{groupLine}{quizLine}{copyLine}<button type="button" onClick={() => setPanel('trash')}>{tr('Deleted cards', 'Удалённые карточки')}</button>{d.total > 0 && <TableLine name={d.name} rows={(x, ru) => x.deckRows(d.cards, ru)} onDone={() => setPanel('')} />}{printLine}
          {place.role === 'owner' && <ExploreLine url={`/api/decks/${d.id}`} on={d.public} onAsk={() => setPanel('tags')} onOff={() => l.setData({...d, public: false})} again={l.again} />}{resetLine}
          <button type="button" className="danger" onClick={() => { setPanel(''); void takeOut(place, 'deck', d.id, () => { both?.again(); go(home, {replace: true}); }, tr('Deck deleted', 'Колода удалена')); }}>{tr("Delete", "Удалить")}</button></>
        : <><button type="button" onClick={() => setPanel('move')}>{tr("Move to folder", "Переместить в папку")}</button>{quizLine}{printLine}{resetLine}
          <button type="button" className="danger" onClick={() => { setPanel(''); void takeOut(place, 'deck', d.id, () => { both?.again(); go(home, {replace: true}); }); }}>{place.kind === 'class' ? tr('Remove from the class', 'Убрать из класса') : tr('Remove from the group', 'Убрать из группы')}</button></>)}</span>
      : <span className="acts deck-move">{(!member || quizLine || printLine || resetLine) && menu(<>{!member && <LinkLine path={`/d/${d.source ?? d.id}`} onDone={() => setPanel('')} />}{d.saved && !d.libraryId && <button type="button" onClick={() => setPanel('move')}>{tr("Move to folder", "Переместить в папку")}</button>}{groupLine}{quizLine}{printLine}{resetLine}</>)}</span>}>
    {(d.total > 0 || !d.edit) && <DeckActions key={`actions-${d.id}`} item={d} total={d.total} edit={d.own || (d.edit && !member) ? `/d/${d.id}/edit` : d.owned && here ? `${base}/d/${d.id}/edit` : undefined} onStudy={study} onSave={save} onSignIn={() => setPanel('signin')}
      onInfo={() => setAsk({how: true, only: true})} onPace={() => d.pace?.folder ? go(`${d.folder?.group ? base : ''}/f/${d.pace.folder.id}`, {state: {ask: {how: false}}}) : change()} />}
    {saveError && <p role="alert">{saveError}</p>}
    {d.total > 0 && <div className="row browse-row"><h2 className="section">{tr("Cards", "Карточки")}</h2>
      <span className="acts">{part.options.length > 0 && <SortBy label={tr('Which cards', 'Какие карточки')} value={part.only} options={part.options} onChange={(v) => setP(v === 'all' ? {} : {only: v}, {replace: true, state: loc.state})} />}<Link className="link" to={`${base}/d/${d.id}/cards/1${part.tail}`}><Icon data={CardsIcon} size={18} />{tr("Browse cards", "Листать")}</Link></span>
    </div>}
    {find && <Search value={typed} onChange={setQ} label={tr('Search cards', 'Поиск карточек')} near={q !== typed} />}
    {here && !d.owned && !d.own && <OnlyAuthor name={d.author} />}
    {d.id === 'ghs' && <p className="note">{tr('Before handling a chemical, check the label and read its safety data sheet.', 'Перед работой с веществом проверьте этикетку и прочитайте паспорт безопасности химической продукции.')}</p>}
    {d.cards[0]?.lesson?.wrong ? <QuestionTopics deck={d} /> : pics ? <PictureCards key={`cards-${d.id}`} deck={{...d, cards: part.cards}} editing={editing} show={show} tail={part.tail} />
      : !d.total ? <div className="center"><h2>{tr('No cards yet', 'Пока нет карточек')}</h2>{d.edit && <Main to={`${base}/d/${d.id}/edit`}>{tr('Add cards', 'Добавить карточки')}</Main>}</div> : !wide ? <CardRows key={`cards-${d.id}`} deck={{...d, cards: part.cards}} editing={editing} show={show} q={find ? q : ''} />
        : <div className="words">{part.cards.map((c, i) => show(c) && <Link key={c.id} to={`${base}/d/${d.id}/cards/${i + 1}${part.tail}`}><b lang={langOf(c.name)}>{soft(c.name)}</b><span><span className="descr" lang={langOf(c.description)}>{soft(plainUrls(c.description))}</span><EditingNow marks={editing} item={c.id} /></span></Link>)}</div>}
    {find && !part.cards.some(show) && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}
    <ShareWindow open={panel === 'share'} path={`/d/${d.id}`} api={`/api/decks/${d.id}`} isPublic={d.public} tags={d.tags} onClose={() => setPanel('')} onChange={(v, tags) => l.setData({...d, public: v, tags})} again={l.again} />
    {d.owned && <TagsWindow open={panel === 'tags'} url={`/api/decks/${d.id}`} tags={d.tags} onClose={() => setPanel('')} onDone={(tags) => { l.setData({...d, public: true, tags}); setPanel(''); }} />}
    {ask && d.pace && <PaceWindow key={String(ask.only)} ask={ask} what={{kind: 'deck', n: d.pace.n, brings: d.pace.folder ? 0 : d.pace.n, perDay: d.pace.perDay, total: d.total, sample: d.cards[0] ?? null}} onClose={() => setAsk(null)} onSave={pace} />}
    {panel === 'print' && <PrintDeck name={d.name} cards={part.cards} onClose={() => setPanel('')} />}
    {panel === 'quiz' && <QuizFromDecks start={[d.id]} group={d.owned && here ? place.id : undefined} onClose={() => setPanel('')} />}
    {panel === 'places' && <OwnerPlaces kind="deck" id={d.id} places={d.groups} onClose={() => setPanel('')} onDone={again} />}
    {panel === 'group' && <ToGroup kind="deck" id={d.id} own={d.own && !d.source} here={[...d.groups.map((g) => g.id)]} onClose={() => setPanel('')} onDone={() => { if (d.own) l.again(); both?.again(); }} />}
    <Ask open={panel === 'reset'} title={tr('Start this deck over?', 'Начать колоду заново?')} note={member && place.kind === 'class' ? tr('All its cards will be new again, for the class progress too. Your XP is kept.', 'Все карточки снова станут новыми, в прогрессе класса тоже. Опыт сохранится.') : tr('All its cards will be new again. Your XP is kept.', 'Все карточки снова станут новыми. Опыт сохранится.')} yes={tr('Start over', 'Начать заново')} no={tr('Cancel', 'Отмена')} onNo={() => setPanel('')} onYes={async () => { await release(user!.id); await api(`/api/decks/${d.id}/progress`, 'DELETE', {}); setPanel(''); again(); }} />
    {panel === 'trash' && <DeletedCards deck={d.id} onClose={() => setPanel('')} onDone={again} />}
    {panel === 'move' && place && (member || !!base) && <MoveInGroup group={place.id} deck={d.id} onClose={() => setPanel('')} onDone={() => { setPanel(''); again(); }} />}
    {panel === 'move' && !(place && (member || !!base)) && <MoveTo kind="decks" id={d.id} now={d.folder?.own ? d.folder.id : null} onClose={() => setPanel('')} onDone={() => { setPanel(''); l.again(); both?.again(); }} />}
    <Panel open={panel === 'signin' || panel === 'signin-study'} title={panel === 'signin-study' ? tr('Sign in to study', 'Войдите, чтобы учить') : tr("Sign in to save decks", "Войдите, чтобы сохранять колоды")} onClose={() => setPanel('')}><Main disabled={!online} onClick={() => signIn(`/d/${d.id}?save=1`)}>{tr("Continue with Odan", "Войти через Odan")}</Main></Panel>
    <Ask open={panel === 'delete'} title={tr("Delete deck?", "Удалить колоду?")} note={cards(d.total)} yes={tr("Delete", "Удалить")} no={tr("Cancel", "Отмена")} onNo={() => setPanel('')} onYes={async () => { await api(`/api/decks/${d.id}`, 'DELETE', {}); both?.again(); go('/library', {replace: true}); sayDeleted(tr('Deck deleted', 'Колода удалена'), `/api/decks/${d.id}`); }} />
  </Page>;
}

export function Browse() {
  const l = useDeck();
  const both = useLists();
  const {user} = useSession();
  const {id, n} = useParams();
  const go = useNavigate();
  const base = useBase();
  const from = useLocation();
  const inFrame = useContext(InFrame);
  useHush(true);
  // The same part of the deck that was chosen on its page.
  const asked = new URLSearchParams(from.search), seed = Number(asked.get('mix')) || 0, part = l.data && onlyCards(l.data, asked.get('only')), d = l.data && {...l.data, cards: mixed(part!.cards, seed)};
  const i = Number(n) - 1;
  const [open, setOpen] = useState(false), [back, setBack] = useSides(), [edit, setEdit] = useState<Card | null>(null);
  const to = (k: number) => { setOpen(false); go(`${base}/d/${id}/cards/${k + 1}${from.search}`, {replace: true, state: from.state}); };
  const mix = () => { setOpen(false); if (seed) asked.delete('mix'); else asked.set('mix', String(1 + Math.floor(Math.random() * 99999))); const q = asked.toString(); go(`${base}/d/${id}/cards/1${q && `?${q}`}`, {replace: true, state: from.state}); };
  const swipe = useSwipe((by) => { if (d?.cards[i + by]) to(i + by); });
  useEffect(() => { setOpen(false); }, [id, i]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (!d || edit || (e.target as HTMLElement).closest('input,textarea')) return;
      if (e.key === 'ArrowRight' && i < d.cards.length - 1) to(i + 1);
      if (e.key === 'ArrowLeft' && i > 0) to(i - 1);
      if (e.key === ' ' && !(e.target as HTMLElement).closest('button,a')) { e.preventDefault(); setOpen((x) => !x); }
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  if (!d) return <Page back={`${base}/d/${id}`} title="">{l.error ? <Failed list={base ? '/groups' : '/library'} error={l.error} again={l.again} /> : <Waiting slow={l.slow} />}</Page>;
  const c = d.cards[i];
  if (!c) return <Navigate to={`${base}/d/${id}${part!.tail}`} replace />;
  const order = d.cards.length > 2 && <button type="button" className={`icon-btn sides ${seed ? 'on' : ''}`} aria-pressed={!!seed} aria-label={tr('Shuffle the cards', 'Перемешать карточки')} title={tr('Shuffle the cards', 'Перемешать карточки')} onClick={mix}><Icon data={Shuffle} size={22} /></button>;
  const sides = c.lesson ? order : <>{d.edit && <IconButton label={tr('Edit card', 'Изменить карточку')} icon={Pencil} onClick={() => setEdit(c)} />}<SidesButton on={back} onChange={(v) => { setOpen(false); setBack(v); }} />{order}</>;
  const save = async (x: Card) => {
    const text = {name: x.name.trim(), description: x.description.trim(), images: x.images};
    let at = d.id;
    try { at = await saveCard(d.id, {...x, ...text}); } catch (e) { return say(currentLabels().errorText(e as Error)); }
    // A saved deck has become a copy of its own: the same card is open in it.
    if (at !== d.id) { setEdit(null); both?.again(); return void go(`${base}/d/${at}/cards/${n}${from.search}`, {replace: true, state: from.state}); }
    l.setData({...l.data!, cards: l.data!.cards.map((y) => (y.id === x.id ? {...y, ...text} : y))}); l.again(); setEdit(null);
  };
  const panel = edit && <CardPanel card={edit} mark={false} onClose={() => setEdit(null)} onAgain={setEdit} onDone={(x) => void save(x)} />;
  const turn = <div className="foot two"><Second disabled={i === 0} onClick={() => to(i - 1)}><Icon data={ChevronLeft} size={18} />{tr("Previous", "Назад")}</Second>{i > 0 && i === d.cards.length - 1 ? <Second onClick={() => to(0)}>{tr('Start over', 'Сначала')}</Second> : <Second disabled={i === d.cards.length - 1} onClick={() => to(i + 1)}>{tr("Next", "Далее")}<Icon data={ChevronRight} size={18} /></Second>}</div>;
  if (inFrame) return <section role="main" className="pane one-card"><div className="one-head"><Link className="link" to={`${base}/d/${id}${part!.tail}`}><Icon data={ChevronLeft} size={20} />{d.name}</Link><span className="one-side">{sides}<span className="count">{`${i + 1} / ${d.cards.length}`}</span></span></div>
    {c.lesson ? <LessonCard key={c.id} card={c} shown /> : <article className="hf" key={c.id}><CardLeft c={c} back={back} />{open ? <CardRight c={c} back={back} /> : <button type="button" className="half show" onClick={() => setOpen(true)}><span>{tr("Show answer", "Показать ответ")}</span></button>}</article>}{turn}{panel}</section>;
  return <div className="page focus cards-one"><Named title={d.name} /><div className="col"><header className="head"><IconButton label={tr("Close", "Закрыть")} icon={Xmark} onClick={() => go(`${base}/d/${id}${part!.tail}`)} /><span className="count">{`${i + 1} / ${d.cards.length}`}</span>{!user && <div className="mobile-lang"><LanguageSwitch /></div>}{sides ? <span className="one-side">{sides}</span> : <span className="ghost" />}</header>
    <main {...swipe}>{c.lesson ? <LessonCard key={c.id} card={c} shown /> : <Flip key={c.id} on={open} onTurn={() => setOpen(!open)} card={c} back={back} />}</main>{turn}{panel}</div></div>;
}
