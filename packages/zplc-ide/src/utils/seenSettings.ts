/**
 * The text of `zplc.json`, exactly as it was on disk, that the settings in the window were read from or written as (RB-14). There is one
 * version of the settings, so there is one text per project folder; every other document keeps its own (`store/diskCheck.ts`).
 */
const seen = new WeakMap<object, string>();

export const noteSettings = (root: object, text: string): void => void seen.set(root, text);
export const seenSettings = (root: object): string | undefined => seen.get(root);
