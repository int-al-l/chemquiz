import type {Problem, TestQuestion} from '../../../shared/test.ts';
import {tr} from '../i18n.tsx';

export const problemText = (p: Problem, q: TestQuestion) => ({
  empty: tr('No text or image', 'Нет текста и изображения'), missing: tr(`Photo not found: ${q.missing}`, `Фото не найдено: ${q.missing}`), long: tr('Question is too long', 'Слишком длинный вопрос'),
  few: tr('Fewer than 2 answers', 'Меньше двух вариантов'), blank: tr('Empty answer', 'Пустой вариант'), noPhoto: tr('Answer without an image', 'Вариант без изображения'),
  same: q.photos ? tr('Repeated images', 'Изображения повторяются') : tr('Repeated answers', 'Варианты повторяются'), none: tr('No correct answer', 'Нет верного варианта'), all: tr('No wrong answer', 'Нет неверного варианта'),
  longAnswer: tr('Answer is too long', 'Слишком длинный вариант'), longMore: tr('Explanation or description is too long', 'Слишком длинное пояснение или описание'),
})[p];
