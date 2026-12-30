// The three courses that are being written. Until they are ready, the Library shows only their covers: nothing opens.
import beginners from '../courses/beginners.svg';
import advanced from '../courses/advanced.svg';
import professionals from '../courses/professionals.svg';
import {tr} from '../i18n.tsx';

export const Soon = () => <span className="soon">{tr('Soon', 'Скоро')}</span>;
const courses = () => [
  [beginners, tr('Lab for beginners', 'Лаборатория для\u00a0начинающих')],
  [advanced, tr('Lab for advanced learners', 'Лаборатория для\u00a0продвинутых')],
  [professionals, tr('Lab for professionals', 'Лаборатория для\u00a0профессионалов')],
];
export const Courses = () => <section className="ly-part" data-tour="courses"><h2 className="ly-title">{tr('Courses', 'Курсы')}</h2>
  <ul className="courses">{courses().map(([art, name], i) => <li key={name} className={`course c${i + 1}`}>
    <img src={art} alt="" width={560} height={260} /><b>{name}</b><small>{tr(`Step ${i + 1}`, `Ступень ${i + 1}`)}</small><Soon /></li>)}</ul></section>;
