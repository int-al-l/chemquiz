// Lists of cards from a spreadsheet, a .csv/.txt file or an .xlsx file. First column: name, second: description.
export interface Row {name: string; description: string}

/** Splits text into rows and cells. Quotes work as in CSV: "a, b" is one cell and may hold line breaks. */
export function parseRows(text: string): Row[] {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const out: Row[] = [];
  let i = 0;
  while (i < t.length) {
    // The separator is chosen for every row: a tab, then a semicolon, then a comma.
    const eol = t.indexOf('\n', i);
    const line = t.slice(i, eol < 0 ? t.length : eol).replace(/(^|[\t;,])"(?:[^"]|"")*"(?=[\t;,]|$)/g, '$1');
    const sep = line.includes('\t') ? '\t' : line.replace(/(^|[;,])"(?:[^"]|"")*$/, '$1').includes(';') ? ';' : ',';
    const cells: string[] = [];
    let cell = '';
    for (let start = true; ; i++) {
      const ch = t[i];
      if (start && ch === '"') {
        const close = closing(t, i + 1, sep);
        if (close > 0) { cell = t.slice(i + 1, close).replaceAll('""', '"'); i = close; start = false; continue; }
      }
      if (ch === undefined || ch === '\n') { cells.push(cell); i++; break; }
      if (ch === sep) { cells.push(cell); cell = ''; start = true; continue; }
      cell += ch; start = false;
    }
    const [name, description = ''] = cells.map((c) => c.replace(/\s+/g, ' ').trim());
    if (cells.some((c) => c.trim())) out.push({name: name.slice(0, 200), description: description.slice(0, 2000)});
  }
  return out;
}
/** End of a quoted cell, or -1 when the quote is just a character in the text. */
function closing(t: string, from: number, sep: string) {
  for (let i = from; i < t.length; i++) {
    if (t[i] !== '"') continue;
    if (t[i + 1] === '"') { i++; continue; }
    return t[i + 1] === undefined || t[i + 1] === '\n' || t[i + 1] === sep ? i : -1;
  }
  return -1;
}

export async function sheetRows(file: File): Promise<string> {
  if (!/\.xlsx$/i.test(file.name)) {
    const b = await file.arrayBuffer();
    // Excel in Russia saves .csv in windows-1251.
    try { return new TextDecoder('utf-8', {fatal: true}).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
  }
  const {readSheet} = await import('read-excel-file/browser');
  const q = (v: unknown) => { const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v ?? ''); return /["\n\t;,]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
  return (await readSheet(file)).map((r: unknown[]) => [q(r[0]), q(r[1])].join('\t')).join('\n');
}
