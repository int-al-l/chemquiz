import {tr} from './i18n.tsx';
// Guides: tips over the real screens. The element in use stays where it is, lit through a dimmed screen in an orange frame;
// in a window only the frame is drawn, as the window has its own dim. A guide lives while the person goes through it.
import {createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useLocation} from 'react-router-dom';
import {api} from './api.ts';
import type {Me} from './api.ts';
import {deckPrompt, quizPrompt} from './import-prompts.ts';
import {Icon} from '@gravity-ui/uikit';
import {Picture} from './icons.ts';
import {useSession, useWide} from './ui.tsx';

export type Step =
  | 'a-decks' | 'a-save' | 'a-name' | 'a-add' | 'a-ready'
  | 'imp-btn' | 'imp-1' | 'imp-files' | 'imp-2' | 'imp-3' | 'imp-4' | 'imp-wait' | 'imp-add'
  | 'quiz-1' | 'quiz-files' | 'quiz-2' | 'quiz-3' | 'quiz-4'
  | 'c-decks' | 'c-row'
  | 'lib-tabs' | 'lib-decks' | 'lib-explore' | 'lib-quizzes' | 'lib-shared'
  | 'how' | 'pick' | 'total' | 's-modal' | 's-all';
/** A: the screen with no decks, C: decks but none in Study, save: the first Save of a deck, import: the first new deck. */
export type Flow = 'A' | 'C' | 'save' | 'import';
interface State {flow: Flow | null; step: Step | null; /** Steps started by an (i): no flags, and it stops after the last one. */ replay: Step[] | null; hidden: boolean; nonce: number}
const IMPORT: Step[] = ['imp-btn', 'imp-1', 'imp-files', 'imp-2', 'imp-3', 'imp-4', 'imp-wait', 'imp-add'];
/** The guides to Library, one for each tab. A tip about an empty Explore is left out. */
export const libraryTips = (tab: 'decks' | 'tests', explore: boolean): Step[] => ['lib-tabs', ...(tab === 'decks' ? ['lib-decks', ...(explore ? ['lib-explore'] : [])] : ['lib-quizzes', ...(explore ? ['lib-shared'] : [])]) as Step[]];
export const GENERAL: Step[] = ['how', 'pick', 'total', 's-modal', 's-all'];
const EDITOR: Step[] = ['a-name', 'a-add', 'a-ready', ...IMPORT];

export interface Guide {
  step: Step | null; flow: Flow | null; replay: boolean;
  start: (flow: Flow, step: Step) => void;
  go: (step: Step | null) => void;
  /** Got it, Next, or Enter where it works as Next. */
  got: () => void;
  skip: () => void;
  end: () => void;
  replayOf: (steps: Step[]) => void;
  /** Marks a guide as done for the account. */
  done: (kind: 'study' | 'import') => void;
  /** Shows the tip of the current step again (a new card shows Save again). */
  bump: () => void;
  /** What a page does on Got it in its step. */
  on: (step: Step, f: (() => void) | null) => void;
}
const Ctx = createContext<Guide>(null!);
const DeckHint = createContext<ReactNode>(null);
export const useDeckHint = () => useContext(DeckHint);

export const useGuide = () => useContext(Ctx);
/** Lets a page answer Got it in its step. */
export function useGot(step: Step, f: () => void) {
  const g = useGuide(), ref = useRef(f);
  ref.current = f;
  useEffect(() => { g.on(step, () => ref.current()); return () => g.on(step, null); }, [step]);
}

const NEXT: Partial<Record<Step, Step | null>> = {'imp-1': 'imp-files', 'imp-files': 'imp-2', 'imp-2': 'imp-3', 'imp-3': 'imp-4', 'imp-4': 'imp-wait', 's-modal': 's-all'};
const deckPath = /^\/d\/[^/]+$/, listPath = /^\/(decks(\/mine|\/explore)?|f\/[^/]+)$/;

export function GuideProvider({children}: {children: ReactNode}) {
  const {user, setUser} = useSession();
  const [s, setS] = useState<State>({flow: null, step: null, replay: null, hidden: false, nonce: 0});
  const handlers = useRef(new Map<Step, () => void>());
  const cur = useRef(s);
  cur.current = s;
  const loc = useLocation();
  const go = useCallback((step: Step | null) => setS((x) => (step ? {...x, step, hidden: false} : {flow: null, step: null, replay: null, hidden: false, nonce: x.nonce})), []);
  const end = useCallback(() => go(null), [go]);
  const done = useCallback((kind: 'study' | 'import') => {
    if (!user || (kind === 'study' ? user.studyGuideDone : user.importGuideDone)) return;
    setUser({...user, [kind === 'study' ? 'studyGuideDone' : 'importGuideDone']: true});
    void api<{user: Me}>('/api/guides', 'POST', {[kind]: true}).catch(() => {});
  }, [user, setUser]);
  const g: Guide = {
    step: s.step, flow: s.flow, replay: !!s.replay,
    start: (flow, step) => setS((x) => ({flow, step, replay: null, hidden: false, nonce: x.nonce})),
    go, end, done,
    replayOf: (steps) => setS((x) => ({flow: null, step: steps[0], replay: steps, hidden: false, nonce: x.nonce})),
    bump: () => setS((x) => ({...x, hidden: false, nonce: x.nonce + 1})),
    on: (step, f) => { if (f) handlers.current.set(step, f); else handlers.current.delete(step); },
    skip: () => {
      const x = cur.current;
      if (!x.replay && x.step && IMPORT.includes(x.step)) done('import');
      if (!x.replay && x.step && (GENERAL.includes(x.step) || x.flow === "C" || x.flow === "A")) done('study');
      end();
    },
    got: () => {
      const x = cur.current;
      if (!x.step) return;
      const h = handlers.current.get(x.step);
      if (x.replay) {
        // Pages still do their part, but a replay never saves anything or leaves the page.
        if (h && x.step === 'a-name') h();
        const i = x.replay.indexOf(x.step), nx = x.replay[i + 1];
        return nx ? go(nx) : end();
      }
      if (h) return h();
      if (x.step === 's-all') { done('study'); return end(); }
      if (x.step === 'imp-btn') { done('import'); return x.flow === 'A' ? go('a-add') : end(); }
      const nx = NEXT[x.step];
      if (nx !== undefined) go(nx);
    },
  };
  // A guide to setting up Study lives while the person stays in Decks, the new deck and Study.
  // Pages opened by themselves (the first deck on a computer) do not count as a choice.
  const auto = (loc.state as {auto?: boolean} | null)?.auto;
  useLayoutEffect(() => {
    setS((x) => {
      if (!x.step) return x;
      // A replay belongs to its screen.
      if (x.replay) return {...x, flow: null, step: null, replay: null};
      const p = loc.pathname, gen = GENERAL.includes(x.step);
      if (gen) return deckPath.test(p) || listPath.test(p) || p === '/study' ? {...x, hidden: false} : {...x, flow: null, step: null};
      if (x.flow === 'A' || x.flow === 'C') {
        const home: Step = x.flow === 'A' ? 'a-decks' : 'c-decks';
        if (listPath.test(p) || (auto && deckPath.test(p))) return {...x, step: home, hidden: false};
        if (deckPath.test(p)) return {...x, step: x.flow === 'A' ? 'a-save' : 'c-row', hidden: false};
        if (p === '/new' && x.flow === 'A') return EDITOR.includes(x.step) ? x : {...x, step: 'a-name', hidden: false};
        return {...x, flow: null, step: null};
      }
      // The guide to Import is for the new deck only.
      return p === '/new' ? x : {...x, flow: null, step: null};
    });
  }, [loc.pathname]);
  const wide = useWide();
  const inList = !wide && (s.step === 'a-decks' || s.step === 'c-decks');
  const hide = useCallback(() => setS((x) => ({...x, hidden: true})), []);
  const active = s.step && !s.hidden;
  return <Ctx.Provider value={g}>
    <DeckHint.Provider value={active && inList && <DeckNotice key={s.step + String(!!s.replay)} s={s} g={g} hide={hide} />}>{children}</DeckHint.Provider>
    {active && !inList && <Layer key={s.step} s={s} g={g} hide={hide} />}
  </Ctx.Provider>;
}

function DeckNotice({s, g, hide}: {s: State; g: Guide; hide: () => void}) {
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !Array.from(document.querySelectorAll('.g-modal')).some(visible)) hide();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [hide]);
  return <>
    <button type="button" className="guide-dim" aria-label={tr('Hide tip', 'Скрыть подсказку')} onClick={hide} />
    <div className="deck-notice" role="status">
    <b>{tipOf(s.step!, false)?.text}</b>
    <div className="guide-row">
      <button type="button" className="guide-skip" onClick={g.skip}>{tr("Skip", "Пропустить")}</button>
      {s.replay && <button type="button" className="guide-go" onClick={g.got}>{s.replay.at(-1) === s.step ? tr("Got it", "Понятно") : tr("Next", "Далее")}</button>}
    </div>
  </div></>;
}

// ---- what each step shows
interface Tip {
  /** Elements to light: the first selector that finds a visible element counts; several in a list are joined. */
  targets?: string[][];
  text: string;
  body?: ReactNode;
  btn?: 'Got it' | 'Next';
  skip?: boolean;
  count?: string;
  /** Inside a window: the window's own dim, the tip stays beside the window where it can. */
  dialog?: string;
  /** One line beside a button. */
  inline?: boolean;
}
const Table = () => <table className="tip-table">
  <thead><tr><th>A · {tr('Name','Название')}</th><th>B · {tr('Description','Описание')}</th><th>C · {tr('Photo','Фото')}</th></tr></thead>
  <tbody>
    <tr><td>{tr('Salt','Соль')}</td><td>NaCl</td><td /></tr>
    <tr><td>{tr('Water','Вода')}</td><td>H₂O</td><td><Icon data={Picture} size={18} /></td></tr>
  </tbody>
</table>;
/** What each column of a quiz table is for. */
const QuizColumns = () => <table className="tip-table columns"><tbody>{[
  [tr('Question', 'Вопрос'), tr('text of the question', 'текст вопроса')],
  [tr('Photo', 'Фото'), tr('in the cell or as a link, may be empty', 'в ячейке или ссылкой, можно оставить пустым')],
  [tr('Explanation', 'Пояснение'), tr('shown after the answer, may be empty', 'видно после ответа, можно оставить пустым')],
  [tr('Answer 1 … 6', 'Вариант 1 … 6'), tr('from 2 to 6 answers, put * before every correct one', 'от 2 до 6 вариантов, * ставится перед каждым верным')],
].map(([a, b]) => <tr key={a}><th>{a}</th><td>{b}</td></tr>)}</tbody></table>;
/** What can be chosen as a file. */
const FileKinds = ({rows}: {rows: [string, string][]}) => <table className="tip-table columns"><tbody>{rows.map(([a, b]) => <tr key={a}><th>{a}</th><td>{b}</td></tr>)}</tbody></table>;
const tables = (): [string, string][] => [['.xlsx', tr('Excel, or a table saved in this format', 'Excel или таблица, сохранённая в этом формате')], ['.csv .tsv .txt', tr('a table as plain text', 'таблица в виде текста')]];
/** The last tip of both import guides. */
function AiHelp({prompt, check}: {prompt: (t: typeof tr) => string; check: string}) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('');
  const copy = async () => { try { await navigator.clipboard.writeText(prompt(tr)); setState('copied'); } catch { setState('failed'); } };
  return <><p>{tr('A prompt is a ready instruction for AI. It describes the table this window can read, so you don’t have to format anything yourself.', 'Промт — это готовая инструкция для ИИ. В нём описано, какую таблицу принимает это окно, поэтому оформлять её вручную не нужно.')}</p>
    <ol><li>{tr('Copy the prompt and send it to any AI chat.', 'Скопируйте промт и отправьте в любой чат с ИИ.')}</li><li>{tr('Tell it the topic or attach your notes. To have photos in the table, attach them to the prompt.', 'Напишите тему или приложите свой конспект. Чтобы в таблице были фото, приложите их к промту.')}</li><li>{check}</li></ol>
    <button type="button" className="guide-copy" onClick={() => void copy()}>{state === 'copied' ? tr('Copied', 'Скопировано') : tr('Copy prompt', 'Скопировать промт')}</button>
    {state === 'failed' && <p className="error" role="alert">{tr('Could not copy. Allow access to the clipboard and try again.', 'Не удалось скопировать. Разрешите доступ к буферу обмена и повторите.')}</p>}</>;
}
const imp = (n: number, text: string, body: ReactNode, target: string): Tip => ({targets: [[target]], text, body, btn: n === 5 ? 'Got it' : 'Next', skip: true, count: `${n} / 5`, dialog: '.import.panel'});
function tipOf(step: Step, wide: boolean): Tip | null {
  switch (step) {
    case 'a-decks': return {targets: wide ? [['.side-list .side-rows']] : undefined, text: tr("Create your own deck or pick one from Explore", "Создайте свою колоду или выберите готовую в каталоге"), skip: true};
    case 'a-save': return {targets: [['[data-tour=save-deck]', '.deck-save:not([disabled])']], text: tr("Save the deck to study it", "Сохраните колоду для обучения"), skip: true, inline: true};
    case 'a-name': return {targets: [['.editor .deck-name']], text: tr("Name your deck", "Назовите колоду"), skip: true, btn: 'Got it'};
    case 'imp-btn': return {targets: [['[data-tour=import]']], text: tr("Have a list in a spreadsheet? Import it to add many cards at once", "Уже есть таблица? Импортируйте её, чтобы добавить сразу много карточек"), skip: true, btn: 'Got it'};
    case 'a-add': return {targets: [['.editor .adds']], text: tr("Add cards: one by one, from photos, from the library or import a list", "Добавьте карточки по одной, из фото, из каталога или импортируйте список"), skip: true};
    case 'a-ready': return {targets: [['.editor .save-top .main-btn', '.editor .save-bottom .main-btn']], text: tr("Tap Save when your deck is ready", "Когда колода будет готова, нажмите «Сохранить»"), skip: true, inline: true};
    case 'imp-1': return imp(1, tr('Import adds many cards at once', 'Импорт добавляет сразу много карточек'), <p>{tr('It turns a ready list into cards: one row is one card. Paste rows from Excel, Google Sheets or Numbers here.', 'Он превращает готовый список в карточки: одна строка станет одной карточкой. Вставьте сюда строки из Excel, Google Таблиц или Numbers.')}</p>, '.import .paste');
    case 'imp-files': return imp(2, tr('Files you can use', 'Какие файлы подойдут'), <><FileKinds rows={[...tables(), ['.apkg .colpkg', tr('an Anki deck, with its photos', 'колода Anki вместе с фото')]]} /><p>{tr('In Anki, choose File, then Export.', 'В Anki выберите «Файл», затем «Экспорт».')}</p><p>{tr('Quizlet has no file. On its website, open your set, choose Export, then Copy text, and paste the text here. Photos are not copied.', 'У Quizlet файла нет. На сайте откройте свой набор, выберите Export, затем Copy text и вставьте текст сюда. Фото не копируются.')}</p></>, '.import .line-btn');
    case 'imp-2': return imp(3, tr('How to format your table', 'Как оформить таблицу'), <><p>{tr('Use two columns for name and description. For photos, add an optional third column. Leave it blank where there’s no photo.', 'Для названия и описания хватит двух столбцов. Если есть фото, добавьте столбец C. В строках без фото оставьте его пустым.')}</p><Table /><p>{tr('The first row with column names is optional. With it, the columns can go in any order.', 'Первая строка с названиями столбцов необязательна. С ней столбцы могут идти в любом порядке.')}</p></>, '.import .line-btn');
    case 'imp-3': return imp(4, tr('Adding photos', 'Как добавить фото'), <><p>{tr('In Excel, insert photos right into the cells of the Photo column, save the table as .xlsx and choose that file here. Copied rows come without the photos in their cells.', 'В Excel вставьте фото прямо в ячейки столбца «Фото», сохраните таблицу как .xlsx и выберите этот файл здесь. При копировании строк фото из ячеек не переносятся.')}</p><p>{tr('A direct link to an image also works, in pasted rows too.', 'Подойдёт и прямая ссылка на изображение, в том числе во вставленных строках.')}</p></>, '.import .line-btn');
    case 'imp-4': return imp(5, tr('No table? AI can make it', 'Нет таблицы? Её составит ИИ'), <AiHelp prompt={deckPrompt} check={tr('Choose the finished file here or paste the text from the chat. Check the cards: AI can make mistakes.', 'Выберите здесь готовый файл или вставьте текст из чата. Проверьте карточки: ИИ может ошибаться.')} />, '.import .line-btn');
    case 'quiz-1': return imp(1, tr('Import adds many questions at once', 'Импорт добавляет сразу много вопросов'), <p>{tr('It turns a ready table into quiz questions: one row is one question. Paste rows from Excel, Google Sheets or Numbers here.', 'Он превращает готовую таблицу в вопросы квиза: одна строка станет одним вопросом. Вставьте сюда строки из Excel, Google Таблиц или Numbers.')}</p>, '.import .paste');
    case 'quiz-files': return imp(2, tr('Files you can use', 'Какие файлы подойдут'), <><FileKinds rows={tables()} /><p>{tr('Import Anki files into a deck: a quiz can then be made from it.', 'Файлы Anki импортируйте в колоду: из неё потом можно сделать квиз.')}</p></>, '.import .line-btn');
    case 'quiz-2': return imp(3, tr('How to format your table', 'Как оформить таблицу'), <><p>{tr('The columns go in this order:', 'Столбцы идут в таком порядке:')}</p><QuizColumns /><p>{tr('The first row with column names is optional. With it, the columns can go in any order.', 'Первая строка с названиями столбцов необязательна. С ней столбцы могут идти в любом порядке.')}</p></>, '.import .line-btn');
    case 'quiz-3': return imp(4, tr('Adding photos', 'Как добавить фото'), <><p>{tr('In Excel, insert photos right into the cells of the Photo column, save the table as .xlsx and choose that file here. Copied rows come without the photos in their cells.', 'В Excel вставьте фото прямо в ячейки столбца «Фото», сохраните таблицу как .xlsx и выберите этот файл здесь. При копировании строк фото из ячеек не переносятся.')}</p><p>{tr('A direct link to an image also works, in pasted rows too.', 'Подойдёт и прямая ссылка на изображение, в том числе во вставленных строках.')}</p></>, '.import .line-btn');
    case 'quiz-4': return imp(5, tr('No table? AI can make it', 'Нет таблицы? Её составит ИИ'), <AiHelp prompt={quizPrompt} check={tr('Choose the finished file here or paste the text from the chat. Check the questions: AI can make mistakes.', 'Выберите здесь готовый файл или вставьте текст из чата. Проверьте вопросы: ИИ может ошибаться.')} />, '.import .line-btn');
    case 'imp-wait': return null;
    case 'imp-add': return {targets: [['.import .panel-foot .main-btn']], text: tr("Check the rows and add them as cards", "Проверьте строки и добавьте карточки"), skip: true, dialog: '.import.panel'};
    case 'c-decks': return {targets: wide ? [['.side-list .side-rows']] : undefined, text: tr("Pick a deck to study", "Выберите колоду для обучения"), skip: true};
    case 'lib-tabs': return {targets: [['.kind-tabs']], text: tr('Decks and quizzes', 'Колоды и квизы'), body: <><p>{tr('Decks are cards you can study and play with.', 'Колоды — карточки, которые можно учить и по которым можно играть.')}</p><p>{tr('Quizzes are questions with ready answers to choose from, for games only.', 'Квизы — вопросы с готовыми вариантами ответа, только для игры.')}</p></>, skip: true};
    case 'lib-decks': return {targets: [['[data-tour=mine-head]'], ['[data-tour=mine]']], text: tr('My decks', 'Мои колоды'), body: <p>{tr('Your own and saved decks are here. Make a new one by hand or import it from a table.', 'Здесь ваши и сохранённые колоды. Новую можно собрать вручную или импортировать из таблицы.')}</p>, skip: true};
    case 'lib-explore': return {targets: [['[data-tour=explore-head]'], ['[data-tour=explore]']], text: tr('Explore', 'Каталог'), body: <p>{tr('Ready decks are here. Save a deck to study it.', 'Здесь готовые колоды. Сохраните колоду, чтобы её учить.')}</p>, skip: true};
    case 'lib-quizzes': return {targets: [['[data-tour=quizzes]']], text: tr('My quizzes', 'Мои квизы'), body: <p>{tr('Your own and saved quizzes are here. Start a new one from scratch, make it from decks or import it from a table.', 'Здесь ваши и сохранённые квизы. Новый можно создать с нуля, из колод или импортировать из таблицы.')}</p>, skip: true};
    case 'lib-shared': return {targets: [['[data-tour=shared-quizzes]']], text: tr('Explore', 'Каталог'), body: <p>{tr('Quizzes by other authors are here. Play them right away or save them.', 'Здесь квизы других авторов. В них можно играть сразу или сохранить себе.')}</p>, skip: true};
    case 'c-row': return {targets: [['[data-tour=pace-line]']], text: tr("Choose how many new cards a day go to Study", "Выберите число новых карточек в день"), skip: true};
    case 'how': return null;
    case 'pick': return {targets: [['[data-tour=opt5]']], text: tr("Start with 5 a day", "Начните с 5 карточек в день"), skip: true, dialog: '.pace.panel'};
    case 'total': return {targets: [['.pace .pace-sum']], text: tr("This is how many new cards Study will show you each day, from all decks together.", "Столько новых карточек из всех колод вы будете получать каждый день."), btn: 'Got it', dialog: '.pace.panel'};
    case 's-modal': return null;
    case 's-all': return {targets: [['[data-tour=chooser]']], text: tr("Study cards from several decks at once", "Здесь можно выбрать сразу несколько колод для обучения"), btn: 'Got it'};
  }
}

// ---- the layer: dim with holes, frames and the tip
interface Box {x: number; y: number; w: number; h: number; r: number}
const visible = (el: Element | null): el is HTMLElement => !!el && (el as HTMLElement).getClientRects().length > 0 && el.getBoundingClientRect().width > 0;
function find(list: string[]): HTMLElement | null {
  for (const q of list) for (const el of document.querySelectorAll(q)) if (visible(el)) return el as HTMLElement;
  return null;
}
const join = (a: Box, b: Box): Box => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return {x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, r: 12}; };
const cross = (a: Box, b: {x: number; y: number; w: number; h: number}) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const same = (a: Box[], b: Box[]) => a.length === b.length && a.every((x, i) => Math.abs(x.x - b[i].x) + Math.abs(x.y - b[i].y) + Math.abs(x.w - b[i].w) + Math.abs(x.h - b[i].h) < 1);

function Layer({s, g, hide}: {s: State; g: Guide; hide: () => void}) {
  const wide = useWide();
  const step = s.step!;
  const base = tipOf(step, wide);
  // In a replay every tip has a button: Next, and Got it on the last one.
  const tip = base && s.replay && !base.btn ? {...base, btn: (s.replay.at(-1) === step ? 'Got it' : 'Next') as Tip['btn']} : base;
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [win, setWin] = useState<Box | null>(null);
  const [size, setSize] = useState({w: innerWidth, h: innerHeight});
  const card = useRef<HTMLDivElement>(null);
  const [tipSize, setTipSize] = useState({w: 0, h: 0});
  const scrolled = useRef('');
  // Pause page tips while a modal owns the screen, including nested dialogs.
  const blocked = () => {
    const modal = Array.from(document.querySelectorAll('.g-modal')).filter(visible).at(-1);
    return !!modal && (!tip?.dialog || !modal.querySelector(tip.dialog));
  };
  // Where things are is read every frame: windows slide in, lists load and pages scroll.
  useEffect(() => {
    const targets = tip?.targets; if (!targets) { setBoxes([]); return; }
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const els = blocked() ? [] : targets.map(find).filter((x): x is HTMLElement => !!x);
      if (els[0] && scrolled.current !== `${step}${s.nonce}`) { scrolled.current = `${step}${s.nonce}`; els[0].scrollIntoView({block: 'nearest'}); }
      let list: Box[] = els.map((el) => { const r = el.getBoundingClientRect(); const p = !wide && step.startsWith('lib-') ? 6 : 0; return {x: r.left - p, y: r.top - p, w: r.width + 2 * p, h: r.height + 2 * p, r: (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 8) + p}; });
      // Several parts of one block are lit as one.
      if (list.length > 1) list = [list.reduce(join)];
      setBoxes((b) => (same(b, list) ? b : list));
      const d = tip.dialog ? document.querySelector(tip.dialog) : null, r = d && visible(d) ? d.getBoundingClientRect() : null;
      setWin((w) => (r ? (w && same([w], [{x: r.left, y: r.top, w: r.width, h: r.height, r: 0}]) ? w : {x: r.left, y: r.top, w: r.width, h: r.height, r: 0}) : null));
      setSize((z) => (z.w === innerWidth && z.h === innerHeight ? z : {w: innerWidth, h: innerHeight}));
      if (card.current) { const c = card.current.getBoundingClientRect(); setTipSize((t) => (Math.abs(t.w - c.width) + Math.abs(t.h - c.height) < 1 ? t : {w: c.width, h: c.height})); }
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step, s.nonce, wide]);
  // Save is shown for three seconds, and again after every new card.
  useEffect(() => { if (step !== 'a-ready') return; const t = setTimeout(hide, 3000); return () => clearTimeout(t); }, [step, s.nonce]);
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !blocked()) hide(); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [step]);
  if (step === 's-modal') return createPortal(<div className="guide-layer" data-page-guide><button type="button" className="guide-dim plain" aria-label={tr('Hide tip','Скрыть подсказку')} onClick={hide} />
    <section className="guide-modal" role="dialog" aria-modal="true" aria-label={tr('New cards per day','Новых карточек в день')}><h2>{tr("New cards per day", "Новых карточек в день")}</h2><p>{tr("You can change new cards per day for each deck in Library.", "В «Библиотеке» можно изменить число новых карточек в день для каждой колоды.")}</p><button type="button" className="guide-go wide" autoFocus onClick={g.got}>{tr("Got it", "Понятно")}</button></section></div>, document.body);
  if (!tip || !boxes.length) return null;
  const dim = !tip.dialog;
  // The four tips of an import guide stand in one place, so that Next and Skip never move.
  const field = tip.count ? document.querySelector('.import .paste')?.getBoundingClientRect() : undefined;
  const pos: React.CSSProperties = !field ? place(boxes, win, tipSize, size, wide, !!tip.inline, tip.dialog === '.import.panel')
    : wide ? {left: field.left + 12, bottom: size.h - field.bottom + 12, width: Math.max(360, field.width - 24)} : {left: 16, right: 16, bottom: 8};
  const hole = (b: Box) => { const p = 0, x = b.x - p, y = b.y - p, w = b.w + 2 * p, h = b.h + 2 * p, r = Math.min(b.r, w / 2, h / 2); return `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`; };
  return createPortal(<div className="guide-layer" data-page-guide={!tip.dialog || undefined}>
    {!dim && win && <svg className="guide-dim clear" width={size.w} height={size.h} aria-hidden="true"><path fillRule="evenodd" d={`M0 0H${size.w}V${size.h}H0Z${hole({...win, r: 16})}`} onClick={hide} /></svg>}
    {dim && <svg className="guide-dim" width={size.w} height={size.h} aria-hidden="true"><path fillRule="evenodd" d={`M0 0H${size.w}V${size.h}H0Z${boxes.map(hole).join('')}`} onClick={hide} /></svg>}
    {boxes.map((b, i) => <div key={i} className="guide-ring" style={{left: b.x, top: b.y, width: b.w, height: b.h, borderRadius: b.r}} />)}
    <div ref={card} className={`guide-tip ${tip.inline ? 'inline' : ''}`} role="status" style={pos}>
      <b>{tip.text}</b>{tip.body}
      <div className="guide-row">{tip.skip ? <button type="button" className="guide-skip" onClick={g.skip}>{tr("Skip", "Пропустить")}</button> : <span />}
        {(tip.btn || tip.count) && <span className="guide-end">{tip.count && <span className="guide-count">{tip.count}</span>}{tip.btn && <button type="button" className="guide-go" onClick={g.got}>{tip.btn === 'Next' ? tr('Next','Далее') : tr('Got it','Понятно')}</button>}</span>}</div>
    </div></div>, document.body);
}

/** Beside the lit element, never over it: on a phone above or below it across the screen, on a computer to the side. */
function place(boxes: Box[], win: Box | null, t: {w: number; h: number}, v: {w: number; h: number}, wide: boolean, inline: boolean, importing: boolean): React.CSSProperties {
  const b = boxes.reduce(join), gap = 16, m = 16, th = t.h || 120;
  const fits = (x: number, y: number, w: number, h: number) => x >= 8 && y >= 8 && x + w <= v.w - 8 && y + h <= v.h - 8 && !boxes.some((k) => cross({x: k.x - 8, y: k.y - 8, w: k.w + 16, h: k.h + 16, r: 0}, {x, y, w, h}));
  const clampY = (y: number) => Math.max(8, Math.min(y, v.h - th - 8));
  if (!wide) {
    const w = v.w - 2 * m;
    if (inline) {
      // A short tip on one line next to the button, if there is room; else below it.
      const tw = Math.min(t.w || w, w);
      if (b.x - gap - tw >= 8 && fits(b.x - gap - tw, b.y + b.h / 2 - th / 2, tw, th)) return {left: b.x - gap - tw, top: b.y + b.h / 2 - th / 2};
    }
    const below = b.y + b.h + gap, above = b.y - gap - th;
    const order = win ? [win.y - gap - th, below, above] : [below, above];
    for (const y of order) if (fits(m, y, w, th)) return {left: m, right: m, top: y};
    return {left: m, right: m, top: b.h < v.h / 2 && b.y + b.h / 2 > v.h / 2 ? 8 : v.h - th - 8};
  }
  const w = inline ? Math.min(t.w || 420, v.w - 32) : 360, y0 = clampY(b.y);
  // Beside a window the tip may be a little narrower, so that it stays off the window.
  const side = win && !inline ? Math.max(280, Math.min(360, v.w - win.x - win.w - gap - 8)) : w;
  const tries: [number, number, number][] = inline ? [[b.x - gap - w, b.y + b.h / 2 - th / 2, w], [b.x, b.y + b.h + gap, w], [b.x + b.w - w, b.y + b.h + gap, w]] : [];
  if (win) tries.push([win.x + win.w + gap, clampY(b.y), side], [win.x - gap - side, clampY(b.y), side]);
  // Keep file tips inside the preview column, above the Add cards footer.
  if (importing && win) {
    const left = b.x + b.w + gap;
    const width = Math.min(440, win.x + win.w - left - 24);
    if (width >= 280) tries.push([left, clampY(b.y + b.h - th), width]);
  }
  tries.push([b.x + b.w + gap, y0, w], [b.x - gap - w, y0, w], [b.x, b.y + b.h + gap, w], [b.x, b.y - gap - th, w], [b.x + b.w - w, b.y + b.h + gap, w]);
  for (const [x, y, ww] of tries) if (fits(x, y, ww, th)) return {left: x, top: y, width: inline ? undefined : ww};
  return {left: Math.max(8, Math.min(b.x, v.w - w - 8)), top: b.y + b.h + gap > v.h - th ? 8 : b.y + b.h + gap, width: inline ? undefined : w};
}
