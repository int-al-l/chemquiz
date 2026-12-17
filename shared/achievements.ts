/** Every achievement opens one avatar. `avatar` is the id in client/src/avatars.json. */
export const ACHIEVEMENTS = [
  {key: 'welcome', avatar: 15, name: 'Welcome', text: 'Sign in', need: 1},
  {key: 'game', avatar: 18, name: 'First game', text: 'Finish a multiplayer game', need: 1},
  {key: 'win', avatar: 13, name: 'First win', text: 'Win a game, 3+ players', need: 1},
  {key: 'host', avatar: 16, name: 'Host', text: 'Host a game, 3+ players', need: 1},
  {key: 'perfect', avatar: 20, name: 'Perfect quiz', text: '10 questions, no mistakes', need: 1},
  {key: 'author', avatar: 19, name: 'Deck author', text: 'Create a deck with 10 cards', need: 10},
  {key: 'week', avatar: 17, name: 'Full week', text: 'Study 7 days in a row', need: 7},
  {key: 'cards', avatar: 14, name: '100 cards', text: 'Learn 100 cards', need: 100},
  {key: 'champion', avatar: 12, name: 'Champion', text: 'Win 10 games, 3+ players', need: 10},
] as const;
export type AchievementKey = (typeof ACHIEVEMENTS)[number]['key'];
export const PERFECT_QUESTIONS = 10;
export const MIN_PLAYERS = 3;
