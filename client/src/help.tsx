// Links from the site to its help (/help). The articles are in client/help/content, client/help/build.mjs makes the pages.
// Help opens in a new tab: a study session, a game or an unsaved deck stays where it is.
import {Icon} from '@gravity-ui/uikit';
import {tr} from './i18n.tsx';
import {ChevronRight, CircleQuestion} from './icons.ts';

const TOPICS = {
  home: 'index.html', study: 'study.html#buttons', newCards: 'new-cards.html', library: 'library.html', deckEditor: 'create-deck.html',
  importDeck: 'import-deck.html#format', importQuiz: 'import-quiz.html#text', level: 'levels.html#xp',
  elementPhotos: 'import-ai.html#photos',
} as const;
export type HelpTopic = keyof typeof TOPICS;
export const helpUrl = (topic: HelpTopic) => `/help/${tr('en', 'ru')}/${TOPICS[topic]}`;
export const isElementPhoto = (src?: string) => src?.startsWith('/img/element-');
export const ElementCredits = () => <a href={helpUrl('elementPhotos')} target="_blank" rel="noopener" style={{textDecoration: 'underline'}}>{tr('Element photo credits', 'Авторы фотографий элементов')}</a>;

/** Under the text of an (i) window or of the last tip of a guide. */
export const HelpMore = ({topic}: {topic: HelpTopic}) => <a className="help-more" href={helpUrl(topic)} target="_blank" rel="noopener">{tr('Learn more', 'Подробнее')}</a>;
export const HelpRow = () => <a className="line" href={helpUrl('home')} target="_blank" rel="noopener"><span>{tr('Help', 'Справка')}</span><Icon data={ChevronRight} size={20} /></a>;
/** For those who have not signed in: the word on a computer, a sign on a phone. */
export const HelpTop = () => <a className="link help-top" href={helpUrl('home')} target="_blank" rel="noopener" aria-label={tr('Help', 'Справка')} title={tr('Help', 'Справка')}><span>{tr('Help', 'Справка')}</span><Icon data={CircleQuestion} size={22} /></a>;
