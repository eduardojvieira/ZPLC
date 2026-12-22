import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { contrastRatio } from './color';
import { resolveTokens } from './tokens';

// UXV F-090: text takes its colour from an ink role (--text-*, --color-surface-100..400), never from a rule or surface step
// (--color-surface-500..900): in the light theme the Watch addresses in --color-surface-500 measured 2.02:1.
const SRC = join(import.meta.dir, '..');
const NOT_INK = /text-\[var\(--color-surface-([5-9])00\)\]/g;

describe('text ink (UXV F-090)', () => {
  it('F-090 a rule step is not readable as text in the light theme', () => {
    const light = resolveTokens('light');
    expect(contrastRatio(light['--color-surface-500']!, light['--color-surface-800']!)).toBeLessThan(4.5);
    expect(contrastRatio(light['--text-tertiary']!, light['--color-surface-800']!)).toBeGreaterThanOrEqual(4.5);
  });

  it('F-090 no component colours its text with a rule or surface step', () => {
    const found: string[] = [];
    for (const file of new Bun.Glob('**/*.tsx').scanSync(SRC)) {
      if (/\.test\.tsx$/.test(file)) continue;
      const text = readFileSync(join(SRC, file), 'utf8');
      for (const match of text.matchAll(NOT_INK))
        found.push(`${relative(SRC, join(SRC, file))}:${text.slice(0, match.index).split('\n').length} ${match[0]}`);
    }
    expect(found).toEqual([]);
  });
});
