import {RegExpMatcher, englishDataset, englishRecommendedTransformers} from 'obscenity';
import filter from 'leo-profanity';

const english = new RegExpMatcher({...englishDataset.build(), ...englishRecommendedTransformers});
const russian = new Set(filter.getDictionary('ru').map((w) => w.toLowerCase()));

export function badName(raw: string): boolean {
  const name = raw.replace(/(?<=(^|\s)\S)\s+(?=\S(\s|$))/g, ''); // "a b c" is read as "abc"
  if (english.hasMatch(name)) return true;
  return name.toLowerCase().split(/[^\p{L}]+/u).some((w) => w && russian.has(w));
}
