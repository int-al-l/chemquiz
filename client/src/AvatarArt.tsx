import type {CSSProperties, ReactNode} from 'react';
import './avatar.css';

export type Mood = 'thinking' | 'victory' | 'sad';
type Art = {id: number; src: string; animation?: string; poses?: boolean};

// The WebP portraits are 320 × 320. Keep the frame still and draw only the
// moving details in the portrait's coordinates, even on the large game board.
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
  '/avatars/axolotl.webp': <><Lids color="#d3d5ee" eyes={[[162,146,20,19],[232,136,11,16,-14]]} /><Bubbles x={237} y={258} /></>,
  '/avatars/chameleon.webp': <><Lids color="#b4ed12" eyes={[[137,139,24,24],[229,131,9,20,-14]]} /><Glint x={249} y={194} /></>,
  '/avatars/fox.webp': <><Lids color="#ff871c" eyes={[[164,146,21,20],[223,132,11,17,-16]]} /><Glint x={202} y={84} /></>,
  '/avatars/hedgehog.webp': <><Lids color="#ffe1c1" eyes={[[165,155,21,21],[230,150,10,17,-8]]} /><Glint x={182} y={134} /></>,
  '/avatars/moose.webp': <><Lids color="#ba5c25" eyes={[[152,148,20,21],[211,138,10,14,-18]]} /><Glint x={261} y={176} /></>,
  '/avatars/octopus.webp': <><Lids color="#fc4b54" eyes={[[142,139,23,23],[212,128,14,21,-12]]} /><Bubbles x={101} y={237} /></>,
  '/avatars/owl.webp': <><Lids color="#e1bef9" eyes={[[159,142,24,24],[228,136,14,21,-8]]} /><Glint x={128} y={118} /></>,
  '/avatars/penguin.webp': <><Lids color="#fff" eyes={[[138,135,18,21],[206,123,12,19,-12]]} /><Glint x={241} y={185} /></>,
  '/avatars/pig.webp': <><Lids color="#fca7af" eyes={[[143,142,21,21],[210,133,12,17,-10]]} /><Bubbles x={225} y={274} /></>,
  '/avatars/rabbit.webp': <><Lids color="#f7f8fb" eyes={[[168,136,20,18],[221,125,9,16,-24]]} /><Glint x={154} y={231} /></>,
  '/avatars/raccoon.webp': <><Lids color="#332d33" eyes={[[162,141,21,20],[224,133,11,15,-18]]} /><Bubbles x={223} y={273} /></>,
  '/avatars/apparatus.webp': <><Lids color="#aca7fc" eyes={[[136,150,6,6],[178,150,6,6]]} /><Glint x={125} y={113} /></>,
  '/avatars/burner.webp': <>
    <Lids color="#c3e6f4" eyes={[[150,218,5,6],[178,218,5,6]]} />
    <path className="av-flame" fill="#ffda59" d="M143 111Q138 96 151 78L152 87L160 65Q185 97 174 111L165 117V108H155V117Z"/>
    <path className="av-core" fill="#fff7c0" d="M151 114Q147 103 160 87Q174 104 168 115L165 116V108H155V116Z"/>
  </>,
  '/avatars/mortar.webp': <>
    <Lids color="#e7f6fc" eyes={[[145,194,5,6],[175,194,5,6]]} />
    <path fill="#f7bad0" d="M166 114L204 58H242V102L201 122Z" />
    <path fill="#e7f6fc" stroke="#0d1b2a" strokeWidth="4" d="M165 116Q199 117 221 123L215 129Q200 124 163 124" />
    <g className="av-grind">
      <path fill="#e5f5fa" stroke="#0d1b2a" strokeWidth="5" d="M151 146L202 85A18 18 0 1 1 221 98L181 149" />
      <path fill="#bbd9e6" d="M168 148L213 92Q232 88 228 73Q240 90 219 96L180 149Z" />
    </g>
  </>,
  '/avatars/pipette.webp': <>
    <Lids color="#e4f5fb" eyes={[[150,159,5,6,32],[172,173,5,6,32]]} />
    <path className="av-drip" fill="#79d5fa" stroke="#162b42" strokeWidth="2.5" d="M93 260Q80 277 93 277T93 260Z"/>
  </>,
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
