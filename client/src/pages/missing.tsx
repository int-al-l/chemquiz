// Play and Host a game were opened by a link to a quiz or decks that cannot be played now. Nothing else is started in their place.
import {Link} from 'react-router-dom';
import {tr} from '../i18n.tsx';
import {signIn, useSession} from '../ui.tsx';

export interface Lost {id: string; what: 'quiz' | 'deck'; /** It is there, but nothing in it is finished. */ draft?: {name: string; edit: boolean}; /** The answer has not come: there may be no connection. */ unsure?: boolean}
export function Missing({lost}: {lost: Lost}) {
  const {user} = useSession(), {what, draft} = lost, quiz = what === 'quiz';
  return <div className="missing" role="status">
    <b>{lost.unsure ? tr('No connection', 'Нет соединения') : draft ? tr(`“${draft.name || 'Untitled'}” is a draft`, `«${draft.name || 'Без названия'}» — черновик`) : quiz ? tr('This quiz is not available', 'Этот квиз недоступен') : tr('This deck is not available', 'Эта колода недоступна')}</b>
    <p>{lost.unsure ? tr('The link will open when you are online again.', 'Ссылка откроется, когда связь восстановится.') : draft ? tr('Finish at least one question to play it.', 'Чтобы играть, закончите хотя бы один вопрос.')
      : tr('It was deleted, or its author closed it. You can choose another one.', quiz ? 'Его удалили, или автор закрыл доступ. Можно выбрать другой.' : 'Её удалили, или автор закрыл доступ. Можно выбрать другую.')}</p>
    {draft?.edit && <Link className="link" to={`/q/${lost.id}/edit`}>{tr('Edit the quiz', 'Изменить квиз')}</Link>}
    {!user && !draft && !lost.unsure && <button type="button" className="link" onClick={() => signIn()}>{tr('Sign in, if it is from your group', 'Войти, если это материал вашей группы')}</button>}
  </div>;
}
