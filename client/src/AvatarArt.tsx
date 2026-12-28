import type {CSSProperties, ReactNode} from 'react';
import './avatar.css';

export type Mood = 'thinking' | 'victory' | 'sad';
type Art = {id: number; src: string; animation?: string; poses?: boolean};

// Every picture is an SVG. Glassware, the cat, the squirrel and the viking move by
// themselves (`animation`) and have a still copy (`src`). The other portraits are
// still, in a 320 × 320 grid: only their moving details are drawn over them here.
type Eye = [x: number, y: number, rx: number, ry: number, angle?: number];
function Lids({eyes, color}: {eyes: Eye[]; color: string}) {
  return eyes.map(([x, y, rx, ry, angle = 0]) =>
    <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
      <g className="av-blink">
        <ellipse rx={rx} ry={ry} fill={color} />
        <path d={`M${-rx * .78} 1 Q0 ${ry * .55} ${rx * .78} 1`} fill="none" stroke="#101323" strokeWidth={rx > 10 ? 4 : 3} strokeLinecap="round" />
      </g>
    </g>);
}

function Glint({x, y}: {x: number; y: number}) {
  return <g transform={`translate(${x} ${y})`}><path className="av-glint" fill="white" d="M0 -15 Q2 -2 12 0 Q2 2 0 15 Q-2 2 -12 0 Q-2 -2 0 -15" /></g>;
}
function Bubbles({x, y}: {x: number; y: number}) {
  return <g transform={`translate(${x} ${y})`} fill="none" stroke="white" strokeWidth="2.4">
    <circle className="av-bubble" r="4.5" /><circle className="av-bubble" cx="9" cy="3" r="2.6" />
  </g>;
}

const details: Record<string, ReactNode> = {
  '/avatars/axolotl.svg': <><Lids color="#d3d5ee" eyes={[[162,146,20,19],[232,136,11,16,-14]]} /><Bubbles x={237} y={258} /></>,
  '/avatars/chameleon.svg': <><Lids color="#b4ed12" eyes={[[137,139,24,24],[229,131,9,20,-14]]} /><Glint x={249} y={194} /></>,
  '/avatars/fox.svg': <><Lids color="#ff871c" eyes={[[164,146,21,20],[223,132,11,17,-16]]} /><Glint x={202} y={84} /></>,
  '/avatars/hedgehog.svg': <><Lids color="#ffe1c1" eyes={[[165,155,21,21],[230,150,10,17,-8]]} /><Glint x={182} y={134} /></>,
  '/avatars/moose.svg': <><Lids color="#ba5c25" eyes={[[152,148,20,21],[211,138,10,14,-18]]} /><Glint x={261} y={176} /></>,
  '/avatars/octopus.svg': <><Lids color="#fc4b54" eyes={[[142,139,23,23],[212,128,14,21,-12]]} /><Bubbles x={101} y={237} /></>,
  '/avatars/owl.svg': <><Lids color="#e1bef9" eyes={[[159,142,24,24],[228,136,14,21,-8]]} /><Glint x={128} y={118} /></>,
  '/avatars/penguin.svg': <><Lids color="#fff" eyes={[[138,135,18,21],[206,123,12,19,-12]]} /><Glint x={241} y={185} /></>,
  '/avatars/pig.svg': <><Lids color="#fca7af" eyes={[[143,142,21,21],[210,133,12,17,-10]]} /><Bubbles x={225} y={274} /></>,
  '/avatars/rabbit.svg': <><Lids color="#f7f8fb" eyes={[[168,136,20,18],[221,125,9,16,-24]]} /><Glint x={154} y={231} /></>,
  '/avatars/raccoon.svg': <><Lids color="#332d33" eyes={[[162,141,21,20],[224,133,11,15,-18]]} /><Bubbles x={223} y={273} /></>,
  '/avatars/apparatus.svg': <><Lids color="#aca7fc" eyes={[[136,150,6,6],[178,150,6,6]]} /><Glint x={125} y={113} /></>,
};

function Reaction({mood}: {mood: Mood}) {
  if (mood === 'victory') return <g className="av-reaction" fill="#ffdd58" stroke="#482d19" strokeWidth="3">
    <path d="M240 54 Q243 74 260 76 Q243 78 240 98 Q237 78 220 76 Q237 74 240 54Z" />
    <path d="M264 91 L268 99 276 103 268 107 264 115 260 107 252 103 260 99Z" />
  </g>;
  if (mood === 'sad') return <path className="av-reaction" fill="#95deff" stroke="#133f62" strokeWidth="3" d="M244 64C237 77 219 99 241 101Q264 101 244 64Z"/>;
  return <g className="av-reaction" fill="white" stroke="#10223d" strokeWidth="3">
    <circle cx="211" cy="92" r="4"/><circle cx="228" cy="80" r="6"/><circle cx="248" cy="66" r="9"/>
  </g>;
}

export function AvatarArt({avatar, mood, animate}: {avatar: Art; mood?: Mood; animate: boolean}) {
  const {src, id, animation, poses} = avatar;
  if (!animate) return <img src={src} alt="" />;

  // Use the original stills even when the OS preference changes mid-game.
  const pose = poses && mood ? `-${mood}` : '';
  const detail = details[src];
  return <>
    {animation ? <picture>
      <source media="(prefers-reduced-motion: reduce)" srcSet={src} />
      <img src={`/avatars/${animation}${pose}.svg`} alt="" />
    </picture> : <img src={src} alt="" />}
    {(detail || (!poses && mood)) &&
      <svg className="av-details" viewBox="0 0 320 320" aria-hidden="true" style={{'--offset': `${-(id * 1.73 % 6)}s`} as CSSProperties}>
        {detail}{!poses && mood && <Reaction mood={mood} />}
      </svg>}
  </>;
}
