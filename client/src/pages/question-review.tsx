import {Icon} from '@gravity-ui/uikit';
import {Check} from '../icons.ts';
import {tr} from '../i18n.tsx';
import type {Live} from '../live.ts';
import {LessonNote, OPTION, Pic} from '../ui.tsx';
import './question-review.css';

/** Only mounted after the room has closed answers for this question. */
export function QuestionReview({s}: {s: Partial<Pick<Live, 'q' | 'correct' | 'review'>>}) {
  const {prompt, options} = s.q!;
  const correct = s.correct!;
  const answer = options[correct];
  // Keep the exact photo from this round, whichever direction the question used.
  const image = prompt.image ?? answer.image;
  const text = answer.text ?? prompt.text;
  const review = s.review;
  return <article className="question-review" aria-label={tr('Explanation', 'Разбор')}>
    {image ? <Pic src={image} alt={review?.name} /> : <h1>{prompt.text}</h1>}
    <div className="review-answer" aria-label={tr('Correct answer', 'Правильный ответ')} role="group">
      <i className={OPTION[correct][1]}><Icon data={OPTION[correct][0]} size={24} /></i>
      <b className="grow">{text}</b><Icon className="tick" data={Check} size={24} />
    </div>
    {image && review && <>
      {review.name !== text && <b>{review.name}</b>}
      {review.description && <p>{review.description}</p>}
    </>}
    {review?.lesson && <LessonNote lesson={review.lesson} />}
  </article>;
}
