import books from '../data/tb-quizzes.json' with {type: 'json'};
import {finished, testAnswer, testQuestion} from '../shared/test.ts';

function catalog(lang: 'ru' | 'en') {
  return new Map([...books].sort((a,b) => a.id.localeCompare(b.id)).map(book => {
    const questions = book.questions.map(item => {
      const [text, ...fields] = item[lang];
      const explanation = fields.pop()!;
      return testQuestion({id: item.id, text, image: 'image' in item ? item.image : '', explanation,
        answers: fields.map((answer, i) => testAnswer({text: answer, ok: item.correct.includes(i)}))});
    });
    if (!book[lang] || finished(questions).length !== questions.length) throw new Error('Invalid safety quiz: ' + book.id);
    return [book.id, {id: book.id, name: book[lang], owner_id: null, author: 'OdanQuiz', source_id: null,
      public: 1, ready: 1, total: questions.length, good: questions.length, questions: JSON.stringify(questions),
      updated_at: 0, group_id: null, deleted: 0, edited_by: null, edited: 0, counted: 1, folder: lang === 'ru' ? 'ТБ' : 'Lab safety'}] as const;
  }));
}
export const safetyQuizzes = {ru: catalog('ru'), en: catalog('en')};
/** Ready folders of quizzes in Explore. A folder is saved as a whole and has its own number of saves. */
export const quizFolders = [{id: 'lab-safety', name: {ru: 'ТБ', en: 'Lab safety'}, quizzes: [...safetyQuizzes.en.keys()]}];
