import type {Card, Question} from './quiz.ts';
import type {Choice} from './test.ts';

export type ReviewCard = Pick<Card, 'name' | 'images' | 'description' | 'lesson'>;
export interface SavedQuestion {
  kind: Question['kind'] | 'test'; prompt: Question['prompt'];
  /** A list in quizzes, one number in games with cards. */
  correct: Choice;
  explanation?: string;
  options: {text?: string; image?: string; card?: ReviewCard}[];
}
export interface GameSummary {
  id: number; title: string; at: number; players: number; place: number | null;
  total: number | null; right: number | null;
}
export interface GameReview extends GameSummary {
  questions: SavedQuestion[];
  choices: (Choice | null)[];
}

/** Room identities only. Account ids and reconnection tokens are never archived here. */
export interface Participant {
  name: string;
  avatar: number;
  avatarNumber?: number;
  choices: (Choice | null)[];
}
export interface HostReview extends GameSummary {
  questions: SavedQuestion[];
  roster: Participant[];
}
