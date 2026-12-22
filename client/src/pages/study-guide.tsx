import {useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {CircleQuestion} from '../icons.ts';
import {tr} from '../i18n.tsx';
import {Main, Panel} from '../ui.tsx';
import {How, Options, PaceLine} from './pace.tsx';
import exampleRu from './study-example.png';
import exampleEn from './study-example-en.png';
import './study-guide.css';

export function StudyGuide() {
  const [view, setView] = useState<'closed' | 'guide' | 'info' | 'pace'>('closed');
  const [count, setCount] = useState(0);
  const [draft, setDraft] = useState(0);
  const back = () => setView('guide');
  const help = tr('How do I add a deck?', 'Как добавить колоду?');
  const off = tr('Off', 'Выкл.');
  return <>
    <button type="button" className="link study-help" onClick={() => {setCount(0); back();}}>
      <Icon data={CircleQuestion} size={20} />{help}
    </button>
    {view !== 'closed' && <Panel open kind="study-guide" title={tr('How to add a deck to Study', 'Как добавить колоду в обучение?')} onClose={() => setView('closed')}
      foot={<Main to="/decks/mine">{tr('Go to decks', 'К колодам')}</Main>}>
      <div className="guide-layout">
        <div className="guide-crop"><div className="guide-example" data-selected={!!count}>
          <img src={tr(exampleEn, exampleRu)} alt="" />
          <PaceLine text={count ? String(count) : off} onInfo={() => setView('info')} onChange={() => {setDraft(count); setView('pace');}} />
        </div></div>
        <ol>
          <li>{tr('Open Library and select a deck or folder.', 'Откройте «Библиотеку» и выберите колоду или папку.')}</li>
          <li>{tr('Under “New cards per day”, tap ', 'В строке «Новых карточек в день» нажмите ')}<b>«{count || off} ›»</b>.</li>
          <li>{tr('Choose a number and tap ', 'Выберите количество карточек и нажмите ')}<b>{tr('“Add to Study”', '«Добавить в обучение»')}</b>.</li>
        </ol>
      </div>
      <p role="status">{count ? tr(`Example complete · ${count} new cards per day. Now choose your own deck.`, `В примере задан лимит на день — ${count}. Теперь настройте свою колоду.`) : tr('Try the highlighted controls. Your decks won’t change.', 'Попробуйте нажать на ⓘ или «Выкл.» в примере. Настройки ваших колод не изменятся.')}</p>
    </Panel>}
    {view === 'info' && <Panel open kind="pace how-panel" title={tr('How Study works', 'Как устроено обучение')} onClose={back}
      foot={<Main onClick={back}>{tr('Back to guide', 'Вернуться к инструкции')}</Main>}><How sample={null} /></Panel>}
    {view === 'pace' && <Panel open kind="pace guide-pace" title={tr('New cards per day', 'Новых карточек в день')} onClose={back}
      foot={<Main disabled={!draft} onClick={() => {setCount(draft); back();}}>{tr('Add to Study', 'Добавить в обучение')}</Main>}>
      <p>{tr('Try a daily goal for a sample folder of 100 cards. Your decks won’t change.', 'Выберите темп для примера со 100 карточками. Настройки ваших колод не изменятся.')}</p>
      <Options value={draft} total={100} onChange={setDraft} />
    </Panel>}
  </>;
}
