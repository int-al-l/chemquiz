import {useEffect, useState} from 'react';
import {Icon, Modal} from '@gravity-ui/uikit';
import {Lock} from '../icons.ts';
import {ACHIEVEMENTS} from '../../../shared/achievements.ts';
import type {AchievementKey} from '../../../shared/achievements.ts';
import {LEVEL_AVATARS, levelOf} from '../../../shared/level.ts';
import {api} from '../api.ts';
import type {Me} from '../api.ts';
import {AVATARS, Avatar, Failed, Main, Panel, Second, Waiting, useLoad, useSession} from '../ui.tsx';

/** The choice of an avatar. A locked one shows how to open it. */
export function AvatarPanel({open, onClose}: {open: boolean; onClose: () => void}) {
  const {user, setUser} = useSession();
  const l = useLoad(() => (open ? api<{list: {key: AchievementKey; done: boolean; have: number}[]}>('/api/achievements') : Promise.resolve(null)), String(open));
  const [pick, setPick] = useState(user!.avatar);
  const [error, setError] = useState('');
  useEffect(() => { if (open) { setPick(user!.avatar); setError(''); } }, [open]);
  // An avatar in use stays in use, even if it is locked now.
  const {level} = levelOf(user!.xp);
  const lockOf = (i: number) => {
    const step = LEVEL_AVATARS.find((x) => x.avatar === i);
    if (step) return level < step.level && i !== user!.avatar ? {text: `Reach level ${step.level}`, need: step.level, have: level} : null;
    const a = ACHIEVEMENTS.find((x) => x.avatar === i), st = l.data?.list.find((x) => x.key === a?.key); return a && st && !st.done && i !== user!.avatar ? {...a, have: st.have} : null;
  };
  const lock = lockOf(pick);
  const save = async () => { try { setUser((await api<{user: Me}>('/api/me', 'PATCH', {avatar: pick})).user); onClose(); } catch (e) { setError((e as Error).message); } };
  return <Panel open={open} title="Avatar" kind="avatar-panel" onClose={onClose} foot={lock ? <div className="lock-bar" role="status"><span><b>{lock.text}</b>{lock.need > 1 && <em>{lock.have} / {lock.need}</em>}</span>{lock.need > 1 && <i><i style={{width: `${(100 * lock.have) / lock.need}%`}} /></i>}</div>
    : <>{error && <p className="error" role="alert">{error}</p>}<Main disabled={!l.data} onClick={() => void save()}>Done</Main></>}>
    {l.error && !l.data ? <Failed error={l.error} again={l.again} /> : !l.data ? <Waiting slow={l.slow} /> : <div className="avatars">{AVATARS.map((a) => { const i = a.id, shut = !!lockOf(i); return <button type="button" key={a.label} className={shut ? 'shut' : ''} aria-label={shut ? `${a.label}, locked` : a.label} aria-pressed={pick === i} onClick={() => setPick(i)}><Avatar n={i} size={68} />{shut && <i><Icon data={Lock} size={14} /></i>}</button>; })}</div>}</Panel>;
}

/** The window waits while something is played or studied; the result is seen first. */
function useTurn(wait: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (wait) { setOpen(false); return; } const t = setTimeout(() => setOpen(true), 1200); return () => clearTimeout(t); }, [wait]);
  return open;
}
/** A picture or a choice of several, what they are for, and Use avatar. */
function Prize({list, open, onClose}: {list: {avatar: number; name: string}[]; open: boolean; onClose: () => void}) {
  const {setUser} = useSession();
  const [i, setI] = useState(0);
  const a = list[i] ?? list[0], title = list.length > 1 ? 'New avatars' : 'New avatar';
  const use = async () => { try { setUser((await api<{user: Me}>('/api/me', 'PATCH', {avatar: a.avatar})).user); } catch { /* it can be chosen later in Profile */ } onClose(); };
  return <Modal open={open} onOpenChange={(o) => { if (!o) onClose(); }} className="panel-modal" contentClassName="new-avatar" aria-label={title}>
    {list.length > 1 ? <div className="avatars-row" role="radiogroup" aria-label="New avatars">{list.map((x, n) => <button type="button" role="radio" key={x.avatar} aria-label={x.name} aria-checked={x === a} onClick={() => setI(n)}><Avatar n={x.avatar} size={80} /></button>)}</div> : <Avatar n={a.avatar} size={144} />}
    <div><h2>{a.name}</h2><p>{title}</p></div>
    <div className="stack"><Main onClick={() => void use()}>Use avatar</Main><Second onClick={onClose}>Close</Second></div></Modal>;
}

/** A new level, with the avatars it opens. `from` is the level the person has seen before. */
export function NewLevel({level, from, wait, onClose}: {level: number; from: number; wait: boolean; onClose: () => void}) {
  const open = useTurn(wait);
  const close = () => { void api('/api/level/seen', 'POST', {}).catch(() => {}); onClose(); };
  const list = LEVEL_AVATARS.filter((x) => x.level > from && x.level <= level);
  if (list.length) return <Prize list={list.map((x) => ({avatar: x.avatar, name: `Level ${list.length > 1 ? x.level : level}`}))} open={open} onClose={close} />;
  return <Modal open={open} onOpenChange={(o) => { if (!o) close(); }} className="panel-modal" contentClassName="new-avatar" aria-label="New level">
    <span className="level-round">{level}</span><h2>Level {level}</h2><div className="stack"><Main onClick={close}>Continue</Main></div></Modal>;
}

/** Avatars for achievements, shown once and only between games, quizzes and cards. */
export function NewAvatar({keys, wait, onClose}: {keys: AchievementKey[]; wait: boolean; onClose: () => void}) {
  const open = useTurn(wait);
  return <Prize list={ACHIEVEMENTS.filter((a) => keys.includes(a.key))} open={open} onClose={() => { void api('/api/achievements/seen', 'POST', {}).catch(() => {}); onClose(); }} />;
}
