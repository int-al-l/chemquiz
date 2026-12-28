import {QuizExplanation} from './quiz-explanation.tsx';
import {ZoomPic} from '../zoom.tsx';
import {useEffect, useState} from 'react';
import {Link, useLocation, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import {includes, isRight} from '../../../shared/test.ts';
import type {Choice} from '../../../shared/test.ts';
import type {GameReview, GameSummary, HostReview, SavedQuestion} from '../../../shared/history.ts';
import {api, matches, meant} from '../api.ts';
import type {ApiError} from '../api.ts';
import {currentLabels, ruPlural, tr} from '../i18n.tsx';
import {ChevronRight, Sheet} from '../icons.ts';
import {say} from '../toast.tsx';
import {asQuiz, gameToQuiz} from './game-to-quiz.ts';
import {place} from '../live.ts';
import {AnswerDetail} from './question-review.tsx';
import {numbered, Search, SEARCH_FROM, Failed, InfoButton, LessonNote, links, Main, Mark, Page, Second, SignInFirst, Segments, Waiting, useLoad, useSession, useWide, soft} from '../ui.tsx';
import {many} from './home.tsx';
import {HostReport} from './host-history.tsx';
import './history.css';
import {Photo} from '../photo.tsx';

const path = '/profile/games';
const date = (at: number, options: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString(tr('en-GB', 'ru-RU'), options);
const time = (at: number) => date(at, {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'});
const score = (right: number, total: number) => tr(`${right} of ${total} correct`, `${right} из ${total} верно`);
const yourAnswer = () => tr('Your answer', 'Ваш ответ');
const skipped = () => tr('No answer', 'Нет ответа');
const photoN = (i: number) => `${tr('Photo', 'Фото')} ${i + 1}`;
const title = (game: GameSummary) => game.title || tr('Game', 'Игра');

export function HistoryPage() {
  const {user} = useSession();
  const {id} = useParams();
  const [params, set] = useSearchParams();
  const hosted = params.get('host') === '1';
  if (!user) return <SignInFirst title={tr('Game history', 'История игр')} back="/">{tr('Sign in to see your games', 'Войдите, чтобы видеть свои игры')}</SignInFirst>;
  if (id) return hosted ? <Hosted key={id} id={id} /> : <Review key={id} id={id} />;
  return <HistoryList key={Number(hosted)} hosted={hosted} change={v => set(v ? {host: '1'} : {}, {replace: true})} />;
}

/** A link to a game of somebody else, or to one that is no longer kept. */
const NoGame = ({error, again, hosted}: {error: ApiError; again: () => void; hosted?: boolean}) => (error.status !== 404 ? <Failed error={error} again={again} />
  : <Failed error={error} again={again} title={tr('This game is not in your history', 'Такой игры нет в вашей истории')} way={{to: path + (hosted ? '?host=1' : ''), text: tr('Game history', 'История игр')}} />);
function Hosted({id}: {id: string}) {
  const {data, error, slow, again} = useLoad(() => api<HostReview>('/api' + path + '/' + id + '?host=1'), id);
  if (!data) return <Page title={tr('Hosted game', 'Проведённая игра')} back={path + '?host=1'}>
    {error ? <NoGame error={error} again={again} hosted /> : <Waiting slow={slow} />}
  </Page>;
  return <HostReport game={data} name={title(data)} subtitle={time(data.at) + ' · ' + many(data.players, 'player')} />;
}

function questions(n: number) {
  return n + ' ' + tr(n === 1 ? 'question' : 'questions', ruPlural(n, 'вопрос', 'вопроса', 'вопросов'));
}

function HistoryList({hosted, change}: {hosted: boolean; change: (v: number) => void}) {
  const suffix = hosted ? '?host=1' : '';
  const {data, error, slow, again} = useLoad(() => api<{items: GameSummary[]; wins: number}>('/api' + path + suffix), path + suffix);
  const months = new Map<string, GameSummary[]>();
  const [typed, setTyped] = useState(''), long = (data?.items.length ?? 0) > SEARCH_FROM, q = long ? meant(typed, () => data!.items.map((x) => x.title)) : '';
  const list = (data?.items ?? []).filter((x) => matches(x.title, q));
  for (const game of list) {
    const month = date(game.at, {month: 'long', year: 'numeric'});
    if (!months.has(month)) months.set(month, []);
    months.get(month)!.push(game);
  }
  return <Page className="archive games-page" title={tr('Game history', 'История игр')} back="/profile">
    <Segments label={tr('Role', 'Роль')} value={Number(hosted)}
      options={[[0, tr('As player', 'Как игрок')], [1, tr('As host', 'Как ведущий')]]} onChange={change} />
    {error ? <Failed error={error} again={again} /> : !data ? <Waiting slow={slow} /> : <>
      {data.items.length > 0 && <div><h2>{hosted ? tr('Hosted games', 'Проведённые игры') : tr('Games played', 'Сыгранные игры')}</h2>
        <p className="note">{many(data.items.length, 'game')} · {hosted
          ? many(data.items.reduce((sum, item) => sum + item.players, 0), 'player') : many(data.wins, 'win')}</p>
      </div>}
      {long && <Search value={typed} onChange={setTyped} label={tr('Search games', 'Поиск игр')} near={q !== typed} />}
      {long && !list.length && <p className="nothing">{tr('Nothing found', 'Ничего не найдено')}</p>}
      {!data.items.length && <div className="center"><h2>{tr('No games yet', 'Пока нет игр')}</h2><Main to={hosted ? '/host' : '/multiplayer'}>{hosted ? tr('Host a game', 'Провести игру') : tr('Multiplayer', 'Мультиплейер')}</Main></div>}
      {[...months].map(([month, games]) => <section key={month}>
        <h3>{month}</h3>
        <div className="archive-list">{games.map(g => {
          const content = <>
            {!hosted && <b className={g.place === 1 ? 'rank first' : 'rank'}>{g.place ? place(g.place) : '–'}</b>}
            <span className="grow"><b>{soft(title(g))}</b><small>{time(g.at)} · {many(g.players, 'player')} · {hosted && g.total ? questions(g.total) : g.total && g.right !== null ? score(g.right, g.total) : tr('results only', 'сохранились только итоги')}</small>
            </span>
          </>;
          return g.total ? <Link key={g.id} to={path + '/' + g.id + suffix}>{content}<Icon data={ChevronRight} /></Link> : <div key={g.id}>{content}</div>;
        })}</div>
      </section>)}
    </>}
  </Page>;
}

function Review({id}: {id: string}) {
  const {data, error, slow, again} = useLoad(() => api<GameReview>('/api' + path + '/' + id), id);
  const navigate = useNavigate();
  const {state} = useLocation();
  const [params, set] = useSearchParams();
  const heading = tr('Game questions', 'Вопросы игры'), wide = useWide(), [busy, setBusy] = useState(false);
  const errors = params.has('errors');
  const filter: Record<string, string> = errors ? {errors: '1'} : {};
  const index = Number(params.get('q')) - 1;
  useEffect(() => { window.scrollTo(0, 0); }, [index, errors]);
  if (!data) return <Page title={heading} back={path}>{error ? <NoGame error={error} again={again} /> : <Waiting slow={slow} />}</Page>;
  const {questions, choices} = data;
  // The host makes a quiz of what was hard for everybody. A player sees only their own answers, so theirs is made of the mistakes.
  const missed = questions.filter((q, i) => !isRight(q.correct, choices[i])), able = missed.length > 0 && asQuiz(missed).length > 0;
  const toMissed = async () => {
    setBusy(true);
    try { const made = await gameToQuiz(title(data), tr('mistakes', 'ошибки'), missed); navigate(`/q/${made}`); say(tr('Quiz created', 'Квиз создан')); } catch (e) { say(currentLabels().errorText(e as Error)); setBusy(false); }
  };
  const total = questions.length, right = data.right ?? 0;
  const indices = questions.map((_, i) => i).filter(i => !errors || !isRight(questions[i].correct, choices[i]));
  const pos = indices.indexOf(index);
  const open = (i: number) => set({...filter, q: String(i + 1)}, {replace: pos >= 0, state: {fromList: pos < 0 || state?.fromList}});
  const list = () => { if (state?.fromList) navigate(-1); else set(filter, {replace: true}); };
  if (pos >= 0) {
    const q = questions[index], choice = choices[index], ok = isRight(q.correct, choice);
    const status = ok ? tr('Correct', 'Верно') : choice === null ? skipped() : tr('Incorrect', 'Неверно');
    const last = pos === indices.length - 1;
    return <Page className="archive" title={tr(`Question ${index + 1} of ${total}`, `Вопрос ${index + 1} из ${total}`)} back={list}
      right={<span className={ok ? 'green' : 'red'}>{status}</span>}
      foot={<div className="two">
        <Second onClick={pos ? () => open(indices[pos - 1]) : list}>{tr('Back', 'Назад')}</Second>
        <Main onClick={last ? list : () => open(indices[pos + 1])}>{last ? tr('To list', 'К списку') : tr('Next', 'Далее')}</Main>
      </div>}>
      <Question key={index} q={q} choice={choice} />
    </Page>;
  }
  const percent = Math.round(100 * right / total);
  const more = tr('Quiz from mistakes', 'Квиз из ошибок');
  return <Page className="archive" title={heading} back={path} foot={!wide && able ? <Second disabled={busy} onClick={() => void toMissed()}>{more}</Second> : undefined}>
    <div><h2>{soft(title(data))}</h2><p className="note">{time(data.at)} · {data.place && place(data.place)} {tr('of', 'место из')} {data.players}</p></div>
    <div><h2 className="row">{score(right, total)}<span>{percent}%</span></h2>
      <div className="archive-bar"><div style={{width: percent + '%'}} /></div></div>
    <Segments label={heading} value={errors ? 1 : 0} options={[[0, tr('All questions', 'Все вопросы')], [1, tr('Mistakes', 'Ошибки') + ' · ' + (total - right)]]}
      onChange={v => set(v ? {errors: '1'} : {}, {replace: true})} />
    {wide && able && <div className="archive-sort"><span className="next"><button type="button" className="link" disabled={busy} onClick={() => void toMissed()}><Icon data={Sheet} size={18} />{more}</button></span></div>}
    {!indices.length ? <p className="nothing">{tr('No mistakes', 'Ошибок нет')}</p> :
      <div className="archive-list" style={numbered(total)}>{indices.map(i => {
        const q = questions[i], choice = choices[i], ok = isRight(q.correct, choice);
        const texts = (c: Choice) => q.options.flatMap((o, n) => (includes(c, n) ? [o.text ?? o.card?.name ?? photoN(n)] : [])).join(', ');
        const photo = q.prompt.image ?? q.options.find((_, n) => includes(q.correct, n))?.image;
        return <button key={i} onClick={() => open(i)}>
          <small>{i + 1}</small>{photo && <Photo loading="lazy" src={photo} />}
          <span className="grow"><b>{soft((q.kind === 'test' || !q.prompt.image) && q.prompt.text || texts(q.correct))}</b>
            {!ok && <small className="error">{choice === null ? skipped() : yourAnswer() + ' · ' + texts(choice)}</small>}
          </span>
          <span className={ok ? 'tick' : 'error'} role="img" aria-label={ok ? tr('Correct', 'Верно') : tr('Incorrect', 'Неверно')}><Mark ok={ok} /></span>
          <Icon data={ChevronRight} />
        </button>;
      })}</div>}
  </Page>;
}

function Question({q, choice}: {q: SavedQuestion; choice: Choice | null}) {
  const [selected, setSelected] = useState<number | null>(null);
  const info = selected === null ? undefined : q.options[selected].card;
  const answer = Array.isArray(q.correct) ? undefined : q.options[q.correct].card;
  return <>
    <b className="t">{soft(q.prompt.text ?? (q.kind === 'test' ? '' : tr('What is shown in the photo?', 'Что изображено на фото?')))}</b>
    {q.prompt.image && <ZoomPic src={q.prompt.image} />}
    <div className="opts">{q.options.map(({text, image, card}, i) => {
      const ok = includes(q.correct, i), chosen = includes(choice, i);
      const label = ok ? chosen ? tr('Your answer · Correct', 'Ваш ответ · Верно') : tr('Correct answer', 'Верный ответ') : chosen ? yourAnswer() : '';
      return <div key={i} className={'opt ' + (ok ? 'ok' : chosen ? 'no' : '')}>
        {image && <ZoomPic src={image} alt={card?.name} />}
        <span className="grow">{label && <small>{label}</small>}{text ?? card?.name ?? photoN(i)}</span>
        {(ok || chosen) && <span className="mark"><Mark ok={ok} /></span>}
        {card && (card.description || card.lesson || card.images.length > 0) && <InfoButton label={tr('Description', 'Описание') + ' — ' + card.name} onClick={() => setSelected(i)} />}
      </div>;
    })}</div>
    {answer?.description && ![q.prompt.text, q.options.find((_, n) => includes(q.correct, n))?.text].includes(answer.description) && <p className="t">{links(answer.description)}</p>}
    {q.explanation && <p className="t"><QuizExplanation text={q.explanation} /></p>}
    {answer?.lesson && <LessonNote lesson={answer.lesson} />}
    {info && <AnswerDetail card={{...info, image: info.images[0]}}
      chosen={selected !== null && !includes(q.correct, selected) && includes(choice, selected)} onClose={() => setSelected(null)} />}
  </>;
}
