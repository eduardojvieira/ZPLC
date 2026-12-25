/** One entry of bytecode-identity.json: the hash of what a program builds to. Its test and tools/ci/reference-records.ts make it with this. */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { compilerCompile } from '../cli/toolApi';
import { compileSingleFileWithTask, type PLCLanguage } from './index';

const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const LANGUAGE_OF: Array<[RegExp, PLCLanguage]> = [
  [/\.ld\.json$/, 'LD'],
  [/\.fbd\.json$/, 'FBD'],
  [/\.sfc\.json$/, 'SFC'],
  [/\.il$/, 'IL'],
  [/\.st$/, 'ST'],
];

/**
 * The entry of `key`, `projects/<name>` or a conformance file, in the repository at `root`: the sha256 of the .zplc file, or the code of
 * the error that refuses it. Undefined when it is no program.
 */
export async function bytecodeEntry(key: string, root: string): Promise<string | undefined> {
  if (key.startsWith('projects/')) {
    const project = join(root, 'packages/zplc-ide', key);
    if (!existsSync(join(project, 'zplc.json'))) return undefined;
    const result = await compilerCompile(project);
    return result.ok && result.zplcFile ? sha(result.zplcFile) : `error:${result.evidence.diagnostics[0]?.code ?? '?'}`;
  }
  const language = LANGUAGE_OF.find(([pattern]) => pattern.test(key))?.[1];
  const path = join(root, key);
  if (!language || !existsSync(path)) return undefined;
  try {
    return sha(compileSingleFileWithTask(readFileSync(path, 'utf8'), language, { sourceRef: basename(key) }).zplcFile);
  } catch (error) {
    return `error:${(error as { code?: string }).code ?? 'unknown'}`;
  }
}
