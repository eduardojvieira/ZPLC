import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { expect, test } from 'bun:test';

const STATIC_IMPORT = /^(?:import|export)\s[^;]*?from\s+'(\.{1,2}\/[^']+)'|^import\s+'(\.{1,2}\/[^']+)'/gm;

/** The relative imports of the files that `main.ts` loads which Node would not find: tsc leaves them as they are written. */
function importsWithoutExtension(entry: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const waiting = [entry];
  for (let file = waiting.pop(); file !== undefined; file = waiting.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const match of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      if (/^(?:import|export)\s+type\s/.test(match[0])) continue;
      const path = (match[1] ?? match[2])!;
      if (!/\.(?:c?js|json)$/.test(path)) found.push(`${relative(join(import.meta.dir, '..'), file)}: ${path}`);
      const source = resolve(dirname(file), path.replace(/\.js$/, '').replace(/$/, '.ts'));
      if (existsSync(source)) waiting.push(source);
    }
  }
  expect(seen.size).toBeGreaterThan(40);
  return found;
}

test('every file that the main process loads names its relative imports with .js: without it the application does not open', () => {
  expect(importsWithoutExtension(join(import.meta.dir, 'main.ts'))).toEqual([]);
});
