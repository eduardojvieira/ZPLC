// SR-01, finish.md section 3: check on the branch, then merge. For each branch of the plan, in order:
//   1. the integration worktree is clean and at origin's head, or the run does not start;
//   2. the integration head is merged into the branch, in the branch's own worktree, and the branch is pushed;
//   3. the checks run there;
//   4. only when all are green: the merge commit of the checked commit is built without touching a worktree
//      (merge-tree, commit-tree), pushed, confirmed with `git branch -r --contains`, and only then the integration
//      worktree is fast-forwarded to origin.
// The first failed step stops the run (later branches are not touched) and exits 1. The integration worktree moves only
// to a commit origin holds, so a failed step or a refused push leaves nothing to undo. Nothing is force pushed.
//
//   bun tools/ci/gate.ts <plan.json>
//
//   { "integration": "<worktree of the integration branch>", "base": "feat/plant-simulation",
//     "branches": [{ "branch": "fix/x", "worktree": "<its worktree>", "message": "merge: fix/x (what it does)",
//                    "ideTests": ["src"], "compiler": false, "journeys": ["<journey name>"] }] }
//
// An empty or missing "ideTests" runs the whole IDE suite. CLANG_FORMAT and TMPDIR come from the environment.
// finish.md P3, a journey that fails the same way on the integration head without the branch: add to the entry
// "p3": [{ "journey": "<one of journeys>", "reason": "<evidence: head, run, log line>" }]. It still runs, and only warns.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { runSteps, xvfb, type Outcome, type Step } from './steps';

export interface Entry {
  branch: string;
  worktree: string;
  message: string;
  ideTests?: string[];
  compiler?: boolean;
  journeys?: string[];
  /** finish.md P3: journeys that fail the same way on the integration head without the branch, each with its evidence. */
  p3?: Array<{ journey: string; reason: string }>;
}
export interface Plan {
  integration: string;
  base: string;
  branches: Entry[];
}

/** The native simulation runtime built from the worktree's own sources, and the variable that points the tests at it. */
export function nativeSim(worktree: string): { steps: Step[]; env: Record<string, string> } {
  const build = join(worktree, 'build', 'gate-sim');
  return {
    steps: [
      { name: 'sim configure', cwd: worktree, command: ['cmake', '-S', 'firmware/lib/zplc_core', '-B', build] },
      { name: 'sim build', cwd: worktree, command: ['cmake', '--build', build, '--target', 'zplc_runtime', '-j4'] },
    ],
    env: { ZPLC_NATIVE_SIM_BIN: join(build, 'zplc_runtime') },
  };
}

export function repoChecks(entry: Entry): Step[] {
  const root = entry.worktree;
  const ide = join(root, 'packages', 'zplc-ide');
  const sim = nativeSim(root);
  const test = (step: Step): Step => ({ ...step, freshHome: true, env: { ...sim.env, ...step.env } });
  const compiler = join(root, 'packages', 'zplc-compiler');
  return [
    { name: 'install', cwd: root, command: ['bun', 'install', '--frozen-lockfile'] },
    { name: 'build:compiler', cwd: root, command: ['bun', 'run', 'build:compiler'] },
    ...sim.steps,
    { name: 'electron:compile', cwd: ide, command: ['bun', 'run', 'electron:compile'] },
    { name: 'typecheck', cwd: root, command: ['bun', 'run', 'typecheck'] },
    ...(entry.compiler ? [test({ name: 'compiler tests', cwd: compiler, command: ['bun', 'test'] })] : []),
    test({ name: 'ide tests', cwd: ide, command: ['bun', 'test', ...(entry.ideTests ?? [])] }),
    { name: 'node guard tests', cwd: root, command: ['node', '--test', 'scripts/*.test.mjs'] },
    test({ name: 'tools tests', cwd: root, command: ['bun', 'test', '--timeout', '30000', './tools/ci', './tools/docs'] }),
    { name: 'lint', cwd: root, command: ['bun', 'run', 'lint:ide'] },
    { name: 'format', cwd: root, command: ['bun', 'tools/ci/format.ts', '--check'] },
    test({ name: 'smoke:studio-vertical', cwd: ide, command: xvfb('bun', 'run', 'smoke:studio-vertical') }),
    ...(entry.journeys ?? []).map((journey) =>
      test({
        name: `journey ${journey}`,
        cwd: ide,
        command: xvfb('bun', 'run', 'smoke:journeys'),
        env: { ZPLC_JOURNEY_ONLY: journey },
        requirePass: true,
        warnOnly: entry.p3?.some((exception) => exception.journey === journey),
      }),
    ),
  ];
}

class Stop extends Error {
  constructor(
    readonly step: string,
    message: string,
  ) {
    super(message);
  }
}

const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 1 << 28 })
    .toString()
    .trimEnd();

/** git, with a failure reported as the failure of the named step. */
function must(step: string, cwd: string, ...args: string[]): string {
  try {
    return git(cwd, ...args);
  } catch (error) {
    const { stderr, stdout } = error as { stderr?: Buffer; stdout?: Buffer };
    throw new Stop(step, `git ${args.join(' ')}\n${stderr ?? ''}${stdout ?? ''}`.trimEnd());
  }
}

function requireClean(step: string, cwd: string, branch: string) {
  const dirty = must(step, cwd, 'status', '--porcelain');
  if (dirty) throw new Stop(step, `${cwd} is not clean:\n${dirty}`);
  const current = must(step, cwd, 'branch', '--show-current');
  if (current !== branch) throw new Stop(step, `${cwd} is on "${current}", not on "${branch}"`);
}

const CONFLICT = /^<<<<<<< [^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> [^\n]*\n/gm;

/** Merges the integration head into the branch. A conflict in CHANGELOG.md alone keeps both sides, integration first. */
function premerge(step: string, entry: Entry, base: string) {
  const cwd = entry.worktree;
  const message = `merge: ${base} into ${entry.branch} (keep every CHANGELOG bullet)`;
  try {
    must(step, cwd, '-c', 'merge.conflictStyle=merge', 'merge', '--no-ff', `origin/${base}`, '-m', message);
  } catch (error) {
    const unmerged = git(cwd, 'diff', '--name-only', '--diff-filter=U');
    if (unmerged !== 'CHANGELOG.md') {
      if (!unmerged) throw error;
      git(cwd, 'merge', '--abort');
      throw new Stop(step, `conflicts in ${unmerged.split('\n').join(', ')}`);
    }
    const file = join(cwd, 'CHANGELOG.md');
    writeFileSync(file, readFileSync(file, 'utf8').replace(CONFLICT, '$2$1'));
    must(step, cwd, 'add', 'CHANGELOG.md');
    must(step, cwd, 'commit', '--no-edit');
  }
}

const SECRET = /^\+.*(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}/im;

function gateOne(plan: Plan, entry: Entry, checks: (entry: Entry) => Step[], log: (line: string) => void) {
  const at = (name: string) => `${entry.branch}: ${name}`;
  const { integration, base } = plan;
  const upstream = `origin/${base}`;

  requireClean(at('integration worktree'), integration, base);
  must(at('fetch'), integration, 'fetch', '-q', 'origin', base, entry.branch);
  const before = must(at('integration worktree'), integration, 'rev-parse', 'HEAD');
  const target = must(at('integration worktree'), integration, 'rev-parse', upstream);
  if (before !== target) throw new Stop(at('integration worktree'), `HEAD ${before} differs from ${upstream} ${target}`);
  for (const { journey, reason } of entry.p3 ?? []) {
    if (!reason?.trim() || !entry.journeys?.includes(journey))
      throw new Stop(at('P3 exception'), `"${journey}" needs a reason and must be one of the branch's "journeys"`);
    log(`P3 EXCEPTION: journey "${journey}" does not hold ${entry.branch}: ${reason}`);
  }

  requireClean(at('branch worktree'), entry.worktree, entry.branch);
  must(at('branch behind origin'), entry.worktree, 'merge-base', '--is-ancestor', `origin/${entry.branch}`, 'HEAD');
  premerge(at('premerge'), entry, base);
  must(at('premerge push'), entry.worktree, 'push', '-q', 'origin', entry.branch);
  const checked = must(at('premerge'), entry.worktree, 'rev-parse', 'HEAD');

  if (SECRET.test(must(at('secret scan'), entry.worktree, 'diff', target, checked)))
    throw new Stop(at('secret scan'), `an added line of ${target}..${checked} looks like a key, password or token`);

  const outcome = runSteps(checks(entry), log);
  if (!outcome.ok) throw new Stop(at(outcome.step), outcome.message);
  const changed = must(at('checks'), entry.worktree, 'status', '--porcelain', '--untracked-files=no');
  if (changed || must(at('checks'), entry.worktree, 'rev-parse', 'HEAD') !== checked)
    throw new Stop(at('checks'), `the checks changed ${entry.worktree}; what passed is not what would be merged\n${changed}`);

  // what is merged must be the tree that was checked: origin has not moved since the premerge
  must(at('fetch'), integration, 'fetch', '-q', 'origin', base);
  requireClean(at('merge'), integration, base);
  const unmoved = [upstream, 'HEAD'].every((ref) => must(at('merge'), integration, 'rev-parse', ref) === target);
  if (!unmoved) throw new Stop(at('merge'), `${base} moved while the checks ran; run the gate again`);
  // the merge commit `merge --no-ff` would make, built without touching the worktree
  const tree = must(at('merge'), integration, 'merge-tree', '--write-tree', '--name-only', target, checked);
  const merged = must(at('merge'), integration, 'commit-tree', tree, '-p', target, '-p', checked, '-m', entry.message);

  // pushed from the branch worktree: a pre-push hook then checks the tree that is being pushed
  let failure = '';
  try {
    must(at('push'), entry.worktree, 'push', '-q', 'origin', `${merged}:refs/heads/${base}`);
  } catch (error) {
    failure = (error as Error).message;
  }
  // a push can fail after the server took it, so the answer is what origin holds
  try {
    git(integration, 'fetch', '-q', 'origin', base);
  } catch {
    // offline: the remote-tracking ref moves only when a push succeeded
  }
  const contains = must(at('push'), integration, 'branch', '-r', '--contains', merged)
    .split('\n')
    .map((line) => line.trim());
  if (!contains.includes(upstream))
    throw new Stop(
      at('push'),
      `${merged} did not reach ${upstream}. The integration worktree was not touched: fix what refused the push, ` +
        `then run the gate again.\n${failure}`,
    );
  if (failure) log(`${entry.branch}: the push reported an error, but ${upstream} holds ${merged}\n${failure}`);
  must(at(`worktree update (${merged} is on ${upstream})`), integration, 'merge', '-q', '--ff-only', upstream);
  log(`MERGED ${entry.branch} at ${merged}${entry.p3?.length ? `, with ${entry.p3.length} P3 EXCEPTION(S)` : ''}`);
}

export function gate(plan: Plan, checks: (entry: Entry) => Step[] = repoChecks, log: (line: string) => void = console.log): Outcome {
  for (const entry of plan.branches) {
    try {
      gateOne(plan, entry, checks, log);
    } catch (error) {
      if (!(error instanceof Stop)) throw error;
      return { ok: false, step: error.step, message: error.message };
    }
  }
  return { ok: true };
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: bun tools/ci/gate.ts <plan.json>');
    process.exit(2);
  }
  const result = gate(JSON.parse(readFileSync(file, 'utf8')) as Plan);
  if (!result.ok) {
    console.error(`STOP at ${result.step}: ${result.message}`);
    process.exit(1);
  }
}
