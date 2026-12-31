import type {TestQuestion} from './test.ts';

export const AI_MAX_TOPIC = 6000, AI_MAX_QUESTIONS = 10;
export const AI_MAX_MESSAGES = 11, AI_MAX_MESSAGE = 4000, AI_TIMEOUT_MS = 90_000;
export interface AiMessage {role: 'user' | 'assistant'; content: string}
export type AiPhotos = 'none' | 'question' | 'answers';
export interface AiQuizRequest {topic: string; count: number; level: 'easy' | 'medium' | 'hard'; photos?: AiPhotos}
export interface AiPhotoCredit {
  source: string; author: string; license: string; licenseUrl: string;
  query: string; provider: 'google' | 'wikipedia' | 'openverse'; original?: string;
}
export interface AiDraft {name: string; questions: TestQuestion[]; webPhotos?: Record<string, AiPhotoCredit>}

// The selector can override the suggestion. Match whole words so that photosynthesis stays a text topic.
export function suggestedPhotos(topic: string): AiPhotos {
  const words = topic.toLowerCase().match(/\p{L}+/gu) ?? [];
  const i = words.findIndex(w => /^(?:фото|фотографи[а-я]+|картинк[а-я]+|картинок|изображени[а-я]+|снимок|снимк[а-я]+|photos?|photographs?|pictures?|images?)$/.test(w));
  if (i < 0) return 'none';
  const before = words.slice(Math.max(0, i - 4), i).join(' '), after = words.slice(i + 1, i + 5).join(' ');
  if (/(^| )(без|никаких|no|without|without any)$/.test(before)) return 'none';
  if (/(^| )(по|by|from|from a|from the)$/.test(before)) return 'question';
  const pick = /(^| )(выбери(те)?|найди(те)?|choose|find|pick)( the)?( верн[а-я]+| правильн[а-я]+| correct)?$/;
  const answers = /(^| )(ответ[а-я]*|вариант[а-я]*|answers?|options?|choices?)( в виде| это| as| with)?$/;
  if (pick.test(before) || answers.test(before) || /^(в |как |в качестве )?(вариант|ответ)/.test(after) ||
      /^(as |in )?(the )?(answer|option|choice)/.test(after)) return 'answers';
  return 'question';
}
