// A quiz made from the questions of a finished game: the ones that went badly are asked again.
import {MAX_TEST_QUESTIONS, problemOf, testAnswer, testQuestion} from './test.ts';
import type {TestQuestion} from './test.ts';
import type {Participant, SavedQuestion} from './history.ts';
import {isRight} from './test.ts';
import {TEXT} from './proposals.ts';

/** Questions that at least a third of the players did not answer right, in the order of the game. */
export const HARD = 2 / 3;
export const hardOnes = (questions: SavedQuestion[], roster: Participant[]) => (roster.length ? questions.filter((q, i) => roster.filter((p) => isRight(q.correct, p.choices[i])).length < roster.length * HARD) : []);

/** `ask` puts words under a photo without a question, and «Find» before a name. */
export function toQuiz(questions: SavedQuestion[], ask: {what: string; find: (name: string) => string}, id: () => string): TestQuestion[] {
  return questions.slice(0, MAX_TEST_QUESTIONS).map((q) => {
    const right = [q.correct].flat(), photos = q.options.every((o) => o.image && !o.text), text = q.prompt.text ?? '';
    return testQuestion({
      id: id(), photos, image: q.prompt.image ?? '', explanation: q.explanation ?? '',
      text: (q.kind === 'find' && photos ? ask.find(text) : text || (q.prompt.image ? ask.what : '')).slice(0, TEXT.question),
      answers: q.options.map((o, i) => testAnswer({text: photos ? '' : (o.text ?? '').slice(0, TEXT.answer), image: photos ? o.image! : '', ok: right.includes(i),
        // Under a photo stands its name, under a word what it means.
        description: (photos ? o.card?.name : q.kind === 'test' ? o.card?.description : '')?.slice(0, TEXT.description) ?? ''})),
    });
  }).filter((q) => !problemOf(q));
}
