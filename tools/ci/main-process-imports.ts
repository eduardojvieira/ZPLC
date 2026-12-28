// Main-process import guard: Node loads the files of Electron's main process as tsc writes them, and it does not find a relative import
// without its extension. The bundler resolution of the type check, the linter and Bun accept one, so on 2026-12-27 three such imports
// passed every test and the application did not open.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const MAIN = join(ROOT, 'packages/zplc-ide/electron/main.ts');
const IMPORT = /^(?:import|export)\s(?!type\s)[^;]*?from\s+'(\.{1,2}\/[^']+)'|^import\s+'(\.{1,2}\/[^']+)'/gm;

/** The relative paths of the static imports in the text of a file; one that only brings types does not count. */
export const relativeImports = (text: string): string[] => [...text.matchAll(IMPORT)].map((match) => (match[1] ?? match[2])!);

export const withoutExtension = (path: string): boolean => !/\.(?:c?js|json)$/.test(path);

/** Every file that `main.ts` loads, itself first. */
export function mainProcessFiles(): string[] {
  const files = [MAIN];
  for (const file of files) {
    for (const path of relativeImports(readFileSync(file, 'utf8'))) {
      const source = resolve(dirname(file), `${path.replace(/\.js$/, '')}.ts`);
      if (existsSync(source) && !files.includes(source)) files.push(source);
    }
  }
  return files;
}

export const offenders = (): string[] =>
  mainProcessFiles().flatMap((file) =>
    relativeImports(readFileSync(file, 'utf8'))
      .filter(withoutExtension)
      .map((path) => `${file.slice(ROOT.length)}: ${path}`),
  );
