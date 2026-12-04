// D-25 (spec 013, MSG-001): the plant surface is "Plant", never "Lab". The capitalised word is the name 2.0 gave the surface; the
// lowercase "lab" stays where it names something else (the Try it block of a reading page) or the word that Plant replaces, which
// the vocabulary table must list. Identifiers such as `tryLab` are not whole words and do not match.
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['docs/docs', 'docs/i18n/es', 'packages/zplc-ide/src/i18n/catalog'];
const FILES = ['packages/zplc-ide/DESIGN.md', 'packages/zplc-ide/PRODUCT.md'];
const TEXT = /\.(?:mdx?|json|ts)$/;
const LAB = /\bLab\b/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return TEXT.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

describe('D-25', () => {
  test('DOC the docs never call the plant surface Lab', () => {
    const hits = [...ROOTS.flatMap(walk), ...FILES].flatMap((path) =>
      readFileSync(path, 'utf8')
        .split('\n')
        .flatMap((line, index) => (LAB.test(line) ? [`${path}:${index + 1}: ${line.trim()}`] : [])),
    );
    expect(hits).toEqual([]);
  });
});
