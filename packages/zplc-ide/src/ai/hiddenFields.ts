/**
 * What an assistant was not shown of zplc.json, put back into the file it sends (R4-26): it cannot keep a field it does not know of.
 *
 * A hidden field goes back to its own place or nowhere. An item of a list is the one it was when the list came back as it was shown, with
 * new items at its end at most, or when it has a name that is unique in both lists and every shown field as it was. Anything else is
 * a doubt, and a doubt is refused: no answer here says what is hidden, nor whether a value that was sent is the hidden one.
 */
import { hiddenPlaces, type Hidden, type Step } from './manifestPrivacy.js';

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The text of a value, the same whatever the order of its keys. */
const textOf = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) => (isObject(item) ? Object.fromEntries(Object.entries(item).sort()) : item)) ?? '';
export const sameJson = (left: unknown, right: unknown): boolean => textOf(left) === textOf(right);

const nameOf = (item: unknown): string | undefined => (isObject(item) && typeof item.name === 'string' ? item.name : undefined);
/** Whether an item that was sent has every shown field of `shown` as it was, whatever its name; it may have more. */
const hasFieldsOf = (shown: unknown, item: unknown): boolean =>
  isObject(shown) &&
  isObject(item) &&
  Object.keys(shown).every((key) => key === 'name' || (Object.hasOwn(item, key) && sameJson(shown[key], item[key])));

/** Why a hidden place has none in what was sent: its item or its section is gone, came under another name, or cannot be told. */
type Unfound = 'gone' | 'renamed' | 'doubt' | 'shape';

/** Where the item `index` of a list went. */
function itemIn(shown: readonly unknown[], sent: readonly unknown[], index: number): number | Unfound {
  if (sameJson(shown, sent.slice(0, shown.length))) return index;
  const name = nameOf(shown[index]);
  const named = (list: readonly unknown[]) => list.flatMap((item, at) => (nameOf(item) === name ? [at] : []));
  if (name === undefined || named(shown).length !== 1 || named(sent).length > 1) return 'doubt';
  // everything of this item under a name the list did not have: it was renamed, also when its name was given to another
  const names = new Set(shown.map(nameOf));
  if (sent.some((item) => !names.has(nameOf(item)) && hasFieldsOf(shown[index], item))) return 'renamed';
  const at = named(sent)[0];
  if (at === undefined) return 'gone';
  // the same name on other fields may be another item: an item that was edited cannot be told from one that took its place
  return hasFieldsOf(shown[index], sent[at]) ? at : 'doubt';
}

/** The list or the object that holds a hidden place in what was sent, with its key there; or why there is none. */
function holderOf({ steps }: Hidden, shown: unknown, sent: unknown): { holder: Record<Step, unknown>; key: Step } | Unfound {
  let seen: unknown = shown;
  let to: unknown = sent;
  for (const [depth, step] of steps.entries()) {
    let key: Step = step;
    if (typeof step === 'number') {
      if (!Array.isArray(to) || !Array.isArray(seen)) return 'shape';
      const at = itemIn(seen, to, step);
      if (typeof at === 'string') return at;
      key = at;
    } else if (!isObject(to)) return 'shape';
    const holder = to as unknown as Record<Step, unknown>;
    if (depth === steps.length - 1) return { holder, key };
    if (!Object.hasOwn(holder, key)) return 'gone';
    to = holder[key];
    seen = (seen as Record<Step, unknown>)[step];
  }
  return 'shape';
}

/** Writes a key where the saved file has it, between the ones that are there. */
function setInOrder(target: Record<Step, unknown>, saved: Record<string, unknown>, key: string): void {
  const order = Object.keys(saved);
  const later = new Set(order.slice(order.indexOf(key) + 1));
  const entries = Object.entries(target).filter(([name]) => name !== key);
  const at = entries.findIndex(([name]) => later.has(name));
  entries.splice(at < 0 ? entries.length : at, 0, [key, saved[key]]);
  for (const name of Object.keys(target)) delete target[name];
  for (const [name, value] of entries) Object.defineProperty(target, name, { value, enumerable: true, configurable: true, writable: true });
}

/** `place` is what `names` allows to go: the same place, or one inside it. */
const allows = (place: string, names: readonly string[]): boolean =>
  names.some((name) => place === name || place.startsWith(`${name}.`) || place.startsWith(`${name}[`));
/** A place is named by the number of its item, as `omitted` does, or by the name of the item, as `dropped` does. */
export const isNamedDrop = (place: { path: string; alias: string }, names: readonly string[]): boolean =>
  allows(place.path, names) || allows(place.alias, names);

const valueAt = (value: unknown, steps: readonly Step[]): unknown =>
  steps.reduce<unknown>((inner, step) => (inner as Record<Step, unknown> | undefined)?.[step], value);
const empty = (value: unknown): boolean => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

export interface Restored {
  value: unknown;
  /** The hidden places that were put back. */
  kept: string[];
  /** The hidden places over which something else was sent: whether it is the hidden value is not said. */
  replaced: string[];
  /** The hidden places that `removed` names and that were left out. */
  removed: Array<{ path: string; alias: string }>;
  /** The hidden places with no place of their own in what was sent; `inList` when a list does not say which item it is of. */
  unplaced: Array<{ path: string; alias: string; inList: boolean }>;
}

export function restoreHidden(saved: unknown, sent: unknown, removed: readonly string[] = []): Restored {
  const { shown, hidden } = hiddenPlaces(saved);
  const value = structuredClone(sent);
  const found: Restored = { value, kept: [], replaced: [], removed: [], unplaced: [] };
  // every place is found in what was sent before anything is put back, so one that is put back does not move the next
  const places = hidden.map((place) => ({ place, at: holderOf(place, shown, value) }));
  for (const { place, at } of places) {
    const { path, alias, steps, shown: part } = place;
    // an item that came back under another name was not removed: only its hidden field itself can be named then
    const named = isNamedDrop(place, removed) && (at !== 'renamed' || removed.includes(path) || removed.includes(alias));
    const there = typeof at === 'string' || !Object.hasOwn(at.holder, at.key) ? undefined : at.holder[at.key];
    if (!empty(there) && !sameJson(there, part)) found.replaced.push(path);
    else if (named) found.removed.push({ path, alias });
    else if (typeof at === 'string') found.unplaced.push({ path, alias, inList: at === 'doubt' || at === 'renamed' });
    else {
      if (typeof at.key === 'string') setInOrder(at.holder, valueAt(saved, steps.slice(0, -1)) as Record<string, unknown>, at.key);
      else at.holder[at.key] = valueAt(saved, steps);
      found.kept.push(path);
    }
  }
  return found;
}

/**
 * The hidden places whose value is not in the new file. It compares the values, so it is for the person who reviews the change
 * and never for an answer to an assistant.
 */
export function hiddenLost(saved: unknown, next: unknown): string[] {
  const { shown, hidden } = hiddenPlaces(saved);
  // what was put back is not what was shown, so an item is found by what is shown of the new file
  const seen = hiddenPlaces(next).shown;
  return hidden.flatMap((place) => {
    const at = holderOf(place, shown, seen);
    if (typeof at === 'string') return [place.path];
    const steps: Step[] = [];
    let list: unknown = shown;
    let to: unknown = seen;
    for (const step of place.steps) {
      const key = typeof step === 'number' ? (itemIn(list as unknown[], to as unknown[], step) as number) : step;
      steps.push(key);
      list = (list as Record<Step, unknown> | undefined)?.[step];
      to = (to as Record<Step, unknown> | undefined)?.[key];
    }
    return sameJson(valueAt(next, steps), valueAt(saved, place.steps)) ? [] : [place.path];
  });
}
