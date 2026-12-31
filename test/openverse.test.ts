import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {openDb, type DB} from '../server/db.ts';
import {openverseSearch} from '../server/openverse.ts';

const request = vi.fn<typeof fetch>();
const signal = new AbortController().signal;
const phrase = 'Potassium Permanganate';
const item = {
  id: '377698df-b548-417a-b43a-71ece33aa3fa', title: phrase, creator: 'Crystal Titan',
  license: 'by-sa', license_version: '4.0', license_url: 'https://creativecommons.org/licenses/by-sa/4.0/',
  width: 3264, height: 1836, filetype: 'jpg', mature: false, category: null, tags: [], fields_matched: ['title'],
  url: 'https://untrusted.example/photo.jpg', thumbnail: 'https://untrusted.example/thumbnail.jpg',
  foreign_landing_url: 'https://untrusted.example/page',
};
let db: DB;
beforeEach(() => { db = openDb(':memory:'); vi.stubGlobal('fetch', request); });
afterEach(() => { db.close(); vi.useRealTimers(); vi.unstubAllGlobals(); request.mockReset(); });

it('requests a quoted phrase with safe license filters and caches only Openverse links for an untrusted host', async () => {
  request.mockResolvedValueOnce(Response.json({results: [item]}));
  const found = await openverseSearch(db)(phrase, signal);
  const [url, options] = request.mock.calls[0];
  const target = new URL(String(url));
  expect(options?.method ?? 'GET').toBe('GET');
  expect(target.origin + target.pathname).toBe('https://api.openverse.org/v1/images/');
  expect(target.searchParams.get('q')?.toLowerCase()).toBe('"potassium permanganate"');
  expect(target.searchParams.get('mature')).toBe('false');
  expect(target.searchParams.get('license')).toBe('by,by-sa,cc0,pdm');
  expect(found).toEqual([{provider: 'openverse', author: item.creator, license: 'CC BY-SA 4.0', licenseUrl: item.license_url,
    url: 'https://api.openverse.org/v1/images/' + item.id + '/thumb/', source: 'https://openverse.org/image/' + item.id + '/'}]);
  expect(await openverseSearch(db)(' potassium  permanganate ', signal)).toEqual(found);
  expect(request).toHaveBeenCalledTimes(1);
});

it('matches a malachite specimen but not a butterfly or bird, and rebuilds a trusted Commons thumbnail', async () => {
  const mineral = {...item, title: 'Malachite specimen', license: 'pdm', license_version: '1.0',
    license_url: 'https://creativecommons.org/publicdomain/mark/1.0/',
    foreign_landing_url: 'https://commons.wikimedia.org/w/index.php?curid=7515677',
    url: 'https://upload.wikimedia.org/wikipedia/commons/5/55/Malachite.jpg'};
  request.mockResolvedValueOnce(Response.json({results: [
    {...item, title: 'Malachite butterfly'}, {...item, title: 'Malachite kingfisher'}, mineral,
  ]}));
  expect(await openverseSearch(db)('Malachite', signal)).toMatchObject([{
    license: 'Public domain', original: 'https://commons.wikimedia.org/?curid=7515677',
    backup: 'https://upload.wikimedia.org/wikipedia/commons/thumb/5/55/Malachite.jpg/500px-Malachite.jpg',
  }]);
});

it('rejects mismatched titles, synthetic or mature content, and incomplete or unsafe credits, then caches the empty result', async () => {
  const results = [
    {title: 'Potassium chloride', tags: [{name: phrase}]}, {tags: [{name: 'AI-generated image'}]},
    {category: 'illustration'}, {mature: true}, {creator: ' '}, {id: '../invalid'},
    {license_url: 'https://untrusted.example/licenses/by-sa/4.0/'},
    {license: 'by-nc', license_url: 'https://creativecommons.org/licenses/by-nc/4.0/'},
  ].map((override, i) => ({...item, id: item.id.slice(0, -1) + i, ...override}));
  request.mockResolvedValueOnce(Response.json({results}));
  const search = openverseSearch(db);
  expect(await search(phrase, signal)).toEqual([]);
  expect(await search(phrase, signal)).toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
});

it('honors Retry-After across phrases without caching HTTP 429 as an empty result', async () => {
  vi.useFakeTimers({toFake: ['Date']});
  request.mockResolvedValueOnce(new Response(null, {status: 429, headers: {'Retry-After': '120'}}))
    .mockResolvedValueOnce(Response.json({results: [item]}));
  const search = openverseSearch(db);
  expect(await search(phrase, signal)).toEqual([]);
  vi.advanceTimersByTime(119000);
  expect(await search('Mars', signal)).toEqual([]);
  expect(request).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(2000);
  expect(await search(phrase, signal)).toHaveLength(1);
  expect(request).toHaveBeenCalledTimes(2);
});

it('honors cancellation before and during fetch without caching the failure', async () => {
  const search = openverseSearch(db), controller = new AbortController();
  await expect(search(phrase, AbortSignal.abort())).rejects.toMatchObject({name: 'AbortError'});
  expect(request).not.toHaveBeenCalled();
  request.mockImplementationOnce(async (_, options) => {
    controller.abort();
    options?.signal?.throwIfAborted();
    return Response.json({results: []});
  }).mockResolvedValueOnce(Response.json({results: [item]}));
  await expect(search(phrase, controller.signal)).rejects.toMatchObject({name: 'AbortError'});
  expect(request.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(await search(phrase, signal)).toHaveLength(1);
});
