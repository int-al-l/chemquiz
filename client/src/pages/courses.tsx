// The three courses that are being written. Until they are ready, the Library shows only their covers: nothing opens.
import beginners from '../courses/beginners.svg';
import advanced from '../courses/advanced.svg';
import professionals from '../courses/professionals.svg';
import {tr} from '../i18n.tsx';

export const Soon = () => <span className="soon">{tr('Soon', 'Скоро')}</span>;
const courses = () => [
  [beginners, tr('Lab for beginners', 'Лаборатория для\u00a0начинающих'), tr('Step 1 · School students', 'Ступень 1 · Школьникам')],
  [advanced, tr('Lab for advanced learners', 'Лаборатория для\u00a0продвинутых'), tr('Step 2 · University students', 'Ступень 2 · Студентам')],
  [professionals, tr('Lab for professionals', 'Лаборатория для\u00a0профессионалов'), tr('Step 3 · PhD students', 'Ступень 3 · Аспирантам')],
];
export const Courses = () => <section className="ly-part" data-tour="courses"><h2 className="ly-title">{tr('Courses', 'Курсы')}</h2>
  <ul className="courses">{courses().map(([art, name, who], i) => <li key={name} className={`course c${i + 1}`}>
    <img src={art} alt="" width={560} height={260} /><b>{name}</b><small>{who}</small><Soon /></li>)}</ul></section>;
