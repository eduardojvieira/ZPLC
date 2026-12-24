import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { compilerCheck } from '../cli/toolApi';
import type { ZPLCProjectConfig } from '../types';
import { loadFileFromTree, findFileInTree, readDirectoryRecursive } from '../utils/fileSystem';
import { createTest } from './newTest';

/** New test answers from the sources that Build compiles: over these projects, the two accept and refuse the same ones. */
const MAIN = 'PROGRAM Main\nVAR_OUTPUT Lamp AT %QX0.0 : BOOL; END_VAR\nLamp := TRUE;\nEND_PROGRAM\n';
const QUIET = 'PROGRAM Main\nVAR Old : INT; END_VAR\nOld := 1;\nEND_PROGRAM\n';
const USES_GO = 'PROGRAM Main\nVAR_OUTPUT Lamp AT %QX0.0 : BOOL; END_VAR\nLamp := Go;\nEND_PROGRAM\n';
const GO = 'VAR_GLOBAL Go : BOOL; END_VAR\n';
const BROKEN = 'VAR_GLOBAL Go : ;\n';
const IL = 'PROGRAM Main\nVAR_OUTPUT\n  Lamp AT %QX0.0 : BOOL;\nEND_VAR\nLD TRUE\nST Lamp\nEND_PROGRAM\n';

interface Case {
  name: string;
  files: Record<string, string>;
  build: boolean;
  tasks?: string[][];
  libraries?: string[];
}
const cases: Case[] = [
  { name: 'one program', files: { 'src/Main.st': MAIN }, build: true },
  { name: 'a copy in a folder that sorts before src', files: { 'backup/Main.st': QUIET, 'src/Main.st': MAIN }, build: true },
  { name: 'a copy in a folder inside src', files: { 'src/old/Main.st': QUIET, 'src/Main.st': MAIN }, build: true },
  {
    name: 'a file of the same name in a listed library',
    files: { 'lib/Main.st': GO, 'src/Main.st': USES_GO },
    libraries: ['lib'],
    build: true,
  },
  { name: 'the program only outside src', files: { 'backup/Main.st': MAIN, 'src/Other.st': GO }, build: false },
  { name: 'a broken .gvl file, which no build reads', files: { 'src/Main.st': MAIN, 'src/Vars.gvl': BROKEN }, build: true },
  { name: 'a global that only a .gvl file declares', files: { 'src/Main.st': USES_GO, 'src/G.gvl': GO }, build: false },
  {
    name: 'a global that only a .gvl file of a library declares',
    files: { 'src/Main.st': USES_GO, 'lib/G.gvl': GO },
    libraries: ['lib'],
    build: false,
  },
  { name: 'a global of another file of src', files: { 'src/Main.st': USES_GO, 'src/Globals.st': GO }, build: true },
  { name: 'a broken file of src that no task runs', files: { 'src/Main.st': MAIN, 'src/Z.st': BROKEN }, build: false },
  { name: 'a broken file of a folder that is not listed', files: { 'src/Main.st': MAIN, 'lib/Z.st': BROKEN }, build: true },
  {
    name: 'a broken IL file and a broken diagram that no task runs',
    files: { 'src/Main.st': MAIN, 'src/A.il': 'x', 'src/B.ld.json': '{' },
    build: true,
  },
  { name: 'a program in IL', files: { 'src/Main.il': IL }, tasks: [['Main.il']], build: true },
  { name: 'a scenario in src', files: { 'src/Main.st': MAIN, 'src/a.scenario.json': '{' }, build: true },
  { name: 'the first program of the task is not there', files: { 'src/Main.st': MAIN }, tasks: [['Gone.st', 'Main.st']], build: false },
  { name: 'the program of the second task is not there', files: { 'src/Main.st': MAIN }, tasks: [['Main.st'], ['Gone.st']], build: false },
  { name: 'a listed library that is not there', files: { 'src/Main.st': MAIN }, libraries: ['lib'], build: false },
  {
    name: 'a listed library with no program in it',
    files: { 'src/Main.st': MAIN, 'lib/notes.txt': '-' },
    libraries: ['lib'],
    build: true,
  },
  {
    name: 'two files with one name for the build',
    files: { 'src/Main.st': MAIN, 'src/a.ld': '{', 'src/a.ld.json': '{' },
    build: false,
  },
  { name: 'the name of the task in another case', files: { 'src/MAIN.ST': MAIN }, build: true },
];

const root = mkdtempSync(join(tmpdir(), 'zplc-new-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

/** A folder of the disk as the folder a user opens, for what New test reads of it. */
function open(path: string): FileSystemDirectoryHandle {
  const file = (name: string) => ({ kind: 'file', name, getFile: async () => new File([readFileSync(join(path, name))], name) });
  return {
    kind: 'directory',
    name: basename(path),
    async *values() {
      for (const entry of readdirSync(path, { withFileTypes: true }))
        yield entry.isDirectory() ? open(join(path, entry.name)) : file(entry.name);
    },
    getFileHandle: async (name: string) => file(name),
    getDirectoryHandle: async (name: string) => {
      if (!statSync(join(path, name)).isDirectory()) throw new Error('not a folder');
      return open(join(path, name));
    },
  } as unknown as FileSystemDirectoryHandle;
}

describe('a new test and Build give one answer about a project (R4-21)', () => {
  for (const [index, { name, files, tasks = [['Main.st']], libraries = [], build }] of cases.entries()) {
    it(`${name}: ${build ? 'both accept it' : 'both refuse it'}`, async () => {
      const config = {
        schemaVersion: 2,
        name: 'p',
        version: '1.0.0',
        tasks: tasks.map((programs, task) => ({ name: `T${task}`, trigger: 'cyclic', interval_ms: 10, priority: task + 1, programs })),
        libraries,
      };
      const folder = join(root, String(index));
      for (const [path, content] of Object.entries({ ...files, 'zplc.json': JSON.stringify(config) })) {
        mkdirSync(dirname(join(folder, path)), { recursive: true });
        writeFileSync(join(folder, path), content);
      }
      const built = await compilerCheck(folder);
      expect({ build: built.ok, why: built.ok ? '' : built.evidence.diagnostics[0]?.message }).toMatchObject({ build });

      const tree = await readDirectoryRecursive(open(folder));
      const written: string[] = [];
      const result = await createTest({
        config: config as unknown as ZPLCProjectConfig,
        tree,
        read: async (path) => (await loadFileFromTree(findFileInTree(tree, path)!))?.content ?? null,
        createFolder: async () => {},
        createFile: async (file) => (written.push(file), file),
      });
      expect(result).toMatchObject(build ? { ok: true, signal: 'Main.Lamp' } : { ok: false });
      expect(written).toHaveLength(build ? 1 : 0);
      if (!result.ok) expect(result.message).not.toContain('has no BOOL output');
    });
  }
});
