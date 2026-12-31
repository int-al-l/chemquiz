import {afterEach, expect, it, vi} from 'vitest';
import {commonsPhotos} from '../server/commons.ts';

const request = vi.fn<typeof fetch>();
const signal = new AbortController().signal;
afterEach(() => { vi.unstubAllGlobals(); request.mockReset(); });
const result = (pages: object[], extra = {}) => Response.json({query: {pages, ...extra}});
const file = (name: string, metadata = {}, override = {}) => ({title: 'File:' + name, pageid: 42, imageinfo: [{
  thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/sample.jpg/500px-sample.jpg?utm_source=api',
  mime: 'image/jpeg', width: 1200, height: 900, extmetadata: {
    Artist: {value: '<a href="/wiki/A">A &amp; B</a>'}, LicenseShortName: {value: 'CC BY-SA 4.0'},
    LicenseUrl: {value: 'http://creativecommons.org/licenses/by-sa/4.0'}, ...metadata,
  }, ...override,
}]});

it('verifies Google hits first, then resolves only missing or rejected subjects in two batch requests', async () => {
  vi.stubGlobal('fetch', request);
  request.mockResolvedValueOnce(result([file('Mars logo.jpg'), file('New red copper.jpg')], {
    redirects: [{from: 'File:Red copper.jpg', to: 'File:New red copper.jpg'}],
  })).mockResolvedValueOnce(result([
    {title: 'Sulfur', pageimage: 'Sulfur_sample.png'}, {title: 'Mars', pageimage: 'Mars_photo.jpg'},
  ], {normalized: [{from: 'sulphur', to: 'Sulphur'}], redirects: [{from: 'Sulphur', to: 'Sulfur'}]}))
    .mockResolvedValueOnce(result([file('Sulfur sample.png', {LicenseShortName: {value: 'CC0'}}),
      file('Mars photo.jpg', {LicenseShortName: {value: 'Public domain'}})]));
  const found = await commonsPhotos(['Copper', 'Mars', 'sulphur', 'Mars'], new Map([['Copper', 'Red_copper.jpg'], ['Mars', 'Mars logo.jpg']]), signal);
  expect(request.mock.calls.map(([url]) => new URL(String(url)).searchParams.get('titles'))).toEqual([
    'File:Red copper.jpg|File:Mars logo.jpg', 'Mars|sulphur', 'File:Mars photo.jpg|File:Sulfur sample.png',
  ]);
  expect(found.get('Copper')).toEqual({author: 'A & B', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
    source: 'https://commons.wikimedia.org/?curid=42', provider: 'google',
    url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/sample.jpg/500px-sample.jpg'});
  expect(found.get('Mars')).toMatchObject({provider: 'wikipedia', license: 'Public domain'});
  expect(found.get('sulphur')).toMatchObject({provider: 'wikipedia', license: 'CC0'});
});

it('rejects unsafe URLs, unsupported rights, synthetic images, diagrams and ambiguous titles', async () => {
  vi.stubGlobal('fetch', request);
  const names = ['Foreign', 'Userinfo', 'Drawing', 'Unknown', 'Rights', 'AI', 'Model', 'Unsafe', 'Ambiguous'];
  request.mockResolvedValueOnce(result(names.map(title => ({title, pageimage: title + '.jpg',
    ...(title === 'Ambiguous' && {pageprops: {disambiguation: ''}})})))).mockResolvedValueOnce(result([
    file('Foreign.jpg', {}, {thumburl: 'https://upload.wikimedia.org.example.org/wikipedia/commons/f.jpg'}),
    file('Userinfo.jpg', {}, {thumburl: 'https://me@upload.wikimedia.org/wikipedia/commons/f.jpg'}),
    file('Drawing.jpg', {}, {mime: 'image/svg+xml'}), file('Unknown.jpg', {Artist: {value: ''}}),
    file('Rights.jpg', {LicenseShortName: {value: 'CC BY-NC 4.0'}}),
    file('AI.jpg', {Categories: {value: 'Minerals|AI-generated images'}}),
    file('Model.jpg', {ImageDescription: {value: 'Ball-and-stick model'}}),
    file('Unsafe.jpg', {LicenseUrl: {value: 'https://example.org/licenses/by-sa/4.0/'}}), file('Ambiguous.jpg'),
  ]));
  expect((await commonsPhotos(names, new Map(), signal)).size).toBe(0);
});

it('skips invalid input, retains validated photos during a partial outage and honors cancellation', async () => {
  vi.stubGlobal('fetch', request);
  expect((await commonsPhotos(['a|b', 'File:A.jpg', 'a'.repeat(500), '', 'x\nz'], new Map(), signal)).size).toBe(0);
  expect(request).not.toHaveBeenCalled();
  request.mockResolvedValueOnce(result([file('Cu.jpg')])).mockRejectedValueOnce(new Error('offline'));
  const found = await commonsPhotos(['Copper', 'Mars'], new Map([['Copper', 'Cu.jpg']]), signal);
  expect([...found.keys()]).toEqual(['Copper']);
  await expect(commonsPhotos(['Venus'], new Map(), AbortSignal.abort())).rejects.toMatchObject({name: 'AbortError'});
  expect(request).toHaveBeenCalledTimes(2);
});
