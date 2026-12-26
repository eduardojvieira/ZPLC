/** One entry of golden/st-golden.json: the Structured Text of a diagram. Its test and tools/ci/reference-records.ts make it with this. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { transpileToST, type PLCLanguage } from '../compiler';
import { collectProjectBlocks, type ProjectSourceFile } from '../models/projectBlocks';

/**
 * Files that were refused only because FBD did not place a standard function (SQRT). D-37 removed that premise: the case now places a
 * COMM_PUBLISH, which the transpiler translates and the build refuses by name, so it is no longer the file the golden recorded.
 */
export const NOW_TRANSLATED: ReadonlySet<string> = new Set(['conformance/lng/lng-002-fbd-catalogue-type-not-buildable.fbd.json']);

export interface GoldenEntry {
  sha256: string;
  success: boolean;
  text: string;
}

export function walk(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? (name === 'node_modules' ? [] : walk(path)) : [path];
    });
}

export const diagramLanguage = (path: string): PLCLanguage | undefined =>
  path.endsWith('.fbd.json') ? 'FBD' : path.endsWith('.ld.json') ? 'LD' : undefined;

export function translated(content: string, language: PLCLanguage, sources: ProjectSourceFile[] = []): GoldenEntry {
  const result = transpileToST(content, language, undefined, collectProjectBlocks(sources));
  const text = result.success ? result.source : result.errors.join('\n');
  return { sha256: createHash('sha256').update(text).digest('hex'), success: result.success, text };
}

/** The ST sources of the project a file belongs to (the folder of its zplc.json, else its own folder): the blocks it may place. */
function projectSources(file: string, root: string): ProjectSourceFile[] {
  let dir = dirname(file);
  for (let up = dir; up.startsWith(root) && up !== root; up = dirname(up)) {
    if (existsSync(join(up, 'zplc.json'))) {
      dir = up;
      break;
    }
  }
  const files = dir === dirname(file) ? readdirSync(dir).map((name) => join(dir, name)) : walk(dir);
  return files
    .filter((path) => path.endsWith('.st'))
    .map((path) => ({ name: path, path, content: readFileSync(path, 'utf8'), language: 'ST' }));
}

/** The entry of the diagram at `key`, a path from `root`. */
export function goldenEntry(key: string, root: string): GoldenEntry | undefined {
  const language = diagramLanguage(key);
  const path = join(root, key);
  return language && existsSync(path) ? translated(readFileSync(path, 'utf8'), language, projectSources(path, root)) : undefined;
}
