// Only use a file title from Google Images. Commons independently supplies the URL, authorship and license.
function commonsFile(link: unknown) {
  if (typeof link !== 'string' || !URL.canParse(link)) return;
  const u = new URL(link);
  if (u.origin !== 'https://commons.wikimedia.org' || !u.pathname.startsWith('/wiki/File:')) return;
  try {
    const name = decodeURIComponent(u.pathname.slice(11)).replaceAll('_', ' ');
    if (/^[^/|#<>\x00-\x1f]{1,240}\.(?:jpe?g|png|webp)$/i.test(name)) return name;
  } catch { /* malformed URL */ }
}

export function googleImages(env: NodeJS.ProcessEnv) {
  const serper = env.SERPER_API_KEY?.trim(), serpApi = env.SERPAPI_API_KEY?.trim();
  const cache = new Map<string, {until: number; file?: string}>();
  const running = new Map<string, Promise<string | undefined>>();

  async function search(term: string, signal: AbortSignal) {
    const q = term + ' photo site:commons.wikimedia.org';
    const settings = {signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), redirect: 'error' as const};
    const r = serper ? await fetch('https://google.serper.dev/images', {
      ...settings, method: 'POST', headers: {'Content-Type': 'application/json', 'X-API-KEY': serper},
      body: JSON.stringify({q, hl: 'en', safe: 'active', tbs: 'itp:photo,sur:cl', num: 8}),
    }) : await fetch('https://serpapi.com/search.json?' + new URLSearchParams({
      q, engine: 'google_images', hl: 'en', safe: 'active', image_type: 'photo', licenses: 'cl', api_key: serpApi!,
    }), settings);
    if (!r.ok) { await r.body?.cancel(); return; }
    const data = await r.json();
    const results = serper ? data?.images : data?.images_results;
    if (!Array.isArray(results)) return;
    const file = results.map(item => commonsFile(item?.link)).find(Boolean);
    if (cache.size >= 300) cache.delete(cache.keys().next().value!);
    cache.set(term, {until: Date.now() + (file ? 86400000 : 600000), file});
    return file;
  }

  return async (terms: string[], signal: AbortSignal) => {
    const files = new Map<string, string>();
    if (!serper && !serpApi) return files;
    let next = 0;
    async function worker() {
      while (next < terms.length && !signal.aborted) {
        const term = terms[next++];
        const hit = cache.get(term);
        if (hit && hit.until > Date.now()) { if (hit.file) files.set(term, hit.file); continue; }
        if (!running.has(term)) running.set(term, search(term, signal).catch(() => undefined).finally(() => running.delete(term)));
        const file = await running.get(term);
        if (file) files.set(term, file);
      }
    }
    await Promise.all([worker(), worker()]);
    return files;
  };
}
