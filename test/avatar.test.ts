import {readFileSync} from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it} from 'vitest';
import {AvatarArt, type Mood} from '../client/src/AvatarArt.tsx';
import avatars from '../client/src/avatars.json';

const asset = (path: string) => readFileSync('client/public' + path);
const moods: (Mood | undefined)[] = [undefined, 'thinking', 'victory', 'sad'];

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
