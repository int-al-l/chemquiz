// A close-up on a photo: a part of it is shown enlarged in a round glass at an empty corner, as in a textbook.
// It becomes part of the picture, so it is there wherever the photo is: on a small tile, in a game, in a file.
export interface Look {/** The part to enlarge, from 0 to 1 of the photo. */ x: number; y: number; /** How many times. */ zoom: number; /** Where the glass stands: 0 top left, 1 top right, 2 bottom right, 3 bottom left. */ corner: number}
export const ZOOM = {min: 2, max: 8, step: 0.5};
type Picture = HTMLImageElement | ImageBitmap;

/** The new picture: its size, where the photo stands in it and how many times it grew. A narrow photo gets room beside it. */
export function layout(w: number, h: number) {
  const long = Math.max(w, h), k = Math.min(1200, Math.max(1000, long)) / long, W = Math.round(Math.max(w * k, h * k * 0.8)), H = Math.round(Math.max(h * k, w * k * 0.7));
  return {W, H, k, w: w * k, h: h * k};
}
type Layout = ReturnType<typeof layout>;
/** The glass in its corner and the small ring, `r`, around the part itself. They never touch: near to its part the glass gets smaller. */
export function glass({W, H, w, h}: Layout, {x, y, zoom, corner}: Look) {
  const side = Math.min(W, H), edge = side * 0.035, px = x * w, py = y * h;
  const at = (R: number) => ({R, r: R / zoom, x: corner === 0 || corner === 3 ? R + edge : W - R - edge, y: corner < 2 ? R + edge : H - R - edge});
  const room = (g: ReturnType<typeof at>) => Math.hypot(px - g.x, py - g.y) - g.R - g.r;
  let g = at(side * 0.24);
  while (g.R > side * 0.17 && room(g) < side * 0.045) g = at(g.R - side * 0.005);
  return {...g, px, py, free: room(g) >= side * 0.02};
}

/** The corner where the glass covers the least of the photo and stays off its own part. */
export function freeCorner(img: Picture, w: number, h: number, look: Omit<Look, 'corner'>): number {
  const l = layout(w, h), c = document.createElement('canvas'), s = 100 / Math.max(l.W, l.H);
  c.width = Math.ceil(l.W * s); c.height = Math.ceil(l.H * s);
  const g = c.getContext('2d', {willReadFrequently: true})!;
  ground(g, img, w, h, c.width, c.height); g.drawImage(img, 0, 0, l.w * s, l.h * s);
  const {data} = g.getImageData(0, 0, c.width, c.height), at = (x: number, y: number) => { const i = (y * c.width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1; };
  const cost = [0, 1, 2, 3].map((corner) => {
    const {x: cx, y: cy, R, free} = glass(l, {...look, corner});
    let sum = 0, n = 0;
    // What changes from one point to the next is a thing, what stays the same is background.
    for (let y = 1; y < c.height; y++) for (let x = 1; x < c.width; x++) if (Math.hypot(x - cx * s, y - cy * s) < R * s) { sum += Math.min(40, Math.abs(at(x, y) - at(x - 1, y)) + Math.abs(at(x, y) - at(x, y - 1))); n++; }
    return sum / n + (free ? 0 : 1000);
  });
  return cost.indexOf(Math.min(...cost));
}
/** A tap is seldom exact: the thing under the finger, such as a thin tube, comes to the middle of the glass. */
export function centred(img: Picture, w: number, h: number, look: Look): {x: number; y: number} {
  const l = layout(w, h), {r, px, py} = glass(l, look), n = 80, s = n / (4 * r), c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d', {willReadFrequently: true})!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, n, n); g.drawImage(img, n / 2 - px * s, n / 2 - py * s, l.w * s, l.h * s);
  const {data} = g.getImageData(0, 0, n, n), light = (x: number, y: number) => { const i = (y * n + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1; };
  let x = n / 2, y = n / 2;
  for (let step = 0; step < 6; step++) {
    let sum = 0, sx = 0, sy = 0;
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) if (Math.hypot(i - x, j - y) < n / 4) {
      const d = Math.min(60, Math.abs(light(i + 1, j) - light(i - 1, j)) + Math.abs(light(i, j + 1) - light(i, j - 1)));
      if (d > 8) { sum += d; sx += d * i; sy += d * j; }
    }
    if (!sum) break;
    x = sx / sum; y = sy / sum;
  }
  // Not farther than the edge of the ring: what was tapped stays in the glass.
  const dx = x - n / 2, dy = y - n / 2, k = Math.min(1, n / 5 / (Math.hypot(dx, dy) || 1)), side = (v: number) => Math.min(1, Math.max(0, v));
  return {x: side((px + dx * k / s) / l.w), y: side((py + dy * k / s) / l.h)};
}
/** A photo without a background stands on white, the room beside a narrow one has the colour of its edge. */
function ground(g: CanvasRenderingContext2D, img: Picture, w: number, h: number, W: number, H: number) {
  const dot = document.createElement('canvas'); dot.width = dot.height = 1;
  const d = dot.getContext('2d')!; d.fillStyle = '#fff'; d.fillRect(0, 0, 1, 1); d.drawImage(img, w - 2, h * 0.3, 2, h * 0.4, 0, 0, 1, 1);
  const [r, b, c] = d.getImageData(0, 0, 1, 1).data; g.fillStyle = `rgb(${r},${b},${c})`; g.fillRect(0, 0, W, H);
}
export function drawCloseup(canvas: HTMLCanvasElement, img: Picture, w: number, h: number, look: Look) {
  const l = layout(w, h), c = canvas.getContext('2d')!, g = glass(l, look), line = Math.min(l.W, l.H) * 0.0045, grey = '#5b6470';
  if (canvas.width !== l.W || canvas.height !== l.H) { canvas.width = l.W; canvas.height = l.H; }
  c.imageSmoothingQuality = 'high';
  ground(c, img, w, h, l.W, l.H); c.drawImage(img, 0, 0, l.w, l.h);
  const circle = (x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); }, stroke = (color: string, width: number) => { c.strokeStyle = color; c.lineWidth = width; c.stroke(); };
  // Only the ring and the glass, nothing between them. A light edge keeps them seen on a dark photo.
  circle(g.px, g.py, g.r); stroke('rgba(255, 255, 255, .9)', line * 2.6); stroke(grey, line);
  c.save(); circle(g.x, g.y, g.R); c.clip();
  ground(c, img, w, h, l.W, l.H);
  const z = l.k * look.zoom; c.drawImage(img, g.x - look.x * w * z, g.y - look.y * h * z, w * z, h * z);
  c.restore();
  circle(g.x, g.y, g.R); stroke('#fff', line * 3); stroke(grey, line * 1.2);
}
