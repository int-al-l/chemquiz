// Кирпичики для рисованных экранов: окно, кнопка, переключатель, плитка, рамка-подсказка.
import { widths } from './inter-widths.mjs'

const W = {}
for (const [n, s] of Object.entries(widths)) for (const c of s) W[c] = +n
export const width = (s, size, bold) => [...String(s)].reduce((a, c) => a + (W[c] ?? 600), 0) / 1000 * size * (bold ? 1.03 : 1)

export const C = { ink: '#262626', soft: '#666', line: '#dcdcdc', amber: '#ffbe5c', link: '#0a6ed1', green: '#146b41', red: '#b0002a', mark: '#c2570c', ground: '#fff1d9' }
const tones = { amber: ['#ffe9c6', '#8a4a00'], blue: ['#dcebfb', '#0a6ed1'], green: ['#d6f2e3', '#146b41'], gray: ['#efefef', '#555'], red: ['#fde8ec', '#b0002a'] }

export const icons = {
  group: 'M9 5a3 3 0 1 0 0 6a3 3 0 0 0 0-6M3 19c.5-3.500 3-5 6-5s5.500 1.500 6 5M16 5.500a3 3 0 0 1 0 5.500M17.500 14.300c2 .7 3.200 2.200 3.500 4.700',
  cap: 'M2 9l10-5 10 5-10 5zM6 11.500V17c3 2.500 9 2.500 12 0v-5.500M22 9v6',
  invite: 'M10 5a3.500 3.500 0 1 0 0 7a3.500 3.500 0 0 0 0-7M3 20c.5-4 3.500-5.500 7-5.500 1.500 0 3 .3 4 1M18 13v7M14.500 16.500h7',
  play: 'M8 5l11 7-11 7z', book: 'M6 3h13v18H6.500A1.500 1.500 0 0 1 5 19.500V4.500A1.500 1.500 0 0 1 6.500 3M5 17.500h14', deck: 'M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2.500h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', quiz: 'M6 3h12v18H6zM9 8l1.200 1.200L12.500 7M15 8h.5M9 14l1.200 1.200 2.300-2.200M15 14h.5',
  flask: 'M9 3h6M10 3v6L4.500 18.500A1.700 1.700 0 0 0 6 21h12a1.700 1.700 0 0 0 1.500-2.500L14 9V3M7 15h10', atom: 'M12 11.500v1M4 8c2-4 18 4 16 8s-18-4-16-8M20 8c-2-4-18 4-16 8s18-4 16-8M12 2.500c4.500 0 4.500 19 0 19s-4.500-19 0-19',
  drop: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', star: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1 5.900L12 16.900l-5.200 2.800 1-5.900L3.500 9.700l5.900-.8z', bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.500.9 1.200.9 2.100h5.200c0-.9.3-1.600.9-2.100A6 6 0 0 0 12 3z',
  list: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', back: 'M15 18l-6-6 6-6', fwd: 'M9 18l6-6-6-6', down: 'M6 9l6 6 6-6', dots: 'M5 12h.01M12 12h.01M19 12h.01', ok: 'M5 12.500l5 5 9-10.500',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9v.01', import: 'M12 4v11M8 11l4 4 4-4M4 16v4h16v-4', share: 'M12 15V4M8 8l4-4 4 4M5 12v8h14v-8', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', edit: 'M5 19l1-4L16.500 4.500l3 3L9 18zM14 7l3 3',
  search: 'M10.500 4a6.500 6.500 0 1 0 0 13a6.500 6.500 0 0 0 0-13M15.500 15.500L20 20', mark: 'M7 4h10v16l-5-4-5 4z', screen: 'M3 4h18v12H3zM8 20h8M12 16v4', clock: 'M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16M12 8v4.500l3 2', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4.500M17 6h3c0 3-1 4-3 4.500M12 14v4M8.500 20h7M10 20l.5-2h3l.5 2',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  undo: 'M9 14l-5-5 5-5M4 9h10a5.500 5.500 0 0 1 0 11h-3', flag: 'M6 21V4M6 5h12l-2.500 4L18 13H6', alert: 'M12 3l9.500 17h-19zM12 10v4M12 17v.01', shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', user: 'M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8M4.500 20c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500', cards: 'M8 8h12v12H8zM4 16V4h12', help: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 16.500v.01', info: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18M12 11v5M12 8v.01',
}

const e = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const R = (x, y, w, h, o = {}) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${o.r ?? 10}" fill="${o.fill ?? '#fff'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 1.5}"` : ''}${o.dash ? ' stroke-dasharray="5 4"' : ''}/>`
export const Dot = (x, y, r, fill, stroke) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="2.5"` : ''}/>`
export const Line = (x1, y1, x2, y2, c = C.line) => `<path d="M${x1} ${y1}L${x2} ${y2}" stroke="${c}" stroke-width="1.5"/>`
export const I = (name, x, y, s = 22, c = C.ink, sw = 2) => `<g transform="translate(${x} ${y}) scale(${s / 24})"><path d="${icons[name]}" fill="none" stroke="${c}" stroke-width="${name === 'dots' ? 3.2 : sw}" stroke-linecap="round" stroke-linejoin="round"/></g>`

// Надпись. fit: ширина, в которую она должна войти: шрифт уменьшится сам.
export function T(x, y, s, o = {}) {
  let size = o.size ?? 17
  const bold = (o.w ?? 400) >= 600
  if (o.fit) while (width(s, size, bold) > o.fit && size > 9) size -= .5
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${o.w ?? 400}" fill="${o.fill ?? C.ink}"${o.mid ? ' text-anchor="middle"' : o.end ? ' text-anchor="end"' : ''}${o.space ? ` letter-spacing="${o.space}"` : ''}>${e(s)}</text>`
}
// Текст в несколько строк; возвращает строки SVG.
export function Wrap(x, y, s, max, o = {}) {
  const size = o.size ?? 17, out = []; let row = ''
  for (const word of s.split(' ')) { const next = row ? row + ' ' + word : word; if (row && width(next, size, (o.w ?? 400) >= 600) > max) { out.push(row); row = word } else row = next }
  out.push(row)
  return out.map((r, i) => T(x, y + i * (o.lh ?? size * 1.35), r, { ...o, size })).join('')
}
export const Tile = (icon, tone, x, y, s = 44) => R(x, y, s, s, { fill: tones[tone][0], r: s / 4.5 }) + I(icon, x + s * .24, y + s * .24, s * .52, tones[tone][1])
// Значок и надпись по центру прямоугольника.
export function Label(x, y, w, h, s, o = {}) {
  const ic = o.icon ? (o.size ?? 17) + 3 : 0, gap = ic ? 7 : 0; let size = o.size ?? 17
  while (width(s, size, true) + ic + gap > w - 14 && size > 9) size -= .5
  const tw = width(s, size, true), left = x + (w - tw - ic - gap) / 2
  return (ic ? I(o.icon, left, y + (h - ic) / 2, ic, o.fill ?? C.ink) : '') + (ic ? T(left + ic + gap, y + h / 2 + size * .35, s, { size, w: o.w ?? 600, fill: o.fill }) : T(x + w / 2, y + h / 2 + size * .35, s, { size, w: o.w ?? 600, fill: o.fill, mid: true }))
}
const kinds = { go: { fill: C.amber }, alt: { fill: '#fff', stroke: '#c9c9c9' }, off: { fill: '#ececec', ink: '#8b8b8b' }, saved: { fill: '#e3f5ec', stroke: '#8fd0b0', ink: C.green }, red: { fill: '#fff', stroke: '#d9708a', ink: C.red }, dash: { fill: '#fff', stroke: '#9a9a9a', dash: true } }
export const Btn = (x, y, w, h, s, kind = 'alt', o = {}) => R(x, y, w, h, kinds[kind]) + Label(x, y, w, h, s, { fill: kinds[kind].ink, w: kind === 'go' ? 600 : 500, ...o })
export function Seg(x, y, w, h, list, on = 0, o = {}) {
  const k = (w - 8) / list.length
  return R(x, y, w, h, { fill: '#efefef' }) + `<rect x="${x + 4 + k * on}" y="${y + 4}" width="${k}" height="${h - 8}" rx="8" fill="#fff" stroke="#d5d5d5"/>` + list.map((s, i) => T(x + 4 + k * i + k / 2, y + h / 2 + (o.size ?? 16) * .35, s, { size: o.size ?? 16, w: i === on ? 600 : 500, mid: true, fit: k - 8 })).join('')
}
/** Buttons in lines as long as `w`; the first `on` of them are pressed. */
export function Chips(x, y, w, list, on = 0) {
  let left = x, top = y, out = ''
  list.forEach((s, i) => {
    const wide = Math.ceil(width(s, 14, true)) + 26
    if (left + wide > x + w) { left = x; top += 42 }
    out += R(left, top, wide, 34, i < on ? { fill: '#fff5e6', stroke: '#e8a33d' } : { stroke: '#c4c4c4' }) + T(left + 13, top + 22, s, { size: 14, w: 500 })
    left += wide + 8
  })
  return out
}
export const Input = (x, y, w, h, s, o = {}) => R(x, y, w, h, { stroke: o.focus ? C.link : '#c4c4c4', sw: o.focus ? 2.5 : 1.5, r: 9 }) + (o.icon ? I(o.icon, x + 11, y + h / 2 - 9, 18, C.soft) : '') + T(o.mid ? x + w / 2 : x + (o.icon ? 36 : 13), y + h / 2 + (o.size ?? 16) * .35, s, { size: o.size ?? 16, fill: o.ph ? '#777' : C.ink, mid: o.mid, w: o.w ?? 400, fit: w - 26 })
export const Toggle = (x, y, on) => `<rect x="${x}" y="${y}" width="44" height="25" rx="12.500" fill="${on ? '#b86e00' : '#8c8c8c'}"/><circle cx="${on ? x + 31 : x + 13}" cy="${y + 12.5}" r="9.500" fill="#fff"/>`
export const Bar = (x, y, w, ok = 0, mid = 0, h = 6) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#e4e4e4"/>` + (ok + mid ? `<rect x="${x}" y="${y}" width="${w * (ok + mid)}" height="${h}" rx="${h / 2}" fill="${mid ? '#ffb347' : '#2c9a63'}"/>` : '') + (ok && mid ? `<rect x="${x}" y="${y}" width="${w * ok}" height="${h}" rx="${h / 2}" fill="#2c9a63"/>` : '')
export const Tick = (x, y, on, s = 24) => on ? R(x, y, s, s, { fill: C.green, r: 6 }) + I('ok', x + s * .15, y + s * .15, s * .7, '#fff', 3.4) : R(x, y, s, s, { stroke: '#8a8a8a', r: 6, sw: 2 })
export const Pill = (x, y, s, o = {}) => { const size = o.size ?? 14, w = width(s, size, true) + 18; return `<rect x="${o.end ? x - w : x}" y="${y}" width="${w}" height="${size + 11}" rx="${(size + 11) / 2}" fill="${o.fill ?? '#d6f2e3'}"/>` + T((o.end ? x - w : x) + 9, y + size + 3, s, { size, w: 600, fill: o.ink ?? C.green }) }
// Лицо игрока: цветной круг с предметом. Настоящие аватары сайта сюда не копируются.
const faces = [['#8ecbff', 'flask'], ['#ffd15c', 'star'], ['#9be3c0', 'drop'], ['#ffb3a1', 'bolt'], ['#c9b6ff', 'atom'], ['#ffe08a', 'bulb']]
export const Face = (x, y, r, n = 0) => Dot(x, y, r, faces[n % 6][0], '#1f2a44') + I(faces[n % 6][1], x - r * .55, y - r * .55, r * 1.1, '#1f2a44')
export function Qr(x, y, s) {
  const n = 21, k = s / n; let d = '', seed = 7
  const eye = (a, b) => (a < 7 && b < 7) || (a > 13 && b < 7) || (a < 7 && b > 13)
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { seed = (seed * 73 + 41) % 997; if (!eye(a, b) && seed % 2) d += `M${(x + a * k).toFixed(1)} ${(y + b * k).toFixed(1)}h${k.toFixed(2)}v${k.toFixed(2)}h-${k.toFixed(2)}z` }
  const E = (a, b) => `<rect x="${x + a * k + k / 2}" y="${y + b * k + k / 2}" width="${k * 6}" height="${k * 6}" fill="none" stroke="#222" stroke-width="${k}"/><rect x="${x + (a + 2) * k}" y="${y + (b + 2) * k}" width="${k * 3}" height="${k * 3}" fill="#222"/>`
  return `<path d="${d}" fill="#222"/>` + E(0, 0) + E(14, 0) + E(0, 14)
}
export const Win = (x, y, w, h, r = 16) => `<rect x="${x}" y="${y + 5}" width="${w}" height="${h}" rx="${r}" fill="#a86a1c" opacity=".16"/>` + R(x, y, w, h, { r })
export const Head = (x, y, w, s, extra = '') => T(x + 20, y + 35, s, { size: 20, w: 600, fit: w - 70 }) + I('x', x + w - 40, y + 18, 21) + extra
// Рамка вокруг важного места, с номером шага из статьи.
export const Ring = (x, y, w, h, n) => `<rect x="${x - 5}" y="${y - 5}" width="${w + 10}" height="${h + 10}" rx="14" fill="none" stroke="${C.mark}" stroke-width="3.500"/>` + (n ? Dot(x - 5 + 2, y - 5 + 2, 13, C.mark) + T(x - 3, y + 3, n, { size: 16, w: 700, fill: '#fff', mid: true }) : '')
export const svg = (h, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 ${h}" width="600" height="${h}" font-family="Inter, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" role="img"><title>${e(title)}</title><rect width="600" height="${h}" rx="18" fill="${C.ground}"/>${body}</svg>\n`
