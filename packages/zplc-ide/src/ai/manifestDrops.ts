/**
 * What a new zplc.json loses of the saved one (R4-26). An agent sends the whole file, so a section it did not know of, such as
 * the interlocks, would go without a word. Places only, never a value.
 */
import { canonicalManifest } from './changeSetPrepare';
import { manifestForAssistant, manifestSensitivePaths } from './manifestPrivacy';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNamed = (list: unknown[]): list is Array<{ name: string }> => list.every((item) => isObject(item) && typeof item.name === 'string');

/**
 * A key, a task or other named item, an interlock pair (in either order), or an item of any other list that got shorter. A
 * changed value is not a drop: the writer sent another one in its place.
 */
function droppedPlaces(before: unknown, after: unknown, path = ''): string[] {
  if (isObject(before)) {
    if (!isObject(after)) return [path];
    return Object.keys(before).flatMap((key) => {
      const place = path ? `${path}.${key}` : key;
      return Object.hasOwn(after, key) ? droppedPlaces(before[key], after[key], place) : [place];
    });
  }
  if (!Array.isArray(before)) return [];
  if (!Array.isArray(after)) return [path];
  if (before.length > 0 && isNamed(before) && isNamed(after))
    return before.flatMap((item) => {
      const kept = after.find((other) => other.name === item.name);
      return kept ? droppedPlaces(item, kept, `${path}[${item.name}]`) : [`${path}[${item.name}]`];
    });
  const pairs = path === 'safety.incompatibleOutputs';
  if (!pairs && after.length >= before.length) return [];
  const key = (item: unknown) => JSON.stringify(pairs && Array.isArray(item) ? [...item].sort() : item);
  const kept = new Set(after.map(key));
  return before.flatMap((item, index) => (kept.has(key(item)) ? [] : [`${path}[${index}]`]));
}

/** The places the saved text has and the new one does not, with the fields an assistant can neither read nor write back. */
export function manifestDrops(saved: string, next: string): string[] {
  let before: unknown;
  try {
    before = JSON.parse(saved);
  } catch {
    return []; // a file that is not JSON has no section to keep
  }
  // both in the current schema, so a key that the migration renames is not a loss
  const canonical = canonicalManifest(before);
  if ('content' in canonical) before = JSON.parse(canonical.content);
  return [...new Set([...manifestSensitivePaths(before), ...droppedPlaces(manifestForAssistant(before), JSON.parse(next))])].sort();
}

/** `place` is what `names` allows to go: the same place, or one inside it. */
export const isNamedDrop = (place: string, names: readonly string[]): boolean =>
  names.some((name) => place === name || place.startsWith(`${name}.`) || place.startsWith(`${name}[`));
