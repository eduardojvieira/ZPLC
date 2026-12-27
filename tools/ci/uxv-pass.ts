// The D-36 capture pass on the integration worktree, run alone on the machine (SR-01): one run per condition, the lessons
// in six batches and the 3D set, each in its own folder, then merge:uxv writes the reviewer's folder uxv-<date>-<sha>.
// The first step that fails stops the pass; a capture that does not exit 0 with a manifest.json is retried once (F-073).
//
//   bun tools/ci/uxv-pass.ts --worktree <integration worktree> --review <review folder> [--type <run type>] [--previous <folder>]
//
// The review folder must be inside a .cache folder. Nothing is overwritten: a commit already captured stops the pass.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

import { nativeSim } from './gate';
import { runSteps, xvfb, type Step } from './steps';

const CONDITIONS = [
  '1440x900-light-en',
  '1440x900-light-es',
  '1440x900-dark-en',
  '1440x900-dark-es',
  '1024x768-light-es',
  '1440x900-high-contrast-en',
  '1440x900-light-en-compact',
  '1366x768-light-en',
  '1920x1080-light-en',
  '1440x900-light-en-x150',
  '1024x600-light-en',
];

if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      worktree: { type: 'string' },
      review: { type: 'string' },
      type: { type: 'string', default: 'after-wave-1' },
      previous: { type: 'string' },
    },
  });
  if (!values.worktree || !values.review) {
    console.error('usage: bun tools/ci/uxv-pass.ts --worktree <worktree> --review <folder> [--type <type>] [--previous <folder>]');
    process.exit(2);
  }
  const stop = (message: string): never => {
    console.error(`PASS STOP: ${message}`);
    process.exit(1);
  };
  const root = resolve(values.worktree);
  const review = resolve(values.review);
  // the rule of assertSafeOut (scripts/ux/capture.ts), before the builds
  let made = review;
  while (!existsSync(made)) made = dirname(made);
  if (!(realpathSync(made) + review.slice(made.length)).split(sep).includes('.cache')) stop(`${review} is not in a .cache folder`);
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root }).toString().trim();
  if (git('status', '--porcelain')) stop(`${root} is not clean`);
  const sha = git('rev-parse', '--short', 'HEAD');
  const runs = join(review, `pass-${sha}`);
  const out = join(review, `uxv-${new Date().toLocaleDateString('sv')}-${sha}`);
  for (const folder of [runs, out]) if (existsSync(folder)) stop(`${folder} exists (never reuse a folder)`);
  mkdirSync(runs, { recursive: true });
  writeFileSync(join(runs, '.uxv-out'), '');

  const ide = join(root, 'packages', 'zplc-ide');
  const sim = nativeSim(root);
  const run = (name: string, ...command: string[]): Step => ({ name, cwd: ide, command: ['bun', 'run', ...command] });
  const capture = (name: string, script: string, args: string[], env: Record<string, string> = {}): Step => ({
    name,
    cwd: ide,
    command: xvfb('bun', 'run', script, '--out', join(runs, name), ...args),
    env: { ...sim.env, ...env },
    produces: join(runs, name, 'manifest.json'),
    attempts: 2,
    freshHome: true,
  });
  // the surfaces and the lessons share one smoke port; the 3D set picks its own
  const uxv = (name: string, args: string[]) => capture(name, 'capture:uxv', args, { ZPLC_ELECTRON_SMOKE_PORT: '3581' });

  const prepare: Step[] = [
    { name: 'install', cwd: root, command: ['bun', 'install', '--frozen-lockfile'] },
    { name: 'build:compiler', cwd: root, command: ['bun', 'run', 'build:compiler'] },
    ...sim.steps,
    run('electron:install', 'electron:install'),
    run('electron:compile', 'electron:compile'),
    // the site.* pictures show the repository's own docs build, at this commit
    { name: 'docs:build', cwd: root, command: ['bun', 'run', 'docs:build'] },
  ];
  const first = runSteps(prepare);
  if (!first.ok) stop(`${first.step}: ${first.message}`);

  const index = JSON.parse(readFileSync(join(ide, 'src/generated/lessonIndex.json'), 'utf8')) as { lessons: Array<{ id: string }> };
  const size = Math.ceil(index.lessons.length / 6);
  // six batches: whole-page parts make a lesson run long, so a crash costs one sixth
  const batches = Array.from({ length: 6 }, (_, batch) => index.lessons.slice(batch * size, (batch + 1) * size))
    .filter((lessons) => lessons.length > 0)
    .map((lessons, batch) =>
      uxv(
        `lessons-${batch}`,
        lessons.flatMap(({ id }) => ['--lesson', id]),
      ),
    );
  const captures = [
    ...CONDITIONS.map((condition) => uxv(`s-${condition}`, ['--condition', condition, '--no-lessons'])),
    ...batches,
    capture('plant-3d', 'capture:uxv-3d', []),
  ];
  const result = runSteps([
    ...captures,
    run('merge', 'merge:uxv', '--out', out, ...captures.map((step) => join(runs, step.name))),
    run('index', 'index:uxv', 'add-run', out, '--type', values.type, '--dir', review),
    ...(values.previous
      ? [
          {
            ...run('compare', 'compare:uxv-report', resolve(values.previous), out, '--index', join(review, 'uxv-index.json')),
            warnOnly: true,
          },
        ]
      : []),
  ]);
  if (!result.ok) stop(`${result.step}: ${result.message}`);
  console.log(`PASS DONE: ${out}`);
}
