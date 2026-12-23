/**
 * The text of each project file that ZPLC wrote last, or that the person was shown and chose to go over (RB-14). A save that finds
 * anything else on the disk asks first. Per project folder; the text files keep their own in `diskContent`.
 */
const folders = new WeakMap<object, Map<string, string>>();

export function noteSeen(root: object, path: string, text: string): void {
  const files = folders.get(root) ?? new Map<string, string>();
  folders.set(root, files.set(path, text));
}

export const seenText = (root: object, path: string): string | undefined => folders.get(root)?.get(path);
