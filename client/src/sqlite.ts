// Reads whole tables of an SQLite file, nothing more: enough for the collections of Anki and much smaller than SQLite itself.
// The format: https://www.sqlite.org/fileformat2.html
export type Value = string | number | null;
/** The key of a table with an integer primary key comes as null: its place is `rowid`. */
export interface Rec {rowid: number; values: Value[]}

export function openSqlite(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), text = new TextDecoder();
  if (text.decode(b.subarray(0, 15)) !== 'SQLite format 3') throw Error('Not SQLite');
  const raw = v.getUint16(16), size = raw === 1 ? 65536 : raw, usable = size - b[20], pages = Math.floor(b.length / size);
  // Seven bits in a byte, eight in the ninth. Numbers of Anki fit into a double.
  const varint = (at: number): [number, number] => {
    let n = 0;
    for (let i = 0; i < 8; i++) { const x = b[at + i]; n = n * 128 + (x & 127); if (x < 128) return [n, at + i + 1]; }
    return [n * 256 + b[at + 8], at + 9];
  };
  const int = (d: DataView, at: number, len: number) => { let n = d.getInt8(at); for (let i = 1; i < len; i++) n = n * 256 + d.getUint8(at + i); return n; };
  function payload(at: number, length: number, index: boolean) {
    const least = Math.floor((usable - 12) * 32 / 255) - 23, most = index ? Math.floor((usable - 12) * 64 / 255) - 23 : usable - 35;
    if (length <= most) return b.subarray(at, at + length);
    if (length > b.length) throw Error('Damaged file');
    const part = least + (length - least) % (usable - 4), here = part <= most ? part : least;
    const out = new Uint8Array(length);
    out.set(b.subarray(at, at + here));
    let next = v.getUint32(at + here), done = here;
    while (done < length) {
      if (!next || next > pages) throw Error('Damaged file');
      const p = (next - 1) * size, n = Math.min(usable - 4, length - done);
      out.set(b.subarray(p + 4, p + 4 + n), done);
      done += n; next = v.getUint32(p);
    }
    return out;
  }
  function record(p: Uint8Array): Value[] {
    const d = new DataView(p.buffer, p.byteOffset, p.byteLength), out: Value[] = [];
    const small = (at: number): [number, number] => { let n = 0; for (;;) { const x = p[at++]; n = n * 128 + (x & 127); if (!(x >= 128)) return [n, at]; } };
    let [end, at] = small(0), body = end;
    while (at < end) {
      let type: number;
      [type, at] = small(at);
      const len = type >= 12 ? (type - 12) >> 1 : [0, 1, 2, 3, 4, 6, 8, 8, 0, 0][type] ?? 0;
      out.push(type === 0 ? null : type === 8 ? 0 : type === 9 ? 1 : type === 7 ? d.getFloat64(body) : type < 7 ? int(d, body, len) : text.decode(p.subarray(body, body + len)));
      body += len;
    }
    return out;
  }
  function rows(root: number): Rec[] {
    const out: Rec[] = [];
    let seen = 0;
    const walk = (page: number) => {
      if (page < 1 || page > pages || ++seen > pages) throw Error('Damaged file');
      const start = (page - 1) * size, h = page === 1 ? 100 : start, type = b[h], count = v.getUint16(h + 3), inner = type === 2 || type === 5, index = type === 2 || type === 10;
      if (![2, 5, 10, 13].includes(type)) throw Error('Damaged file');
      for (let i = 0; i < count; i++) {
        let at = start + v.getUint16(h + (inner ? 12 : 8) + i * 2), length = 0, rowid = 0;
        if (inner) { walk(v.getUint32(at)); at += 4; if (!index) continue; }
        [length, at] = varint(at);
        if (!index) [rowid, at] = varint(at);
        out.push({rowid, values: record(payload(at, length, index))});
      }
      if (inner) walk(v.getUint32(h + 8));
    };
    walk(root);
    return out;
  }
  const schema = rows(1);
  return (table: string): Rec[] | null => { const t = schema.find(({values: x}) => x[0] === 'table' && x[1] === table); return t ? rows(Number(t.values[3])) : null; };
}
