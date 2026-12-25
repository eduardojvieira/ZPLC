/**
 * The look at the disk that every save makes before it writes (RB-14): the watch of the folder can be late, or not exist at all (a
 * network folder), and it does not follow `scenes/`. A version nobody here has seen is asked about, never replaced.
 *
 * ponytail: the look and the write are two calls to the main process, so a change in the milliseconds between them is still replaced.
 * Upgrade: a write operation that carries the text it expects, checked beside the rename in `electron/projectFiles.ts`.
 */
import { sameJson } from '../project/projectModel';
import { readTextAt } from '../utils/fileSystem';
import { ask, assertAnswered, type ExternalConflict } from './externalConflicts';

/** Whether two texts are the same, or the same JSON written differently. */
export function sameContent(left: string, right: string): boolean {
  if (left === right) return true;
  try {
    return sameJson(JSON.parse(left), JSON.parse(right));
  } catch {
    return false;
  }
}

/**
 * The text on disk that the person's version was made from: null when there was no such file, undefined when nobody knows. Each unsaved
 * version has its own. That ZPLC wrote a text says nothing: it may have written it for another version of the person.
 */
export type KnownText = string | null | undefined;

/** Whether the text on disk is neither the one the person's version was made from nor that version itself. */
export const isUnseen = (disk: string, known: KnownText, mine: string): boolean =>
  ![known, mine].some((text) => typeof text === 'string' && sameContent(text, disk));

/** The text on disk at `path` when it is neither `known` nor `next`: what a save would lose. */
export async function unseenOnDisk(root: FileSystemDirectoryHandle, path: string, known: KnownText, next: string): Promise<string | null> {
  const disk = await readTextAt(root, path);
  if (disk === null || disk.trim() === '') return null; // nothing there: nothing to lose
  return isUnseen(disk, known, next) ? disk : null;
}

/** Asks about the version on disk and throws, with the reason to show, when a save of `next` would replace one nobody here has seen. */
export async function assertDiskSeen(
  root: FileSystemDirectoryHandle,
  path: string,
  known: KnownText,
  next: string,
  question: Pick<ExternalConflict, 'settings' | 'scene'>,
): Promise<void> {
  const disk = await unseenOnDisk(root, path, known, next);
  if (disk !== null) ask({ path, name: path, disk, ...question });
  assertAnswered(path);
}
