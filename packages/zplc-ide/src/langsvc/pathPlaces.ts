/**
 * Every field of a JSON document of the project that names a variable of the program, read from the schema of each document
 * (`src/formats`, `ZPLCProjectConfig`). A field that is not here names something else, even when its key is the same:
 *
 * - a scenario: `scene.script[].operate.signal` is a signal of the scene, `fact:...` a fact, `fault.part` a part. The keys of `set` and
 *   `until` are inputs and those of `condition` outputs of a program.
 * - a plant map: the keys of `signals`, `reads` and `drives` are signals of the plant, what they are bound to is the program's.
 * - `scene.json` names its parts and signals only.
 * - `zplc.json`: a row of `io` binds an address and its `name` is a label; `tasks[].programs` and `build.entryPoints` are programs.
 */

export type DocumentKind = 'scenario' | 'plantMap' | 'project' | 'watch';

/** The rows of the Watch table are read as a document too: a list of `Program.Variable`. */
export const WATCH_DOCUMENT = 'watch table';

const PLACES: Record<DocumentKind, { keysOf: RegExp[]; valuesAt: RegExp[] }> = {
  scenario: { keysOf: [/^events\/\d+\/set$/, /^expectations\/\d+\/(condition|until)$/], valuesAt: [] },
  plantMap: { keysOf: [], valuesAt: [/^signals\/[^/]+\/point$/, /^(reads|drives)\/[^/]+$/] },
  project: { keysOf: [], valuesAt: [/^communication\/(bindings|tags)\/\d+\/symbol$/, /^safety\/incompatibleOutputs\/\d+\/[01]$/] },
  watch: { keysOf: [], valuesAt: [/^\d+$/] },
};

export function documentKind(path: string): DocumentKind | undefined {
  if (path === 'zplc.json') return 'project';
  if (path === WATCH_DOCUMENT) return 'watch';
  if (/\.scenario\.json$/i.test(path)) return 'scenario';
  return /(^|\/)([^/]+\.)?plant-map\.json$/i.test(path) ? 'plantMap' : undefined;
}

/** Whether the string at `path` (for a key, the object that holds it) names a variable of the program. */
export function holdsPath(kind: DocumentKind, { isKey, path }: { isKey: boolean; path: readonly string[] }): boolean {
  const at = path.join('/');
  return PLACES[kind][isKey ? 'keysOf' : 'valuesAt'].some((place) => place.test(at));
}
