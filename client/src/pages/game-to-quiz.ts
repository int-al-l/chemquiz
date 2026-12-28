// Questions of a finished game that went badly become a quiz of their own: for the host those that were hard for the players, for a player their own mistakes.
import {toQuiz} from '../../../shared/fromGame.ts';
import type {SavedQuestion} from '../../../shared/history.ts';
import {TEST_NAME} from '../../../shared/test.ts';
import {api, newId} from '../api.ts';
import {tr} from '../i18n.tsx';

export const asQuiz = (questions: SavedQuestion[]) => toQuiz(questions, {what: tr('What is this?', 'Что это?'), find: (n) => tr(`Find: ${n}`, `Найдите: ${n}`)}, newId);
/** `mark` stands after the name of the game. Gives the id of the quiz. */
export async function gameToQuiz(name: string, mark: string, questions: SavedQuestion[]) {
  const title = name.length + mark.length + 3 > TEST_NAME ? `${name.slice(0, TEST_NAME - mark.length - 4).trimEnd()}… (${mark})` : `${name} (${mark})`;
  return (await api<{id: string}>('/api/tests', 'POST', {name: title, questions: asQuiz(questions)})).id;
}
