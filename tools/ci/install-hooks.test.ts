// SR-01: the pre-push hook lives in the repository; the installer puts it in place and never replaces another hook.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'hooks-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const repository = () => {
  const cwd = mkdtempSync(join(root, 'repo-'));
  execFileSync('git', ['init', '-q'], { cwd });
  return cwd;
};
const install = (cwd: string) => spawnSync(process.execPath, [join(import.meta.dir, 'install-hooks.ts')], { cwd, encoding: 'utf8' });
const hook = (cwd: string) => join(cwd, '.git', 'hooks', 'pre-push');
const source = readFileSync(join(import.meta.dir, 'hooks', 'pre-push'), 'utf8');

describe('install-hooks', () => {
  it('installs an executable pre-push hook that checks format and types, and can run again', () => {
    const cwd = repository();
    expect(install(cwd).status).toBe(0);
    expect(readFileSync(hook(cwd), 'utf8')).toBe(source);
    if (process.platform !== 'win32') expect(statSync(hook(cwd)).mode & 0o111).not.toBe(0);
    expect(source).toContain('bun tools/ci/format.ts --check');
    expect(source).toContain('bun run typecheck');
    const again = install(cwd);
    expect(again.status).toBe(0);
    expect(again.stdout).toContain('already installed');
  });

  it('refuses to replace a different hook', () => {
    const cwd = repository();
    mkdirSync(dirname(hook(cwd)), { recursive: true });
    writeFileSync(hook(cwd), '#!/bin/sh\nexit 0\n');
    const run = install(cwd);
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('differs');
    expect(readFileSync(hook(cwd), 'utf8')).toBe('#!/bin/sh\nexit 0\n');
  });
});
