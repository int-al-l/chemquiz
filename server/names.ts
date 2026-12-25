import {RegExpMatcher, englishDataset, englishRecommendedTransformers} from 'obscenity';
import filter from 'leo-profanity';

const english = new RegExpMatcher({...englishDataset.build(), ...englishRecommendedTransformers});
const russian = new Set(filter.getDictionary('ru').map((w) => w.toLowerCase()));

export function badName(raw: string): boolean {
  const name = raw.replace(/(?<=(^|\s)\S)\s+(?=\S(\s|$))/g, ''); // "a b c" is read as "abc"
  if (english.hasMatch(name)) return true;
  return name.toLowerCase().split(/[^\p{L}]+/u).some((w) => w && russian.has(w));
}

const parts = new Intl.Segmenter('ru', {granularity: 'grapheme'});
/** A name as everyone sees it: nothing invisible, no letters turned backwards, no towers of accents over the line, and no half of an emoji at the end. */
export function cleanName(raw: unknown, max: number): string {
  const text = String(raw ?? '').normalize('NFC').replace(/[\u115f\u1160\u2800\u3164\uffa0]/g, ' ')
    .replace(/(?<!\p{Extended_Pictographic}\ufe0f?)\u200d|(?!\u200d)\p{Cf}|\p{Cc}(?<!\s)/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim();
  let out = '';
  for (const {segment} of parts.segment(text)) { if (out.length + segment.length > max) break; out += segment; }
  return out.trim();
}
