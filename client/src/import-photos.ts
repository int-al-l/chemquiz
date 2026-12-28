import {unzipSync, strFromU8} from 'fflate';

const image = /\.(png|jpe?g|webp|gif|avif|bmp)$/i;
export const photoKey = (name: string) => name.trim().replaceAll('\\', '/').normalize('NFC').toLowerCase();
export type Photos = Map<string, File>;

/** Only what a table needs: its markup and its pictures. */
function unpack(bytes: ArrayBuffer) {
  let total = 0, count = 0;
  if (bytes.byteLength > 100 * 1024 ** 2) throw Error('Archive too large');
  return unzipSync(new Uint8Array(bytes), {filter: ({name, originalSize}) => {
    if (!/^xl\//i.test(name) || !(/\.(xml|rels)$/i.test(name) || image.test(name))) return false;
    total += originalSize;
    if (++count > 3000 || total > 150 * 1024 ** 2) throw Error('Archive too large');
    return true;
  }});
}
export function photo(bytes: Uint8Array, name: string) {
  const ext = name.split('.').pop()!.toLowerCase();
  return new File([new Uint8Array(bytes)], name, {type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext)});
}

export function matchPhoto(photos: Photos, name: string) {
  return photos.get(photoKey(name));
}

// Excel stores floating pictures in drawing anchors and in-cell pictures in rich values.
/** `column` is where the photos stand. In a quiz the answers may be photos too: `answers` are their columns; a picture over words is left out there, one over * is a right answer. */
export function workbookPhotos(bytes: ArrayBuffer, rows: unknown[][], column = 2, answers: number[] = []): Photos {
  const files = unpack(bytes);
  const photos: Photos = new Map();
  const xml = (path: string) => files[path] ? new DOMParser().parseFromString(strFromU8(files[path]), 'application/xml') : undefined;
  const nodes = (root: Document | Element | undefined, tag: string) => Array.from(root?.getElementsByTagNameNS('*', tag) ?? []);
  const ref = (el: Element | undefined, attr = 'id') => Array.from(el?.attributes ?? []).find(a => a.localName === attr)?.value ?? '';
  function relations(path: string) {
    const rel = xml(path.replace(/([^/]+)$/, '_rels/$1.rels'));
    const map = new Map<string, string>();
    for (const item of nodes(rel, 'Relationship')) {
      const target = ref(item, 'Target');
      if (target && ref(item, 'TargetMode') !== 'External') map.set(ref(item, 'Id'), new URL(target, 'https://xlsx.local/' + path).pathname.slice(1));
    }
    return map;
  }
  function attach(row: number, col: number, path?: string) {
    if (!path || !image.test(path) || !files[path] || !Number.isInteger(row) || row < 0 || row > 10000) return;
    while (rows.length <= row) rows.push([]);
    while (rows[row].length < col) rows[row].push('');
    const was = String(rows[row][col] ?? '').trim();
    if (col !== column && was && was !== '*') return;
    const name = 'Excel-' + (row + 1) + (col === column ? '-' : `-${col + 1}-`) + path.split('/').pop();
    rows[row][col] = (col === column ? '' : was) + name;
    photos.set(photoKey(name), photo(files[path], name));
  }
  const book = 'xl/workbook.xml';
  const sheet = relations(book).get(ref(nodes(xml(book), 'sheet')[0])) ?? 'xl/worksheets/sheet1.xml';
  const doc = xml(sheet);
  const drawing = relations(sheet).get(ref(nodes(doc, 'drawing')[0]));
  if (drawing) {
    const links = relations(drawing);
    for (const from of nodes(xml(drawing), 'from')) {
      const col = Number(nodes(from, 'col')[0]?.textContent);
      if (col !== column && !answers.includes(col)) continue;
      const id = ref(nodes(from.parentElement ?? undefined, 'blip')[0], 'embed');
      attach(Number(nodes(from, 'row')[0]?.textContent), col, links.get(id));
    }
  }
  const rich = 'xl/richData/richValueRel.xml';
  if (files[rich]) {
    const links = relations(rich);
    const pictures = nodes(xml(rich), 'rel').map(el => links.get(ref(el)));
    const values = nodes(xml('xl/richData/rdrichvalue.xml'), 'rv').map(el => pictures[Number(nodes(el, 'v')[0]?.textContent)]);
    const meta = xml('xl/metadata.xml');
    const indices = nodes(nodes(meta, 'valueMetadata')[0], 'bk').map(el => Number(ref(nodes(el, 'rc')[0], 'v')));
    const richIds = nodes(meta, 'rvb').map(el => Number(ref(el, 'i')));
    for (const cell of nodes(doc, 'c')) {
      const addr = ref(cell, 'r');
      const [, letters, line] = /^([A-Z]+)(\d+)$/.exec(addr) ?? [];
      const col = letters?.length === 1 ? letters.charCodeAt(0) - 65 : -1;
      if ((col !== column && !answers.includes(col)) || !ref(cell, 'vm')) continue;
      const i = indices[Number(ref(cell, 'vm')) - 1];
      attach(Number(line) - 1, col, values[richIds[i] ?? i]);
    }
  }
  return photos;
}
