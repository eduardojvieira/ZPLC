// The rule for the two records of what the compiler makes of the programs of the repository: only a program that changed is recorded again.
import { describe, expect, it } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { RECORDS, compareRecords, provenance, sourceOf } from './reference-records';

const GOLDEN = 'packages/zplc-ide/src/transpiler/golden/st-golden.json';
const IDENTITY = 'packages/zplc-ide/src/compiler/bytecode-identity.json';
const LADDER = 'packages/zplc-ide/projects/a/src/A.ld.json';

describe('the source of an entry', () => {
  it('is its diagram, the program and the settings of its project, or its conformance file', () => {
    expect(sourceOf(LADDER)!(LADDER)).toBe(true);
    expect(sourceOf(LADDER)!('packages/zplc-ide/projects/a/src/Other.ld.json')).toBe(false);
    const project = sourceOf('projects/a')!;
    expect(project('packages/zplc-ide/projects/a/src/A.st')).toBe(true);
    expect(project('packages/zplc-ide/projects/a/zplc.json')).toBe(true);
    expect(project('packages/zplc-ide/projects/a_starter/src/A.st')).toBe(false);
    expect(project('packages/zplc-ide/projects/a/tests/a.scenario.json')).toBe(false);
    expect(project('packages/zplc-ide/projects/a/scene.json')).toBe(false);
    expect(sourceOf('conformance/lng/x.il')!('conformance/lng/x.il')).toBe(true);
    expect(sourceOf('fixture/ld/TON')).toBeUndefined(); // made by the test itself: never recorded again by this rule
  });
});

describe('the entries that changed', () => {
  const before = { [LADDER]: { text: 'old' }, 'projects/b': '1', 'fixture/ld/TON': '1' };

  it('are accepted when the source of each one changed, and a source with the same result is told', () => {
    const found = compareRecords(before, { ...before, [LADDER]: { text: 'new' } }, [LADDER, 'packages/zplc-ide/projects/b/src/B.st']);
    expect(found).toEqual({ recorded: [LADDER], refused: [], same: ['projects/b'] });
  });

  it('are refused when no source changed: a new value, a new entry, a removed one or a fixture', () => {
    const { 'projects/b': _, ...without } = before;
    expect(compareRecords(before, { ...before, 'projects/b': '2' }, [LADDER]).refused).toEqual(['projects/b']);
    expect(compareRecords(before, { ...before, 'projects/c': '1' }, [LADDER]).refused).toEqual(['projects/c']);
    expect(compareRecords(before, without, [LADDER]).refused).toEqual(['projects/b']);
    expect(compareRecords(before, { ...before, 'fixture/ld/TON': '2' }, [LADDER]).refused).toEqual(['fixture/ld/TON']);
  });
});

describe('the comparison of two commits', () => {
  it('reads the records and the changed sources from git, and refuses an entry of a program that did not change', () => {
    const root = mkdtempSync(join(tmpdir(), 'reference-records-'));
    const git = (...args: string[]) => {
      const run = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd: root, encoding: 'utf8' });
      expect([args[0], run.status]).toEqual([args[0], 0]);
      return run.stdout.trim();
    };
    const write = (path: string, text: string) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    };
    const save = () => {
      git('add', '-A');
      git('commit', '-qm', 'x');
      return git('rev-parse', 'HEAD');
    };
    try {
      git('init', '-q');
      write(LADDER, 'one');
      write(GOLDEN, JSON.stringify({ [LADDER]: '1' }));
      write(IDENTITY, JSON.stringify({ 'projects/a': '1', 'projects/b': '1' }));
      const first = save();
      write(LADDER, 'two');
      write(GOLDEN, JSON.stringify({ [LADDER]: '2' }));
      write(IDENTITY, JSON.stringify({ 'projects/a': '2', 'projects/b': '2' }));
      const second = save();
      expect(RECORDS).toEqual([GOLDEN, IDENTITY]);
      expect(provenance(first, second, root)).toEqual([
        { record: GOLDEN, recorded: [LADDER], refused: [], same: [] },
        { record: IDENTITY, recorded: ['projects/a'], refused: ['projects/b'], same: [] },
      ]);
      expect(() => provenance('no-such-commit', second, root)).toThrow('no-such-commit');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
