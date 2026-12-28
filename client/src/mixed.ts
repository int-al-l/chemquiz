/** The same cards in another order. The number keeps it while the page is reloaded and a card is corrected. */
export function mixed<T extends {id: string}>(cards: T[], seed: number): T[] {
  const place = (id: string) => { let h = seed | 0; for (const c of id) h = Math.imul(h ^ c.codePointAt(0)!, 0x5bd1e995) ^ (h >>> 13); return Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0; };
  return seed ? cards.map((c) => ({c, at: place(c.id)})).sort((a, b) => a.at - b.at).map((x) => x.c) : cards;
}
