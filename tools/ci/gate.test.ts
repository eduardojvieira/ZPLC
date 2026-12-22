// SR-01 (finish.md section 3): a branch is checked in its own worktree and merged only when green; a failed step stops the
// run and leaves the integration worktree at the head of origin. Temporary repositories with a local bare origin, stub checks.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';

import { gate, repoChecks, type Entry, type Plan } from './gate';
import type { Step } from './steps';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'gate-test-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

// the gate takes no other base, so the temporary repositories use the same name
const BASE = 'feat/plant-simulation';
const quiet = () => {};
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();
const commit = (cwd: string, file: string, text: string) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
  git(cwd, 'add', file);
  git(cwd, 'commit', '-q', '-m', `change ${file}`);
};
const identify = (cwd: string) => {
  git(cwd, 'config', 'user.name', 't');
  git(cwd, 'config', 'user.email', 't@example.com');
  git(cwd, 'config', 'commit.gpgsign', 'false');
};
const shell = (file: string, body: string) => {
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};

/** A bare origin, a clone on the integration branch and one worktree per work branch (pushed). */
function fixture(...branches: string[]) {
  const dir = mkdtempSync(join(root, 'case-'));
  const origin = join(dir, 'origin.git');
  const integration = join(dir, 'integration');
  git(dir, 'init', '-q', '--bare', '-b', BASE, origin);
  git(dir, 'clone', '-q', origin, integration);
  identify(integration);
  git(integration, 'checkout', '-q', '-b', BASE);
  commit(integration, 'CHANGELOG.md', '# Changelog\n\n- first\n');
  git(integration, 'push', '-q', 'origin', BASE);
  const entries: Entry[] = branches.map((branch) => {
    const worktree = join(dir, branch);
    git(integration, 'worktree', 'add', '-q', '-b', branch, worktree);
    commit(worktree, `${branch}.md`, branch);
    git(worktree, 'push', '-q', 'origin', branch);
    return { branch, worktree, message: `merge: ${branch} (test)` };
  });
  const plan: Plan = { integration, base: BASE, branches: entries };
  return { dir, origin, integration, plan, entry: entries[0]! };
}

/** Pushes one commit from a second clone, as another session would. */
function advanceOrigin({ dir, origin }: { dir: string; origin: string }, file: string, text: string, branch = BASE) {
  const other = mkdtempSync(join(dir, 'other-'));
  git(dir, 'clone', '-q', '-b', branch, origin, other);
  identify(other);
  commit(other, file, text);
  git(other, 'push', '-q', 'origin', branch);
}

/** A receiver that moves `branch` on origin just before the push is taken: only a forced push would still get in. */
function raceReceiver({ dir, origin, integration }: { dir: string; origin: string; integration: string }, branch: string) {
  const author = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  const rival = git(origin, ...author, 'commit-tree', `${branch}^{tree}`, '-p', branch, '-m', 'rival');
  const receive = join(dir, 'race.sh');
  shell(receive, `git --git-dir='${origin}' update-ref refs/heads/${branch} ${rival}\nexec git-receive-pack "$@"`);
  git(integration, 'config', 'remote.origin.receivepack', receive);
  return rival;
}

const script = (name: string, code: string): Step => ({ name, command: [process.execPath, '-e', code] });
const green = () => [script('stub', '')];
const originHead = (origin: string, branch = BASE) => git(origin, 'rev-parse', branch);
const head = (cwd: string) => git(cwd, 'rev-parse', 'HEAD');
const merging = (cwd: string) => existsSync(git(cwd, 'rev-parse', '--git-path', 'MERGE_HEAD'));
const message = (result: ReturnType<typeof gate>) => (result.ok ? '' : result.message);

describe('gate: the plan is checked before any git command', () => {
  // no repository here: a gate that ran git first would fail somewhere else than "plan"
  const nowhere = mkdtempSync(join(root, 'none-'));
  const good = (): Entry => ({ branch: 'fix/x', worktree: nowhere, message: 'merge: fix/x (x)' });
  const plan = (entry: object = {}, over: object = {}) =>
    ({ integration: nowhere, base: BASE, branches: [{ ...good(), ...entry }], ...over }) as Plan;
  const refused = (value: unknown, say: string) => {
    const result = gate(value as Plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'plan' });
    expect(message(result)).toContain(say);
  };

  it('accepts no base but the integration branch', () => {
    for (const name of ['master', 'main', `origin/${BASE}`, 'gh-pages']) refused(plan({}, { base: name }), 'base');
  });

  it('refuses a branch that names the base or a protected branch, in any spelling', () => {
    for (const branch of [
      BASE,
      'master',
      'main',
      'gh-pages',
      'zplc-2.0-candidate',
      'origin/master',
      'refs/heads/main',
      'refs/remotes/origin/fix/x',
      'upstream/master',
      'fix/x:master',
      '+fix/x',
      '-f',
      'HEAD',
    ])
      refused(plan({ branch }), 'branch');
  });

  it('refuses a malformed plan', () => {
    refused(null, 'plan');
    refused(plan({}, { branches: [] }), 'branches');
    refused(plan({}, { extra: 1 }), 'extra');
    refused(plan({ journey: ['J'] }), 'journey');
    refused(plan({ message: undefined }), 'message');
    refused(plan({ message: ' ' }), 'message');
    refused(plan({ journeys: 'J' }), 'journeys');
    refused(plan({ compiler: 'yes' }), 'compiler');
    refused(plan({ worktree: join(nowhere, 'absent') }), 'worktree');
  });

  it('refuses an ideTests path that does not exist beside one that does', () => {
    mkdirSync(join(nowhere, 'packages/zplc-ide/src'), { recursive: true });
    refused(plan({ ideTests: ['src', 'srcc'] }), 'srcc');
  });

  it('refuses a P3 exception without reason or failure text, or for a journey that does not run', () => {
    const p3 = { journey: 'J 1', reason: 'fails on the head too', failure: 'timed out' };
    for (const [entry, say] of [
      [{ journeys: ['J 1'], p3: [{ ...p3, reason: ' ' }] }, 'reason'],
      [{ journeys: ['J 1'], p3: [{ ...p3, failure: '' }] }, 'failure'],
      [{ journeys: ['J 1'], p3: [{ ...p3, because: 'x' }] }, 'because'],
      [{ journeys: ['J 2'], p3: [p3] }, 'J 1'],
    ] as const)
      refused(plan(entry), say);
  });

  it('processes no entry when a later one is wrong', () => {
    const repo = fixture('work');
    repo.plan.branches.push({ ...repo.entry, branch: 'master' });
    const before = originHead(repo.origin);
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'plan' });
    expect(originHead(repo.origin)).toBe(before);
  });
});

describe('gate', () => {
  it('merges and pushes a branch that is green after its premerge', () => {
    const repo = fixture('work');
    advanceOrigin(repo, 'other.md', 'other');
    git(repo.integration, 'pull', '-q', '--ff-only', 'origin', BASE);
    const target = head(repo.integration);
    // the check runs in the branch worktree and sees the premerged integration head
    const code = `process.exit(require('node:fs').existsSync('other.md') ? 0 : 1)`;
    const checks = (entry: Entry) => [{ ...script('premerged', code), cwd: entry.worktree }];
    expect(gate(repo.plan, checks, quiet)).toEqual({ ok: true });
    expect(head(repo.integration)).toBe(originHead(repo.origin));
    // the parents and the message that `git merge --no-ff` would give
    expect(git(repo.integration, 'log', '-1', '--format=%B')).toBe('merge: work (test)');
    expect(git(repo.integration, 'log', '-1', '--format=%P').split(' ')).toEqual([target, head(repo.entry.worktree)]);
    expect(git(repo.integration, 'status', '--porcelain')).toBe('');
    expect(existsSync(join(repo.integration, 'work.md'))).toBe(true);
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
    expect(message(result)).toContain('2 tests failed');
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
    expect(message(result)).toContain('stray.txt');
    expect(originHead(repo.origin)).toBe(head(repo.integration));
  });

  it('refuses an integration or a branch worktree on another branch', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    git(repo.entry.worktree, 'switch', '-q', '-c', 'elsewhere');
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: branch worktree' });
    git(repo.integration, 'switch', '-q', '-c', 'aside');
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: integration worktree' });
    expect(originHead(repo.origin)).toBe(before);
  });

  it('refuses an integration worktree that is ahead of origin, and says how to see why', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    commit(repo.integration, 'local.md', 'x');
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: integration worktree' });
    expect(message(result)).toContain(`git -C ${repo.integration} log --oneline origin/${BASE}..HEAD`);
    expect(originHead(repo.origin)).toBe(before);
  });

  it('fast-forwards an integration worktree that is only behind, and says so', () => {
    const repo = fixture('work');
    advanceOrigin(repo, 'other.md', 'other');
    const lines: string[] = [];
    expect(gate(repo.plan, green, (line) => lines.push(line))).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('fast-forwarded');
    expect(head(repo.integration)).toBe(originHead(repo.origin));
  });

  it('skips a branch that the base already holds, and says so', () => {
    const repo = fixture('work');
    expect(gate(repo.plan, green, quiet)).toEqual({ ok: true });
    const after = originHead(repo.origin);
    const lines: string[] = [];
    const checks = () => [script('never', 'process.exit(1)')];
    expect(gate(repo.plan, checks, (line) => lines.push(line))).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('SKIP work');
    expect(originHead(repo.origin)).toBe(after);
  });

  it('refuses a branch worktree that is behind its branch on origin', () => {
    const repo = fixture('work');
    advanceOrigin(repo, 'late.md', 'late', 'work');
    const before = originHead(repo.origin);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: branch behind origin' });
    expect(message(result)).toContain(`git -C ${repo.entry.worktree} merge --ff-only origin/work`);
    expect(originHead(repo.origin)).toBe(before);
  });

  it('never forces the push of the branch', () => {
    const repo = fixture('work');
    commit(repo.entry.worktree, 'more.md', 'more');
    const rival = raceReceiver(repo, 'work');
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: premerge push' });
    expect(originHead(repo.origin, 'work')).toBe(rival);
  });

  it('never forces the push of the merge', () => {
    const repo = fixture('work');
    let rival = '';
    const checks = () => {
      rival = raceReceiver(repo, BASE);
      return green();
    };
    const before = head(repo.integration);
    expect(gate(repo.plan, checks, quiet)).toMatchObject({ ok: false, step: 'work: push' });
    expect(originHead(repo.origin)).toBe(rival);
    expect(head(repo.integration)).toBe(before);
  });

  it('goes on when origin holds the merge although the push reported an error', () => {
    const repo = fixture('work');
    const receive = join(repo.dir, 'receive-pack.sh');
    // takes the push, then fails: what a connection lost after the update looks like
    shell(receive, 'git-receive-pack "$@"\nexit 1');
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

  it('leaves the integration worktree untouched when the push is refused, and says what to do', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    shell(join(repo.origin, 'hooks', 'pre-receive'), `while read old new ref; do [ "$ref" = refs/heads/${BASE} ] && exit 1; done\nexit 0`);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: push' });
    expect(git(repo.integration, 'reflog', '--format=%gs')).not.toContain('reset');
    expect(message(result)).toContain('run the gate again');
    expect(head(repo.integration)).toBe(before);
    expect(originHead(repo.origin)).toBe(before);
    expect(git(repo.integration, 'status', '--porcelain')).toBe('');
    expect(git(repo.integration, 'rev-list', `origin/${BASE}..HEAD`)).toBe('');
  });

  it('does not merge when origin moved while the checks ran, and the next run goes through', () => {
    const repo = fixture('work');
    const checks = () => {
      advanceOrigin(repo, 'late.md', 'late');
      return green();
    };
    const result = gate(repo.plan, checks, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: merge' });
    expect(message(result)).toContain('run the gate again');
    git(repo.integration, 'fetch', '-q');
    expect(git(repo.integration, 'log', '--format=%s', `origin/${BASE}`)).not.toContain('merge: work');
    expect(git(repo.integration, 'log', '--format=%s', 'HEAD')).not.toContain('merge: work');
    expect(gate(repo.plan, green, quiet)).toEqual({ ok: true });
    expect(head(repo.integration)).toBe(originHead(repo.origin));
  });

  it('does not merge when the checks changed a tracked file or added a commit', () => {
    for (const change of [
      (worktree: string) => writeFileSync(join(worktree, 'work.md'), 'rewritten'),
      (worktree: string) => commit(worktree, 'generated.md', 'x'),
    ]) {
      const repo = fixture('work');
      const before = originHead(repo.origin);
      const checks = (entry: Entry) => {
        change(entry.worktree);
        return green();
      };
      expect(gate(repo.plan, checks, quiet)).toMatchObject({ ok: false, step: 'work: checks' });
      expect(originHead(repo.origin)).toBe(before);
    }
  });

  it('keeps both sides of a CHANGELOG conflict when both only add, integration first', () => {
    const repo = fixture('work');
    commit(repo.entry.worktree, 'CHANGELOG.md', '# Changelog\n\n- first\n- from the branch\n');
    commit(repo.integration, 'CHANGELOG.md', '# Changelog\n\n- first\n- from integration\n');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    expect(gate(repo.plan, green, quiet)).toEqual({ ok: true });
    expect(readFileSync(join(repo.integration, 'CHANGELOG.md'), 'utf8')).toBe(
      '# Changelog\n\n- first\n- from integration\n- from the branch\n',
    );
  });

  it('stops on a CHANGELOG conflict where one side edited a line', () => {
    const repo = fixture('work');
    commit(repo.entry.worktree, 'CHANGELOG.md', '# Changelog\n\n- first, reworded\n');
    commit(repo.integration, 'CHANGELOG.md', '# Changelog\n\n- first\n- from integration\n');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    const before = head(repo.entry.worktree);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: premerge' });
    expect(message(result)).toContain('CHANGELOG.md');
    expect(head(repo.entry.worktree)).toBe(before);
    expect(merging(repo.entry.worktree)).toBe(false);
  });

  const conflict = () => {
    const repo = fixture('work');
    commit(repo.integration, 'work.md', 'integration\n');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    return repo;
  };
  const stopsClean = (repo: ReturnType<typeof conflict>) => {
    const before = head(repo.entry.worktree);
    const result = gate(repo.plan, green, quiet);
    expect(result).toMatchObject({ ok: false, step: 'work: premerge' });
    expect(merging(repo.entry.worktree)).toBe(false);
    expect(head(repo.entry.worktree)).toBe(before);
    expect(git(repo.entry.worktree, 'status', '--porcelain')).toBe('');
    return result;
  };

  it('stops on any other conflict and aborts the premerge', () => {
    expect(message(stopsClean(conflict()))).toContain('work.md');
  });

  it('does not take an old rerere resolution of a conflict', () => {
    // beside a CHANGELOG conflict the gate resolves itself: the old resolution would go into that commit unseen
    const repo = conflict();
    git(repo.integration, 'config', 'rerere.enabled', 'true');
    git(repo.integration, 'config', 'rerere.autoupdate', 'true');
    // the code conflict is resolved once elsewhere, and recorded
    const scratch = join(repo.dir, 'scratch');
    git(repo.integration, 'worktree', 'add', '-q', '-b', 'scratch', scratch, 'origin/work');
    expect(spawnSync('git', ['merge', `origin/${BASE}`], { cwd: scratch }).status).not.toBe(0);
    writeFileSync(join(scratch, 'work.md'), 'resolved once\n');
    git(scratch, 'commit', '-q', '-a', '--no-edit');
    commit(repo.entry.worktree, 'CHANGELOG.md', '# Changelog\n\n- first\n- from the branch\n');
    git(repo.entry.worktree, 'push', '-q', 'origin', 'work');
    commit(repo.integration, 'CHANGELOG.md', '# Changelog\n\n- first\n- from integration\n');
    git(repo.integration, 'push', '-q', 'origin', BASE);
    expect(message(stopsClean(repo))).toContain('work.md');
  });

  it('aborts a premerge that fails for another reason than a conflict', () => {
    const repo = fixture('work');
    advanceOrigin(repo, 'other.md', 'other');
    git(repo.integration, 'pull', '-q', '--ff-only', 'origin', BASE);
    shell(join(repo.integration, '.git', 'hooks', 'commit-msg'), 'exit 1');
    stopsClean(repo);
  });

  it('stops on an added line that looks like a secret, before the branch is pushed', () => {
    const repo = fixture('work');
    const before = originHead(repo.origin);
    const branch = originHead(repo.origin, 'work');
    commit(repo.entry.worktree, 'config.md', `${'pass' + 'word'} = "abcdefgh1234"\n`);
    expect(gate(repo.plan, green, quiet)).toMatchObject({ ok: false, step: 'work: secret scan' });
    expect(originHead(repo.origin, 'work')).toBe(branch);
    expect(originHead(repo.origin)).toBe(before);
  });

  it('stops and names a changed path that no step covers', () => {
    for (const path of [
      'packages/zplc-hil/src/a.ts',
      'tools/ai-eval/a.ts',
      'tools/ci/check.py',
      'scripts/release/a.ts',
      'firmware/lib/a.c',
      'west.yml',
      'packages/zplc-compiler/src/a.ts',
    ]) {
      const repo = fixture('work');
      commit(repo.entry.worktree, path, 'x');
      const result = gate(repo.plan, green, quiet);
      expect(result).toMatchObject({ ok: false, step: 'work: coverage' });
      expect(message(result)).toContain(path);
    }
  });

  it('takes the paths its steps cover, the compiler only with its flag', () => {
    const repo = fixture('work');
    repo.entry.compiler = true;
    for (const path of ['packages/zplc-compiler/src/a.ts', 'packages/zplc-ide/src/a.ts', 'tools/ci/a.ts', 'docs/docs/a.mdx'])
      commit(repo.entry.worktree, path, 'x');
    expect(gate(repo.plan, green, quiet)).toEqual({ ok: true });
  });

  it('prints a P3 exception loudly before the checks', () => {
    const repo = fixture('work');
    repo.entry.journeys = ['J 1'];
    repo.entry.p3 = [{ journey: 'J 1', reason: 'fails on the head too', failure: 'timed out' }];
    const lines: string[] = [];
    expect(gate(repo.plan, green, (line) => lines.push(line))).toEqual({ ok: true });
    expect(lines.join('\n')).toContain('P3 EXCEPTION: journey "J 1" does not hold work');
    expect(lines.join('\n')).toContain('fails on the head too');
  });

  it('exits non-zero from the command line and names the failed step', () => {
    const repo = fixture('work');
    commit(repo.entry.worktree, 'package.json', 'not json');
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

describe('repoChecks', () => {
  const excepted = { journey: 'J 1', reason: 'fails on the head too', failure: 'timed out' };
  const entry: Entry = { branch: 'b', worktree: root, message: 'm', ideTests: ['src'], journeys: ['J 1', 'J 2'], p3: [excepted] };
  const build = join(root, 'build', 'gate-sim');
  const commands = (steps: Step[]) =>
    steps.map((step) => {
      const command = step.command.join(' ');
      return `${step.name} | ${relative(root, step.cwd!)} | ${command.replace(/^env .*x24 /, 'xvfb ')}`;
    });

  it('is exactly this list', () => {
    const expected = [
      'install |  | bun install --frozen-lockfile',
      'build:compiler |  | bun run build:compiler',
      `sim configure |  | cmake -S firmware/lib/zplc_core -B ${build}`,
      `sim build |  | cmake --build ${build} --target zplc_runtime zplc_loopback -j4`,
      'electron:install | packages/zplc-ide | bun run electron:install',
      'electron:compile | packages/zplc-ide | bun run electron:compile',
      'typecheck |  | bun run typecheck',
      'ide tests | packages/zplc-ide | bun run test src',
      'node guard tests |  | node --test scripts/*.test.mjs',
      'tools tests |  | bun test --timeout 30000 ./tools/ci ./tools/docs',
      'lint |  | bun run lint:ide',
      'format |  | bun tools/ci/format.ts --check',
      'smoke:studio-vertical | packages/zplc-ide | xvfb bun run smoke:studio-vertical',
      'journey J 1 | packages/zplc-ide | xvfb bun run smoke:journeys',
      'journey J 2 | packages/zplc-ide | xvfb bun run smoke:journeys',
    ];
    expect(commands(repoChecks(entry))).toEqual(expected);
    const compiler = 'compiler tests | packages/zplc-compiler | bun test';
    expect(commands(repoChecks({ ...entry, compiler: true }))).toEqual(expected.toSpliced(7, 0, compiler));
  });

  it('runs every test step with a HOME of its own, CI set and the built runtime', () => {
    const steps = repoChecks({ ...entry, compiler: true });
    const isolated = steps.filter((step) => step.freshHome);
    expect(isolated.map((step) => step.name)).toEqual([
      'compiler tests',
      'ide tests',
      'tools tests',
      'smoke:studio-vertical',
      'journey J 1',
      'journey J 2',
    ]);
    for (const step of isolated) expect(step.env).toMatchObject({ CI: '1', ZPLC_NATIVE_SIM_BIN: join(build, 'zplc_runtime') });
  });

  it('requires a PASS line of each journey, and excepts only the named one', () => {
    const journeys = repoChecks(entry).filter((step) => step.name.startsWith('journey '));
    expect(journeys.map((step) => [step.env?.ZPLC_JOURNEY_ONLY, step.requirePass, step.excepted])).toEqual([
      ['J 1', true, excepted],
      ['J 2', true, undefined],
    ]);
    expect(repoChecks(entry).some((step) => step.warnOnly)).toBe(false);
  });
});
