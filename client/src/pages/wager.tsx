import {tr} from '../i18n.tsx';
import {onDemand} from '../part.tsx';
import {SignInFirst, useSession} from '../ui.tsx';
import type {Live} from '../live.ts';

export interface WagerRoom {
  s: Live;
  host?: boolean;
  lost: boolean;
  leave: () => void;
  send: (action: object) => void;
}

const Game = onDemand(() => import('./wager-play.tsx').then((m) => m.default), {page: () => ({title: tr('All in', 'Ва-банк'), back: '/settings'})});

export function Wager({room}: {room?: WagerRoom}) {
  const {user} = useSession();
  if (!room && !user) return <SignInFirst kind="play" title={tr('All in', 'Ва-банк')} back="/">{tr('Sign in to play', 'Войдите, чтобы играть')}</SignInFirst>;
  return <Game room={room} />;
}
