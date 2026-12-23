// SR-01, finish.md section 3: check on the branch, then merge. The plan is validated whole, before any git command; then,
// for each branch of it, in order:
//   1. the integration worktree is clean, on the base and at origin's head (it is fast-forwarded when only behind); a
//      branch the base already holds is skipped;
//   2. the integration head is merged into the branch, in the branch's own worktree; the changed paths must be covered by
//      the checks and hold no secret, nor may a commit origin does not have yet; the branch is pushed;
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
// "base" can only be the integration branch. An empty or missing "ideTests" runs the whole IDE suite; each path is
// relative to packages/zplc-ide and holds a test, and a changed file of that package must be under one of them. A change to
// packages/zplc-compiler needs "compiler": true. CLANG_FORMAT and TMPDIR come from the environment.
// finish.md P3, a journey that fails the same way on the integration head without the branch: add to the entry
//   "p3": [{ "journey": "<full name, as in journeys>", "reason": "<what is known>", "failure": "<expected text>" }]
// The gate proves it: before the checks it builds the integration worktree, at the head being merged into, and runs the
// journey there; it must fail with that text in the first line of its failure (the journey's name does not count). On the
// branch it still runs, and only the same first line does not stop the run; times, ports and temporary folders may differ.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';

import { runSteps, xvfb, type Outcome, type Step } from './steps';

export interface Entry {
  branch: string;
  worktree: string;
  message: string;
  ideTests?: string[];
  compiler?: boolean;
  journeys?: string[];
  p3?: Array<{ journey: string; reason: string; failure: string }>;
}
export interface Plan {
  integration: string;
  base: string;
  branches: Entry[];
}

const BASE = 'feat/plant-simulation';
const PROTECTED = /(^|\/)(master|main|gh-pages|zplc-2\.0-candidate|feat\/plant-simulation)$/i;
// a short local name: no refspec syntax, no option, no remote-tracking or full ref spelling
const BRANCH = /^(?!(refs|remotes|origin|heads)\/|HEAD$)[A-Za-z0-9][\w./-]*$/;

/** Whether an "ideTests" path of the worktree is a test file, or a folder with one below it. */
function holdsTest(worktree: string, test: string): boolean {
  const path = join(worktree, 'packages', 'zplc-ide', test);
  if (!existsSync(path)) return false;
  const files = statSync(path).isDirectory() ? (readdirSync(path, { recursive: true }) as string[]) : [path];
  return files.some((file) => /\.test\.tsx?$/.test(file));
}

/** What is wrong with the plan, or nothing. */
function planProblem(plan: unknown): string | undefined {
  type Fields = Record<string, unknown>;
  const object = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
  const text = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
  const texts = (value: unknown) => value === undefined || (Array.isArray(value) && value.every(text));
  const unknownKey = (value: Fields, keys: string[]) => Object.keys(value).find((key) => !keys.includes(key));
  const directory = (value: unknown) => text(value) && existsSync(value);

  if (!object(plan)) return 'the plan is not an object';
  if (plan.base !== BASE) return `"base" must be ${BASE}, not ${JSON.stringify(plan.base)}`;
  const extra = unknownKey(plan, ['integration', 'base', 'branches']);
  if (extra) return `unknown key "${extra}"`;
  if (!directory(plan.integration)) return '"integration" is not a directory';
  if (!Array.isArray(plan.branches) || plan.branches.length === 0) return '"branches" must be a list with an entry';
  for (const entry of plan.branches as unknown[]) {
    if (!object(entry)) return 'an entry of "branches" is not an object';
    const { branch, worktree, message, ideTests, compiler, journeys, p3 } = entry;
    // git's own rules for the rest of the name; this reads no repository
    if (!text(branch) || !BRANCH.test(branch) || PROTECTED.test(branch) || !succeeds('.', 'check-ref-format', '--branch', branch))
      return `"branch" ${JSON.stringify(branch)} is not a work branch given by its short name`;
    const wrong = (problem: string) => `${branch}: ${problem}`;
    const unknown = unknownKey(entry, ['branch', 'worktree', 'message', 'ideTests', 'compiler', 'journeys', 'p3']);
    if (unknown) return wrong(`unknown key "${unknown}"`);
    if (!directory(worktree)) return wrong('"worktree" is not a directory');
    if (!text(message)) return wrong('"message" is missing');
    if (compiler !== undefined && typeof compiler !== 'boolean') return wrong('"compiler" must be true or false');
    if (!texts(ideTests)) return wrong('"ideTests" must be a list of paths');
    if (!texts(journeys)) return wrong('"journeys" must be a list of names');
    // bun takes a path that matches nothing as a filter and stays green when another one matches
    for (const path of (ideTests ?? []) as string[]) {
      if (posix.normalize(path) !== path || /^(\.\.?(\/|$)|\/)/.test(path))
        return wrong(`"ideTests" path "${path}" is not a relative path in normal form`);
      if (!holdsTest(worktree as string, path)) return wrong(`"ideTests" path "${path}" does not exist or holds no test`);
    }
    if (p3 !== undefined && !Array.isArray(p3)) return wrong('"p3" must be a list');
    for (const exception of (p3 ?? []) as unknown[]) {
      if (!object(exception)) return wrong('an entry of "p3" is not an object');
      const other = unknownKey(exception, ['journey', 'reason', 'failure']);
      if (other) return wrong(`unknown key "${other}" in "p3"`);
      const { journey, reason, failure } = exception;
      if (!text(journey) || !(journeys as string[] | undefined)?.includes(journey))
        return wrong(`"p3" journey ${JSON.stringify(journey)} is not one of "journeys"`);
      if (!text(reason) || !text(failure)) return wrong(`"p3" of "${journey}" needs a "reason" and a "failure" text`);
    }
  }
  return undefined;
}

/** The native simulation runtime built from the worktree's own sources, and the variable that points the tests at it. */
export function nativeSim(worktree: string): { steps: Step[]; env: Record<string, string> } {
  // absolute: cmake and the tests run in different folders
  const build = resolve(worktree, 'build', 'gate-sim');
  const targets = ['zplc_runtime', 'zplc_loopback'];
  return {
    steps: [
      { name: 'sim configure', cwd: worktree, command: ['cmake', '-S', 'firmware/lib/zplc_core', '-B', build] },
      { name: 'sim build', cwd: worktree, command: ['cmake', '--build', build, '--target', ...targets, '-j4'] },
    ],
    env: { ZPLC_NATIVE_SIM_BIN: join(build, 'zplc_runtime') },
  };
}

/** What a worktree needs before a test of it runs, and the steps that run one journey there. */
function worktreeSteps(root: string, p3: Entry['p3']) {
  const ide = join(root, 'packages', 'zplc-ide');
  const sim = nativeSim(root);
  // CI=1: a test whose binary is missing fails instead of skipping
  const test = (step: Step): Step => ({ ...step, freshHome: true, env: { CI: '1', ...sim.env, ...step.env } });
  const build: Step[] = [
    { name: 'install', cwd: root, command: ['bun', 'install', '--frozen-lockfile'] },
    { name: 'build:compiler', cwd: root, command: ['bun', 'run', 'build:compiler'] },
    ...sim.steps,
    // does nothing when the binary is already there
    { name: 'electron:install', cwd: ide, command: ['bun', 'run', 'electron:install'] },
    { name: 'electron:compile', cwd: ide, command: ['bun', 'run', 'electron:compile'] },
  ];
  const journey = (name: string): Step =>
    test({
      name: `journey ${name}`,
      cwd: ide,
      command: xvfb('bun', 'run', 'smoke:journeys'),
      env: { ZPLC_JOURNEY_ONLY: name },
      requirePass: true,
      excepted: p3?.find((exception) => exception.journey === name),
    });
  return { ide, test, build, journey };
}

/** The checks of the entry; with a P3 exception, first its proof on `integration`, the worktree at the integration head. */
export function repoChecks(entry: Entry, integration?: string): Step[] {
  const root = entry.worktree;
  const { ide, test, build, journey } = worktreeSteps(root, entry.p3);
  const compiler = join(root, 'packages', 'zplc-compiler');
  const proof: Step[] = [];
  if (integration && entry.p3?.length) {
    const head = worktreeSteps(integration, entry.p3);
    proof.push(...head.build, ...entry.p3.map((exception) => ({ ...head.journey(exception.journey), mustFail: true })));
  }
  return [
    ...proof.map((step) => ({ ...step, name: `integration head: ${step.name}` })),
    ...build,
    { name: 'typecheck', cwd: root, command: ['bun', 'run', 'typecheck'] },
    ...(entry.compiler ? [test({ name: 'compiler tests', cwd: compiler, command: ['bun', 'test'] })] : []),
    // the package's own script carries its timeout
    test({ name: 'ide tests', cwd: ide, command: ['bun', 'run', 'test', ...(entry.ideTests ?? [])] }),
    // the shell expands the pattern: Node 20 does not
    { name: 'node guard tests', cwd: root, command: ['sh', '-c', 'exec node --test scripts/*.test.mjs'] },
    test({ name: 'tools tests', cwd: root, command: ['bun', 'test', '--timeout', '30000', './tools/ci', './tools/docs'] }),
    { name: 'lint', cwd: root, command: ['bun', 'run', 'lint:ide'] },
    { name: 'format', cwd: root, command: ['bun', 'tools/ci/format.ts', '--check'] },
    test({ name: 'smoke:studio-vertical', cwd: ide, command: xvfb('bun', 'run', 'smoke:studio-vertical') }),
    ...(entry.journeys ?? []).map(journey),
  ];
}

// The paths outside the packages whose change some step of repoChecks tests.
const COVERED = [
  /^tools\/(ci|docs)\/(?!.*\.py$)/,
  /^(docs|specs|\.github)\//,
  /^(?!packages\/).*\.md$/,
  /^scripts\/[^/]+\.mjs$/,
  /^([^/]+\.json|bun\.lock|\.[^/]+)$/,
];

/** Whether a step of repoChecks tests a change of `path`; with "ideTests", an IDE path only below one of them. */
function isCovered(path: string, { compiler, ideTests }: Entry): boolean {
  if (COVERED.some((pattern) => pattern.test(path))) return true;
  if (path.startsWith('packages/zplc-compiler/')) return compiler === true;
  if (!path.startsWith('packages/zplc-ide/')) return false;
  if (!ideTests?.length) return true;
  const selected = ideTests.map((test) => posix.join('packages/zplc-ide', test).replace(/\/$/, ''));
  return selected.some((test) => path === test || path.startsWith(`${test}/`));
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
  execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 1 << 28, env: process.env })
    .toString()
    .trimEnd();

/** Whether git exits 0. */
function succeeds(cwd: string, ...args: string[]): boolean {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
}

/** git, with a failure reported as the failure of the named step. */
function must(step: string, cwd: string, ...args: string[]): string {
  try {
    return git(cwd, ...args);
  } catch (error) {
    const { stderr, stdout } = error as { stderr?: Buffer; stdout?: Buffer };
    throw new Stop(step, `git ${args.join(' ')}\n${stderr ?? ''}${stdout ?? ''}`.trimEnd());
  }
}

// a recorded resolution must never settle a conflict that nobody looked at
const NO_RERERE = ['-c', 'rerere.enabled=false'];

function requireClean(step: string, cwd: string, branch: string) {
  const dirty = must(step, cwd, 'status', '--porcelain');
  if (dirty) throw new Stop(step, `${cwd} is not clean:\n${dirty}`);
  const current = must(step, cwd, 'branch', '--show-current');
  if (current !== branch) throw new Stop(step, `${cwd} is on "${current}", not on "${branch}"`);
}

const CONFLICT = /^<<<<<<< [^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> [^\n]*\n/gm;

/** Neither side of the conflicted file removed or changed a line of the common ancestor. */
function onlyAdds(cwd: string, file: string): boolean {
  return [2, 3].every((side) => {
    try {
      return git(cwd, 'diff', '--numstat', `:1:${file}`, `:${side}:${file}`).split('\t')[1] === '0';
    } catch {
      return false; // no common ancestor
    }
  });
}

/** Merges the integration head into the branch. In CHANGELOG.md alone, two additions are both kept, integration first. */
function premerge(step: string, entry: Entry, base: string) {
  const cwd = entry.worktree;
  const message = `merge: ${base} into ${entry.branch} (keep every CHANGELOG bullet)`;
  const run = (...args: string[]) => must(step, cwd, ...NO_RERERE, ...args);
  try {
    try {
      run('-c', 'merge.conflictStyle=merge', 'merge', '--no-ff', `origin/${base}`, '-m', message);
    } catch (error) {
      const unmerged = git(cwd, 'diff', '--name-only', '--diff-filter=U');
      if (!unmerged) throw error;
      if (unmerged !== 'CHANGELOG.md' || !onlyAdds(cwd, unmerged))
        throw new Stop(step, `conflicts to resolve by hand in ${unmerged.split('\n').join(', ')}`);
      const file = join(cwd, unmerged);
      writeFileSync(file, readFileSync(file, 'utf8').replace(CONFLICT, '$2$1'));
      run('add', unmerged);
      run('commit', '--no-edit');
    }
  } catch (error) {
    // whatever failed, the next run starts from a clean worktree
    if (succeeds(cwd, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) git(cwd, ...NO_RERERE, 'merge', '--abort');
    throw error;
  }
}

// every line of every file, binary or marked -diff too, and no colour code before the "+"
const PLAIN = ['--text', '--no-color'];
const SECRET = /^\+.*(api[_-]?key|secret|password|token)\s*[:=]\s*["'][^"']{8,}/im;

type Checks = (entry: Entry, integration: string) => Step[];

function gateOne(plan: Plan, entry: Entry, checks: Checks, log: (line: string) => void) {
  const at = (name: string) => `${entry.branch}: ${name}`;
  const { integration, base } = plan;
  const { branch, worktree } = entry;
  const upstream = `origin/${base}`;

  requireClean(at('integration worktree'), integration, base);
  must(at('fetch'), integration, 'fetch', '-q', 'origin', base, branch);
  const target = must(at('integration worktree'), integration, 'rev-parse', upstream);
  const before = must(at('integration worktree'), integration, 'rev-parse', 'HEAD');
  if (before !== target) {
    if (!succeeds(integration, 'merge-base', '--is-ancestor', before, target))
      throw new Stop(
        at('integration worktree'),
        `HEAD ${before} differs from ${upstream} ${target} and holds commits origin does not. See them with\n` +
          `  git -C ${integration} log --oneline ${upstream}..HEAD\nand move them to a branch of their own.`,
      );
    must(at('integration worktree'), integration, ...NO_RERERE, 'merge', '-q', '--ff-only', upstream);
    log(`${integration} was behind ${upstream}: fast-forwarded from ${before} to ${target}`);
  }

  const refs = [`refs/remotes/origin/${branch}`, `refs/heads/${branch}`].filter((ref) =>
    succeeds(integration, 'rev-parse', '-q', '--verify', ref),
  );
  if (refs.every((ref) => succeeds(integration, 'merge-base', '--is-ancestor', ref, target))) {
    log(`SKIP ${branch}: ${upstream} already holds it`);
    return;
  }
  for (const { journey, reason, failure } of entry.p3 ?? [])
    log(`P3 EXCEPTION: journey "${journey}" does not hold ${branch} if it fails with "${failure}": ${reason}`);

  requireClean(at('branch worktree'), worktree, branch);
  if (!succeeds(worktree, 'merge-base', '--is-ancestor', `origin/${branch}`, 'HEAD'))
    throw new Stop(at('branch behind origin'), `run this, then the gate again:\n  git -C ${worktree} merge --ff-only origin/${branch}`);
  premerge(at('premerge'), entry, base);
  const checked = must(at('premerge'), worktree, 'rev-parse', 'HEAD');

  // the plan was checked before the merge, which may have taken the tests away
  const empty = (entry.ideTests ?? []).filter((path) => !holdsTest(worktree, path));
  if (empty.length > 0) throw new Stop(at('coverage'), `after the premerge these "ideTests" paths hold no test:\n${empty.join('\n')}`);
  const paths = must(at('coverage'), worktree, 'diff', '--name-only', '--no-renames', target, checked).split('\n').filter(Boolean);
  const uncovered = paths.filter((path) => !isCovered(path, entry));
  if (uncovered.length > 0)
    throw new Stop(
      at('coverage'),
      `no step of the gate tests these changed paths (see "ideTests" and "compiler" in tools/ci/gate.ts):\n${uncovered.join('\n')}`,
    );
  if (SECRET.test(must(at('secret scan'), worktree, 'diff', ...PLAIN, target, checked)))
    throw new Stop(at('secret scan'), `an added line of ${target}..${checked} looks like a key, password or token`);
  // the push publishes every commit, so a secret that a later one removed counts too
  const unpublished = ['log', '-p', '--cc', ...PLAIN, '--format=', checked, '--not', `origin/${branch}`, target];
  if (SECRET.test(must(at('secret scan'), worktree, ...unpublished)))
    throw new Stop(at('secret scan'), `a commit that origin does not have adds what looks like a key, password or token`);
  must(at('premerge push'), worktree, 'push', '-q', 'origin', `${checked}:refs/heads/${branch}`);

  const outcome = runSteps(checks(entry, integration), log);
  if (!outcome.ok) throw new Stop(at(outcome.step), outcome.message);
  const changed = must(at('checks'), worktree, 'status', '--porcelain', '--untracked-files=no');
  if (changed || must(at('checks'), worktree, 'rev-parse', 'HEAD') !== checked)
    throw new Stop(at('checks'), `the checks changed ${worktree}; what passed is not what would be merged\n${changed}`);

  // what is merged must be the tree that was checked: origin has not moved since the premerge
  must(at('fetch'), integration, 'fetch', '-q', 'origin', base);
  requireClean(at('merge'), integration, base);
  const unmoved = [upstream, 'HEAD'].every((ref) => must(at('merge'), integration, 'rev-parse', ref) === target);
  if (!unmoved)
    throw new Stop(at('merge'), `${base} moved while the checks ran; run the gate again: it checks the branch against the new head`);
  // the merge commit `merge --no-ff` would make, built without touching the worktree
  const tree = must(at('merge'), integration, 'merge-tree', '--write-tree', '--name-only', target, checked);
  const merged = must(at('merge'), integration, 'commit-tree', tree, '-p', target, '-p', checked, '-m', entry.message);

  // pushed from the branch worktree: a pre-push hook then checks the tree that is being pushed
  let failure = '';
  try {
    must(at('push'), worktree, 'push', '-q', 'origin', `${merged}:refs/heads/${base}`);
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
  if (failure) log(`${branch}: the push reported an error, but ${upstream} holds ${merged}\n${failure}`);
  must(at(`worktree update (${merged} is on ${upstream})`), integration, ...NO_RERERE, 'merge', '-q', '--ff-only', upstream);
  log(`MERGED ${branch} at ${merged}${entry.p3?.length ? `, with ${entry.p3.length} P3 EXCEPTION(S)` : ''}`);
}

export function gate(plan: Plan, checks: Checks = repoChecks, log: (line: string) => void = console.log): Outcome {
  const problem = planProblem(plan);
  if (problem) return { ok: false, step: 'plan', message: problem };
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
