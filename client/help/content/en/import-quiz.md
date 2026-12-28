---
title: Import questions
summary: Load a ready test from text, a table, Kahoot or Quizizz.
words: moodle, gift, upload test, word, docx, answer 1 correct, kahoot, quizizz, table, list of questions, format, asterisk, correct answer
---

1. Open the quiz editor and press {import}.
2. Paste the text of the test, or press {file} and choose a table or a Word document.
3. Check the questions on the right. If a correct option is missing, tick it right here.
4. Press **Add … questions**.

![Importing questions: the text of a test on the left, questions on the right, one still needs a correct option](pic:import-quiz)

## Plain text {#text}

A test copied from Word works, and so does the `.docx` file itself. Photos come from the file too: each one goes to its question or option.

```
1. What is the formula of water?
a) *H₂O
b) CO₂
c) O₂

2. What do you filter with?
a) A flask
b) A funnel
c) A beaker
Answer: b
```

The simplest way works too, without numbers and letters. Leave an empty line between questions:

```
What is the formula of water?
*H₂O
CO₂
O₂

What do you filter with?
A flask
*A funnel
A beaker
```

Extra empty lines, spaces and indents are fine, and a title of the test is skipped. If your text has an empty line after every line, end the questions with "?" or number them: this shows where the next one begins.

You can mark the correct option in any of these ways:

- an asterisk before the option: `*H₂O`;
- a word after the option: `H₂O — correct`, `CO₂ — incorrect`, `Answer 1 — correct`;
- a line `Answer: b`, `Correct: 2` or `Correct answer: A funnel`;
- a key at the end of the test: `1-a, 2-b` or a table with numbers and letters;
- a `✅` or a ticked box `[x]`;
- in a Word file, a color, underlining or bold type.

A Moodle question bank in the GIFT format works too. You can paste the whole answer of an AI chat or choose it as an `.md` file. For a paper test, take a photo and send it to an AI chat with the [prompt](import-ai): the site itself does not read text from photos.

Mark only the correct options. You do not have to write "incorrect" next to the others.

## Table {#table}

An `.xlsx` or `.csv` file, or cells copied from a table. The columns are:

| Question | Photo | Explanation | Answer 1 | Answer 2 | Answer 3 |
|---|---|---|---|---|---|
| What is the formula of water? | | Two hydrogen atoms and one oxygen atom | *H₂O | CO₂ | O₂ |
| Which are noble gases? | | | *He | *Ne | O₂ |

Put `*` before every correct option. Words work too: `H₂O — correct`, a `Correct answer` column with the number, letter or text of the option, or column names such as `Answer 1 — correct`. Use 2 to 6 options. Tables made for Kahoot and Quizizz work without changes, with the time of every question. In your own table, use a `Seconds` column for it.

## Good to know {#notes}

- Questions with errors are added too. Fix them in the editor: until then [they are left out of games](create-quiz#draft).
- A question with more than six options is not added.
- Questions that are already in the quiz are not added twice.
- If you loaded the wrong thing, press {takeAway} at the bottom right after the import.
- If you closed the window by accident, press {undo} at the bottom: the text you pasted comes back.
- Questions from your quizzes and decks are added in the same window: {takeFromQuizzes} and {takeFromDecks}.
- Options can be photos: put pictures into the option columns of an `.xlsx` file or write direct links there. Put `*` in the same cell for the correct one.
- An option's description goes into the column `About answer 1`, `About answer 2` and so on.
- A table [downloaded from the site](export) can be imported back in full, with its photos.
- Anki files cannot be loaded into a quiz. Import them into a deck and make a quiz from it.
