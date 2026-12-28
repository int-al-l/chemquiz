// Prompts for an AI chat: it makes a table that the import windows read without changes.
import {TEXT} from '../../shared/proposals.ts';
import {MAX_ANSWERS, MAX_TEST_QUESTIONS, MIN_ANSWERS} from '../../shared/test.ts';

type Tr = (en: string, ru: string) => string;
const start = (tr: Tr, what: string) => tr(`You need the topic, the number of ${what} and the level. If anything is missing, ask me first. If I attach material, use only what it says. Write in the language of the topic or the material.`,
  `Тебе нужны тема, количество ${what} и уровень. Если чего-то не хватает, сначала спроси меня. Если я приложил материал, бери сведения только из него. Пиши на языке темы или материала.`);
const photo = (tr: Tr) => tr('Photo: if I attach images, insert each one into the cell of this column in the matching row. If I give you direct links, write them there. Pictures of pages with text are material, do not insert them. Otherwise leave it empty. Do not search for, create or make up photos. If you cannot insert images into the file, tell me.',
  'Фото: если я приложил фото, вставь каждое в ячейку этого столбца в подходящей строке. Если я дал прямые ссылки, впиши их. Снимки страниц с текстом — это материал, их не вставляй. Иначе оставь пустым. Не ищи, не создавай и не придумывай фото. Если не можешь вставить фото в файл, скажи мне об этом.');
const end = (tr: Tr) => tr(`- Write chemical formulas with Unicode characters: H₂O, SO₄²⁻.
- Check the facts. If you are not sure about a row, leave it out and tell me.

Result: an .xlsx file with one sheet, the column names in the first row exactly as above, no merged cells and no empty rows. If you cannot create files, give me CSV in one code block: commas between cells, every cell in double quotes.`,
`- Химические формулы пиши символами Unicode: H₂O, SO₄²⁻.
- Проверь факты. Если не уверен в строке, не добавляй её и скажи мне об этом.

Результат: файл .xlsx с одним листом, в первой строке названия столбцов точно как выше, без объединённых ячеек и пустых строк. Если не можешь создать файл, дай CSV одним блоком кода: ячейки через запятую, каждая в двойных кавычках.`);

export const deckPrompt = (tr: Tr) => `${tr('Make a table of flashcards for the OdanQuiz website.', 'Составь таблицу с карточками для сайта OdanQuiz.')}

${start(tr, tr('cards', 'карточек'))}

${tr(`One row is one card. Columns, in this order:
1. Name: a term or the name of an object, up to 200 characters. Names must not repeat.
2. Description: a short and exact definition, one or two sentences, without the name itself.
3. ${photo(tr)}`, `Одна строка — одна карточка. Столбцы в таком порядке:
1. Название: термин или имя предмета, до 200 знаков. Названия не повторяются.
2. Описание: краткое точное определение, одно-два предложения, без самого названия.
3. ${photo(tr)}`)}

${tr('Rules:', 'Правила:')}
${tr('- No more than 1000 cards.', '- Не больше 1000 карточек.')}
${end(tr)}`;

export const quizPrompt = (tr: Tr) => {
  const names = Array.from({length: MAX_ANSWERS}, (_, i) => tr(`Answer ${i + 1}`, `Вариант ${i + 1}`)).join(', ');
  return `${tr('Make a table with quiz questions for the OdanQuiz website.', 'Составь таблицу с вопросами квиза для сайта OdanQuiz.')}

${start(tr, tr('questions', 'вопросов'))}

${tr(`One row is one question. Columns, in this order:
1. Question: up to ${TEXT.question} characters.
2. ${photo(tr)}
3. Explanation: why the answer is correct, up to ${TEXT.explanation} characters. It is shown after the answer.
4. ${names}: one answer in each column, up to ${TEXT.answer} characters. Leave the extra columns empty.`, `Одна строка — один вопрос. Столбцы в таком порядке:
1. Вопрос: до ${TEXT.question} знаков.
2. ${photo(tr)}
3. Пояснение: почему ответ верный, до ${TEXT.explanation} знаков. Его показывают после ответа.
4. ${names}: по одному варианту в столбце, до ${TEXT.answer} знаков. Лишние столбцы оставь пустыми.`)}

${tr(`Rules:
- Put * right before every correct answer, for example *H₂O. Do not put * anywhere else.
- From ${MIN_ANSWERS} to ${MAX_ANSWERS} answers in a question, at least one correct and at least one wrong. Answers must not repeat.
- Wrong answers must be plausible and about as long as the correct one.
- Do not number the answers and do not use “all of the above”: the website shuffles them.
- No more than ${MAX_TEST_QUESTIONS} questions.`, `Правила:
- Перед каждым верным вариантом поставь *, например *H₂O. Больше нигде * не ставь.
- В вопросе от ${MIN_ANSWERS} до ${MAX_ANSWERS} вариантов, хотя бы один верный и хотя бы один неверный. Варианты не повторяются.
- Неверные варианты должны быть правдоподобными и примерно той же длины, что и верный.
- Не нумеруй варианты и не пиши «всё перечисленное»: сайт их перемешивает.
- Не больше ${MAX_TEST_QUESTIONS} вопросов.`)}
${end(tr)}`;
};
