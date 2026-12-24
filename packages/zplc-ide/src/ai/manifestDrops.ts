/**
 * What a new zplc.json loses of the saved one (R4-26). An agent sends the whole file, so a section it did not know of, such as
 * the interlocks, would go without a word. Places only, never a value, and only the places that are shown: a hidden one is told by
 * `restoreHidden` (hiddenFields.ts), by the name that `omitted` gives it and no more.
 */
import { canonicalManifest } from './changeSetPrepare';
import { manifestView } from './manifestPrivacy';

export interface Place {
  /** With the number of each item, as `omitted` names a place. */
  path: string;
  /** With the name of each item that has one, as a person reads it. */
  alias: string;
}
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** A list whose items are told apart by a name each. */
const isNamed = (list: unknown[]): list is Array<{ name: string }> =>
  list.every((item) => isObject(item) && typeof item.name === 'string') &&
  new Set(list.map((item) => (item as { name: string }).name)).size === list.length;

/**
 * A key, a task or other named item, an interlock pair (in either order), or an item of any other list that got shorter. A
 * changed value is not a drop: the writer sent another one in its place.
 */
function droppedPlaces(before: unknown, after: unknown, at: Place = { path: '', alias: '' }): Place[] {
  const inside = (key: string): Place => ({ path: at.path ? `${at.path}.${key}` : key, alias: at.alias ? `${at.alias}.${key}` : key });
  const item = (index: number, name: string | number): Place => ({ path: `${at.path}[${index}]`, alias: `${at.alias}[${name}]` });
  if (isObject(before)) {
    if (!isObject(after)) return [at];
    return Object.keys(before).flatMap((key) =>
      Object.hasOwn(after, key) ? droppedPlaces(before[key], after[key], inside(key)) : [inside(key)],
    );
  }
  if (!Array.isArray(before)) return [];
  if (!Array.isArray(after)) return [at];
  if (before.length > 0 && isNamed(before) && isNamed(after))
    return before.flatMap((entry, index) => {
      const kept = after.find((other) => other.name === entry.name);
      return kept ? droppedPlaces(entry, kept, item(index, entry.name)) : [item(index, entry.name)];
    });
  const pairs = at.path === 'safety.incompatibleOutputs';
  if (!pairs && after.length >= before.length) return [];
  const key = (entry: unknown) => JSON.stringify(pairs && Array.isArray(entry) ? [...entry].sort() : entry);
  const kept = new Set(after.map(key));
  // an item with a gap holds something that is not shown: its place is told by restoreHidden
  return before.flatMap((entry, index) =>
    kept.has(key(entry)) || entry === null || (Array.isArray(entry) && entry.includes(null)) ? [] : [item(index, index)],
  );
}

/** The places that are shown of the saved text and that the new one does not have. */
export function manifestDrops(saved: string, next: string): Place[] {
  let before: unknown;
  try {
    before = JSON.parse(saved);
  } catch {
    return []; // a file that is not JSON has no section to keep
  }
  // both in the current schema, so a key that the migration renames is not a loss
  const canonical = canonicalManifest(before);
  if ('content' in canonical) before = JSON.parse(canonical.content);
  return droppedPlaces(manifestView(before).shown, JSON.parse(next));
}
