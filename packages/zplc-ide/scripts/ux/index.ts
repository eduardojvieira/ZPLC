/**
 * The one index of the UXV review (owner rule 2 of L1254; spec 014 UXV-005, UXV-008):
 *
 *   bun run index:uxv [--dir <folder>] add-run <run folder> --type pass-1|after-wave-1|after-wave-2|final|review-<YYYY-MM-DD>
 *                                        [--date YYYY-MM-DD]
 *   bun run index:uxv [--dir <folder>] seed <merged folder>
 *   bun run index:uxv [--dir <folder>] set <F-NNN> key=value...     (cause, fixCommit, batch, pairFolder, verdictAfter, state, reason)
 *   bun run index:uxv [--dir <folder>] merge <F-A> <F-B>             (B is the same cause as A: A takes its records)
 *   bun run index:uxv [--dir <folder>] render
 *
 * The source of truth is `uxv-index.json`; every command that changes it writes `uxv-index.md` from it again. The folder is
 * `.cache/claude-ux-review/` of the main checkout (a worktree finds it through git), or --dir. The index writes those two files
 * and nothing else. A run records its folder, the commit of its build (manifest.json `build`), its date (--date, else the date of
 * its manifest.json) and its type. `seed` groups the measured defects of a merged folder by cause, provisionally: the same
 * detector kind and the same selector and detail once the numbers and the quoted texts are taken out, across surfaces and
 * conditions. Each group is a finding `F-NNN` with its surfaces, conditions, record count and measures before (state `open`).
 * A finding's state is open, fixed, known-limit, for-owner or detector-false-positive; a known-limit or a
 * detector-false-positive needs a reason. `merge` keeps B, marked `mergedInto` A: nothing is deleted.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import type { CaptureRecord } from './manifest';

export interface UxvRun {
  folder: string;
  commit: string;
  date: string;
  type: string;
}

export const STATES = ['open', 'fixed', 'known-limit', 'for-owner', 'detector-false-positive'] as const;
export type FindingState = (typeof STATES)[number];
const SETTABLE = ['cause', 'fixCommit', 'batch', 'pairFolder', 'verdictAfter', 'state', 'reason'] as const;
type Settable = (typeof SETTABLE)[number];

export interface Finding extends Partial<Record<Exclude<Settable, 'state'>, string>> {
  id: string;
  kind: string;
  /** The selector and detail of the group, numbers as N and quoted text as "…". */
  pattern: string;
  surfaces: string[];
  conditions: string[];
  records: number;
  /** What the detector measured, up to ten distinct records. */
  measureBefore: string[];
  /** The merged folder the group was seeded from. */
  source: string;
  state: FindingState;
  mergedInto?: string;
}

export interface UxvIndex {
  runs: UxvRun[];
  findings: Finding[];
}

const RUN_TYPE = /^(pass-1|after-wave-1|after-wave-2|final|review-\d{4}-\d{2}-\d{2})$/;
const NEEDS_REASON: FindingState[] = ['known-limit', 'detector-false-positive'];
const SAMPLES = 10;
const sortedUnion = (a: string[], b: string[]) => [...new Set([...a, ...b])].sort();

/** `.cache/claude-ux-review` of the main checkout: the parent of the common git folder, so a worktree finds the same one. */
export function defaultDir(): string {
  const common = Bun.spawnSync(['git', 'rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: import.meta.dir });
  const git = common.stdout.toString().trim();
  if (!git) throw new Error('not in a git checkout: pass --dir');
  return join(dirname(git), '.cache', 'claude-ux-review');
}

export const patternOf = (text: string): string => text.replace(/"[^"]*"/g, '"…"').replace(/\d+(\.\d+)?/g, 'N');

/** The provisional findings of a merged manifest: one per kind and pattern, the largest first. */
export function seedFindings(captures: CaptureRecord[], source: string, firstNumber: number): Finding[] {
  const groups = new Map<string, Omit<Finding, 'id'>>();
  for (const capture of captures)
    for (const defect of capture.defects) {
      const pattern = patternOf(`${defect.where}: ${defect.detail}`);
      const key = `${defect.kind}\u0000${pattern}`;
      const group = groups.get(key) ?? {
        kind: defect.kind,
        pattern,
        surfaces: [],
        conditions: [],
        records: 0,
        measureBefore: [],
        source,
        state: 'open' as const,
      };
      group.surfaces = sortedUnion(group.surfaces, [capture.surface]);
      group.conditions = sortedUnion(group.conditions, [capture.condition]);
      group.records++;
      group.measureBefore = sortedUnion(group.measureBefore, [`${defect.where}: ${defect.detail}`]);
      groups.set(key, group);
    }
  return [...groups.values()]
    .sort((a, b) => b.records - a.records || (a.kind + a.pattern < b.kind + b.pattern ? -1 : 1))
    .map((group, at) => ({
      id: `F-${String(firstNumber + at).padStart(3, '0')}`,
      ...group,
      measureBefore: group.measureBefore.slice(0, SAMPLES),
    }));
}

const cell = (text: string | undefined) => (text ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export function renderIndex(index: UxvIndex): string {
  const runs = index.runs.map((run) => `| ${cell(run.folder)} | ${run.commit} | ${run.date} | ${run.type} |`);
  const rows = index.findings.map(
    (f) =>
      `| ${f.id} | ${f.kind} | ${cell(f.pattern)} | ${f.records} | ${f.surfaces.length} | ${f.conditions.length} | ` +
      `${f.mergedInto ? `merged into ${f.mergedInto}` : f.state} | ${cell(f.cause)} | ${cell(f.fixCommit)} | ${cell(f.batch)} | ` +
      `${cell(f.pairFolder)} | ${cell(f.verdictAfter)} | ${cell(f.reason)} |`,
  );
  const where = index.findings.map(
    (f) =>
      `### ${f.id}\n\n- Surfaces: ${f.surfaces.join(', ')}\n- Conditions: ${f.conditions.join(', ')}\n- Seeded from: ${f.source}\n` +
      `- Measure before:\n${f.measureBefore.map((line) => `  - \`${line.replace(/`/g, "'")}\``).join('\n')}\n`,
  );
  return (
    '# UXV index\n\nWritten by `bun run index:uxv` from `uxv-index.json`, the source of truth: edit through the tool.\n\n' +
    `## Runs\n\n| Folder | Commit | Date | Type |\n| --- | --- | --- | --- |\n${runs.join('\n')}\n\n` +
    '## Findings\n\nGrouped by cause. States: open, fixed, known-limit, for-owner, detector-false-positive.\n\n' +
    '| Id | Kind | Selector: detail | Records | Surfaces | Conditions | State | Cause | Fix commit | Batch | Pair folder | ' +
    'Verdict after | Reason |\n| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n' +
    `${rows.join('\n')}\n\n## Where each finding appears\n\n${where.join('\n')}`
  );
}

const usage =
  'usage: bun run index:uxv [--dir <folder>] add-run <folder> --type <type> [--date YYYY-MM-DD] | seed <merged folder> | ' +
  'set <id> key=value... | merge <idA> <idB> | render';

/** Runs one command of the header on the index in --dir (or the default folder) and returns what it did. */
export function indexCommand(argv: string[]): string {
  const args = [...argv];
  const option = (name: string) => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const value = args[at + 1];
    if (value === undefined) throw new Error(`${name} needs a value`);
    args.splice(at, 2);
    return value;
  };
  const dir = resolve(option('--dir') ?? defaultDir());
  const type = option('--type');
  const date = option('--date');
  const json = join(dir, 'uxv-index.json');
  const index: UxvIndex = existsSync(json) ? (JSON.parse(readFileSync(json, 'utf8')) as UxvIndex) : { runs: [], findings: [] };
  const finding = (id: string | undefined) => {
    const found = index.findings.find((candidate) => candidate.id === id);
    if (!found) throw new Error(`${id} is not a finding of ${json}`);
    return found;
  };
  const [command, ...rest] = args;
  let said: string;
  if (command === 'add-run') {
    if (!rest[0]) throw new Error(usage);
    const folder = resolve(rest[0]);
    if (!type || !RUN_TYPE.test(type)) throw new Error(`--type ${type} is not pass-1, after-wave-1, after-wave-2, final or review-<date>`);
    const manifest = join(folder, 'manifest.json');
    const build = (JSON.parse(readFileSync(manifest, 'utf8')) as { build?: string }).build ?? 'unknown';
    const run = { folder, commit: build, date: date ?? statSync(manifest).mtime.toISOString().slice(0, 10), type };
    index.runs.push(run);
    said = `run ${type} of ${build}: ${folder}`;
  } else if (command === 'seed') {
    if (!rest[0]) throw new Error(usage);
    const folder = resolve(rest[0]);
    if (index.findings.some((f) => f.source === folder)) throw new Error(`${folder} is already seeded in ${json}`);
    const { captures } = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as { captures: CaptureRecord[] };
    const seeded = seedFindings(captures, folder, index.findings.length + 1);
    index.findings.push(...seeded);
    said = `${seeded.length} findings seeded from ${captures.reduce((sum, c) => sum + c.defects.length, 0)} records of ${folder}`;
  } else if (command === 'set') {
    const target = { ...finding(rest[0]) };
    for (const pair of rest.slice(1)) {
      const at = pair.indexOf('=');
      const key = pair.slice(0, at) as Settable;
      if (at < 1 || !SETTABLE.includes(key)) throw new Error(`${pair}: the keys are ${SETTABLE.join(', ')}`);
      const value = pair.slice(at + 1);
      if (key === 'state') {
        if (!STATES.includes(value as FindingState)) throw new Error(`state=${value}: the states are ${STATES.join(', ')}`);
        target.state = value as FindingState;
      } else target[key] = value;
    }
    if (NEEDS_REASON.includes(target.state) && !target.reason)
      throw new Error(`${target.id}: a ${target.state} needs a reason (reason=...)`);
    index.findings[index.findings.findIndex((f) => f.id === target.id)] = target;
    said = `${target.id} set`;
  } else if (command === 'merge') {
    const a = finding(rest[0]);
    const b = finding(rest[1]);
    if (a === b || a.mergedInto || b.mergedInto) throw new Error(`${a.id} and ${b.id}: one of them is already merged, or they are one`);
    a.surfaces = sortedUnion(a.surfaces, b.surfaces);
    a.conditions = sortedUnion(a.conditions, b.conditions);
    a.records += b.records;
    a.measureBefore = sortedUnion(a.measureBefore, b.measureBefore).slice(0, SAMPLES);
    b.mergedInto = a.id;
    said = `${b.id} merged into ${a.id}`;
  } else if (command === 'render') said = 'rendered';
  else throw new Error(usage);
  mkdirSync(dir, { recursive: true });
  if (command !== 'render') writeFileSync(json, `${JSON.stringify(index, null, 2)}\n`);
  writeFileSync(join(dir, 'uxv-index.md'), renderIndex(index));
  return `${said}; ${join(dir, 'uxv-index.md')}`;
}

if (import.meta.main) console.log(indexCommand(Bun.argv.slice(2)));
