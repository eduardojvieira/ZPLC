// The rename on the shipped projects: the program builds, its tests give the same verdicts and its interlocks the same answer as before.
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect } from 'bun:test';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { compilerCompile, safetyCheck, testsRun } from '../cli/toolApi';
import { buildProjectIndex } from './projectIndex';
import { applyRenameEdits, renameSymbol } from './rename';
import { renameElsewhere, type OtherFile } from './renameElsewhere';

const PROJECTS = join(import.meta.dir, '../../projects');
const LANGUAGE = /\.(il|ld|fbd|sfc)(\.json)?$/i;

const filesOf = (folder: string): string[] =>
  readdirSync(folder).flatMap((name) => (statSync(join(folder, name)).isDirectory() ? filesOf(join(folder, name)) : [join(folder, name)]));

/** What a person sees of the project: whether it builds, the verdict of each test and the interlocks. */
async function verdict(root: string) {
  const built = await compilerCompile(root);
  const tests = existsSync(join(root, 'tests')) ? await testsRun(root) : undefined;
  const safety = await safetyCheck(root);
  return {
    built: built.ok,
    tests: tests?.preview?.scenarios.map(({ id, passed }) => [id, passed]) ?? tests?.evidence.diagnostics,
    safety: [safety.ok, safety.evidence.diagnostics.map(({ code }) => code)],
  };
}

/** Renames the variable declared as `name` in the project at `root`; the files that refuse it, or none. */
function renameIn(root: string, name: string, to: string): string[] {
  const paths = filesOf(root).map((path) => relative(root, path));
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const sources = paths.filter((path) => path.endsWith('.st')).map((path) => ({ path, content: read(path) }));
  const others = paths
    .filter((path) => LANGUAGE.test(path) || path.endsWith('.json'))
    .map((path): OtherFile => ({ path, language: LANGUAGE.exec(path)?.[1]!.toUpperCase() ?? 'JSON', content: read(path) }));
  const index = buildProjectIndex(sources);
  const symbol = index.symbols.find((one) => one.name === name && (one.container < 0 || index.symbol(one.container)?.kind === 'program'))!;
  const result = renameSymbol(index, symbol.file, symbol.line, symbol.column, to);
  if (!result.ok) throw new Error(result.reason);
  const { changed, refused } = renameElsewhere(index, symbol, to, others);
  if (refused.length > 0) return refused.map(({ path }) => path);
  for (const { path, content } of sources) {
    const edits = result.edits.filter((edit) => edit.file === path);
    if (edits.length > 0) writeFileSync(join(root, path), applyRenameEdits(content, edits));
  }
  for (const [path, content] of changed) writeFileSync(join(root, path), content);
  return [];
}

async function compared(project: string, name: string) {
  const root = mkdtempSync(join(tmpdir(), 'zplc-rename-'));
  const oldBinary = process.env.ZPLC_NATIVE_SIM_BIN;
  process.env.ZPLC_NATIVE_SIM_BIN = nativeRuntimeBinary;
  try {
    cpSync(join(PROJECTS, project), root, { recursive: true });
    const before = await verdict(root);
    const refused = renameIn(root, name, 'Renamed_One');
    return { before, refused, after: await verdict(root) };
  } finally {
    if (oldBinary === undefined) delete process.env.ZPLC_NATIVE_SIM_BIN;
    else process.env.ZPLC_NATIVE_SIM_BIN = oldBinary;
    rmSync(root, { recursive: true, force: true });
  }
}

const GLOBALS = readdirSync(PROJECTS).flatMap((project) =>
  filesOf(join(PROJECTS, project))
    .filter((path) => path.endsWith('.st'))
    .flatMap((path) => buildProjectIndex([{ path, content: readFileSync(path, 'utf8') }]).globalSymbols())
    .filter((symbol) => symbol.kind === 'global')
    .map((symbol) => [project, symbol.name] as const),
);

describe('a rename in the shipped projects', () => {
  itNative(
    'every global of every project: the same build, verdicts and interlocks before and after',
    async () => {
      expect(GLOBALS.length).toBeGreaterThan(0);
      for (const [project, name] of GLOBALS) {
        const { before, refused, after } = await compared(project, name);
        expect({ project, name, refused, after }).toEqual({ project, name, refused: [], after: before });
        expect(before.built).toBe(true);
      }
    },
    120_000,
  );

  // a scene with a script, the end of an UNTIL, and an interlock declared in zplc.json
  for (const [project, name, files] of [
    ['plant_belt_to_sensor', 'Start', []],
    ['motor_start_stop', 'Stop', []],
    ['motor_start_stop', 'Forward', ['zplc.json']],
  ] as const)
    itNative(
      `${name} of ${project}: ${files.length > 0 ? `refused by ${files.join()}, and nothing changes` : 'the same verdicts'}`,
      async () => {
        const { before, refused, after } = await compared(project, name);
        expect({ refused, after }).toEqual({ refused: [...files], after: before });
      },
      120_000,
    );
});
