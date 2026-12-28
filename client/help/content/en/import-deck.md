---
title: Import cards
summary: Add a list to a deck from text, a table, Anki or Quizlet.
words: upload, load, excel, xlsx, csv, txt, anki, apkg, quizlet, table, list, word, paste, format
---

1. Open the deck editor and press {import}.
2. Paste text into the field or press {file}.
3. Check the cards in the list next to it.
4. Press **Add … cards**.

A shorter way: copy rows from a table and paste them right in the editor, into a card or anywhere on the page. You can also drop a file on the page. The import window opens by itself.

![Importing cards: pasted text on the left, ready cards on the right](pic:import-deck)

## Format {#format}

One line is one card. The columns are: name, description, photo. The photo is optional.

```
Extraction	Separating a substance from a mixture with a solvent
Sublimation	Turning from a solid into a gas without becoming a liquid
```

- Columns are separated by a tab, as when you copy from Excel. A semicolon, a comma, a dash, a colon, an arrow or an equals sign also works: `dog = собака`.
- Several lines work too: the name, its description below, an empty line between cards. Or with labels `Term:` and `Definition:`, `Q:` and `A:`.
- A row with column names is optional. With it, columns can be in any order.
- Does the description come before the name? Press {swapColumns} above the list of cards.
- The site skips row numbers and a title above the table.
- You can paste the whole answer of an AI chat: the words around the table are skipped. [Ready prompt](import-ai)

## Files {#files}

| From | What to do |
|---|---|
| Excel, Google Sheets | An `.xlsx` file, the first sheet is read. Or copy the cells and paste them |
| Text, CSV, Markdown | `.txt`, `.csv` and `.md` files |
| Anki | An `.apkg` or `.colpkg` file together with photos: up to 200 MB and 1000 cards |
| Quizlet | In your own set, copy the text with the export button and paste it. Quizlet does not give the photos |
| Word | A `.docx` file: its text, tables and photos are read |
| PDF, a presentation, old Word `.doc` | Copy the text and paste it: the files themselves are not read |
| A photo of a page or of notes | Send the photo to an AI chat with the [prompt](import-ai): the site itself does not read text from photos |
| Old Excel `.xls`, OpenOffice `.ods` | Save as `.xlsx` |

Progress, sound and card styling are not transferred from Anki.

## Photos {#photos}

- In an `.xlsx` file, put photos right in the cells of the third column.
- Or give a direct link to an image in that column: `png`, `jpg`, `webp` or `gif`, up to 5 MB.
- For several photos of one card add the columns `Photo 2`, `Photo 3` and so on, up to 10.
- If a photo did not load, the card is marked. Replace the photo or try again.

## Importing again {#repeat}

You can add rows to your table and import it again. Cards that are already in the deck are not added twice. If a card's description or photo has changed, the site shows both versions and asks what to do: update, add as new or skip. An updated card keeps its study progress.
