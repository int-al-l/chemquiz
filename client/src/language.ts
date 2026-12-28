export type Language = 'ru' | 'en';

export function preferredLanguage(saved: unknown, browser: string): Language {
  if (saved === 'ru' || saved === 'en') return saved;
  return /^ru(-|$)/i.test(browser) ? 'ru' : 'en';
}

const rules = new Intl.PluralRules('ru');
export function ruPlural(n: number, one: string, few: string, many: string) {
  const form = rules.select(n);
  return form === 'one' ? one : form === 'few' ? few : many;
}
export const fmt = (n: number) => String(n).replace('-', '−').replace(/\B(?=(\d{3})+$)/g, '\u00a0');

export function labels(lang: Language) {
  const t = (en: string, ru: string) => lang === 'ru' ? ru : en;
  // A number and its word stay on one line.
  const cards = (n: number, acc = false) => `${fmt(n)} ${t(n === 1 ? 'card' : 'cards', ruPlural(n, acc ? 'карточку' : 'карточка', 'карточки', 'карточек'))}`;
  const decks = (n: number, acc = false) => `${fmt(n)} ${t(n === 1 ? 'deck' : 'decks', ruPlural(n, acc ? 'колоду' : 'колода', 'колоды', 'колод'))}`;
  const questions = (n: number) => `${fmt(n)} ${t(n === 1 ? 'question' : 'questions', ruPlural(n, 'вопрос', 'вопроса', 'вопросов'))}`;
  const quizzes = (n: number) => `${fmt(n)} ${t(n === 1 ? 'quiz' : 'quizzes', ruPlural(n, 'квиз', 'квиза', 'квизов'))}`;
  const saves = (n: number) => `${fmt(n)} ${t(n === 1 ? 'save' : 'saves', ruPlural(n, 'сохранение', 'сохранения', 'сохранений'))}`;
  const people = (n: number) => `${fmt(n)} ${t(n === 1 ? 'member' : 'members', ruPlural(n, 'участник', 'участника', 'участников'))}`;
  const students = (n: number) => `${fmt(n)} ${t(n === 1 ? 'student' : 'students', ruPlural(n, 'ученик', 'ученика', 'учеников'))}`;
  /** Now, 5 minutes ago, yesterday, 20 Dec. */
  const ago = (at: number, now = Date.now()) => {
    const min = Math.floor((now - at) / 60_000), rel = new Intl.RelativeTimeFormat(lang, {numeric: 'auto'});
    if (min < 1) return t('just now', 'только что');
    if (min < 60) return rel.format(-min, 'minute');
    const day = (x: number) => { const d = new Date(x); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000); }, days = day(now) - day(at);
    if (!days) return rel.format(-Math.floor(min / 60), 'hour');
    if (days === 1) return rel.format(-1, 'day');
    const d = new Date(at);
    return d.toLocaleDateString(t('en-GB', 'ru-RU'), {day: 'numeric', month: 'short', ...(d.getFullYear() === new Date(now).getFullYear() ? {} : {year: 'numeric'})});
  };
  const errorText = (error: {message: string; status?: number}) => {
    const {message, status} = error;
    if (lang === 'en') return message;
    if (status === 413) return 'Слишком большой объём данных';
    return errors.get(message) ?? (status === 400 ? 'Проверьте введённые данные' : 'Что-то пошло не так');
  };
  return {lang, t, cards, decks, questions, quizzes, saves, people, students, ago, fmt, errorText};
}

const errors = new Map([
  ['No connection', 'Нет соединения'],
  ['The site is not available right now', 'Сайт временно недоступен'],
  ['Something went wrong', 'Что-то пошло не так'],
  ['This photo cannot be opened', 'Не удалось открыть фото'],
  ['This browser cannot open HEIC photos. Save the photo as JPG', 'Этот браузер не открывает фото HEIC. Сохраните фото как JPG'],
  ['This format cannot be opened here. Save the photo as JPG or PNG', 'Такой формат здесь не открывается. Сохраните фото как JPG или PNG'],
  ['This is not a photo. JPG, PNG, WebP and GIF will do', 'Это не фото. Подойдут JPG, PNG, WebP и GIF'],
  ['Use a JPEG, PNG or WebP picture', 'Выберите фото в формате JPEG, PNG или WebP'],
  ['Sign in', 'Войдите в аккаунт'],
  ['Wrong origin', 'Запрос с другого сайта отклонён'],
  ['Not found', 'Страница не найдена'],
  ['Deck not found', 'Колода не найдена'],
  ['Quiz not found', 'Квиз не найден'],
  ['Not your quiz', 'Этот квиз может менять только его автор'],
  ['No cards to play', 'В этих колодах нет карточек для игры'],
  ['Add a quiz name and finish at least one question', 'Добавьте название квиза и закончите хотя бы один вопрос'],
  ['Not your folder', 'Эту папку может менять только её автор'],
  ['Folder not found', 'Папка не найдена'],
  ['The folder has changed again', 'Содержимое папки снова изменилось'],
  ['Not your deck', 'Эту колоду может менять только её автор'],
  ['Every card needs a name and a picture or a description', 'Карточке нужно фото или название с описанием'],
  ['Choose a deck', 'Выберите колоду'],
  ['Game not found', 'Игра не найдена. Проверьте код'],
  ['Game has started', 'Игра уже началась'],
  ['Game is over', 'Игра закончилась'],
  ['Already playing on another device', 'Вы уже играете на другом устройстве'],
  ['Name is taken', 'Это имя уже занято'],
  ['Choose another name', 'Выберите другое имя'],
  ['Group not found', 'Группа не найдена'],
  ['No group with this code', 'Группы с таким кодом нет'],
  ['Too many tries. Wait a minute', 'Слишком много попыток. Подождите минуту'],
  ['Only the owner can do this', 'Это может сделать только владелец'],
  ['Only editors can do this', 'Это могут сделать только редакторы'],
  ['Choose a new owner first', 'Сначала передайте группу другому владельцу'],
  ['Person not found', 'Участник не найден'],
  ['Card not found', 'Карточка не найдена'],
  ['Choose at least one question', 'Выберите хотя бы один вопрос'],
  ['Enter a deck name', 'Введите название колоды'],
  ['Enter a quiz name', 'Введите название квиза'],
  ['Enter a folder name', 'Введите название папки'],
  ['Enter a group name', 'Введите название группы'],
  ['Enter a class name', 'Введите название класса'],
]);
