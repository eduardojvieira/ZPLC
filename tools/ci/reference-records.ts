// The records of what the compiler makes of the programs of the repository, and who may change them (owner, 2026-12-25, owner-queue 21).
//
//   bun tools/ci/reference-records.ts <before> [<after>]     <after> is HEAD when it is not given
//
// st-golden.json holds the Structured Text of each diagram and bytecode-identity.json the bytecode of each project. They watch the
// compiler: the same source gives the same result. So an entry is recorded again only when its source changed on purpose, and every
// commit that records shows it with this command, from the commit where the records were last right. It exits 1 when an entry changed
// and its source did not. The tests of the two records show the rest: that every entry is what the compiler makes now.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../..');
const PROJECTS = 'packages/zplc-ide/';
export const RECORDS = [
  'packages/zplc-ide/src/transpiler/golden/st-golden.json',
  'packages/zplc-ide/src/compiler/bytecode-identity.json',
] as const;

type Entries = Record<string, unknown>;
export interface Comparison {
  /** Entries that changed, whose source changed. */ recorded: string[];
  /** Entries that changed, whose source did not. */ refused: string[];
  /** Entries that did not change though their source did: a comment, for example. */ same: string[];
}

/**
 * Whether a file is a source of the entry `key`; undefined for a fixture, which has no file.
 * ponytail: a diagram also reads the blocks that the .st files of its project declare, and a change there is refused. Add those files
 * when a lesson changes such a block.
 */
export function sourceOf(key: string): ((file: string) => boolean) | undefined {
  if (key.startsWith('fixture/')) return undefined;
  if (!key.startsWith('projects/')) return (file) => file === key;
  const folder = `${PROJECTS}${key}/`;
  return (file) => file === `${folder}zplc.json` || file.startsWith(`${folder}src/`);
}

export function compareRecords(before: Entries, after: Entries, changedFiles: readonly string[]): Comparison {
  const found: Comparison = { recorded: [], refused: [], same: [] };
  for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const source = sourceOf(key);
    const sourceChanged = source !== undefined && changedFiles.some(source);
    const entryChanged = JSON.stringify(before[key]) !== JSON.stringify(after[key]);
    if (entryChanged) found[sourceChanged ? 'recorded' : 'refused'].push(key);
    else if (sourceChanged) found.same.push(key);
  }
  return found;
}

function git(root: string, ...args: string[]): string {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr.trim()}`);
  return run.stdout;
}

export function provenance(before: string, after: string, root = ROOT): Array<{ record: string } & Comparison> {
  const files = git(root, 'diff', '--name-only', '--no-renames', '-z', before, after, '--').split('\0');
  const entries = (commit: string, record: string) => JSON.parse(git(root, 'show', `${commit}:${record}`)) as Entries;
  return RECORDS.map((record) => ({ record, ...compareRecords(entries(before, record), entries(after, record), files) }));
}

if (import.meta.main) {
  const [before, after = 'HEAD'] = process.argv.slice(2);
  if (!before) {
    console.error('usage: bun tools/ci/reference-records.ts <before> [<after>]');
    process.exit(2);
  }
  let refused = 0;
  for (const { record, ...found } of provenance(before, after)) {
    console.log(`${record}: ${found.recorded.length} recorded again, each with a source that changed`);
    for (const key of found.recorded) console.log(`  ${key}`);
    if (found.same.length > 0) console.log(`  the source changed and the entry did not (the test of the record says if it is right): ${found.same.join(', ')}`);
    for (const key of found.refused) console.error(`  REFUSED ${key}: the entry changed and its source did not`);
    refused += found.refused.length;
  }
  process.exit(refused > 0 ? 1 : 0);
}
