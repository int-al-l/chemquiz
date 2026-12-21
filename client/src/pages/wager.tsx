import {lazy, Suspense} from 'react';
import {Navigate} from 'react-router-dom';
import {useSession, Waiting} from '../ui.tsx';
import type {Live} from '../live.ts';

export interface WagerRoom {
  s: Live;
  host?: boolean;
  lost: boolean;
  leave: () => void;
  send: (action: object) => void;
}

const Game = lazy(() => import('./wager-play.tsx'));

export function Wager({room}: {room?: WagerRoom}) {
  const {user} = useSession();
  if (!room && !user) return <Navigate to="/" replace />;
  return <Suspense fallback={<Waiting slow />}><Game room={room} /></Suspense>;
}
