import {configure, useLang} from '@gravity-ui/uikit';
import {store} from './api.ts';
import {labels, preferredLanguage} from './language.ts';
import type {Language} from './language.ts';
export {ruPlural} from './language.ts';

// The document language is also used for API requests and the sign-in handoff.
function applyLanguage(lang: Language) {
  document.documentElement.lang = lang;
  configure({lang});
}

export function initLanguage() {
  applyLanguage(preferredLanguage(store.get('language', null), navigator.language));
}

const translations = {ru: labels('ru'), en: labels('en')};
export const currentLabels = () => document.documentElement.lang === 'ru' ? translations.ru : translations.en;
export const tr = (en: string, ru: string) => currentLabels().t(en, ru);

export function useI18n() {
  return useLang().lang === 'ru' ? translations.ru : translations.en;
}

export function LanguageSwitch({full = false}: {full?: boolean}) {
  const {lang, t} = useI18n();
  const select = (value: Language) => {
    store.set('language', value);
    applyLanguage(value);
  };
  return <div className="lang-switch" role="group" aria-label={t('Language', 'Язык')}>
    {(['ru', 'en'] as const).map((value) => {
      const title = value === 'ru' ? 'Русский' : 'English';
      return <button type="button" key={value} lang={value} aria-label={title} title={title}
        aria-pressed={lang === value} onClick={() => select(value)}>{full ? title : value.toUpperCase()}</button>;
    })}
  </div>;
}
/** A name in Russian quotation marks. Those inside it become the other kind: 9 «Б» → «9 „Б“». */
export const quoted = (name = '') => `«${name.replace(/«/g, '„').replace(/»/g, '“')}»`;
