// SR-01: the pre-push hook lives in the repository; the installer puts it in place and never replaces another hook.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'hooks-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));
// the person's own git configuration (a shared core.hooksPath above all) never reaches the temporary repositories
process.env.GIT_CONFIG_GLOBAL = '/dev/null';
process.env.GIT_CONFIG_NOSYSTEM = '1';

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
    const again = install(cwd);
    expect(again.status).toBe(0);
    expect(again.stdout).toContain('already installed');
  });

  it('runs both checks before a push, and a failed one refuses it', () => {
    const cwd = repository();
    expect(install(cwd).status).toBe(0);
    const trail = join(cwd, 'trail');
    // a bun that notes its arguments and fails when they hold FAIL_ON
    writeFileSync(join(cwd, 'bun'), '#!/bin/sh\necho "$*" >> trail\ncase "$*" in *"$FAIL_ON"*) exit 1 ;; esac\n');
    chmodSync(join(cwd, 'bun'), 0o755);
    const push = (failOn: string) => {
      writeFileSync(trail, '');
      const env = { ...process.env, PATH: `${cwd}${delimiter}${process.env.PATH}`, FAIL_ON: failOn };
      const { status } = spawnSync('sh', [hook(cwd)], { cwd, env });
      return { ok: status === 0, ran: readFileSync(trail, 'utf8').trim().split('\n') };
    };
    const [format, typecheck] = ['tools/ci/format.ts --check', 'run typecheck'];
    expect(push('nothing')).toEqual({ ok: true, ran: [format, typecheck] });
    expect(push('format')).toEqual({ ok: false, ran: [format] });
    expect(push('typecheck')).toEqual({ ok: false, ran: [format, typecheck] });
  });

  it('installs where git looks, also when the hooks path starts with a space', () => {
    const cwd = repository();
    execFileSync('git', ['config', 'core.hooksPath', ' hooks'], { cwd });
    expect(install(cwd).status).toBe(0);
    expect(existsSync(join(cwd, ' hooks', 'pre-push'))).toBe(true);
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
