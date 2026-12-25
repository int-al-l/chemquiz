import {includes, isRight} from '../../../shared/test.ts';
import {ZoomPic} from '../zoom.tsx';
import {useEffect, useState} from 'react';
import {useLocation, useNavigate, useSearchParams} from 'react-router-dom';
import {Icon} from '@gravity-ui/uikit';
import type {HostReview, Participant, SavedQuestion} from '../../../shared/history.ts';
import {tr} from '../i18n.tsx';
import {ChevronRight, FileArrowDown} from '../icons.ts';
import {saveTable} from './group-parts.tsx';
import {Avatar, IconButton, InfoButton, Main, Mark, Page, Second, Segments, useWide, soft} from '../ui.tsx';
import {AnswerDetail} from './question-review.tsx';
import {Photo} from '../photo.tsx';

const ratio = (count: number, total: number) => tr(`${count} of ${total}`, `${count} из ${total}`);
const percent = (count: number, total: number) => Math.round(100 * count / total) + '%';
const skipped = () => tr('No answer', 'Без ответа');
const correct = (p: Participant, i: number, questions: SavedQuestion[]) => isRight(questions[i].correct, p.choices[i]);
const playerScore = (p: Participant, questions: SavedQuestion[]) => questions.filter((_, i) => correct(p, i, questions)).length;

function Accuracy({right, total, label}: {right: number; total: number; label: string}) {
  const value = percent(right, total);
  return <div><div className="row"><b className="t">{label}</b><b className="t">{value}</b></div>
    <div className="archive-bar"><div style={{width: value}} /></div>
  </div>;
}

export function HostReport({game, name, subtitle}: {game: HostReview; name: string; subtitle: string}) {
  const [params, set] = useSearchParams();
  const navigate = useNavigate();
  const {state} = useLocation(), wide = useWide();
  const {questions, roster} = game;
  const players = params.has('players');
  const i = Number(params.get('q')) - 1;
  const player = roster[Number(params.get('player')) - 1];
  const q = questions[i];
  const total = questions.length;
  const tab = (show: boolean): Record<string, string> => show ? {host: '1', players: '1'} : {host: '1'};
  const list = () => set(tab(players), {replace: true});
  const back = () => { if (state?.report === game.id) navigate(-1); else list(); };
  const showPlayer = (index: number) => set({...tab(players), player: String(index + 1)}, {state: {report: game.id}});
  const showQuestion = (index: number) => set({...tab(players), q: String(index + 1)}, {
    replace: !!q, state: q ? state : {report: game.id},
  });
  useEffect(() => { window.scrollTo(0, 0); }, [i, player, players]);
  if (q) {
    const right = roster.filter(p => correct(p, i, questions)).length;
    const last = i === total - 1;
    return <Page className="archive hosted" title={tr(`Question ${i + 1} of ${total}`, `Вопрос ${i + 1} из ${total}`)}
      back={back} right={<span className="note">{percent(right, roster.length)} {tr('correct', 'верно')}</span>}
      foot={<div className="two">
        <Second onClick={i ? () => showQuestion(i - 1) : back}>{tr('Back', 'Назад')}</Second>
        <Main onClick={last ? list : () => showQuestion(i + 1)}>{last ? tr('To list', 'К списку') : tr('Next', 'Далее')}</Main>
      </div>}>
      <Responses key={i} q={q} index={i} roster={roster} showPlayer={showPlayer} />
    </Page>;
  }
  const heading = tr('Hosted game', 'Проведённая игра');
  const save = () => saveTable(`${name} ${new Date(game.at).toLocaleDateString('sv')}`, (x, ru) => x.gameRows(game, ru));
  const right = player ? playerScore(player, questions) : game.right!;
  return <Page className="archive hosted" title={player?.name ?? heading} back={player ? back : '/profile/games?host=1'}
    right={!player && (wide ? <button type="button" className="link" onClick={save}><Icon data={FileArrowDown} size={18} />{tr('Download as a table', 'Скачать таблицу')}</button> : <IconButton label={tr('Download as a table', 'Скачать таблицу')} icon={FileArrowDown} onClick={save} />)}>
    <div><h2>{name}</h2><p className="note">{subtitle}</p></div>
    <Accuracy right={right} total={player ? total : total * roster.length}
      label={player ? ratio(right, total) + tr(' correct', ' верно') : tr('Correct answers', 'Верные ответы')} />
    {player ? <b>{tr('Player answers', 'Ответы игрока')}</b> :
      <Segments label={heading} value={players ? 1 : 0}
        options={[[0, tr('Questions', 'Вопросы') + ' · ' + total], [1, tr('Players', 'Игроки') + ' · ' + roster.length]]}
        onChange={v => set(tab(!!v), {replace: true})} />}
    <div className="archive-list">
      {players && !player ? roster.map((p, index) => <button key={index} onClick={() => showPlayer(index)}>
        <Avatar n={p.avatar} size={38} avatarNumber={p.avatarNumber} /><b className="grow">{p.name}</b>
        <small>{ratio(playerScore(p, questions), total)}</small><Icon data={ChevronRight} />
      </button>) : questions.map((question, index) => {
        const labels = (choice: number | number[]) => [choice].flat().map(i => {
          const o = question.options[i];
          return o.text ?? o.card?.name ?? `${tr('Photo', 'Фото')} ${i + 1}`;
        }).join(', ');
        const image = question.prompt.image ?? (typeof question.correct === 'number' ? question.options[question.correct].image : undefined);
        const chosen = player?.choices[index];
        const option = chosen == null ? undefined : labels(chosen);
        const ok = isRight(question.correct, chosen);
        const count = player ? 0 : roster.filter(p => correct(p, index, questions)).length;
        return <button key={index} onClick={() => showQuestion(index)}>
          <small>{index + 1}</small>{image && <Photo loading="lazy" src={image} />}
          <span className="grow"><b>{soft(question.prompt.image ? labels(question.correct) : question.prompt.text)}</b>
            {player ? <small className={ok ? 'tick' : 'error'}>{ok ? tr('Correct', 'Верно') :
              option ? tr('Answer', 'Ответ') + ' · ' + option : skipped()}</small> :
              <span className="archive-bar"><span style={{width: percent(count, roster.length)}} /></span>}
          </span>
          {player ? <span className={ok ? 'tick' : 'error'}><Mark ok={ok} /></span> : <small>{ratio(count, roster.length)}</small>}
          <Icon data={ChevronRight} />
        </button>;
      })}
    </div>
  </Page>;
}

function Responses({q, index, roster, showPlayer}: {
  q: SavedQuestion; index: number; roster: Participant[]; showPlayer: (i: number) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const info = selected === null ? undefined : q.options[selected].card;
  const groups = q.options.map(() => [] as number[]);
  const missed: number[] = [];
  roster.forEach((p, i) => {
    const choice = p.choices[index];
    if (choice == null) missed.push(i);
    else for (const k of [choice].flat()) groups[k].push(i);
  });
  const people = (indices: number[]) => indices.length ? <div className="response-names">
    {indices.map(i => <button key={i} onClick={() => showPlayer(i)}>
      <Avatar n={roster[i].avatar} size={26} avatarNumber={roster[i].avatarNumber} />{roster[i].name}
    </button>)}
  </div> : <small>{tr('Nobody selected this', 'Никто не выбрал')}</small>;
  return <>
    <div className="response-prompt">
      {q.prompt.image && <ZoomPic src={q.prompt.image} />}
      <div className="grow"><b className="t">{soft(q.prompt.text ?? tr('What is shown in the photo?', 'Что изображено на фото?'))}</b>
        <p className="note"><b className="tick">{ratio(roster.filter(p => isRight(q.correct, p.choices[index])).length, roster.length)}</b> {tr('answered correctly', 'ответили верно')}</p>
      </div>
    </div>
    <div className="responses">
      {q.options.map(({text, image, card}, k) => <section key={k} className={includes(q.correct, k) ? 'response correct' : 'response'}>
        <div className="response-heading">
          {image && <ZoomPic src={image} alt={card?.name} />}
          <b className="grow">{soft(text ?? card?.name)}</b>
          {includes(q.correct, k) && <span className="mark" role="img" aria-label={tr('Correct answer', 'Верный ответ')}><Mark ok /></span>}
          <b>{groups[k].length}</b>
          {card && (card.description || card.lesson || card.images.length > 0) &&
            <InfoButton label={tr('Description', 'Описание') + ' — ' + card.name} onClick={() => setSelected(k)} />}
        </div>
        {people(groups[k])}
      </section>)}
      {!!missed.length && <section className="response missed">
        <div className="row"><b>{skipped()}</b><b>{missed.length}</b></div>{people(missed)}
      </section>}
    </div>
    {info && <AnswerDetail card={{...info, image: info.images[0]}} chosen={false} onClose={() => setSelected(null)} />}
  </>;
}
