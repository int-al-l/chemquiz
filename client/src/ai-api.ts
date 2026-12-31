import {AI_TIMEOUT_MS} from '../../shared/ai.ts';
import type {TestQuestion} from '../../shared/test.ts';
import {api, ApiError} from './api.ts';
import {tr} from './i18n.tsx';

export const askAi = <T>(path: string, body: unknown, signal: AbortSignal, expectedUser: number) =>
  api<T>(path, 'POST', body, {signal, expectedUser, timeout: AI_TIMEOUT_MS + 5000});

// A draft can reuse one photo in several questions. Only keep the pictures that survived review.
export async function keepAiPhotos(questions: TestQuestion[], signal: AbortSignal, expectedUser: number) {
  const used = questions.flatMap(q => [q.image, ...(q.photos ? q.answers.map(a => a.image) : [])]);
  const images = [...new Set(used.filter(src => src.startsWith('/api/ai/photos/')))];
  if (!images.length) return questions;
  const {images: kept} = await api<{images: Record<string, string>}>('/api/ai/photos', 'POST', {images}, {signal, expectedUser});
  if (images.some(src => !kept?.[src]?.startsWith('/uploads/'))) throw Error('Something went wrong');
  return questions.map(q => ({...q, image: kept[q.image] ?? q.image,
    answers: q.photos ? q.answers.map(a => ({...a, image: kept[a.image] ?? a.image})) : q.answers}));
}

export function aiError(e: unknown) {
  const status = e instanceof ApiError ? e.status : undefined;
  if (status === 401) return tr('Sign in again to use AI.', 'Войдите снова, чтобы пользоваться ИИ.');
  if (status === 422) return tr('Not enough matching photos. Try another topic or fewer questions.', 'Не хватает подходящих фото. Измените тему или уменьшите число вопросов.');
  if (status === 429) return tr('The model is busy. Try again in a moment.', 'Модель занята. Попробуйте чуть позже.');
  if (status === 400 || status === 413) return tr('Check the length of your text.', 'Проверьте длину текста.');
  return tr('Could not get an answer. Try again.', 'Не удалось получить ответ от модели. Попробуйте ещё раз.');
}
