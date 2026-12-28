import {ZoomPic} from '../zoom.tsx';
import {useState, type ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {Check, CircleInfo} from '../icons.ts';
import {tr} from '../i18n.tsx';
import type {Live} from '../live.ts';
import {LessonNote, OPTION, Panel, langOf, soft, rich} from '../ui.tsx';
import './question-review.css';

/** Only mounted after the room has closed answers for this question. */
export function QuestionReview({s, children, compact = false}: {children?: ReactNode; s: Partial<Pick<Live, 'q' | 'correct' | 'review'>>; compact?: boolean}) {
  const [showExplanation, setShowExplanation] = useState(false);
  const {prompt, options} = s.q!;
  const correct = s.correct as number; // only games with cards come here
  const answer = options[correct];
  // Keep the exact photo from this round, whichever direction the question used.
  const image = prompt.image ?? answer.image;
  const text = answer.text ?? prompt.text;
  const review = s.review;
  const showName = image && review && review.name !== text;
  const description = image && review?.description;
  const explanation = (showName || description || review?.lesson) ? <>
    {showName && <b>{soft(review.name)}</b>}
    {description && <p>{description}</p>}
    {review?.lesson && <LessonNote lesson={review.lesson} />}
  </> : null;
  const explanationLabel = tr('Explanation', 'Пояснение');
  const correctLabel = tr('Correct answer', 'Верный ответ');
  const answerContent = <>
    <i className={OPTION[correct][1]}><Icon data={OPTION[correct][0]} size={24} /></i>
    <b className="grow" lang={langOf(text ?? '')}>{soft(text)}</b><Icon className="tick" data={Check} size={24} />
  </>;
  return <article className={`question-review${compact ? ' compact-review' : ''}`} aria-label={tr('Explanation', 'Разбор')}>
    {image ? <ZoomPic src={image} alt={review?.name} /> : <h1>{soft(prompt.text)}</h1>}
    {compact && explanation
      ? <button type="button" className="review-answer" aria-haspopup="dialog"
          aria-label={tr(`Open explanation for the correct answer “${text}”`, `Открыть пояснение верного ответа «${text}»`)}
          onClick={() => setShowExplanation(true)}>
        {answerContent}<Icon className="review-info" data={CircleInfo} size={22} />
      </button>
      : <div className="review-answer" aria-label={correctLabel} role="group">{answerContent}</div>}
    {!compact && explanation}
    {children}
    {compact && showExplanation && <Panel open title={explanationLabel} kind="review-details" onClose={() => setShowExplanation(false)}>
      {explanation}
    </Panel>}
  </article>;
}

export function OtherAnswers({cards, choice}: {cards: NonNullable<Live['alternatives']>; choice: number | null}) {
  const [selected, setSelected] = useState<number | null>(null);
  const card = cards.find(c => c.index === selected);
  const yours = tr('Your answer', 'Ваш ответ');
  return <div className="other-answers">
    <b>{tr('Other options', 'Другие варианты')}</b>
    {cards.map(({index, name}) => (
      <button key={index} type="button" className={index === choice ? 'chosen' : ''} aria-haspopup="dialog" onClick={() => setSelected(index)}>
        <i className={OPTION[index][1]}><Icon data={OPTION[index][0]} size={22} /></i>
        <span className="grow">{index === choice && <small>{yours}</small>}{name}</span>
        <Icon data={CircleInfo} size={22} />
      </button>
    ))}
    {card && <AnswerDetail card={card} chosen={choice === selected} onClose={() => setSelected(null)} />}
  </div>;
}

export function AnswerDetail({card, chosen, onClose}: {
  card: NonNullable<Live['review']> & {image?: string}; chosen: boolean; onClose: () => void;
}) {
  return <Panel open title={card.name} kind="answer-detail" onClose={onClose}>
    {chosen && <small>{tr('Your answer', 'Ваш ответ')}</small>}
    {card.image && <div className="info-pic"><ZoomPic src={card.image} alt={card.name} /></div>}
    {card.description && <p className="info-text">{rich(card.description)}</p>}
    {card.lesson && <LessonNote lesson={card.lesson} />}
  </Panel>;
}
