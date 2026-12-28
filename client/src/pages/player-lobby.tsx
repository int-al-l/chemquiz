import {useEffect, useState} from 'react';
import type {ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {points} from '../../../shared/points.ts';
import {store} from '../api.ts';
import {tr, useI18n} from '../i18n.tsx';
import {Check, ChevronRight, CircleQuestion, Persons, Xmark} from '../icons.ts';
import type {Live} from '../live.ts';
import {EXAMPLE_SECONDS, startScoreExample} from '../playTimer.ts';
import {Avatar, CountdownRing, Names, OPTION, Points} from '../ui.tsx';
import {warmups} from './warmup-questions.ts';
import './player-lobby.css';

const SEEN = 'multiplayer-warmup-v1';

function SpeedExample() {
  const [left, setLeft] = useState(EXAMPLE_SECONDS);
  useEffect(() => startScoreExample(setLeft), []);
  const ms = left * 1000, total = EXAMPLE_SECONDS * 1000;
  return <div className="speed-example">
    <strong>{tr('Faster correct answers earn more points', 'Чем быстрее ответите верно,\nтем больше очков')}</strong>
    <div className="speed-demo" role="img" aria-label={tr(
      'Earn 1,000 points right away, 750 halfway through, or none if time runs out.',
      'Сразу можно получить 1 000 очков, за половину времени — 750. Если не успеть, очков не будет.')}>
      <div className="countdown"><CountdownRing left={ms} total={total} run={left > 0} /><b>{left}</b></div>
      <Icon data={ChevronRight} size={22} />
      <Points n={left ? points(ms, total) : 0} plus={left > 0} size={28} />
    </div>
  </div>;
}

// Mounted only while the server is in the lobby. Practice never sends a game answer.
export function PlayerLobby({s, exit}: {s: Live; exit: ReactNode}) {
  const {lang, t} = useI18n();
  const me = s.me!;
  const [open, setOpen] = useState(() => !store.get(SEEN, false));
  const [answer, setAnswer] = useState<number | null>(null);
  useEffect(() => { if (open) store.set(SEEN, true); }, [open]);
  const again = () => { setAnswer(null); setOpen(true); };
  const avatar = {n: me.avatar, avatarNumber: me.avatarNumber};
  if (!open) return <>
    <header className="head">{exit}<span className="count here"><Icon data={Persons} size={18} /> {s.count}</span></header>
    <main><div className="lobby">
      <div className="sum">
        <Avatar {...avatar} size={120} /><h2>{me.name}</h2><p className="note">{t('Waiting for host…', 'Ждём ведущего…')}</p>
        <button type="button" className="link" onClick={again}><Icon data={CircleQuestion} size={20} />{t('How to play', 'Как играть?')}</button>
      </div>
      <div className="others">
        <div className="total" aria-label={t(`${s.count} players`, `Игроков: ${s.count}`)}><Icon data={Persons} size={52} />{s.count}</div>
        <Names list={s.others!} total={s.count - 1} />
      </div>
    </div></main>
  </>;

  const quiz = warmups[me.avatar] ?? warmups[0];
  const [question, ...choices] = quiz[lang];
  const done = answer !== null, ok = answer === quiz.correct;
  return <>
    <header className="head warmup-header">{exit}
      <div className="warmup-player"><b>{me.name}</b><small>{t('Warm-up', 'Разминка')}</small></div>
      <button type="button" className="link" onClick={() => setOpen(false)}>
        {done ? t('Back to lobby', 'В лобби') : t('Skip', 'Пропустить')}
      </button>
    </header>
    <main className="warmup">
      <section className="warmup-content">
        <div className="warmup-prompt">
          <div className="answer-avatar">
            <Avatar {...avatar} size={160} mood={ok ? 'victory' : undefined} />
            {done && <span className={`round big ${ok ? 'green' : 'red'}`}><Icon data={ok ? Check : Xmark} size={30} /></span>}
          </div>
          <div role="status">
            <h1>{done ? (ok ? t('Correct!', 'Верно!') : t('Correct answer', 'Верный ответ')) : question}</h1>
            {done && !ok && <b className="t">{choices[quiz.correct]}</b>}
          </div>
        </div>
        {done ? <>
          <SpeedExample />
          <div className="warmup-footer">
            <p className="note">{t('Waiting for host…', 'Ждём ведущего…')}</p>
            <button type="button" className="link" onClick={again}>{t('Try again', 'Повторить разминку')}</button>
          </div>
        </> : <>
          <div className="opts live">{choices.map((choice, i) =>
            <button type="button" key={i} className={`opt ${OPTION[i][1]}`} onClick={() => setAnswer(i)}>
              <i><Icon data={OPTION[i][0]} size={28} /></i><span className="grow">{choice}</span>
            </button>)}</div>
          <p className="note">{s.seconds ? t(`In the game, you have ${s.seconds} s per question. Your first tap is final.`, `В игре на ответ ${s.seconds} с. Выбор изменить нельзя.`) : t('In the game, the time is limited. Your first tap is final.', 'В игре время на ответ ограничено. Выбор изменить нельзя.')}</p>
        </>}
      </section>
    </main>
  </>;
}
