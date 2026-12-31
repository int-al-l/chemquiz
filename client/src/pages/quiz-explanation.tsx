import {MAX_ANSWERS} from '../../../shared/test.ts';
import {tr} from '../i18n.tsx';
import {links} from '../ui.tsx';
import {Fragment} from 'react';
import sources from './safety-sources.json';

const urls = new Map(Object.entries(sources));
const photoSites = [
  {site: 'Wikimedia Commons', pattern: /^https:\/\/commons\.wikimedia\.org\/\?curid=([1-9]\d{0,15})$/},
  {site: 'Openverse', pattern: /^https:\/\/openverse\.org\/image\/([0-9a-f]{8})(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/$/i},
];

/** Answer order can change during play, so identify each photo by its source ID. */
export function QuizExplanation({text}: {text: string}) {
  const lines = text.trimEnd().split(/\r?\n/);
  let at = lines.length;
  while (at && photoSites.some(({pattern}) => pattern.test(lines[at - 1]))) at--;
  if (at === lines.length || lines.length - at > MAX_ANSWERS) return explanation(text);
  const photos = [...new Set(lines.slice(at))];
  return <>
    {at > 0 && explanation(lines.slice(0, at).join('\n'))}
    {photoSites.map(({site, pattern}) => {
      const files = photos.flatMap(href => {
        const match = pattern.exec(href);
        return match ? [{href, id: '#' + match[1]}] : [];
      });
      if (!files.length) return null;
      const many = files.length > 1, label = tr(`Photo on ${site}`, `Фото на ${site}`);
      return <small key={site} style={{display: 'block'}}>
        {many && tr(`Photos on ${site}`, `Фото на ${site}`)}
        {files.map(({href, id}) => <Fragment key={href}>{many && ' '}<a className="url" href={href} target="_blank" rel="noopener noreferrer"
          aria-label={`${label} ${id}`} onClick={e => e.stopPropagation()}>{many ? id : label}</a></Fragment>)}
      </small>;
    })}
  </>;
}

/** Keep the plain text used by saved quizzes and link only known references. */
function explanation(text: string) {
  const match = / (?:Источник|Source): (.+)\.$/.exec(text);
  if (!match) return links(text);
  const labels = match[1].split('; ');
  return <>{links(text.slice(0, -match[1].length - 1))}{labels.map((label, index) => {
    const href = urls.get(label);
    return <Fragment key={index}>{index > 0 && '; '}{href
      ? <a href={href} target="_blank" rel="noopener noreferrer" style={{color: 'inherit', textDecoration: 'underline'}}>{label}</a>
      : label}</Fragment>;
  })}.</>;
}
