import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {googleImages} from '../server/googleImages.ts';

const request = vi.fn<typeof fetch>();
const signal = new AbortController().signal;
const commons = 'https://commons.wikimedia.org/wiki/File:';
const images = (...names: string[]) => Response.json({images: names.map(name => ({link: commons + name}))});
const env = {SERPER_API_KEY: ' serper-key '};
beforeEach(() => { vi.stubGlobal('fetch', request); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); request.mockReset(); });

it('prefers Serper and takes only the first supported filename from a Commons file page', async () => {
  const search = googleImages({...env, SERPAPI_API_KEY: 'other-key'});
  request.mockResolvedValueOnce(Response.json({images: [
    {imageUrl: commons + 'Direct.jpg'}, {link: 'https://commons.wikimedia.org.example.org/wiki/File:Other.jpg'},
    {link: 'http://commons.wikimedia.org/wiki/File:Http.jpg'}, {link: 'https://commons.wikimedia.org/wiki/Category:Wrong.jpg'},
    {link: commons + 'Invalid%.jpg'}, {link: commons + 'A%2FB.png'}, {link: commons + 'A%7CB.png'},
    {link: commons + 'Diagram.svg'}, {link: commons + 'Caf%C3%A9_1%20A.JPG?lang=en#details'}, {link: commons + 'Next.jpg'},
  ]}));
  expect([...await search(['Coffee'], signal)]).toEqual([['Coffee', 'Café 1 A.JPG']]);
  expect(request).toHaveBeenCalledTimes(1);
  const [url, options] = request.mock.calls[0];
  expect(url).toBe('https://google.serper.dev/images');
  expect(options).toMatchObject({method: 'POST', redirect: 'error', signal: expect.any(AbortSignal),
    headers: {'Content-Type': 'application/json', 'X-API-KEY': 'serper-key'}});
  expect(JSON.parse(String(options?.body))).toEqual({q: 'Coffee photo site:commons.wikimedia.org',
    hl: 'en', safe: 'active', tbs: 'itp:photo,sur:cl', num: 8});
});

it('uses SerpApi Google Images parameters and reads images_results links when Serper is unset', async () => {
  const search = googleImages({SERPER_API_KEY: ' ', SERPAPI_API_KEY: ' api-key '});
  request.mockResolvedValueOnce(Response.json({images_results: [
    {link: 'https://example.org/wiki/File:Other.png', original: commons + 'Direct.jpg'},
    {link: commons + 'Rock_salt.webp'},
  ]}));
  expect([...await search(['Rock salt'], signal)]).toEqual([['Rock salt', 'Rock salt.webp']]);
  const [url, options] = request.mock.calls[0];
  const target = new URL(String(url));
  expect(target.origin + target.pathname).toBe('https://serpapi.com/search.json');
  expect(options?.method ?? 'GET').toBe('GET');
  expect(options).toMatchObject({redirect: 'error', signal: expect.any(AbortSignal)});
  expect(Object.fromEntries(target.searchParams)).toEqual({q: 'Rock salt photo site:commons.wikimedia.org',
    engine: 'google_images', hl: 'en', safe: 'active', image_type: 'photo', licenses: 'cl', api_key: 'api-key'});
});

it('shares in-flight searches and caches hits for a day and misses for ten minutes', async () => {
  vi.useFakeTimers({toFake: ['Date']});
  const search = googleImages(env);
  request.mockResolvedValueOnce(images('Mars.jpg')).mockResolvedValueOnce(images())
    .mockResolvedValueOnce(images('Venus.png')).mockResolvedValueOnce(images('Mars_new.jpg'));
  const terms = ['Mars', 'Venus'];
  const [first, second] = await Promise.all([search(terms, signal), search(terms, signal)]);
  expect([...first]).toEqual([['Mars', 'Mars.jpg']]);
  expect(second).toEqual(first);
  vi.advanceTimersByTime(9 * 60000);
  expect(await search(terms, signal)).toEqual(first);
  expect(request).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(60000);
  expect([...await search(terms, signal)]).toEqual([['Mars', 'Mars.jpg'], ['Venus', 'Venus.png']]);
  vi.advanceTimersByTime(24 * 3600000 - 11 * 60000);
  expect((await search(['Mars'], signal)).get('Mars')).toBe('Mars.jpg');
  vi.advanceTimersByTime(60000);
  expect((await search(['Mars'], signal)).get('Mars')).toBe('Mars new.jpg');
  expect(request).toHaveBeenCalledTimes(4);
});

it('retains partial results and retries HTTP, network and malformed response failures', async () => {
  const search = googleImages(env);
  request.mockResolvedValueOnce(images('Gold.jpg')).mockResolvedValueOnce(new Response('quota', {status: 429}))
    .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(Response.json({images: null}));
  const terms = ['Gold', 'Silver', 'Tin', 'Lead'];
  expect([...await search(terms, signal)]).toEqual([['Gold', 'Gold.jpg']]);
  request.mockResolvedValueOnce(images('Silver.jpg')).mockResolvedValueOnce(images('Tin.jpg')).mockResolvedValueOnce(images('Lead.jpg'));
  expect((await search(terms, signal)).size).toBe(4);
  expect(request).toHaveBeenCalledTimes(7);
});

it('skips requests without usable keys or after cancellation', async () => {
  expect((await googleImages({})(['Mars'], signal)).size).toBe(0);
  expect((await googleImages({SERPER_API_KEY: ' ', SERPAPI_API_KEY: ''})(['Mars'], signal)).size).toBe(0);
  expect((await googleImages(env)(['Mars'], AbortSignal.abort())).size).toBe(0);
  expect(request).not.toHaveBeenCalled();
});
