import type {AiPhotoCredit} from '../shared/ai.ts';
import type {DB} from './db.ts';
import {licenseLink, looksLikePhoto, plain} from './photoMetadata.ts';

const endpoint = 'https://api.openverse.org/v1/images/';
const day = 86_400_000;
type Photo = Omit<AiPhotoCredit, 'query'> & {url: string; backup?: string};
type Result = {
  id: string; title: string; creator: string; category?: string; filetype?: string;
  width: number; height: number; mature: boolean; unstable__sensitivity?: string[];
  tags?: {name: string}[]; license: string; license_version: string; license_url: string;
  foreign_landing_url: string; url: string;
};

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
// Openverse also matches tags and descriptions. "Malachite butterfly" is not a mineral sample.
function matches(title: string, subject: string) {
  const name = words(title), term = words(subject);
  if (!term) return false;
  if (name === term) return true;
  const suffix = name.startsWith(term + ' ') && name.slice(term.length + 1);
  return !!suffix && suffix.split(' ').every(w => /^(?:\d+|specimens?|samples?|crystals?|powder|solid|metal|element|mineral|pure|macro|closeup|photo|photograph)$/.test(w));
}

function candidate(item: Result, subject: string): Photo | undefined {
  if (!item || typeof item.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item.id) ||
      typeof item.title !== 'string' || typeof item.creator !== 'string' || typeof item.license_url !== 'string' ||
      item.mature !== false || item.unstable__sensitivity?.length || !(item.width >= 180 && item.height >= 120) ||
      (item.category && item.category !== 'photograph') || (item.filetype && !/^(?:jpe?g|png|webp)$/i.test(item.filetype))) return;
  const author = plain(item.creator), title = plain(item.title);
  const tags = Array.isArray(item.tags) ? item.tags.map(t => t?.name).join(' ') : '';
  if (!author || author.length > 300 || !matches(title, subject) ||
      !looksLikePhoto([title, tags, author, item.url].join(' ').replaceAll('_', ' '))) return;
  if (!['by', 'by-sa', 'cc0', 'pdm'].includes(item.license)) return;
  const license = item.license === 'cc0' ? 'CC0' : item.license === 'pdm' ? 'Public domain'
    : 'CC ' + item.license.toUpperCase() + ' ' + item.license_version;
  const licenseUrl = licenseLink(license, item.license_url);
  const href = item.license_url.replace(/^http:/, 'https:').replace(/\/deed\.[a-z-]+\/?$/i, '/').replace(/\/?$/, '/');
  if (!licenseUrl || href !== licenseUrl) return;
  // Never request an arbitrary URL supplied by a search result.
  const photo: Photo = {url: endpoint + item.id + '/thumb/', provider: 'openverse', author, license, licenseUrl,
    source: 'https://openverse.org/image/' + item.id + '/'};
  const page = item.foreign_landing_url;
  const commons = typeof page === 'string' && /^https:\/\/commons\.wikimedia\.org\/(?:w\/index\.php)?\?curid=([1-9]\d{0,15})$/.exec(page);
  if (commons) {
    photo.original = 'https://commons.wikimedia.org/?curid=' + commons[1];
    // The Openverse thumbnail proxy sometimes cannot render a Commons file.
    const file = /^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([a-f0-9]\/[a-f0-9]{2}\/)([^/?#]{1,250}\.jpe?g)$/i.exec(item.url);
    if (file) photo.backup = 'https://upload.wikimedia.org/wikipedia/commons/thumb/' + file[1] + file[2] + '/500px-' + file[2];
  } else if (typeof page === 'string' && /^https:\/\/www\.flickr\.com\/photos\/[\w@.-]+\/\d+\/?$/.test(page)) photo.original = page;
  return photo;
}

// Anonymous searches share a small quota across all quizzes. Cache metadata, never credentials or image bytes.
export function openverseSearch(db: DB) {
  const read = db.prepare('SELECT photos FROM openverse_cache WHERE phrase = ? AND expires > ?');
  const put = db.prepare('INSERT OR REPLACE INTO openverse_cache (phrase, expires, photos) VALUES (?, ?, ?)');
  const prune = db.prepare('DELETE FROM openverse_cache WHERE expires <= ?');
  const pending = new Map<string, Promise<Photo[]>>();
  let retry = 0;
  async function search(phrase: string, signal: AbortSignal): Promise<Photo[]> {
    const params = new URLSearchParams({q: '"' + phrase + '"', page_size: '20', mature: 'false', license: 'by,by-sa,cc0,pdm'});
    try {
      const r = await fetch(endpoint + '?' + params, {headers: {'User-Agent': 'OdanQuiz/1.0 (https://quiz.odanchem.org/)'},
        redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5500)])});
      if (r.status === 429) {
        const delay = r.headers.get('retry-after');
        const until = Number(delay) > 0 ? Date.now() + Number(delay) * 1000 : Date.parse(delay ?? '');
        retry = Math.max(retry, until > Date.now() ? until : Date.now() + 60_000);
      }
      if (!r.ok) { await r.body?.cancel(); return []; }
      const data = await r.json();
      if (!Array.isArray(data?.results)) return [];
      const results: Result[] = data.results;
      const photos = results.slice(0, 20).flatMap(item => candidate(item, phrase) ?? []).slice(0, 3);
      signal.throwIfAborted();
      prune.run(Date.now());
      put.run(phrase, Date.now() + (photos.length ? 7 * day : day), JSON.stringify(photos));
      return photos;
    } catch { signal.throwIfAborted(); return []; }
  }
  return async (query: string, signal: AbortSignal): Promise<Photo[]> => {
    signal.throwIfAborted();
    const phrase = query.trim().replace(/\s+/g, ' ').toLowerCase();
    const hit = read.get(phrase, Date.now()) as {photos: string} | undefined;
    if (hit) return JSON.parse(hit.photos);
    if (Date.now() < retry) return [];
    if (!pending.has(phrase)) pending.set(phrase, search(phrase, signal).finally(() => pending.delete(phrase)));
    const photos = await pending.get(phrase)!;
    signal.throwIfAborted();
    return photos;
  };
}
