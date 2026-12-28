---
title: Create a quiz
summary: Your own questions and options, several correct answers, a quiz from a deck.
words: some questions are not in the game, find a question, time per question, merge quizzes, copy a question, test, questions, options, correct answer, multiple answers, explanation, draft, preview
---

1. Open {library} → {quizzes} and press {createQuiz} → {blankQuiz}.
2. Type a name and a question. You can add an image to the question or use only an image.
3. Fill in the options and tick the correct ones.
4. Press {add} to go on to the next question.

![Quiz editor: the list of questions on the left, a question with options and ticks on the right](pic:quiz-editor)

A quiz saves itself. You see {saved} at the top.

## Rules for a question {#rules}

- 2 to 6 options, all different.
- At least one correct and at least one wrong.
- Options are either all text or all photos: use the {text} | {images} switch.
- If several options are correct, an answer counts only when all of them are chosen and nothing else.
- When someone plays [on their own](play), options are shuffled. In a [hosted game](host-game) they stay in your order, unless the host decides otherwise.
- Paste options as a list: copy a column and paste it into the first option. Mark the correct one with a star: `*Hydrochloric`.
- Drag a photo from a folder right onto the question or an option. You can also drag options to change places.

{explanation} is shown after the answer: say why it is correct or add a link. An option's {description} appears on the big screen when the host goes over the question.

{ownTime} is useful for problems: 90 seconds, for example, instead of the usual 20. It can be from 5 to 300. [{closeup}](create-deck#closeup) in the photo window enlarges a detail.

A quiz can have up to 200 questions. An explanation can be up to 500 characters long, an option's description up to 200. With more than 20 questions there is a {search} field above the list: it looks at questions and at options.

## Questions from other quizzes {#from-quizzes}

Press {import}, then {takeFromQuizzes} or {takeFromDecks}. Tick the questions you need, and they go to the end of the quiz. If you added the wrong ones, press {takeAway} right away.

## Draft and questions with errors {#draft}

A quiz is marked {draft} while it has no name or no finished question. A draft cannot be played or shown to others.

If only some of the questions are finished, you can play: the others are left out. Before the game you see how many, and the **Fix** link opens the editor. Other people do not see unfinished questions. Each question shows what is wrong, for example "No correct answer".

{preview} shows the quiz as a player sees it. The result is not recorded.

## Quiz from a deck {#from-decks}

1. Press {createQuiz} → {fromDecks} and choose one or more decks. Or open the **…** menu of your deck and press {deckToQuiz}.
2. Choose what the question shows: {byPhoto}, {byDescription} or {byName}.
3. Choose the number of questions and create the quiz.

![Quiz from a deck: three kinds of question and an example](pic:quiz-from-deck)

| Kind of question | What the player sees | Options |
|---|---|---|
| {byPhoto} | The card's photo | Names |
| {byDescription} | The card's description | Names |
| {byName} | The card's name | Photos |

One card gives one question. The three wrong options come from the same deck. Cards without the needed field are skipped. The finished quiz does not depend on the deck: if you change the deck, the quiz stays the same. A quiz made from a deck of a group goes to that group right away.

## Other ways {#other-ways}

You can [import](import-quiz) a ready test from text or a table, or [draft the questions with AI](import-ai). A finished quiz can be [turned into a deck](create-deck#from-quiz) to study.
