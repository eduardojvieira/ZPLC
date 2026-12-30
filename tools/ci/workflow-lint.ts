// Workflow lint: the rules of .github/workflows that a hosted run shows only once it has gone wrong.
//
//   bun tools/ci/workflow-lint.ts
//
// It parses every workflow of .github/workflows and prints one line per problem, naming the file and the job:
//
//   - a job with no time limit, a whole number of minutes in timeout-minutes (a reusable-workflow call, `uses:` at
//     job level, takes the limits of the workflow it calls);
//   - a shard job (ide-tests of ci.yml, desktop-ide-tests of nightly-quality.yml) whose matrix is not 1 to SHARDS of
//     tools/ci/test-shards.ts, that cancels the other shards when one fails, that does not pipe
//     `bun tools/ci/test-shards.ts env` into $GITHUB_ENV or run the files it selects, or whose time limit is not above
//     the longest shard of the plan;
//   - a step that builds the IDE without the heap that its Vite build needs (IDE_BUILD_NODE_OPTIONS);
//   - a step that builds the IDE on macOS or Windows with no earlier step that puts LLVM on $GITHUB_PATH;
//   - a step that installs with Homebrew on an Intel macOS runner, which has no bottles any more and compiles from source;
//   - a step that sets up Bun and does not name its file on GitHub: with a version, the approved action asks bun.sh;
//   - a job that runs `west zephyr-export` before `west packages pip --install`: with Zephyr 4.5 the first imports packages of the second;
//   - an env of a workflow, a job or a step that sets a variable that only `bun tools/ci/test-shards.ts env` may set.
//
// VF-006: a test does not match the text of a workflow, so these rules are a CI tool and not a test. The hosted run
// (VF-016) remains the proof that GitHub honours the workflows.
import { readdirSync, readFileSync } from 'node:fs';

import { SHARDS, SPLIT, measuredSeconds, plan, testFiles } from './test-shards';

type Env = Record<string, unknown> | undefined;
interface Job {
  uses?: string;
  'runs-on'?: unknown;
  env?: Env;
  'timeout-minutes'?: unknown;
  strategy?: { 'fail-fast'?: unknown; matrix?: { shard?: unknown; include?: unknown[] } };
  steps?: Array<{ name?: string; run?: string; uses?: string; with?: Record<string, unknown>; env?: Env; 'working-directory'?: string }>;
}
interface Workflow {
  env?: Env;
  jobs?: Record<string, Job>;
}

const SHARD_JOBS = { 'ci.yml': 'ide-tests', 'nightly-quality.yml': 'desktop-ide-tests' };
const JOURNEY_JOBS = { 'nightly-quality.yml': 'desktop-platforms' };
const SHARD_VARIABLES = new Set(['ZPLC_IDE_SHARD_FILES', ...Object.values(SPLIT).map(({ variable }) => variable)]);
const SELECT = 'bun tools/ci/test-shards.ts env "${{ matrix.shard }}" | tee -a "${GITHUB_ENV}"';
const FILES = '"${ZPLC_IDE_SHARD_FILES:?}"';
const DIR = new URL('../../.github/workflows/', import.meta.url);
/**
 * The Vite build of the IDE needs more than the 2 GB heap that Node takes by default on the 7 GB macOS arm64 runner (release
 * rehearsal 51379154641 stopped there). That runner is the smallest one of the workflows, and the build passes on it with this limit
 * (nightly 51357604247).
 */
export const IDE_BUILD_NODE_OPTIONS = '--max-old-space-size=6144';
/** The one Bun of every workflow, straight from its release on GitHub; bun.sh was down for hours on 2026-12-27 and no job ran. */
const BUN_FILE = /^https:\/\/github\.com\/oven-sh\/bun\/releases\/download\/bun-v1\.3\.14\/bun-\S.*\.zip$/;
/**
 * `bun run build` builds the IDE in the root and in packages/zplc-ide, and not in another package: the folder is followed through `cd`,
 * subshells and `--cwd`.
 */
// shortcut: it splits at line ends, && || and ; and knows no quoting or script file; a real shell parser if a workflow needs one.
function buildsIde(run: string, directory = '.'): boolean {
  if (/\bbuild:ide\b|\belectron:build\b|\bvite build\b|package-mac-release\.mjs/.test(run)) return true;
  const outer: string[] = [];
  let folder = directory;
  for (const part of run.split(/\n|&&|\|\||;/)) {
    let command = part.trim();
    for (; command.startsWith('('); command = command.slice(1).trim()) outer.push(folder);
    const cd = /^cd\s+([^\s)]+)/.exec(command);
    if (cd) folder = cd[1]!;
    const cwd = /\s--cwd[ =]([^\s)]+)/.exec(command);
    if (/^bun\s(.*\s)?run\s(.*\s)?build(?![:\w-])/.test(command) && /^\.$|zplc-ide\/?$/.test(cwd ? cwd[1]! : folder)) return true;
    for (let open = command.split(')').length - command.split('(').length; open > 0; open -= 1) folder = outer.pop() ?? folder;
  }
  return false;
}

/** Every problem of the workflows, given as file name to YAML text; empty when they follow the rules. */
export function lintWorkflows(workflows: Record<string, string>, longestShardMinutes: number): string[] {
  const problems: string[] = [];
  const envSets = (env: Env, where: string) => {
    for (const name of Object.keys(env ?? {}))
      if (SHARD_VARIABLES.has(name))
        problems.push(`${where} sets ${name}, which only bun tools/ci/test-shards.ts env may set, through $GITHUB_ENV`);
  };
  const parsed = new Map(Object.entries(workflows).map(([file, text]) => [file, (Bun.YAML.parse(text) ?? {}) as Workflow]));
  for (const [file, workflow] of parsed) {
    envSets(workflow.env, `${file}: the workflow env`);
    for (const [id, job] of Object.entries(workflow.jobs ?? {})) {
      const limit = job['timeout-minutes'];
      if (job.uses === undefined && !(Number.isInteger(limit) && (limit as number) > 0))
        problems.push(`${file} job ${id}: timeout-minutes must be a whole number of minutes above 0`);
      envSets(job.env, `${file} job ${id}: env`);
      const runners = JSON.stringify([job['runs-on'], job.strategy?.matrix]);
      const onIntelMac = /"macos-[\w.]+-(intel|large)"/.test(runners);
      let llvmOnPath = !/"(macos|windows)-/.test(runners); // the apt packages of the Linux jobs need no step for it
      let commands = ''; // of the job, up to this step
      (job.steps ?? []).forEach((step, index) => {
        const at = `${file} job ${id} step "${step.name ?? index + 1}"`;
        envSets(step.env, `${at}: env`);
        commands += `\n${step.run ?? ''}`;
        // Zephyr 4.5: every Zephyr job of run 52535447255 ended here with "No module named 'jsonschema'"
        if (/west"? zephyr-export/.test(step.run ?? '') && !/west"? packages pip --install[^]*west"? zephyr-export/.test(commands))
          problems.push(`${at}: runs west zephyr-export before west packages pip --install, whose packages it imports`);
        const bun = step.uses?.startsWith('oven-sh/setup-bun@') ? String(step.with?.['bun-download-url'] ?? '') : undefined;
        if (bun !== undefined && !BUN_FILE.test(bun))
          problems.push(`${at}: must take Bun 1.3.14 from GitHub, with bun-download-url and no bun-version`);
        // An emulated Bun has to extract the runtime of ARM64 for the standalone executables, and on Windows it cannot (52800811135)
        if (bun !== undefined && /'arm64' && '(?!aarch64')/.test(bun))
          problems.push(`${at}: an arm64 runner takes the aarch64 Bun, not another one under emulation`);
        const options = { ...workflow.env, ...job.env, ...step.env }.NODE_OPTIONS;
        const builds = buildsIde(step.run ?? '', step['working-directory']);
        if (builds && options !== IDE_BUILD_NODE_OPTIONS)
          problems.push(`${at}: builds the IDE and must run with NODE_OPTIONS: ${IDE_BUILD_NODE_OPTIONS}`);
        // the build embeds the WebAssembly runtime (IDE-025), and only a later step sees what is written to $GITHUB_PATH
        if (builds && !llvmOnPath)
          problems.push(`${at}: builds the IDE on macOS or Windows, and no step before it puts LLVM on $GITHUB_PATH`);
        llvmOnPath ||= /^[^#\n]*llvm.*>>\s*"?\$\{?GITHUB_PATH/im.test(step.run ?? '');
        // Homebrew has no bottles for Intel since September 2026: rehearsal 51379154641 compiled llvm until the 90 minutes of the job
        if (onIntelMac && /\bbrew\s+(-\S+\s+)*(install|reinstall|upgrade|bundle)\b/.test(step.run ?? ''))
          problems.push(`${at}: installs with Homebrew on an Intel macOS runner, where it compiles from source`);
      });
    }
  }
  for (const [file, id] of Object.entries(SHARD_JOBS)) {
    const job = parsed.get(file)?.jobs?.[id];
    const at = `${file} job ${id}`;
    if (!job) {
      problems.push(`${at}: missing; it runs the IDE suite in the shards of tools/ci/test-shards.ts`);
      continue;
    }
    const runs = (job.steps ?? []).map((step) => step.run ?? '');
    if (JSON.stringify(job.strategy?.matrix?.shard) !== JSON.stringify(Array.from({ length: SHARDS }, (_, index) => index + 1)))
      problems.push(`${at}: the shard matrix must be 1 to ${SHARDS}, the SHARDS of tools/ci/test-shards.ts`);
    if (job.strategy?.['fail-fast'] !== false) problems.push(`${at}: fail-fast must be false, so that one failing shard stops no other`);
    if (!runs.some((run) => run.includes(SELECT))) problems.push(`${at}: no step pipes ${SELECT.replace(' | ', ' into ')}`);
    if (!runs.some((run) => run.includes(FILES))) problems.push(`${at}: no step reads the files of the shard from ${FILES}`);
    const limit = job['timeout-minutes'];
    if (Number.isInteger(limit) && !((limit as number) > longestShardMinutes))
      problems.push(
        `${at}: timeout-minutes ${limit} must be above ${longestShardMinutes.toFixed(1)}, the longest shard of tools/ci/test-shards.ts`,
      );
  }
  // The journeys of macOS and Windows run in shards of run-journeys.ts (ZPLC_JOURNEY_SHARD=k/n), each system with its own n: the
  // matrix lists the shards 1 to n of every system with shards: n, and the step that runs the journeys names both.
  for (const [file, id] of Object.entries(JOURNEY_JOBS)) {
    const job = parsed.get(file)?.jobs?.[id];
    const at = `${file} job ${id}`;
    if (!job) {
      problems.push(`${at}: missing; it runs the journeys in shards (ZPLC_JOURNEY_SHARD)`);
      continue;
    }
    const entries = (job.strategy?.matrix?.include ?? []) as Array<{ runner?: string; shard?: number; shards?: number }>;
    const bySystem = new Map<string | undefined, typeof entries>();
    for (const entry of entries) bySystem.set(entry.runner, [...(bySystem.get(entry.runner) ?? []), entry]);
    const consistent =
      entries.length > 0 &&
      [...bySystem.values()].every((group) => group.every((entry, index) => entry.shard === index + 1 && entry.shards === group.length));
    if (!consistent) problems.push(`${at}: matrix.include must list the shards 1 to n of each system, with shards: n on every entry`);
    if (job.strategy?.['fail-fast'] !== false) problems.push(`${at}: fail-fast must be false, so that one failing shard stops no other`);
    const steps = (job.steps ?? []).filter((step) => (step.run ?? '').includes('smoke:journeys'));
    const expected = '${{ matrix.shard }}/${{ matrix.shards }}';
    if (steps.length === 0 || steps.some((step) => step.env?.ZPLC_JOURNEY_SHARD !== expected))
      problems.push(`${at}: the step that runs smoke:journeys must set ZPLC_JOURNEY_SHARD to "${expected}"`);
  }
  return problems;
}

if (import.meta.main) {
  const names = readdirSync(DIR)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort();
  const longest = Math.max(...plan(testFiles(), measuredSeconds()).map((shard) => shard.seconds)) / 60;
  const problems = lintWorkflows(Object.fromEntries(names.map((name) => [name, readFileSync(new URL(name, DIR), 'utf8')])), longest);
  if (problems.length > 0) {
    console.error(problems.map((problem) => `workflow-lint: ${problem}`).join('\n'));
    process.exit(1);
  }
  console.log(
    `workflow-lint: ${names.length} workflows; every job has a time limit and the shard jobs follow tools/ci/test-shards.ts ` +
      `(longest shard ${longest.toFixed(1)} min)`,
  );
}
