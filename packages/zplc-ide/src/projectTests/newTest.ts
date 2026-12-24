/**
 * "New test" (TST-009): writes `tests/<Program>.scenario.json` for the first program of the project and opens it. The file starts
 * with one expectation, which the presentation requires: the first BOOL output of the program is off at time 0. A program with no
 * BOOL output, or that does not build, is refused with the way on, and nothing is written. A name that is taken gets a number: an
 * existing test is never overwritten.
 */
import { compileMultiTaskProject } from '../compiler';
import { t } from '../i18n';
import { entryProgramPath } from '../project/entryProgram';
import { configuredLibraries } from '../project/libraries';
import { compileScenario } from '../test-engine';
import type { FileLanguage, FileTreeNode, ZPLCProjectConfig } from '../types';
import { collectFilePaths, findFileInTree, isProgramSourceFile, sourceNameKey } from '../utils/fileSystem';
import { buildSources } from '../utils/programSourceResolution';

const TESTS_FOLDER = 'tests';
const SUFFIX = '.scenario.json';

/** What a new test needs of the project, so that the logic runs without a store. */
export interface NewTestContext {
  config: ZPLCProjectConfig | null;
  tree: FileTreeNode | null;
  /** The text of a project file as the editor knows it: the open buffer first, else the disk; null when it cannot be read. */
  read: (path: string) => Promise<string | null>;
  createFolder: (parent: string, name: string) => Promise<void>;
  /** Creates the file with this content, opens it, and returns its id. */
  createFile: (name: string, language: FileLanguage, parent: string, content: string) => Promise<string>;
}

export type NewTestResult = { ok: true; path: string; id: string; fileId: string; signal: string } | { ok: false; message: string };

const refuse = (message: string): NewTestResult => ({ ok: false, message });

/**
 * The debug map of the whole project, compiled from the sources that Build compiles; it throws where Build fails. Build reads the
 * program files directly in `src` and in each library folder of zplc.json, and refuses a folder that is not there and two files
 * with one name (cli/workspace.ts).
 */
async function buildMap(ctx: NewTestContext, config: ZPLCProjectConfig, tree: FileTreeNode) {
  const folders = ['src', ...configuredLibraries(config)];
  // the tree leaves out a folder with no program; one that is not on disk throws here
  for (const path of folders.filter((folder) => !findFileInTree(tree, folder))) {
    let directory = tree.dirHandle;
    for (const name of path.split('/')) directory = await directory?.getDirectoryHandle(name);
  }
  const read = folders.flatMap((folder) => {
    const children = findFileInTree(tree, folder)?.children ?? [];
    const files = children.filter((child) => child.type === 'file' && isProgramSourceFile(child.name));
    if (new Set(files.map((file) => sourceNameKey(file.name))).size !== files.length) throw new Error('one name twice');
    return files.map((file) => ({ file, ...(folder === 'src' ? {} : { library: folder }) }));
  });
  const sources = await Promise.all(
    read.map(async ({ file: { name, path, language }, ...library }) => {
      const content = await ctx.read(path);
      if (content === null) throw new Error('unreadable');
      return { name, path, content, language: language ?? 'ST', ...library };
    }),
  );
  return compileMultiTaskProject(config, buildSources(config.tasks, sources)).debugMap;
}

export async function createTest(ctx: NewTestContext): Promise<NewTestResult> {
  const { config, tree } = ctx;
  if (!tree) return refuse(t('u2Tests.new.noProgram'));
  const programPath = entryProgramPath(config, collectFilePaths(tree));
  if (config === null || programPath === null) return refuse(t('u2Tests.new.noProgram'));
  const stem = programPath.slice(programPath.lastIndexOf('/') + 1).replace(/(\.(?:ld|fbd|sfc))?\.[^.]+$/i, '');

  // the debug map names each output with its type and its memory region
  let map: Awaited<ReturnType<typeof buildMap>>;
  try {
    map = await buildMap(ctx, config, tree);
  } catch {
    return refuse(t('u2Tests.new.noBuild', { program: stem }));
  }
  const program = Object.entries(map.pou).find(([, pou]) => pou.type === 'PROGRAM' && pou.sourceRef === programPath);
  const name = program?.[0] ?? stem;
  const output = Object.entries(program?.[1].vars ?? {}).find(
    ([, variable]) => variable.type === 'BOOL' && variable.region === 'OPI' && variable.scope !== 'global',
  );
  if (!output) return refuse(t('u2Tests.new.noBool', { program: name }));

  const folder = findFileInTree(tree, TESTS_FOLDER);
  const taken = new Set((folder?.type === 'directory' ? (folder.children ?? []) : []).map((child) => child.name.toLowerCase()));
  let id = name;
  for (let number = 2; taken.has(`${id}${SUFFIX}`.toLowerCase()); number++) id = `${name}_${number}`;
  const signal = `${name}.${output[0]}`;
  const scenario = {
    schemaVersion: 1,
    id,
    tickMs: 10,
    durationMs: 1000,
    events: [],
    expectations: [{ kind: 'AT', atMs: 0, condition: { [signal]: false } }],
  };
  try {
    compileScenario(scenario, map);
  } catch {
    return refuse(t('u2Tests.new.noBuild', { program: name }));
  }

  if (!folder) await ctx.createFolder('', TESTS_FOLDER);
  const fileName = `${id}${SUFFIX}`;
  const fileId = await ctx.createFile(fileName, 'SCENARIO', TESTS_FOLDER, `${JSON.stringify(scenario, null, 2)}\n`);
  return { ok: true, path: `${TESTS_FOLDER}/${fileName}`, id, fileId, signal };
}
