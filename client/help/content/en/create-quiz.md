---
title: Create a quiz
summary: Your own questions and options, several correct answers, a quiz from a deck.
words: wrong answers, distractors, similar, gap instead of the name, some questions are not in the game, find a question, time per question, merge quizzes, copy a question, test, questions, options, correct answer, multiple answers, explanation, draft, preview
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

{ownTime} is useful for problems: 90 seconds, for example, instead of the usual 20. It can be from 5 to 300. [{closeup}](create-deck#closeup) enlarges a detail: for the question's photo this button stands under it, for a photo option it is the magnifier in the corner.

A quiz can have up to 200 questions. A question can be up to 500 characters long, an option up to 80, an explanation up to 500, an option's description up to 200. With more than 20 questions there is a {search} field above the list: it looks at questions and at options.

## Questions from other quizzes {#from-quizzes}

Press {import}, then {takeFromQuizzes} or {takeFromDecks}. Tick the questions you need, and they go to the end of the quiz. If you added the wrong ones, press {takeAway} right away.

## Draft and questions with errors {#draft}

A quiz is marked {draft} while it has no name or no finished question. A draft cannot be played or shown to others.

If only some of the questions are finished, you can play: the others are left out. Before the game you see how many, and the **Fix** link opens the editor. Other people do not see unfinished questions. Each question shows what is wrong, for example "No correct answer".

{preview} shows the quiz as a player sees it. The result is not recorded.

## Quiz from a deck {#from-decks}

1. Press {createQuiz} → {fromDecks} and choose one or more decks. Or open the **…** menu of your deck and press {deckToQuiz}.
2. If you do not need all the cards, press {chooseCards} and keep the ones you need or take a few at random.
3. Tick what the questions show. You can tick several kinds: they take turns.
4. Check the questions and create the quiz. On a computer you see them on the right, on a phone press {next}.

![Quiz from a deck: four kinds of question, two of them ticked, and an example of a finished question](pic:quiz-from-deck)

| Kind of question | What the player sees | Options |
|---|---|---|
| {byPhoto} | The card's photo | Names |
| {byDescription} | The card's description | Names |
| {byAbout} | The card's name | Descriptions |
| {byName} | The card's name | Photos |

The number next to each kind shows how many cards it fits. One card gives one question.

### Wrong options {#wrong}

They come from the same deck. {similar} picks cards that are easy to confuse: for a two-neck flask, a three-neck one. {random} takes any. A question can have from 3 to 6 options.

- Press a wrong option to take another one or to write your own: {ownAnswer}.
- The cross removes the whole question.

### The name in the description {#gap}

If a description contains the card's name, there will be a gap `______` in its place, otherwise the answer would be right in the question.

The finished quiz does not depend on the deck: if you change the deck, the quiz stays the same. A quiz made from a deck of a group goes to that group right away.

## Other ways {#other-ways}

You can [import](import-quiz) a ready test from text or a table, or [draft the questions with AI](import-ai). A finished quiz can be [turned into a deck](create-deck#from-quiz) to study.
