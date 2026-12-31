import type {TestQuestion} from './test.ts';

export const AI_MAX_TOPIC = 6000, AI_MAX_QUESTIONS = 10;
export const AI_MAX_MESSAGES = 11, AI_MAX_MESSAGE = 4000, AI_TIMEOUT_MS = 90_000;
export interface AiMessage {role: 'user' | 'assistant'; content: string}
export interface AiQuizRequest {topic: string; count: number; level: 'easy' | 'medium' | 'hard'}
export interface AiDraft {name: string; questions: TestQuestion[]}
