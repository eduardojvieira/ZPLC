/**
 * The Structured Text files of a project folder that no build reads (CMP-046): they are neither directly in `src` nor
 * directly in a folder listed under `libraries` of zplc.json. The Tool API finds them on disk when it reads the workspace
 * (`unlistedSources` of the workspace, reported by the build as `SOURCE_NOT_COMPILED`), and Studio finds them in the
 * project tree to mark them; both walk with this one rule, over a listing of a folder that each supplies.
 *
 * The scan is bounded: the folders next to `src` and the folders inside them (two levels), at most 64 folders and 256
 * files. Folders that hold the project's own other things (`src`, `tests`, `build`, `node_modules`, `dist`, `coverage`)
 * are not entered at the top level, a name that starts with "." is skipped, links are never followed, and a listed
 * folder is neither scanned nor entered.
 */

import { translate } from '../i18n/translate';

export const UNLISTED_SCAN_FOLDERS = 64;
export const UNLISTED_SCAN_FILES = 256;
export const UNLISTED_SCAN_SKIP: ReadonlySet<string> = new Set(['src', 'tests', 'build', 'node_modules', 'dist', 'coverage']);

export interface ScanEntry {
  name: string;
  kind: 'file' | 'directory' | 'link' | 'other';
}

/** The entries of the folder at this "/"-separated path ("" is the project folder), or null when it cannot be listed. */
export type ListFolder = (logical: string) => Promise<ScanEntry[] | null>;

/** The files that `takes` accepts, from each folder of `starts` and two levels down, never entering a folder of `closed`. */
async function walk(
  list: ListFolder,
  starts: readonly string[],
  closed: ReadonlySet<string>,
  takes: (name: string) => boolean,
): Promise<string[]> {
  const found: string[] = [];
  const seen = new Set<string>();
  let folders = 0;
  const scan = async (logical: string, depth: number): Promise<void> => {
    if (found.length >= UNLISTED_SCAN_FILES || folders >= UNLISTED_SCAN_FOLDERS || seen.has(logical)) return;
    folders += 1;
    seen.add(logical);
    const entries = await list(logical);
    if (entries === null) return;
    const ordered = [...entries].sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of ordered) {
      const path = logical === '' ? entry.name : `${logical}/${entry.name}`;
      if (entry.kind === 'link' || entry.name.startsWith('.')) continue;
      if (entry.kind === 'file' && takes(entry.name)) {
        if (found.length < UNLISTED_SCAN_FILES) found.push(path);
      } else if (
        entry.kind === 'directory' &&
        depth < 2 &&
        !(logical === '' && UNLISTED_SCAN_SKIP.has(entry.name.toLowerCase())) &&
        !closed.has(path.toLowerCase())
      ) {
        await scan(path, depth + 1);
      }
    }
  };
  for (const start of starts) await scan(start, 0);
  return found;
}

/** `listed` is `src` and the library folders: the folders whose files a build reads. */
export const scanUnlistedSources = (list: ListFolder, listed: readonly string[]): Promise<string[]> =>
  walk(list, [''], new Set(listed.map((folder) => folder.toLowerCase())), (name) => /\.st$/i.test(name));

/** A list of global variables of the projects that ZPLC made up to 2.0: the Explorer shows it, and no build reads it. */
export const isGlobalListFile = (name: string): boolean => /\.gvl$/i.test(name);

/** The `.gvl` files of the project, in path order: first those of the folders that a build reads, where a person expects them read. */
export const scanGlobalLists = async (list: ListFolder, listed: readonly string[]): Promise<string[]> =>
  (await walk(list, [...listed, ''], new Set(), isGlobalListFile)).sort();

/** For the text of each of these `.gvl` files, a file of `src` that is not there yet; `sources` are the paths that are. */
export function freeSourceNames(lists: readonly string[], sources: readonly string[]): Map<string, string> {
  const taken = new Set(sources.map((path) => path.toLowerCase()));
  return new Map(
    lists.map((path) => {
      const stem = `src/${path
        .split('/')
        .at(-1)!
        .replace(/\.gvl$/i, '')}`;
      let free = `${stem}.st`;
      for (let next = 2; taken.has(free.toLowerCase()); next += 1) free = `${stem}_${next}.st`;
      taken.add(free.toLowerCase());
      return [path, free];
    }),
  );
}

/** What the build says of a `.gvl` file, in English as all it says; the application shows it by `langsvc/compilerMessageText.ts`. */
export const globalListMessage = (path: string, target: string): string =>
  translate('en', 'compiler.globalListNotRead', { file: path, target });
