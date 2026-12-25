// Chrome, Edge and Yandex translate a page by putting their own elements in place of each text. React does not know about it:
// it fails when it takes such a text away, and the old words stay when it changes them.
const stands = new WeakMap<Node, ChildNode[]>();
const inPlace = (text: Node, parent: Node) => { const x = stands.get(text); return x?.[0]?.parentNode === parent ? x : null; };

/** Must be called before React starts. */
export function bearTranslation() {
  const {removeChild, insertBefore} = Node.prototype;
  // Changed words come back to the page, and the browser translates them again.
  const words = new MutationObserver((list) => {
    for (const {target} of list) {
      const [first, ...rest] = stands.get(target) ?? [];
      if (!first?.parentNode) continue;
      stands.delete(target);
      rest.forEach((x) => x.remove()); first.replaceWith(target);
    }
  });
  new MutationObserver((list) => {
    // One step, a text gives way to elements; or two: they appear next to the text, and it goes.
    const near = new Map<Node, ChildNode[]>();
    for (const m of list) {
      const added = [...m.addedNodes] as ChildNode[], text = m.removedNodes[0];
      if (added.length && added.every((x) => x instanceof Element)) for (const x of [m.nextSibling, m.previousSibling]) if (x instanceof Text) near.set(x, added);
      if (m.removedNodes.length !== 1 || !(text instanceof Text) || text.isConnected || !text.data.trim()) continue;
      const now = added.length ? added : near.get(text);
      if (!now?.length || !(now[0] instanceof Element) || now[0].parentNode !== m.target) continue;
      stands.set(text, now); words.observe(text, {characterData: true});
    }
  }).observe(document, {childList: true, subtree: true});
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode === this) return removeChild.call(this, child) as T;
    inPlace(child, this)?.forEach((x) => x.remove());
    stands.delete(child);
    return child;
  };
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, before: Node | null): T {
    inPlace(node, this)?.forEach((x) => x.remove());
    return insertBefore.call(this, node, before && before.parentNode !== this ? inPlace(before, this)?.[0] ?? null : before) as T;
  };
}
