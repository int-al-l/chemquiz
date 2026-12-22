// What a table changes in a deck that already has cards.
export interface Known {name: string; description: string}
/** same: equal to a card of the deck; twice: equal to an earlier row; changed: a card with this name says something else; added: a new one. */
export type Verdict = {kind: 'added'} | {kind: 'same' | 'twice'} | {kind: 'changed'; with: number};

// Case matters: Co and CO are different substances.
const key = (s: string) => s.replace(/\s+/g, ' ').trim().normalize('NFC');

/** `samePhoto` compares the photo of an incoming row with that of a card, or with an earlier row.
 *  An empty description or photo in a row says nothing about the card, so it is not a difference. */
export async function diffImport(cards: Known[], rows: Known[], hasPhoto: (row: number) => boolean,
  samePhoto: (row: number, other: {card: number} | {row: number}) => Promise<boolean>): Promise<Verdict[]> {
  const byName = new Map<string, number[]>();
  cards.forEach((c, i) => { const k = key(c.name); byName.set(k, [...byName.get(k) ?? [], i]); });
  const words = (row: Known, other: Known) => !key(row.description) || key(row.description) === key(other.description);
  const taken = new Set<number>(), out: Verdict[] = rows.map(() => ({kind: 'added'}));
  // Exact matches first: of several cards with one name each row finds its own.
  const rest: number[] = [];
  for (const [r, row] of rows.entries()) {
    let same = false, twice = false;
    for (const c of byName.get(key(row.name)) ?? []) {
      if (!words(row, cards[c]) || (hasPhoto(r) ? !await samePhoto(r, {card: c}) : !key(row.name))) continue;
      same = true; taken.add(c); break;
    }
    if (!same) for (let e = 0; e < r && !twice; e++) {
      twice = key(rows[e].name) === key(row.name) && key(rows[e].description) === key(row.description) && hasPhoto(e) === hasPhoto(r) && (!hasPhoto(r) || await samePhoto(r, {row: e}));
    }
    if (same || twice) out[r] = {kind: same ? 'same' : 'twice'}; else rest.push(r);
  }
  for (const r of rest) {
    // Photos without a name have nothing to be recognised by.
    const c = key(rows[r].name) ? byName.get(key(rows[r].name))?.find((i) => !taken.has(i)) : undefined;
    if (c !== undefined) { taken.add(c); out[r] = {kind: 'changed', with: c}; }
  }
  return out;
}
