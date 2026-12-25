// The same deck or quiz may be open in two places. Saving it on one device keeps what has been added or changed on the other.
/** What the editor has done since it was opened: `seen` is all it had then, `same` is what it has not touched. */
export interface Since {seen: string[]; same: string[]; /** The name and the cover are as they were. */ head: boolean}

export function since<T extends {id: string}>(was: T[], now: T[], key: (x: T) => string, head: boolean): Since {
  const old = new Map(was.map((x) => [x.id, key(x)]));
  return {seen: [...old.keys()], same: now.filter((x) => old.get(x.id) === key(x)).map((x) => x.id), head};
}

/** `mine` over `theirs`. `more`: something in the list is not from `mine`. */
export function merge<T extends {id?: string}>(theirs: T[], mine: T[], s: Since, key: (x: T) => string): {list: T[]; more: boolean} {
  const now = new Map(theirs.map((x) => [x.id, x])), seen = new Set(s.seen), same = new Set(s.same);
  let more = false;
  const list = mine.flatMap((x) => {
    const other = now.get(x.id);
    if (!x.id || !same.has(x.id)) return [x];
    // Not touched here: the other device has changed it or taken it out.
    if (!other || key(other) !== key(x)) more = true;
    return other ? [other] : [];
  });
  const here = new Set(mine.map((x) => x.id));
  theirs.forEach((x, i) => {
    if (here.has(x.id) || seen.has(x.id!)) return;
    more = true;
    // After the one it follows on the other device.
    let at = -1;
    for (let k = i - 1; k >= 0 && at < 0; k--) at = list.findIndex((y) => y.id === theirs[k].id);
    list.splice(at < 0 && i > 0 ? list.length : at + 1, 0, x);
  });
  return list.length ? {list, more} : {list: mine, more: false};
}

const ids = {type: 'array', maxItems: 4000, items: {type: 'string', maxLength: 60}, default: []};
export const sinceSchema = {type: 'object', properties: {seen: ids, same: ids, head: {type: 'boolean', default: false}}};
