// Google and Wikipedia supply candidate filenames. Only Commons provides the actual photo and its credit.
export interface CommonsPhoto {
  url: string; source: string; author: string; license: string; licenseUrl: string; provider: 'google' | 'wikipedia';
}
interface Page {
  title: string; pageid: number; pageimage?: string; pageprops?: {disambiguation?: string};
  imageinfo?: {thumburl?: string; url?: string; mime: string; width: number; height: number;
    extmetadata?: Record<string, {value: string}>}[];
}
interface Query {
  pages: Page[];
  normalized?: {from: string; to: string}[];
  redirects?: {from: string; to: string}[];
}

const valid = (s: string, limit: number) => typeof s === 'string' && Buffer.byteLength(s) <= limit && /\p{L}|\p{N}/u.test(s) &&
  !/[\x00-\x1f\x7f<>|{}[\]#:\\/]/.test(s);
const filename = (s: string) => valid(s, 240) && /\.(?:jpe?g|png|webp)$/i.test(s);
const title = (s: string) => s.replace(/_/g, ' ').trim().replace(/\s+/g, ' ');

async function pages(host: 'en.wikipedia.org' | 'commons.wikimedia.org', titles: string[], params: Record<string, string>, signal: AbortSignal) {
  const out = new Map<string, Page>();
  const names = [...new Set(titles)];
  for (let i = 0; i < names.length; i += 10) {
    signal.throwIfAborted();
    const batch = names.slice(i, i + 10);
    const query = new URLSearchParams({action: 'query', format: 'json', formatversion: '2', redirects: '1', titles: batch.join('|'), ...params});
    try {
      const response = await fetch('https://' + host + '/w/api.php?' + query, {
        headers: {'User-Agent': 'OdanQuiz/1.0 (https://quiz.odanchem.org/)'}, redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      });
      if (!response.ok) { await response.body?.cancel(); break; }
      const data: Query | undefined = (await response.json()).query;
      if (!data?.pages) continue;
      // Pages come back in page ID order. Keep the original term through normalization and redirects.
      const aliases = new Map([...(data.normalized ?? []), ...(data.redirects ?? [])].map(x => [x.from, x.to]));
      for (const name of batch) {
        let to = name;
        for (let j = 0; j < aliases.size && aliases.has(to); j++) to = aliases.get(to)!;
        const page = data.pages.find(p => p.title === to);
        if (page) out.set(name, page);
      }
    } catch { signal.throwIfAborted(); break; }
  }
  return out;
}

const nonPhoto = /\b(?:diagrams?|schematics?|illustrations?|drawings?|sketch(?:es)?|paintings?|logos?|icons?|vectors?|render(?:s|ed|ing)?|simulations?|3d|ball-and-stick|space-filling|structural formulas?|chemical structures?|artist['’]?s (?:concept|impression))\b/i;
const synthetic = /\b(?:(?:computer|ai|artificial intelligence)[- ]generated|(?:created|generated|made) (?:by|using|with) (?:ai|artificial intelligence)|generative ai|midjourney|dall[-· ]?e|stable diffusion)\b/i;
const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"').replace(/&(?:apos|#39);/gi, "'").replace(/\s+/g, ' ').trim();

function photo(page: Page, provider: CommonsPhoto['provider']): CommonsPhoto | undefined {
  const info = page.imageinfo?.[0];
  if (!Number.isSafeInteger(page.pageid) || page.pageid < 1 || !info || !/^image\/(?:jpeg|png|webp)$/.test(info.mime) ||
      !(info.width >= 180 && info.height >= 120)) return;
  const field = (key: string) => {
    const v = info.extmetadata?.[key]?.value;
    return typeof v === 'string' ? plain(v) : '';
  };
  const author = field('Artist'), license = field('LicenseShortName');
  const about = [page.title, field('Categories'), field('ImageDescription'), author].join(' ').replaceAll('_', ' ');
  if (!author || author.length > 300 || nonPhoto.test(about) || synthetic.test(about)) return;
  let licenseUrl: string;
  if (license === 'Public domain') licenseUrl = 'https://creativecommons.org/publicdomain/mark/1.0/';
  else if (license === 'CC0') licenseUrl = 'https://creativecommons.org/publicdomain/zero/1.0/';
  else {
    const m = /^CC (BY(?:-SA)?) ([1-4]\.0|2\.5)(?: ([a-z]{2}))?$/i.exec(license);
    if (!m) return;
    licenseUrl = 'https://creativecommons.org/licenses/' + m[1].toLowerCase() + '/' + m[2] + '/' + (m[3] ? m[3].toLowerCase() + '/' : '');
    if (!field('LicenseUrl').replace(/^http:/, 'https:').replace(/\/?$/, '/').startsWith(licenseUrl)) return;
  }
  const url = URL.parse(info.thumburl ?? info.url ?? '');
  if (!url || url.protocol !== 'https:' || !['thumb.wikimedia.org', 'upload.wikimedia.org'].includes(url.hostname) ||
      url.port || url.username || url.password || !url.pathname.startsWith('/wikipedia/commons/')) return;
  return {url: url.origin + url.pathname, source: 'https://commons.wikimedia.org/?curid=' + page.pageid, author, license, licenseUrl, provider};
}

export async function commonsPhotos(terms: string[], googleFiles: Map<string, string>, signal: AbortSignal): Promise<Map<string, CommonsPhoto>> {
  const found = new Map<string, CommonsPhoto>();
  const wanted = [...new Set(terms.filter(t => valid(t, 120)))].slice(0, 50);
  const collect = async (files: Map<string, string>, provider: CommonsPhoto['provider']) => {
    const candidates = new Map(wanted.flatMap(term => {
      const file = files.get(term);
      return file && filename(file) ? [[term, 'File:' + title(file)] as const] : [];
    }));
    const results = await pages('commons.wikimedia.org', [...candidates.values()], {
      prop: 'imageinfo', iiprop: 'url|mime|extmetadata|size', iiurlwidth: '500', iiextmetadatalanguage: 'en',
      iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl|Categories|ImageDescription',
    }, signal);
    for (const [term, file] of candidates) {
      const page = results.get(file), entry = page && photo(page, provider);
      if (entry) found.set(term, entry);
    }
  };
  await collect(googleFiles, 'google');
  const missing = wanted.filter(term => !found.has(term));
  const articles = await pages('en.wikipedia.org', missing.map(title), {
    prop: 'pageimages|pageprops', piprop: 'name', pilicense: 'free', pilimit: '50', ppprop: 'disambiguation',
  }, signal);
  const fallback = new Map<string, string>();
  for (const term of missing) {
    const article = articles.get(title(term));
    if (article?.pageimage && article.pageprops?.disambiguation === undefined) fallback.set(term, article.pageimage);
  }
  await collect(fallback, 'wikipedia');
  return found;
}
