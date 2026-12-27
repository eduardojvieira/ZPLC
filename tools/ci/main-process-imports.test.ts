import { describe, expect, it } from 'bun:test';
import { mainProcessFiles, offenders, relativeImports, withoutExtension } from './main-process-imports';

describe('main-process import guard: Node must find what main.ts loads', () => {
  it('sees a relative import without .js, over several lines too, and leaves types and packages out', () => {
    const text = [
      "import { a } from './a';",
      "import { b } from '../shared/b.js';",
      'import {',
      '  c,',
      "} from './c';",
      "import type { D } from './d';",
      "import { rm } from 'node:fs/promises';",
      "export { e } from './e.js';",
      "import './f';",
    ].join('\n');
    expect(relativeImports(text).filter(withoutExtension)).toEqual(['./a', './c', './f']);
  });

  it('has every file of the main process name its relative imports with .js', () => {
    expect(mainProcessFiles().length).toBeGreaterThan(40);
    expect(offenders()).toEqual([]);
  });
});
