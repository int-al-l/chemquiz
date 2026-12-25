/** A drawing that is see-through and almost white where it is not: on a white page there would be nothing to see. */
export function isPale(img: CanvasImageSource, width: number, height: number) {
  if (!width || !height) return false;
  const k = Math.min(1, 96 / Math.max(width, height)), w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true});
  if (!g) return false;
  let data: Uint8ClampedArray;
  try { g.drawImage(img, 0, 0, w, h); ({data} = g.getImageData(0, 0, w, h)); } catch { return false; } // a photo from another site cannot be read
  return paleShare(data);
}
/** Of the pixels (red, green, blue, opacity) that can be seen, at least nine in ten are light, and a part of the picture is empty. */
export function paleShare(data: ArrayLike<number>) {
  let clear = 0, seen = 0, light = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 24) { clear++; continue; }
    seen++;
    if (Math.min(data[i], data[i + 1], data[i + 2]) >= 200) light++;
  }
  return seen > 0 && clear > data.length / 4 * .05 && light >= seen * .9;
}
