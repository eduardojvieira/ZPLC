// The records of what the compiler makes of the programs of the repository, and who may change them (owner, 2026-12-25, owner-queue 21).
//
//   bun tools/ci/reference-records.ts <base>     a commit or a branch
//
// st-golden.json holds the Structured Text of each diagram and bytecode-identity.json the bytecode of each project. They watch the
// compiler: the same program gives the same result. So an entry is recorded again only when its program changed on purpose. The check
// takes each entry that changed since the merge base with <base> and builds two programs with the compiler of NOW: the one that was
// there THEN has to give the entry of then, and the one that is there now the entry of now. So the compiler is the same and the program
// is not. Otherwise the entry is refused, whatever else was touched (a comment, a line end, the program itself).
//
// A change of the compiler that only shows in the new form of a program, recorded together with that program, is not refused: a lesson
// may need it. So the program of now is built with the compiler of THEN too, and the entries that come out different are listed:
// somebody has to read them. When the compiler of then cannot be built, the files of the compiler that changed are listed instead.
//
// The tests of the two records show the rest: every entry is what the compiler makes now, and none is missing.
//
// When the result of the compiler changes on purpose (a new format of the .zplc file), the owner allows the whole record, and
// ALLOWED_FILE says so with the hash of exactly that content. The comparison then begins at the commit that has it. Nothing else skips
// an entry.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../..');
export const RECORDS = [
  'packages/zplc-ide/src/transpiler/golden/st-golden.json',
  'packages/zplc-ide/src/compiler/bytecode-identity.json',
] as const;
export const ALLOWED_FILE = 'tools/ci/reference-records-allowed.json';
/**
 * The one removed entry whose old program gives another result by a decision: D-37 (owner, 2026-11-26) has FBD place SQRT, and this case
 * was refused only for that. The case that took its place is NOW_TRANSLATED of stGoldenRecord.ts.
 */
const REMOVED_BY_D37 = 'conformance/lng/lng-002-fbd-function-not-translated.fbd.json';
/** The code whose result the records hold, but not its tests and the MAKERS. */
const COMPILER = /^packages\/zplc-(compiler\/src|ide\/src\/(compiler|transpiler|models|catalog|config|boards|cli(?=\/toolApi\.ts)))\//;
const NOT_COMPILER = /\.test\.|\.json$|Record\.ts$/;
const MAKERS = ['packages/zplc-ide/src/compiler/bytecodeRecord.ts', 'packages/zplc-ide/src/transpiler/stGoldenRecord.ts'] as const;

/** What the compiler of now makes of the program of `key` in the tree at `root`: the entry of its record, or a promise of it. */
export type Make = (key: string, root: string, record: string) => unknown;
type Entries = Record<string, unknown>;
export interface Allowed {
  record: string;
  /** Of the whole file, as it was committed. */ sha256: string;
  reason: string;
}
export interface Checked {
  record: string;
  /** The commit whose record and programs are the old ones. */ start: string;
  /** The written permission that made `start` the beginning. */ allowed?: string;
  /** Entries that changed between the base and that commit: nothing checks them. */ unchecked: string[];
  recorded: string[];
  added: string[];
  removed: string[];
  refused: Array<{ key: string; why: string }>;
  /** Recorded or added entries that the compiler of `start` makes different: they depend on a change of the compiler. */
  dependent: string[];
  /** The files of the compiler that changed since `start`, when that compiler cannot be built to say which entries depend on it. */
  compilerFiles: string[];
}

/** The folder that a build of `key` reads, and the file that says the program is there; undefined for a fixture, which has no file. */
export function sourceOf(key: string): { folder: string; file: string } | undefined {
  if (key.startsWith('fixture/')) return undefined;
  if (key.startsWith('projects/')) return { folder: `packages/zplc-ide/${key}`, file: `packages/zplc-ide/${key}/zplc.json` };
  return {
    folder: key
      .split('/')
      .slice(0, key.startsWith('packages/') ? 4 : 2)
      .join('/'),
    file: key,
  };
}

const MAX_OUTPUT = 256 * 1024 * 1024;
function git(root: string, ...args: string[]): Buffer {
  const run = spawnSync('git', args, { cwd: root, maxBuffer: MAX_OUTPUT });
  if (run.status !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr?.toString().trim() ?? run.error?.message}`);
  return run.stdout;
}
const lines = (output: Buffer): string[] => output.toString().split('\n').filter(Boolean);
const has = (root: string, commit: string, file: string): boolean =>
  spawnSync('git', ['cat-file', '-e', `${commit}:${file}`], { cwd: root }).status === 0;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

export function readAllowed(root = ROOT): Allowed[] {
  const { states } = JSON.parse(readFileSync(join(root, ALLOWED_FILE), 'utf8')) as { states: Allowed[] };
  for (const { record, sha256: hash, reason } of states) {
    if (!RECORDS.some((known) => known === record))
      throw new Error(`${ALLOWED_FILE}: record: "${record}" is not one of ${RECORDS.join(', ')}`);
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error(`${ALLOWED_FILE}: sha256: "${hash}" is not the SHA-256 of a file`);
    const day = /\(owner, (\d{4}-\d{2}-\d{2})\)/.exec(reason)?.[1] ?? '';
    const date = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day)
      throw new Error(`${ALLOWED_FILE}: reason: it has to name the day of the decision, as in (owner, 2026-12-25)`);
  }
  return states;
}

/** Where the comparison of a record begins: the newest state that was allowed as a whole, else the base, else the commit that made it. */
function startOf(root: string, base: string, record: string, allowed: readonly Allowed[]): Pick<Checked, 'start' | 'allowed'> {
  const commits = lines(git(root, 'log', '--full-history', '--topo-order', '--format=%H', `${base}..HEAD`, '--', record));
  for (const commit of commits) {
    if (!has(root, commit, record)) continue;
    const hash = sha256(git(root, 'show', `${commit}:${record}`));
    const permission = allowed.find((state) => state.record === record && state.sha256 === hash);
    if (permission) return { start: commit, allowed: permission.reason };
  }
  if (has(root, base, record)) return { start: base };
  const first = commits.reverse().find((commit) => has(root, commit, record));
  return { start: first ?? git(root, 'rev-parse', 'HEAD').toString().trim() };
}

/** Puts `paths`, as they were at `commit`, under `at`. */
function extract(root: string, commit: string, paths: readonly string[], at: string): void {
  const tar = spawnSync('tar', ['-x', '-C', at], { input: git(root, 'archive', '--format=tar', commit, ...paths), maxBuffer: MAX_OUTPUT });
  if (tar.status !== 0) throw new Error(`tar: ${tar.stderr?.toString().trim() ?? tar.error?.message}`);
}

/** Runs `use` on a folder that has `folder` as it was at `commit`. */
async function withTree<T>(root: string, commit: string, folder: string, use: (at: string) => Promise<T>): Promise<T> {
  const at = mkdtempSync(join(tmpdir(), 'reference-records-'));
  try {
    extract(root, commit, [folder], at);
    return await use(at);
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
}

/** `makeAt` gives the compiler as it was at a commit, or undefined when it cannot be built. */
export async function checkRecords(
  before: string,
  root: string,
  make: Make,
  allowed: readonly Allowed[],
  makeAt: (commit: string) => Promise<Make | undefined> = () => Promise.resolve(undefined),
): Promise<Checked[]> {
  const base = git(root, 'merge-base', before, 'HEAD').toString().trim();
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
  const results: Checked[] = [];
  for (const record of RECORDS) {
    const from = startOf(root, base, record, allowed);
    const { start } = from;
    const found: Checked = {
      record,
      ...from,
      unchecked: [],
      recorded: [],
      added: [],
      removed: [],
      refused: [],
      dependent: [],
      compilerFiles: [],
    };
    const at = (commit: string) =>
      has(root, commit, record) ? (JSON.parse(git(root, 'show', `${commit}:${record}`).toString()) as Entries) : {};
    const changed = (left: Entries, right: Entries) =>
      [...new Set([...Object.keys(left), ...Object.keys(right)])].sort().filter((key) => !same(left[key], right[key]));
    const old = at(start);
    const now = existsSync(join(root, record)) ? (JSON.parse(readFileSync(join(root, record), 'utf8')) as Entries) : {};
    if (from.allowed) found.unchecked = changed(at(base), old);
    for (const key of changed(old, now)) {
      const source = sourceOf(key);
      const refuse = (why: string) => found.refused.push({ key, why });
      if (!source) refuse('a fixture has no program that can change');
      else if (key in now && !same(await make(key, root, record), now[key])) refuse('it is not what the compiler makes of the program now');
      else if (!(key in old)) {
        if (has(root, start, source.file)) refuse('its program was there before, and had no entry');
        else found.added.push(key);
      } else if (!(key in now) && existsSync(join(root, source.file))) refuse('the entry went and its program is still there');
      else if (!(key in now) && key === REMOVED_BY_D37) found.removed.push(key);
      // a program that was renamed or removed too: what the compiler makes of it must not go with it unseen
      else if (!same(await withTree(root, start, source.folder, async (at) => await make(key, at, record)), old[key]))
        refuse(`the old program does not give the old entry any more: the compiler changed it, or ${start.slice(0, 9)} is too old a start`);
      else found[key in now ? 'recorded' : 'removed'].push(key);
    }
    const made = [...found.recorded, ...found.added];
    const makeThen = made.length > 0 ? await makeAt(start) : undefined;
    if (makeThen) {
      const then = async (key: string) => await makeThen(key, root, record);
      for (const key of made) if (!same(await then(key).catch(() => undefined), now[key])) found.dependent.push(key);
    } else if (made.length > 0)
      found.compilerFiles = lines(git(root, 'diff', '--name-only', '--no-renames', start, '--')).filter(
        (file) => COMPILER.test(file) && !NOT_COMPILER.test(file),
      );
    results.push(found);
  }
  return results;
}

if (import.meta.main) {
  const [base] = process.argv.slice(2);
  if (!base) {
    console.error('usage: bun tools/ci/reference-records.ts <base>');
    process.exit(2);
  }
  const golden = JSON.parse(readFileSync(join(ROOT, RECORDS[0]), 'utf8')) as Entries;
  /** The compiler of the repository at `tree`. */
  const compilerIn = async (tree: string): Promise<Make> => {
    const [{ bytecodeEntry }, { goldenEntry, NOW_TRANSLATED }] = await Promise.all(MAKERS.map((file) => import(join(tree, file))));
    // A diagram of conformance/lng is in both records. An entry that the golden keeps from before (NOW_TRANSLATED) is taken as it is:
    // it may be new since the base, and it is refused when it changes.
    return (key, root, record) => {
      if (record === RECORDS[1]) return bytecodeEntry(key, root);
      return NOW_TRANSLATED.has(key) ? golden[key] : goldenEntry(key, root);
    };
  };
  const trees = mkdtempSync(join(tmpdir(), 'reference-records-'));
  process.on('exit', () => rmSync(trees, { recursive: true, force: true }));
  /** The compiler as it was at `commit`, with the makers and the dependencies of now. */
  const compilerAt = async (commit: string): Promise<Make | undefined> => {
    const tree = join(trees, commit);
    const ide = 'packages/zplc-ide/';
    try {
      if (!existsSync(tree)) {
        mkdirSync(tree);
        const sources = ['src', 'electron', 'shared', 'package.json'].map((name) => ide + name);
        extract(ROOT, commit, ['package.json', 'firmware/app/boards', 'packages/zplc-compiler', ...sources], tree);
        for (const file of MAKERS) cpSync(join(ROOT, file), join(tree, file));
        mkdirSync(join(tree, ide, 'node_modules/@zplc'), { recursive: true });
        // every dependency but the compiler package, whose link would lead to the compiler of now
        const links = readdirSync(join(ROOT, ide, 'node_modules')).filter((name) => name !== '@zplc' && !name.startsWith('.'));
        for (const name of ['node_modules', ...links.map((link) => `${ide}node_modules/${link}`)])
          symlinkSync(join(ROOT, name), join(tree, name));
        symlinkSync(join(tree, 'packages/zplc-compiler'), join(tree, ide, 'node_modules/@zplc/compiler'));
      }
      return await compilerIn(tree);
    } catch (error) {
      console.log(`  the compiler of ${commit.slice(0, 9)} cannot be built: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  };
  const notice = process.env.GITHUB_ACTIONS === 'true' ? '::warning::' : '  READ THIS: ';
  let refused = 0;
  for (const found of await checkRecords(base, ROOT, await compilerIn(ROOT), readAllowed(), compilerAt)) {
    console.log(`${found.record}, since ${found.start.slice(0, 9)}`);
    if (found.allowed)
      console.log(
        `${notice}${found.record} was allowed as a whole at that commit. ${found.unchecked.length} entries changed there and were NOT ` +
          `checked. ${found.allowed}`,
      );
    for (const list of ['recorded', 'added', 'removed'] as const) for (const key of found[list]) console.log(`  ${list} ${key}`);
    if (found.dependent.length > 0) {
      console.log(
        `${notice}${found.dependent.length} of these programs come out different with the compiler of ${found.start.slice(0, 9)}: their ` +
          'entries depend on a change of the compiler, and somebody has to read them:',
      );
      for (const key of found.dependent) console.log(`    ${key}`);
    }
    if (found.compilerFiles.length > 0) {
      console.log(
        `${notice}${found.compilerFiles.length} files of the compiler changed together with these entries. The old programs still give ` +
          'the old entries, but this check does not see a change that only shows in the new form of a program. Somebody has to read them:',
      );
      for (const file of found.compilerFiles) console.log(`    ${file}`);
    }
    for (const { key, why } of found.refused) console.error(`  REFUSED ${key}: ${why}`);
    refused += found.refused.length;
  }
  process.exit(refused > 0 ? 1 : 0);
}
