import type {Card, Question} from './quiz.ts';

export type ReviewCard = Pick<Card, 'name' | 'images' | 'description' | 'lesson'>;
export type SavedQuestion = Pick<Question, 'kind' | 'prompt' | 'correct'> & {
  options: {text?: string; image?: string; card?: ReviewCard}[];
};
export interface GameSummary {
  id: number; title: string; at: number; players: number; place: number | null;
  total: number | null; right: number | null;
}
export interface GameReview extends GameSummary {
  questions: SavedQuestion[];
  choices: (number | null)[];
}
