import {existsSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {afterAll, beforeAll, describe, expect, it} from 'vitest';
import {buildApp} from '../server/app.ts';
import {openDb} from '../server/db.ts';
import {seed} from '../server/seed.ts';

// The pages are there after a build.
describe.skipIf(!existsSync('dist/index.html'))('pages', () => {
  let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
  beforeAll(async () => { db = openDb(':memory:'); seed(db); app = await buildApp(db, {UPLOADS_DIR: mkdtempSync(`${tmpdir()}/cq-`)}); });
  afterAll(async () => { await app.close(); db.close(); });
  const get = (url: string, headers = {}) => app.inject({url, headers});
  it('no address of the site is kept by a browser after an update', async () => {
    for (const url of ['/', '/library', '/library/catalog', '/decks', '/study', '/groups', '/d/flasks', '/q/element-names', '/no-such-page']) {
      const r = await get(url);
      expect(r.statusCode, url).toBe(200); expect(r.body, url).toContain('id="root"');
      expect(r.headers['cache-control'], url).toMatch(/^(no-cache|public, max-age=0)$/);
    }
  });
  it('a page from before that asks the browser to forget it, once', async () => {
    const old = {'sec-fetch-mode': 'cors'};
    expect((await get('/api/me', old)).headers['clear-site-data']).toBe('"cache"');
    expect((await get('/api/me', {...old, 'x-v': '2'})).headers['clear-site-data']).toBeUndefined();
  });
  it('Help is read without the app', async () => {
    expect((await get('/help')).headers.location).toBe('/help/');
    for (const [url, type, text] of [['/help/', 'text/html', 'Справка OdanQuiz'], ['/help/ru/study.html', 'text/html', 'Четыре кнопки'], ['/help/en/study.md', 'text/markdown', '## The four buttons'], ['/llms.txt', 'text/plain', '# OdanQuiz'], ['/help/ru/import-ai.html', 'text/html', 'Составь таблицу с карточками']]) {
      const r = await get(url); expect(r.statusCode, url).toBe(200); expect(r.headers['content-type'], url).toBe(`${type}; charset=utf-8`); expect(r.body, url).toContain(text);
    }
    const gone = await get('/help/ru/no-such.html'); expect(gone.statusCode).toBe(404); expect(gone.body).toContain('Справка OdanQuiz');
  });
});
