import type {Problem, TestQuestion} from '../../../shared/test.ts';
import {TEXT} from '../../../shared/proposals.ts';
import {ruPlural, tr} from '../i18n.tsx';

/** What is too long is said with numbers: how much there is and how much may be. */
const over = (en: string, ru: string, max: number, ...texts: string[]) => { const n = Math.max(...texts.map((x) => x.trim().length)); return tr(`${en}: ${n} characters, up to ${max} allowed`, `${ru}: ${n} ${ruPlural(n, 'знак', 'знака', 'знаков')}, можно до ${max}`); };
const tooLong = (p: Problem, q: TestQuestion) => p === 'long' ? over('Question is too long', 'Слишком длинный вопрос', TEXT.question, q.text)
  : p === 'longAnswer' ? over('Answer is too long', 'Слишком длинный вариант', TEXT.answer, ...q.answers.map((a) => a.text))
    : q.explanation.trim().length > TEXT.explanation ? over('Explanation is too long', 'Слишком длинное пояснение', TEXT.explanation, q.explanation)
      : over('Description of an answer is too long', 'Слишком длинное описание варианта', TEXT.description, ...q.answers.map((a) => a.description));

export const problemText = (p: Problem, q: TestQuestion) => p === 'long' || p === 'longAnswer' || p === 'longMore' ? tooLong(p, q) : ({
  empty: tr('No text or image', 'Нет текста и фото'), missing: tr(`Photo not found: ${q.missing}`, `Фото не найдено: ${q.missing}`),
  few: tr('Fewer than 2 answers', 'Меньше двух вариантов'), blank: tr('Empty answer', 'Пустой вариант'), noPhoto: tr('Answer without an image', 'Вариант без фото'),
  same: q.photos ? tr('Repeated images', 'Фото повторяются') : tr('Repeated answers', 'Варианты повторяются'), none: tr('No correct answer', 'Нет верного варианта'), all: tr('No wrong answer', 'Нет неверного варианта'),
})[p];
