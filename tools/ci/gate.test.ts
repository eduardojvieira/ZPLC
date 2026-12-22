// SR-01 (finish.md section 3): a branch is checked in its own worktree and merged only when green; a failed step stops the
// run and leaves the integration worktree at the head of origin. Temporary repositories with a local bare origin, stub checks.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { gate, repoChecks, type Entry, type Plan } from './gate';
import type { Step } from './steps';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'gate-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const BASE = 'feat/integration';
const quiet = () => {};
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const commit = (cwd: string, file: string, text: string) => {
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', `change ${file}`);
};

/** A bare origin, a clone on the integration branch and one worktree per work branch (pushed). */
function fixture(...branches: string[]) {
  const dir = mkdtempSync(join(root, 'case-'));
  const origin = join(dir, 'origin.git');
  const integration = join(dir, 'integration');
  git(dir, 'init', '-q', '--bare', '-b', BASE, origin);
  git(dir, 'clone', '-q', origin, integration);
  for (const [key, value] of [
    ['user.name', 't'],
    ['user.email', 't@example.com'],
    ['commit.gpgsign', 'false'],
  ] as const)
    git(integration, 'config', key, value);
  git(integration, 'checkout', '-q', '-b', BASE);
  commit(integration, 'CHANGELOG.md', '# Changelog\n\n- first\n');
  git(integration, 'push', '-q', 'origin', BASE);
  const entries: Entry[] = branches.map((branch) => {
    const worktree = join(dir, branch);
    git(integration, 'worktree', 'add', '-q', '-b', branch, worktree);
    commit(worktree, `${branch}.txt`, branch);
    git(worktree, 'push', '-q', 'origin', branch);
    return { branch, worktree, message: `merge: ${branch} (test)` };
  });
  const plan: Plan = { integration, base: BASE, branches: entries };
  return { dir, origin, integration, plan };
}

/** Pushes one commit to the integration branch from a second clone, as another session would. */
function advanceOrigin({ dir, origin }: { dir: string; origin: string }, file: string, text: string) {
  const other = mkdtempSync(join(dir, 'other-'));
  git(dir, 'clone', '-q', origin, other);
  git(other, 'config', 'user.name', 't');
  git(other, 'config', 'user.email', 't@example.com');
  git(other, 'config', 'commit.gpgsign', 'false');
  commit(other, file, text);
  git(other, 'push', '-q', 'origin', BASE);
  return other;
}

const script = (name: string, code: string): Step => ({ name, command: [process.execPath, '-e', code] });
const green = () => [script('stub', '')];
const originHead = (origin: string) => git(origin, 'rev-parse', BASE);
const head = (cwd: string) => git(cwd, 'rev-parse', 'HEAD');

describe('gate', () => {
  it('merges and pushes a branch that is green after its premerge', () => {
    const repo = fixture('work');
    advanceOrigin(repo, 'other.txt', 'other');
    git(repo.integration, 'pull', '-q', '--ff-only', 'origin', BASE);
    const target = head(repo.integration);
    // the check runs in the branch worktree and sees the premerged integration head
    const code = `process.exit(require('node:fs').existsSync('other.txt') ? 0 : 1)`;
    const checks = (entry: Entry) => [{ ...script('premerged', code), cwd: entry.worktree }];
    expect(gate(repo.plan, checks, quiet)).toEqual({ ok: true });
    expect(head(repo.integration)).toBe(originHead(repo.origin));
    // the parents and the message that `git merge --no-ff` would give
    expect(git(repo.integration, 'log', '-1', '--format=%B')).toBe('merge: work (test)');
    expect(git(repo.integration, 'log', '-1', '--format=%P').split(' ')).toEqual([target, head(repo.plan.branches[0]!.worktree)]);
    expect(git(repo.integration, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(repo.integration, 'work.txt'))).toBe(true);
  });

  it('stops at a failed check: no merge, integration at origin, later branches untouched', () => {
    const repo = fixture('first', 'second');
    const before = originHead(repo.origin);
    const ran: string[] = [];
    const checks = (entry: Entry) => {
      ran.push(entry.branch);
      return [script('unit tests', `console.log('2 tests failed'); process.exit(1)`), script('later', `process.exit(0)`)];
    };
    const result = gate(repo.plan, checks, quiet);
    expect(result).toMatchObject({ ok: false, step: 'first: unit tests' });
    expect(result.ok ? '' : result.message).toContain('2 tests failed');
    expect(ran).toEqual(['first']);
    expect(head(repo.integration)).toBe(before);
    expect(originHead(repo.origin)).toBe(before);
    expect(git(repo.integration, 'status', '--porcelain')).toBe('');
  });

  it('refuses a dirty integration worktree', () => {
    const repo = fixture('work');
    writeFileSync(join(repo.integration, 'stray.txt'), 'x');
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: integration worktree' });
    expect(result.ok ? '' : result.message).toContain('stray.txt');
    expect(originHead(repo.origin)).toBe(head(repo.integration));
  });

  it('refuses an integration worktree that is ahead of origin', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    commit(repo.integration, 'local.txt', 'x');
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: integration worktree' });
    expect(result.ok ? '' : result.message).toContain('differs from origin');
    expect(originHead(repo.origin)).toBe(before);
  });

  it('goes on when origin holds the merge although the push reported an error', () => {
    const repo = fixture('work');
    const receive = join(repo.dir, 'receive-pack.sh');
    // takes the push, then fails: what a connection lost after the update looks like
    writeFileSync(receive, '#!/bin/sh\ngit-receive-pack "$@"\nexit 1\n');
    chmodSync(receive, 0o755);
    const lines: string[] = [];
    // set by the checks, after the premerge push, so only the push of the merge goes through the failing receiver
    const checks = () => {
      git(repo.integration, 'config', 'remote.origin.receivepack', receive);
      return green();
    };
    expect(gate(repo.plan, checks, (line) => lines.push(line))).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('the push reported an error');
    expect(head(repo.integration)).toBe(originHead(repo.origin));
    expect(git(repo.integration, 'log', '-1', '--format=%s')).toBe('merge: work (test)');
  });

  it('prints a P3 exception loudly, and refuses one without a reason or for a journey that does not run', () => {
    const repo = fixture('work');
    const entry = repo.plan.branches[0]!;
    const before = originHead(repo.origin);
    entry.journeys = ['J 1'];
    for (const p3 of [
      { journey: 'J 1', reason: ' ' },
      { journey: 'J 2', reason: 'fails on the head too' },
    ]) {
      entry.p3 = [p3];
      expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: P3 exception' });
      expect(originHead(repo.origin)).toBe(before);
    }
    entry.p3 = [{ journey: 'J 1', reason: 'fails on the head too' }];
    const lines: string[] = [];
    expect(gate(repo.plan, green, (line) => lines.push(line))).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('P3 EXCEPTION: journey "J 1" does not hold work: fails on the head too');
  });

  it('lets only the excepted journey warn', () => {
    const p3 = [{ journey: 'J 1', reason: 'fails on the head too' }];
    const steps = repoChecks({ branch: 'b', worktree: root, message: 'm', journeys: ['J 1', 'J 2'], p3 });
    expect(steps.filter((step) => step.warnOnly).map((step) => step.name)).toEqual(['journey J 1']);
  });

  it('leaves the integration worktree untouched when the push is refused, and says what to do', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    const hook = join(repo.origin, 'hooks', 'pre-receive');
    writeFileSync(hook, `#!/bin/sh\nwhile read old new ref; do [ "$ref" = refs/heads/${BASE} ] && exit 1; done\nexit 0\n`);
    chmodSync(hook, 0o755);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: push' });
    expect(git(repo.integration, 'reflog', '--format=%gs')).not.toContain('reset');
    expect(result.ok ? '' : result.message).toContain('run the gate again');
    expect(head(repo.integration)).toBe(before);
    expect(originHead(repo.origin)).toBe(before);
    expect(git(repo.integration, 'status', '--porcelain')).toBe('');
    expect(git(repo.integration, 'rev-list', `origin/${BASE}..HEAD`)).toBe('');
  });

  it('does not merge when origin moved while the checks ran', () => {
    const repo = fixture('work');
    const checks = () => {
      advanceOrigin(repo, 'late.txt', 'late');
      return green();
    };
    expect(gate(repo.plan, checks, quiet)).toMatchObject({ ok: false, step: 'work: merge' });
    git(repo.integration, 'fetch', '-q');
    expect(git(repo.integration, 'log', '--format=%s', `origin/${BASE}`)).not.toContain('merge: work');
    expect(git(repo.integration, 'log', '--format=%s', 'HEAD')).not.toContain('merge: work');
  });

  it('keeps both sides of a CHANGELOG conflict, integration first', () => {
    const repo = fixture('work');
    const entry = repo.plan.branches[0]!;
    commit(entry.worktree, 'CHANGELOG.md', '# Changelog\n\n- first\n- from the branch\n');
    commit(repo.integration, 'CHANGELOG.md', '# Changelog\n\n- first\n- from integration\n');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    expect(gate(repo.plan, green, quiet)).toEqual({ ok: true });
    expect(readFileSync(join(repo.integration, 'CHANGELOG.md'), 'utf8')).toBe(
      '# Changelog\n\n- first\n- from integration\n- from the branch\n',
    );
  });

  it('stops on any other conflict and aborts the premerge', () => {
    const repo = fixture('work');
    const entry = repo.plan.branches[0]!;
    commit(repo.integration, 'work.txt', 'integration');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    const before = head(entry.worktree);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: premerge' });
    expect(result.ok ? '' : result.message).toContain('work.txt');
    expect(head(entry.worktree)).toBe(before);
    expect(git(entry.worktree, 'status', '--porcelain')).toBe('');
  });

  it('stops on an added line that looks like a secret', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    commit(repo.plan.branches[0]!.worktree, 'config.txt', `${'pass' + 'word'} = "abcdefgh1234"\n`);
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: secret scan' });
    expect(originHead(repo.origin)).toBe(before);
  });

  it('exits non-zero from the command line and names the failed step', () => {
    const repo = fixture('work');
    const entry = repo.plan.branches[0]!;
    commit(entry.worktree, 'package.json', 'not json');
    const before = originHead(repo.origin);
    const plan = join(repo.dir, 'plan.json');
    writeFileSync(plan, JSON.stringify(repo.plan));
    const run = spawnSync(process.execPath, [join(import.meta.dir, 'gate.ts'), plan], { encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('STOP at work: install');
    expect(originHead(repo.origin)).toBe(before);
    expect(head(repo.integration)).toBe(before);
  });
});
