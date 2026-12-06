import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// nightly-quality 47613945745, Windows: a path.join result spliced into code that is then evaluated loses its backslashes
// ("Cannot find module 'D:aZPLC...'"). A page script that imports from the source tree gets a file URL instead.
describe('the page scripts the UX tests evaluate', () => {
  test('import the source tree by file URL, never by a spliced file-system path', () => {
    const spliced = readdirSync(import.meta.dir)
      .filter((file) => file.endsWith('.test.ts'))
      .flatMap((file) =>
        readFileSync(join(import.meta.dir, file), 'utf8')
          .split('\n')
          .filter((line) => /import\('\$\{(?:path\.)?join\(/.test(line))
          .map((line) => `${file}: ${line.trim()}`),
      );
    expect(spliced).toEqual([]);
  });
});
