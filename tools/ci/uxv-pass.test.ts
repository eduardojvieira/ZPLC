// SR-01: the capture pass keeps the run and the index of one review together. A temporary repository, stub programs on PATH.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'pass-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const bin = join(root, 'bin');
const trail = join(root, 'trail');
mkdirSync(bin);
const program = (name: string, body: string) => {
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
};
// notes its arguments and leaves the manifest a capture promises
program('bun', `echo "$*" >> '${trail}'\n[ "$3" = --out ] && mkdir -p "$4" && echo {} > "$4/manifest.json"\nexit 0`);
program('cmake', 'exit 0');
program('xvfb-run', 'shift 3\nexec "$@"');

const worktree = join(root, 'worktree');
const generated = join(worktree, 'packages/zplc-ide/src/generated');
mkdirSync(generated, { recursive: true });
writeFileSync(join(generated, 'lessonIndex.json'), '{"lessons":[{"id":"one"}]}');
const author = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
for (const args of [
  ['init', '-q'],
  ['add', '.'],
  [...author, 'commit', '-q', '-m', 'x'],
])
  execFileSync('git', args, { cwd: worktree });

const pass = (review: string) => {
  writeFileSync(trail, '');
  const args = [join(import.meta.dir, 'uxv-pass.ts'), '--worktree', worktree, '--review', review, '--previous', root];
  const run = spawnSync(process.execPath, args, { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  return { ...run, ran: readFileSync(trail, 'utf8').trim().split('\n') };
};

describe.skipIf(process.platform !== 'linux')('uxv-pass', () => {
  it('adds the run to the index that the comparison reads', () => {
    const review = join(root, '.cache', 'review');
    const run = pass(review);
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(run.ran.find((line) => line.startsWith('run index:uxv'))).toContain(`--dir ${review}`);
    expect(run.ran.find((line) => line.startsWith('run compare:uxv-report'))).toContain(`--index ${join(review, 'uxv-index.json')}`);
  });

  it('refuses a review folder where no capture may write, before anything runs', () => {
    // not under root, which is itself in a .cache folder on some machines
    const review = '/zplc-no-such-folder/review';
    const run = pass(review);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('.cache');
    expect(run.ran).toEqual(['']);
    expect(existsSync(review)).toBe(false);
  });

  it('refuses a review folder still to be made under a link that leaves .cache', () => {
    const outside = mkdtempSync('/tmp/pass-outside-');
    try {
      mkdirSync(join(root, '.cache'), { recursive: true });
      symlinkSync(outside, join(root, '.cache', 'link'));
      const run = pass(join(root, '.cache', 'link', 'review'));
      expect(run.status).toBe(1);
      expect(run.stderr).toContain('.cache');
      expect(run.ran).toEqual(['']);
      expect(existsSync(join(outside, 'review'))).toBe(false);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
