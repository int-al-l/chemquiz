import {links} from '../ui.tsx';
import {Fragment} from 'react';
import sources from './safety-sources.json';

const urls = new Map(Object.entries(sources));

/** Keep the plain text used by saved quizzes and link only known references. */
export function QuizExplanation({text}: {text: string}) {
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
