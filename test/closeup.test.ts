import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {makeQuestion} from '../shared/quiz.ts';
import {ZOOM, glass, layout} from '../client/src/closeup.ts';

it('a close-up fits its picture for any photo', () => {
  for (const [w, h] of [[720, 720], [258, 800], [1200, 300], [4000, 3000], [90, 60]]) {
    const l = layout(w, h);
    expect(Math.max(l.W, l.H)).toBeLessThanOrEqual(1200); expect(l.w).toBeLessThanOrEqual(l.W + 1); expect(l.h).toBeLessThanOrEqual(l.H + 1);
    for (const corner of [0, 1, 2, 3]) {
      for (const zoom of [ZOOM.min, 4, ZOOM.max]) {
        const g = glass(l, {x: 0.5, y: 0.5, zoom, corner});
        expect(g.x - g.R).toBeGreaterThan(0); expect(g.x + g.R).toBeLessThan(l.W); expect(g.y - g.R).toBeGreaterThan(0); expect(g.y + g.R).toBeLessThan(l.H);
        // The glass shows exactly what the ring holds, and the two do not touch.
        expect(g.r * zoom).toBeCloseTo(g.R); if (w === h) { expect(g.free).toBe(true); expect(Math.hypot(g.x - g.px, g.y - g.py)).toBeGreaterThan(g.R + g.r); }
      }
      // A part in the same corner: another corner is better.
      if (w === h) expect(glass(l, {x: corner === 0 || corner === 3 ? 0.1 : 0.9, y: corner < 2 ? 0.1 : 0.9, zoom: 4, corner}).free).toBe(false);
    }
  }
  // A tall narrow photo stays free: the glass stands beside it.
  const l = layout(258, 800), g = glass(l, {x: 0.5, y: 0.5, zoom: 4, corner: 1}); expect(g.x - g.R).toBeGreaterThan(l.w);
});
it('a game shows the close-up of a card, where things that look alike differ', () => {
  const deck = [{name: 'Pipette', images: ['/img/pipette-1.webp', '/img/pipette-zoom.webp', '/img/pipette-2.webp']}, {name: 'Thermometer', images: ['/uploads/0-zoom.jpg', '/img/thermometer-1.webp']}, {name: 'Flask', images: ['/img/flask-1.webp', '/img/flask-2.webp']}].map((c, i) => ({id: String(i), description: 'x', ...c}));
  const flasks = new Set<string>();
  for (let n = 0; n < 60; n++) {
    expect(makeQuestion(deck[0], deck, 'name').prompt.image).toBe('/img/pipette-zoom.webp');
    const {options} = makeQuestion(deck[2], deck, 'find'), of = (id: string) => options.find((o) => o.cardId === id)!.image!;
    expect([of('0'), of('1')]).toEqual(['/img/pipette-zoom.webp', '/uploads/0-zoom.jpg']); flasks.add(of('2'));
  }
  expect(flasks.size).toBe(2);
  expect(readFileSync('data/decks.json', 'utf8').match(/-zoom\.webp/g)!.length).toBeGreaterThanOrEqual(2);
});

it('a photo with a close-up remembers its original, and the first word stands', async () => {
  const {buildApp} = await import('../server/app.ts'), {openDb} = await import('../server/db.ts'), {mkdtempSync} = await import('node:fs'), {tmpdir} = await import('node:os');
  const db = openDb(':memory:'), app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`), ALLOW_DEMO_SIGN_IN: '1'});
  const cookie = `sid=${(await app.inject({method: 'POST', url: '/auth/demo', payload: {name: 'A', to: '/'}})).cookies.find((c) => c.name === 'sid')!.value}`;
  const name = `${crypto.randomUUID()}-zoom.jpg`, look = {x: 0.4, y: 0.2, zoom: 4, corner: 1}, post = (payload: object, headers: Record<string, string> = {cookie}) => app.inject({method: 'POST', url: '/api/closeups', headers, payload});
  const get = async (n = name) => (await app.inject({url: `/api/closeups/${n}`, headers: {cookie}})).json();
  expect(await get()).toEqual({from: null});
  expect((await post({image: `/uploads/${name}`, from: '/img/beaker-1.webp', look})).statusCode).toBe(201);
  expect((await post({image: `/uploads/${name}`, from: '/img/other-1.webp', look: {...look, zoom: 8}})).statusCode).toBe(201);
  expect(await get()).toEqual({from: '/img/beaker-1.webp', look});
  for (const bad of [{image: '/uploads/x.jpg', from: '/img/beaker-1.webp', look}, {image: `/uploads/${name}`, from: 'https://example.org/a.jpg', look}, {image: `/uploads/${name}`, from: '/img/beaker-1.webp', look: {...look, x: 4}}]) expect((await post(bad)).statusCode).toBe(400);
  expect((await post({image: `/uploads/${name}`, from: '/img/beaker-1.webp', look}, {})).statusCode).toBe(401);
  await app.close(); db.close();
});
