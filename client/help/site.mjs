// Адрес сайта, порядок статей и надписи самих страниц справки.
export const origin = 'https://quiz.odanchem.org'
export const base = '/help'
export const langs = ['ru', 'en']

// Раздел: значок, цвет плитки, название, статьи по порядку. Имя статьи = имя файла в content/<язык>/.
export const sections = [
  { icon: 'flag', tone: 'amber', title: ['Начало', 'Getting started'], pages: ['start', 'account', 'profile', 'levels'] },
  { icon: 'deck', tone: 'blue', title: ['Библиотека', 'Library'], pages: ['library', 'create-deck', 'create-quiz', 'folders', 'share', 'export'] },
  { icon: 'import', tone: 'blue', title: ['Импорт', 'Import'], pages: ['import-deck', 'import-quiz', 'import-ai'] },
  { icon: 'book', tone: 'amber', title: ['Учить и играть', 'Study and play'], pages: ['study', 'new-cards', 'play'] },
  { icon: 'group', tone: 'green', title: ['Мультиплейер', 'Multiplayer'], pages: ['join-game', 'host-game', 'game-history', 'va-bank'] },
  { icon: 'cap', tone: 'green', title: ['Группы и классы', 'Groups and classes'], pages: ['groups', 'group-materials', 'roles', 'class-progress'] },
  { icon: 'alert', tone: 'red', title: ['Проблемы', 'Troubleshooting'], pages: ['trouble'] },
]

// «Читайте также» внизу статьи.
export const related = {
  start: ['library', 'study', 'join-game'], account: ['profile', 'trouble'], profile: ['levels', 'game-history'], levels: ['study', 'profile'],
  library: ['share', 'folders', 'new-cards'], 'create-deck': ['import-deck', 'import-ai', 'share'], 'create-quiz': ['import-quiz', 'host-game', 'share'],
  folders: ['library', 'new-cards'], share: ['group-materials', 'library'], export: ['import-deck', 'game-history'],
  'import-deck': ['import-ai', 'create-deck'], 'import-quiz': ['import-ai', 'create-quiz'], 'import-ai': ['import-deck', 'import-quiz'],
  study: ['new-cards', 'levels', 'play'], 'new-cards': ['study', 'folders'], play: ['study', 'host-game'],
  'join-game': ['host-game', 'trouble'], 'host-game': ['join-game', 'create-quiz', 'game-history'], 'game-history': ['host-game', 'class-progress'], 'va-bank': ['host-game'],
  groups: ['roles', 'group-materials', 'class-progress'], 'group-materials': ['roles', 'share'], roles: ['groups', 'group-materials'], 'class-progress': ['groups', 'game-history'],
  trouble: ['account', 'join-game'],
}

// Надписи страниц справки.
export const ui = {
  ru: {
    name: 'Справка OdanQuiz', help: 'Справка', hero: 'Как пользоваться OdanQuiz', search: 'Поиск по справке', none: 'Ничего не найдено', open: 'Открыть сайт',
    menu: 'Все статьи', here: 'На этой странице', also: 'Читайте также', copy: 'Скопировать для ИИ', copied: 'Скопировано', close: 'Закрыть', lang: 'Язык',
    description: 'Как пользоваться OdanQuiz: карточки, квизы, обучение, мультиплейер, группы и классы, импорт из Excel, Word, Anki и Quizlet.',
  },
  en: {
    name: 'OdanQuiz Help', help: 'Help', hero: 'How to use OdanQuiz', search: 'Search help', none: 'Nothing found', open: 'Open the site',
    menu: 'All articles', here: 'On this page', also: 'Read next', copy: 'Copy for AI', copied: 'Copied', close: 'Close', lang: 'Language',
    description: 'How to use OdanQuiz: flashcards, quizzes, study, live multiplayer, groups and classes, import from Excel, Word, Anki and Quizlet.',
  },
}

// Что о сайте должна знать нейросеть. Попадает в llms.txt и в начало llms-full.txt.
export const forAI = {
  about: 'OdanQuiz is a website for flashcards and quizzes with spaced repetition (FSRS), solo games, live multiplayer on a big screen, and groups and classes. Interface languages: Russian and English.',
  rules: [
    'The site itself is a JavaScript app: without scripts its pages are empty. This help is plain HTML and Markdown. Read these pages instead of the app pages.',
    'Every article has a Markdown copy: replace `.html` with `.md` in its address. The whole help in one file: `/help/ru/llms-full.txt` (Russian) and `/help/en/llms-full.txt` (English).',
    'Answer in the language of the person. Button names differ between languages: take the names from the articles in the same language.',
    'A deck is a set of cards (name, description, image) and can be studied. A quiz is a set of questions with the author\'s own options and cannot be studied, only played.',
    'Limits: a deck holds up to 2000 cards, a card up to 10 photos, a quiz up to 200 questions with 2 to 6 answers each.',
    'There is no documented public API. To make cards or questions for a person, reply with one table in the import format and tell them to paste it into the Import window of the deck or quiz editor.',
    'Deck table columns: Name | Description | Photo. Quiz table columns: Question | Photo | Explanation | Answer 1 ... Answer 6, with `*` before every correct answer (the words "correct" and "верно" after an answer are understood too), 2 to 6 answers. Leave Photo empty unless there is a direct link to an image.',
    'If the help does not answer the question, say so. Do not invent buttons or settings.',
  ],
  addresses: [
    ['/', 'home page: Multiplayer, Play, Study, Library, Groups'],
    ['/join', 'join a live game: type the six-digit Game PIN, no account needed'],
    ['/join/<pin>', 'the same with the code already typed: this is what the QR code opens'],
    ['/library', 'library: courses (coming soon), own and saved materials, the catalog'],
    ['/library/catalog', 'public decks, quizzes and folders; ?show=decks or ?show=quizzes leaves one kind'],
    ['/d/<id>', 'a shared deck'],
    ['/f/<id>', 'a shared folder of decks and quizzes'],
    ['/q/<id>', 'a public quiz'],
    ['/g/<code>', 'join a group or a class, six-character code, needs an Odan account'],
  ],
}
