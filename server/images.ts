// Pictures for imported cards: the server downloads them once and keeps them, so a card never depends on someone else's site.
import {randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {get as httpGet} from 'node:http';
import type {IncomingMessage} from 'node:http';
import {get as httpsGet} from 'node:https';
import {writeFile} from 'node:fs/promises';
import {isIP} from 'node:net';
import {join} from 'node:path';

export const MAX_IMAGE = 5 * 1024 * 1024;
const TIMEOUT = 10_000, HOPS = 3;

/** JPEG, PNG, WebP or GIF, taken from the bytes and not from the name or the header. */
export function imageType(b: Uint8Array): 'jpg' | 'png' | 'webp' | 'gif' | null {
  const s = Buffer.from(b.subarray(0, 12));
  if (s.length < 12) return null;
  if (s.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (s.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (s.subarray(0, 4).toString() === 'RIFF' && s.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (/^GIF8[79]a$/.test(s.subarray(0, 6).toString())) return 'gif';
  return null;
}

/** Addresses inside a home or office network, and the server itself: a link must not reach them. */
function inside(ip: string) {
  if (isIP(ip) !== 4) return true;
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** The picture at the link, or null when it cannot be had: a wrong link, no answer in time, too big, or not a picture. */
export async function download(link: string, signal?: AbortSignal): Promise<{data: Buffer; ext: string} | null> {
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  const timeout = AbortSignal.timeout(TIMEOUT);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  try {
    for (let hop = 0; hop <= HOPS; hop++) {
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (url.username || url.password || url.port) return null;
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const address = isIP(host) ? host : (await lookup(host, {family: 4})).address;
      if (inside(address)) return null;
      // Pin the checked address for this connection, including after each redirect.
      const get = url.protocol === 'https:' ? httpsGet : httpGet;
      const r = await new Promise<IncomingMessage>((resolve, reject) => {
        // Openverse's thumbnail endpoint negotiates the API format before sending image bytes.
        const accept = host === 'api.openverse.org' ? '*/*' : 'image/*';
        get(url, {agent: false, signal: stop, family: 4, headers: {accept, 'user-agent': 'OdanQuiz/1.0 (+https://quiz.odanchem.org)'},
          lookup: (_, __, cb) => cb(null, address, 4)}, resolve).on('error', reject);
      });
      const status = r.statusCode ?? 0;
      if (status >= 300 && status < 400 && r.headers.location) {
        r.destroy();
        url = new URL(r.headers.location, url);
        continue;
      }
      if (status !== 200 || Number(r.headers['content-length']) > MAX_IMAGE) { r.destroy(); return null; }
      const parts: Uint8Array[] = [];
      let size = 0;
      for await (const p of r) {
        size += p.length;
        if (size > MAX_IMAGE) return null;
        parts.push(p);
      }
      const data = Buffer.concat(parts), ext = imageType(data);
      return ext ? {data, ext} : null;
    }
    return null;
  } catch { return null; }
}

/** Downloads a few links at a time; each place in the answer is the picture's address on this site or null. */
export async function keep(links: string[], dir: string): Promise<(string | null)[]> {
  const out: (string | null)[] = links.map(() => null);
  let next = 0;
  const work = async () => {
    for (let i = next++; i < links.length; i = next++) {
      const got = await download(links[i]);
      if (!got) continue;
      const name = `${randomUUID()}.${got.ext}`;
      await writeFile(join(dir, name), got.data);
      out[i] = `/uploads/${name}`;
    }
  };
  await Promise.all(Array.from({length: 4}, work));
  return out;
}
