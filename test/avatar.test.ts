import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, vi} from 'vitest';
import {guestAvatar, loginUrl, saveGuestAvatar} from '../client/src/api.ts';
import {FREE_AVATARS} from '../shared/level.ts';
import {AvatarArt, type Mood} from '../client/src/AvatarArt.tsx';
import avatars from '../shared/avatars.json';

const asset = (path: string) => readFileSync('client/public' + path);
const moods: (Mood | undefined)[] = [undefined, 'thinking', 'victory', 'sad'];

it('keeps the guest avatar in browser storage across games and repairs invalid values', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value)});
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  try {
    expect(guestAvatar()).toBe(0);
    expect(data.get('guest-avatar')).toBe('0');
    random.mockReturnValue(0.99);
    expect(guestAvatar()).toBe(0);
    for (const invalid of ['34', '"21"', 'broken']) {
      data.set('guest-avatar', invalid);
      expect(guestAvatar()).toBe(FREE_AVATARS.at(-1));
      expect(data.get('guest-avatar')).toBe(String(FREE_AVATARS.at(-1)));
    }
    random.mockReturnValue(0);
    expect(guestAvatar()).toBe(FREE_AVATARS.at(-1));
  } finally { random.mockRestore(); vi.unstubAllGlobals(); }
});

it('keeps the guest choice for later games and registration, including the squirrel', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value)});
  try {
    for (const id of FREE_AVATARS) {
      saveGuestAvatar(id);
      expect(guestAvatar()).toBe(id);
      expect(new URL(loginUrl('ru', '/'), 'https://quiz.example').searchParams.get('avatar')).toBe(String(id));
      saveGuestAvatar(34);
      expect(guestAvatar()).toBe(id);
    }
  } finally { vi.unstubAllGlobals(); }
});

it('passes only an existing free guest avatar to sign-in and preserves the return URL', () => {
  const to = '/d/flasks?save=1&from=play';
  const login = () => new URL(loginUrl('ru', to), 'https://quiz.example').searchParams;
  const getItem = vi.fn<(key: string) => string | null>(() => null);
  vi.stubGlobal('localStorage', {getItem});
  try {
    expect(login().has('avatar')).toBe(false);
    expect(getItem).toHaveBeenCalledWith('guest-avatar');
    for (const id of FREE_AVATARS) {
      getItem.mockReturnValue(String(id));
      expect(Object.fromEntries(login())).toEqual({to, lang: 'ru', avatar: String(id)});
    }
    for (const bad of ['"21"', '34', 'null', 'broken']) {
      getItem.mockReturnValue(bad);
      expect(login().has('avatar')).toBe(false);
    }
  } finally { vi.unstubAllGlobals(); }
});

it.each(avatars)('$label has motion and a truly still alternative for each pose', (avatar) => {
  const still = asset(avatar.src);
  if (avatar.src.endsWith('.svg')) expect(still.toString()).not.toMatch(/animation:|<animate/);
  else expect(still.includes('ANIM')).toBe(false);

  for (const mood of moods) {
    const render = (animate: boolean) => renderToStaticMarkup(createElement(AvatarArt, {avatar, mood, animate}));
    const off = render(false);
    expect(off).toContain(`<img src="${avatar.src}"`);
    expect(off).not.toMatch(/<svg|<picture/);

    const on = render(true);
    if (avatar.animation) {
      const pose = avatar.poses && mood ? `-${mood}` : '';
      const path = `/avatars/${avatar.animation}${pose}.svg`;
      expect(on).toContain(`<img src="${path}"`);
      expect(on).toContain('prefers-reduced-motion');
      expect(asset(path).toString()).toContain('@keyframes');
    } else {
      expect(on).toContain('av-blink');
    }
  }
});

it('has every picture of an avatar, and a still copy is round and keeps its colours', () => {
  for (const {src, animation, poses} of avatars as {src: string; animation?: string; poses?: boolean}[]) {
    for (const path of [src, ...(animation ? ['', ...(poses ? ['-thinking', '-victory', '-sad'] : [])].map((x) => `/avatars/${animation}${x}.svg`) : [])]) expect(asset(path).length).toBeGreaterThan(500);
    if (!src.endsWith('-still.svg')) continue;
    const still = String(asset(src)), moving = String(asset(`/avatars/${animation}.svg`));
    // In the final of a game the picture stands without a round frame around it.
    expect(still).not.toMatch(/d="M0 0h(\d+)v\1H0z"|<rect[^>]*width="1254" height="1254"/);
    // A class that paints in the moving picture paints here too.
    const paints = [...moving.matchAll(/\.([\w-]+)\s*\{[^}]*(?:fill|stroke):/g)].map((m) => m[1]);
    for (const name of paints) if (new RegExp(`class="[^"]*\\b${name}\\b`).test(still)) expect(still, `${src} .${name}`).toMatch(new RegExp(`\\.${name}\\s*\\{[^}]*(?:fill|stroke):`));
  }
});
