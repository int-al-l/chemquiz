---
title: Cards and questions with AI
summary: Make a quiz from notes, review answers and find prompts for external AI chats.
words: chatgpt, claude, gemini, prompt, ai, generate, make questions, gpt, llm, assistant, deepseek
---

## Built-in assistant {#assistant}

If AI is enabled, sign in and look for the **AI assistant** tab on the right edge of the screen. On a phone it reads **AI**. Ask for an explanation or practise one question at a time. Choose **Make a quiz from this answer** to use a reply as study material.

1. In the Library, press **Create** or **+** and choose **Quiz with AI**. In an existing quiz, press **Add questions with AI** in the editor.
2. Enter a topic or paste your notes. For example, “Identify chemical elements by photo” automatically selects **In questions** under **Photos**. Choose **In answers** to have players match a name to a photo, or **None** for text only.
3. Choose 1 to 10 questions and a difficulty, then press **Generate questions**.
4. Review the photos, answers and explanations. Uncheck any questions to skip and confirm. You can edit each question afterwards.

In your results, open a text question and press **Ask AI to explain**. Review the message and send it. Reloading the page clears your chat.

## Checking photos from the web {#photo-search}

The assistant checks the OdanQuiz collection first. It looks for missing photos on Wikimedia Commons via Wikipedia, then on Openverse. DeepSeek uses short subject names for these searches.

A search can turn up a similar-looking object. Tap a photo to enlarge it and check it against the caption and the correct answer. Open **Photo sources** under the question to see the author, license and source link. Use **Original** to visit the original photo page when available.

To compare a photo with other pictures of the same subject, press **Check in Google Images**. The search opens in a new tab.

Web photos in the draft are temporary. When you confirm, only photos in the selected questions are saved. If the previews have expired, choose **Change topic or regenerate**, then **Generate again**. If there are too few matching photos, choose fewer questions or change the topic.

## Import from an external chat {#external}

An AI chat can turn notes, an article or a photo of a page into a ready table. The site reads its reply without any editing.

1. Open {import} in a [deck](import-deck) or a [quiz](import-quiz) and press {copyPrompt}. The same prompts are below.
2. Paste the prompt into an AI chat. Write the topic, how many cards or questions you need and the level, and attach your notes or photos if you have them.
3. Download the file or copy the whole reply.
4. Go back to the {import} window: press {file} or paste the reply.
5. Check every card and every answer: AI can be wrong.

## Prompt for cards {#deck-prompt}

```
%deckPrompt%
```

## Prompt for a quiz {#quiz-prompt}

```
%quizPrompt%
```

The prompt is in the language of the site. The AI writes the cards and questions in the language of your topic.

## Ask AI about the site {#ask}

This help center has a version for AI. Give the link to a chat and ask your question:

```
Read https://quiz.odanchem.org/help/en/llms-full.txt and answer from it: how do I host a game for a class?
```

The **Copy for AI** button at the top of each article copies its text, in case the chat cannot open links.

## Element photo credits {#photos}

Photos from Wikimedia Commons were converted to WebP.

%elementPhotos%
