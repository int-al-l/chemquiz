// Decisions about quizzes and game results that are still open. Each one is changed only here.

/** After a question the board waits for Next. A number above 0 also moves the game on by itself after so many seconds. */
export const RESULT_SECONDS = 0;
/** false: places and points are shown only at the end. true: a player also sees them on the phone after every question. */
export const POINTS_BETWEEN = false;
/** The field Description under every answer in the quiz editor. */
export const ANSWER_DESCRIPTIONS = true;
/** Characters. */
export const TEXT = {question: 200, answer: 80, description: 200, explanation: 500};
