// Decisions about quizzes and game results that are still open. Each one is changed only here.

/** After a question the board waits for Next. A number above 0 also moves the game on by itself after so many seconds. */
export const RESULT_SECONDS = 0;
/** false: places and points are shown only at the end. true: a player also sees them on the phone after every question. */
export const POINTS_BETWEEN = false;
/** The field Description under every answer in the quiz editor. */
export const ANSWER_DESCRIPTIONS = true;
/** Characters. */
export const TEXT = {question: 200, answer: 80, description: 200, explanation: 500};

/** The end of a multiplayer game on the big screen: tubes, then the leaderboard. */
export const FINAL = {
  /** What a full tube of the leaderboard means: the points of the winner, or of the best player on the page. */
  fullTube: 'winner' as 'winner' | 'page',
  /** The pages of the leaderboard turn by themselves, in a circle. */
  pageSeconds: 8,
  /** true: 100 players make pages of 34, 33 and 33. false: 48, 48 and 4. */
  evenPages: true,
  /** The Leaderboard button skips the tubes. */
  leaderboardButton: false,
  /** The tube of the winner glows. */
  winnerGlow: true,
  /** The tubes take this long for one question, and no longer than this for the whole game. */
  questionSeconds: 1.15, tubesSeconds: 14,
};
