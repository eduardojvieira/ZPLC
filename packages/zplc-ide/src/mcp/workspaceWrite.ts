/**
 * workspace_check_write and workspace_write (AIX-011, plan-aix §4): an agent creates or replaces up to eight files of the open
 * project. Both run the same check; the check writes nothing, the write commits only a batch that passes it.
 *
 * - Only the surfaces of §4.1: a program of `src` in one of the five languages, `zplc.json`, a scenario of `tests`, `scene.json`
 *   and `plant-map.json`. No absolute path, no `..`, no link (a linked target or a linked folder on the way), nothing outside
 *   the real root. No file is deleted or renamed.
 * - A credential in `zplc.json` is refused by name, never echoed (IDE-030).
 * - Each file is validated as Studio loads it, then the merged project is checked on an isolated copy in the temporary folder:
 *   the project loads, the program compiles (advisory unless `requireCompile`), a new scenario binds to the program.
 * - LD, FBD and SFC are stored in the editors' byte-stable form, the manifest as Studio writes it, the other JSON files as
 *   two-space JSON with a final newline; ST and IL as sent.
 * - Each file is written to `.<name>.<12 hex>.tmp` beside it and renamed over it, so a reader sees the old bytes or the new
 *   ones. A batch is not atomic as a set: when a rename fails, the files already renamed are put back from memory, at best
 *   effort, and the answer names any it could not put back.
 * - In a lesson workspace whose solutions are hidden (D-32, read with the shared fail-closed reader) the write is refused.
 *
 * It opens no device, port, socket or process (AGENTS.md rule 8).
 */
import { randomBytes, randomUUID } from 'node:crypto';

import { removeTemporary } from '../../shared/temporaryRemoval';
import { lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rename, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { candidateLanguageOf, isCandidateSourcePath } from '../ai/candidatePaths';
import { canonicalManifest } from '../ai/changeSetPrepare';
import { manifestDrops } from '../ai/manifestDrops';
import { fileVersion } from './fileVersion';
import { isNamedDrop, restoreHidden, type Restored } from '../ai/hiddenFields';
import { manifestSensitivePaths } from '../ai/manifestPrivacy';
import { directoryIdentity, sameDirectoryIdentity } from '../cli/firmwareBuildRunner';
import { compilerCheck, projectValidate, scenariosCheck, visualFileDiagnostics } from '../cli/toolApi';
import { readWorkspace, readWorkspaceProjectFile, readWorkspaceScenarios, type ToolDiagnostic } from '../cli/workspace';
import { parseScenarioFile } from '../learn/lessonPackage';
import { collectProjectBlocks } from '../models/projectBlocks';
import { serializeVisualDocument } from '../models/visualFileFormat';
import { loadFBDFile, loadLDFile, loadSFCFile } from '../models/visualFileLoad';
import '../plant/core/plantCore'; // registers the shipped parts in the catalogue
import { catalogue } from '../plant/core/catalogue';
import { parseScene, validateScene } from '../plant/core/scene';
import { validatePlantMap } from '../plants/plantMap';
import { workspaceLesson } from './resources';
import { logicalPath } from './resultSchemas';
import type { McpWorkspace } from './server';

export interface WorkspaceWriteArgs {
  files: Array<{ path: string; content: string }>;
  compileCheck?: boolean;
  requireCompile?: boolean;
  expectedBaseSha256?: Record<string, string>;
  removeFromManifest?: string[];
}

/** @internal Test seams: `rename` runs before each rename of a commit, and a throw is a failed rename; `checked`, after the check. */
export const __workspaceWriteTestHooks: { rename?: (from: string, to: string) => Promise<void>; checked?: () => Promise<void> } = {};

type Kind = 'ST' | 'IL' | 'LD' | 'FBD' | 'SFC' | 'manifest' | 'scenario' | 'scene' | 'plant-map';
type Body = Record<string, unknown>;
const KIB = 1024;
const MAX_DIAGNOSTICS = 64;
const SURFACES = [
  'src/<name>.st',
  'src/<name>.il',
  'src/<name>.ld.json',
  'src/<name>.fbd.json',
  'src/<name>.sfc.json',
  'zplc.json',
  'tests/<name>.scenario.json',
  'scene.json',
  'plant-map.json',
];
const PATH_NEXT_STEP =
  'Use a relative path inside src/ (a .st, .il, .ld.json, .fbd.json or .sfc.json program), tests/ (a .scenario.json file), ' +
  'or the root files zplc.json, scene.json and plant-map.json; see validValues. Delete or rename files in ZPLC or on disk.';
const FIX_NEXT_STEP = 'Fix each diagnostic (it names the file, the place and the accepted values) and re-check with workspace_check_write.';

/** A Windows device name (with any extension) or an NTFS stream: on Windows COM1.st opens a serial port (AGENTS.md rule 8). */
const WINDOWS_DEVICE = /^(?:con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i;

/** The kind and size limit of an allowed path (plan-aix §4.1), undefined for any other path. */
function surface(path: string): { kind: Kind; maxBytes: number } | undefined {
  if (!logicalPath(path) || /[\r\n:]/.test(path) || basename(path).startsWith('.')) return undefined;
  if (path.split('/').some((segment) => WINDOWS_DEVICE.test(segment))) return undefined;
  if (path === 'zplc.json') return { kind: 'manifest', maxBytes: 128 * KIB };
  if (path === 'scene.json') return { kind: 'scene', maxBytes: 512 * KIB };
  if (path === 'plant-map.json') return { kind: 'plant-map', maxBytes: 128 * KIB };
  if (/^tests\/[^/]+\.scenario\.json$/.test(path)) return { kind: 'scenario', maxBytes: 128 * KIB };
  const language = isCandidateSourcePath(path) ? candidateLanguageOf(path) : undefined;
  return language ? { kind: language, maxBytes: 256 * KIB } : undefined;
}

/** The name the build reads a program under: case does not tell two programs apart, and main.ld is main.ld.json. */
const sourceNameKey = (name: string): string => name.toLowerCase().replace(/\.(ld|fbd|sfc)$/, '$&.json');
const sameBytes = (left: Buffer | undefined, right: Buffer | undefined) => (left && right ? left.equals(right) : left === right);
const pretty = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

interface Target {
  path: string;
  kind: Kind;
  content: string;
  /** What is written: the canonical form, or the content as sent. */
  final: string;
  absolute: string;
  folder: string;
  folderMissing: boolean;
  before?: { bytes: Buffer; mode: number };
}

/**
 * Where a path lands inside the real root, without following a link: every folder on the way is a real folder whose real path
 * is that path, and the target is absent or a regular unlinked file. A cause in plain words when it is not.
 */
async function locate(root: string, path: string): Promise<Omit<Target, 'kind' | 'content' | 'final'> | { cause: string }> {
  const segments = path.split('/');
  let folder = root;
  let folderMissing = false;
  for (const part of segments.slice(0, -1)) {
    folder = join(folder, part);
    try {
      const status = await lstat(folder);
      if (status.isSymbolicLink() || !status.isDirectory() || (await realpath(folder)) !== folder)
        return { cause: `${path}: ${part} is a symbolic link or not a real folder inside the workspace` };
    } catch {
      folderMissing = true;
    }
  }
  const absolute = join(folder, segments.at(-1)!);
  try {
    const status = await lstat(absolute);
    if (status.isSymbolicLink()) return { cause: `${path} is a symbolic link` };
    if (!status.isFile()) return { cause: `${path} is not a regular file` };
    return { path, absolute, folder, folderMissing, before: { bytes: await readFile(absolute), mode: Number(status.mode) & 0o7777 } };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return { cause: `${path} cannot be read` };
    return { path, absolute, folder, folderMissing };
  }
}

/** The resource that answers the text of a file with the sha256 a write over it has to name. */
const readAt = (path: string): string =>
  path === 'zplc.json'
    ? 'zplc://project/manifest'
    : path === 'scene.json'
      ? 'zplc://project/scene'
      : path === 'plant-map.json'
        ? 'zplc://project/plant-map'
        : path.startsWith('tests/')
          ? 'zplc://project/scenario/{scenarioId}'
          : `zplc://project/source/${encodeURIComponent(basename(path))}`;

const refusal = (error: string, message: string, cause: string, nextStep: string, extra: Body = {}): Body => ({
  ok: false,
  error,
  message,
  cause,
  nextStep,
  ...extra,
});
const invalid = (diagnostics: readonly ToolDiagnostic[]): Body =>
  refusal(
    'MCP_VALIDATION_FAILED',
    'A proposed file does not pass the check; nothing was written.',
    diagnostics
      .map((item) => `${item.path ?? 'project'}: ${item.message}`)
      .join('; ')
      .slice(0, 512),
    FIX_NEXT_STEP,
    { diagnostics: diagnostics.slice(0, MAX_DIAGNOSTICS) },
  );

/** The checks of one file that need no other file; its canonical form for the JSON files the editors do not own. */
/** Below the 128 KiB of zplc.json, so that what is put back, which is short, does not decide whether the file fits. */
const MAX_SENT_MANIFEST = 96 * KIB;

/** The zplc.json that was sent with the hidden fields of the saved one; undefined when one is not JSON or nothing is hidden. */
function restoredManifest(saved: Uint8Array, sent: string, removed: readonly string[]): (Restored & { sentBytes: number }) | undefined {
  try {
    const next = JSON.parse(sent) as unknown;
    const found = restoreHidden(JSON.parse(Buffer.from(saved).toString('utf8')), next, removed);
    const hides = [found.kept, found.replaced, found.removed, found.unplaced].some((places) => places.length > 0);
    return hides ? { ...found, sentBytes: Buffer.byteLength(JSON.stringify(next, null, 2)) } : undefined;
  } catch {
    return undefined; // checkAlone says it of the new one, and a broken saved one has no field to keep
  }
}

function checkAlone(path: string, kind: Kind, content: string, maxBytes: number): { final: string } | { diagnostics: ToolDiagnostic[] } {
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > maxBytes)
    // zplc.json has fields the agent is not shown in it by now, so its size is not said
    return {
      diagnostics: [
        {
          code: 'FILE_TOO_LARGE',
          path,
          message: `The file is ${kind === 'manifest' ? 'too large' : `${bytes} bytes`}; the limit is ${maxBytes}`,
        },
      ],
    };
  if (/\p{Cs}/u.test(content) || content.includes('\0'))
    return { diagnostics: [{ code: 'FILE_NOT_TEXT', path, message: 'The file must be UTF-8 text without NUL characters' }] };
  if (kind === 'ST' || kind === 'IL' || kind === 'LD' || kind === 'FBD' || kind === 'SFC') return { final: content };
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    return { diagnostics: [{ code: 'FILE_NOT_JSON', path, message: 'The file is not valid JSON' }] };
  }
  const problems = (code: string, messages: string[]) => ({ diagnostics: messages.map((message) => ({ code, path, message })) });
  if (kind === 'manifest') {
    const manifest = canonicalManifest(value);
    return 'violations' in manifest ? problems('PROJECT_INVALID', manifest.violations) : { final: manifest.content };
  }
  if (kind === 'scenario') {
    const { problems: found } = parseScenarioFile(value);
    return found.length > 0 ? problems('TEST_SCENARIO_INVALID', found) : { final: pretty(value) };
  }
  if (kind === 'scene') {
    const parsed = parseScene(content);
    const found = 'problems' in parsed ? parsed.problems : validateScene(parsed.scene, catalogue);
    if (found.length > 0)
      return {
        diagnostics: found.map((problem) => ({
          code: 'SCENE_INVALID',
          path,
          jsonPath: problem.path,
          message: `${problem.path}: ${problem.message}`,
        })),
      };
    return { final: pretty(value) };
  }
  const found = validatePlantMap(value);
  return found.length > 0 ? problems('SCENE_MAP_INVALID', found) : { final: pretty(value) };
}

/** The bytes a visual file is stored in: what its editor writes after loading it as Studio opens it. */
function canonicalVisual(target: Target, blocks: ReturnType<typeof collectProjectBlocks>): string {
  const loaded =
    target.kind === 'LD'
      ? loadLDFile(target.path, target.content)
      : target.kind === 'FBD'
        ? loadFBDFile(target.path, target.content, blocks)
        : loadSFCFile(target.path, target.content);
  return loaded.ok ? serializeVisualDocument(loaded.model) : target.content;
}

/**
 * The library folders the project would list, with the sources of the ones it does not list yet: an empty one has no file that would make
 * its folder in the copy. A folder that is missing or is a link stays out, and the check of the copy says so.
 */
async function libraryFolders(
  root: string,
  listed: readonly string[],
  next: readonly string[],
): Promise<{ folders: string[]; files: Map<string, Uint8Array> } | { diagnostics: ToolDiagnostic[] }> {
  const folders: string[] = [];
  const files = new Map<string, Uint8Array>();
  for (const library of new Set([...listed, ...next])) {
    const folder = join(root, ...library.split('/'));
    if ((await realpath(folder).catch(() => undefined)) !== folder || !(await lstat(folder)).isDirectory()) continue;
    folders.push(library);
    if (listed.includes(library)) continue;
    for (const { name } of await readdir(folder, { withFileTypes: true })) {
      const path = `${library}/${name}`;
      if (!/\.(?:st|il|ld|fbd|sfc|json)$/i.test(name)) continue;
      const read = await readWorkspaceProjectFile(root, path, 256 * KIB);
      if (!read.ok) return { diagnostics: read.diagnostics };
      files.set(path, read.bytes);
    }
  }
  return { folders, files };
}

/** The project as it would be after the batch, in a fresh folder of the temporary directory. */
async function materialize(root: string, targets: readonly Target[]): Promise<{ copy: string } | { body: Body }> {
  const loaded = await readWorkspace(root);
  if (!loaded.ok)
    return {
      body: refusal(
        'MCP_WORKSPACE_UNREADABLE',
        'The project cannot be read.',
        'The workspace reader refused it.',
        'Fix the project in ZPLC.',
        {
          diagnostics: loaded.diagnostics.slice(0, MAX_DIAGNOSTICS),
        },
      ),
    };
  const scenarios = await readWorkspaceScenarios(root);
  const files = new Map<string, Uint8Array | string>([['zplc.json', loaded.workspace.manifestBytes]]);
  for (const source of loaded.workspace.sources) files.set(source.path, source.bytes);
  if (scenarios.ok) for (const scenario of scenarios.scenarios) files.set(scenario.path, scenario.bytes);
  for (const name of ['scene.json', 'plant-map.json']) {
    const read = await readWorkspaceProjectFile(root, name, 512 * KIB);
    if (read.ok) files.set(name, read.bytes);
  }
  const manifest = targets.find((target) => target.kind === 'manifest');
  const listed = loaded.workspace.project.libraries ?? [];
  const next = manifest ? ((JSON.parse(manifest.final) as { libraries?: string[] }).libraries ?? []) : [];
  const libraries = await libraryFolders(root, listed, next);
  if ('diagnostics' in libraries) return { body: invalid(libraries.diagnostics) };
  for (const [path, bytes] of libraries.files) files.set(path, bytes);
  for (const target of targets) files.set(target.path, target.final);
  const copy = await mkdtemp(join(tmpdir(), 'zplc-mcp-write-check-'));
  await mkdir(join(copy, 'src'), { mode: 0o700 });
  await mkdir(join(copy, 'tests'), { mode: 0o700 });
  for (const library of libraries.folders) await mkdir(join(copy, library), { recursive: true, mode: 0o700 });
  for (const [path, bytes] of files) {
    await mkdir(dirname(join(copy, path)), { recursive: true, mode: 0o700 });
    await writeFile(join(copy, path), bytes, { mode: 0o600 });
  }
  return { copy };
}

/** The checks that need the whole project, on the isolated copy; visual files get their canonical form on the way. */
async function checkTogether(
  workspace: McpWorkspace,
  targets: Target[],
  compile: boolean,
  requireCompile: boolean,
): Promise<Body | { compiled?: boolean; compileDiagnostics: ToolDiagnostic[]; notCompiled?: ToolDiagnostic[] }> {
  const made = await materialize(workspace.root, targets);
  if ('body' in made) return made.body;
  const { copy } = made;
  try {
    const paths = new Set(targets.map((target) => target.path));
    const manifestInBatch = paths.has('zplc.json');
    const loaded = await readWorkspace(copy);
    if (!loaded.ok) return invalid(loaded.diagnostics);
    const existing = new Set(loaded.workspace.sources.map((source) => source.path).filter((path) => !paths.has(path)));
    // a diagnostic of a file of the batch counts; one of the manifest or the tasks counts when the batch changes zplc.json
    const relevant = (item: ToolDiagnostic) =>
      (item.path !== undefined && paths.has(item.path)) || (manifestInBatch && !existing.has(item.path ?? ''));
    const visual = visualFileDiagnostics(loaded.workspace).filter((item) => item.path !== undefined && paths.has(item.path));
    if (visual.length > 0) return invalid(visual);
    const blocks = collectProjectBlocks(loaded.workspace.sources);
    for (const target of targets.filter((item) => item.kind === 'LD' || item.kind === 'FBD' || item.kind === 'SFC')) {
      target.final = canonicalVisual(target, blocks);
      await writeFile(join(copy, target.path), target.final);
    }
    const validated = await projectValidate(copy);
    const structural = validated.ok ? [] : validated.evidence.diagnostics.filter(relevant);
    if (structural.length > 0) return invalid(structural);
    if (!compile) return { compileDiagnostics: [] };
    const checked = await compilerCheck(copy);
    const compileDiagnostics = checked.evidence.diagnostics.slice(0, MAX_DIAGNOSTICS);
    if (requireCompile && !checked.ok) return invalid(compileDiagnostics);
    // a build that passes says nothing of a file it left out: only what it compiled is answered as compiled (R4-25)
    const notCompiled = (checked.notCompiled ?? []).slice(0, MAX_DIAGNOSTICS);
    const leftOut = (checked.notCompiled ?? []).filter((item) => item.path !== undefined && paths.has(item.path));
    if (requireCompile && leftOut.length > 0) return invalid(leftOut);
    const scenarioPaths = targets.filter((target) => target.kind === 'scenario').map((target) => target.path);
    if (checked.ok && scenarioPaths.length > 0) {
      const bound = await scenariosCheck(copy, scenarioPaths);
      if (bound.length > 0) return invalid(bound);
    }
    return { compiled: checked.ok && leftOut.length === 0, compileDiagnostics, ...(notCompiled.length > 0 ? { notCompiled } : {}) };
  } finally {
    await removeTemporary(copy);
  }
}

/** Writes each target beside itself and renames it over; puts back what was renamed when a rename fails. */
async function commit(workspace: McpWorkspace, targets: readonly Target[]): Promise<Body | undefined> {
  const mask = process.umask();
  const temporaries: Array<{ target: Target; temporary: string }> = [];
  const renamed: Target[] = [];
  const writeBeside = async (target: Target, bytes: Uint8Array | string, mode: number) => {
    const temporary = join(target.folder, `.${basename(target.absolute)}.${randomBytes(6).toString('hex')}.tmp`);
    const handle = await open(temporary, 'wx', 0o600);
    try {
      await handle.writeFile(bytes);
      await handle.chmod(mode);
    } finally {
      await handle.close();
    }
    return temporary;
  };
  try {
    for (const target of targets) {
      if (target.folderMissing)
        await mkdir(target.folder).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== 'EEXIST') throw error;
        });
      temporaries.push({ target, temporary: await writeBeside(target, target.final, target.before?.mode ?? 0o666 & ~mask) });
    }
    // no link swapped in since the check: the root, every folder on the way and every target are still what they were
    if (!sameDirectoryIdentity(workspace.identity, await directoryIdentity(workspace.root))) throw new Error('workspace changed');
    for (const target of targets) {
      const again = await locate(workspace.root, target.path);
      if ('cause' in again || !sameBytes(again.before?.bytes, target.before?.bytes) || again.folderMissing)
        throw new Error('target changed');
    }
    for (const { target, temporary } of temporaries) {
      await __workspaceWriteTestHooks.rename?.(temporary, target.absolute);
      await rename(temporary, target.absolute);
      renamed.push(target);
    }
    return undefined;
  } catch (error) {
    await Promise.all(
      temporaries.filter(({ target }) => !renamed.includes(target)).map(({ temporary }) => unlink(temporary).catch(() => undefined)),
    );
    const lost: string[] = [];
    for (const target of renamed) {
      try {
        if (!target.before) await unlink(target.absolute);
        else await rename(await writeBeside(target, target.before.bytes, target.before.mode), target.absolute);
      } catch {
        lost.push(target.path);
      }
    }
    const reason = (error as NodeJS.ErrnoException).code ?? (error as Error).message;
    return refusal(
      'MCP_INTERNAL_ERROR',
      'The write failed; the files already written were put back.',
      lost.length > 0 ? `Write failed (${reason}); these files could not be put back: ${lost.join(', ')}.` : `Write failed (${reason}).`,
      'Read the files again and repeat the write on what they hold now.',
    );
  }
}

/** One call of workspace_check_write (`write` false) or workspace_write (`write` true): the answer body. */
export async function workspaceWrite(workspace: McpWorkspace, args: WorkspaceWriteArgs, write: boolean): Promise<Body> {
  const started = Date.now();
  const audit = () => ({ jobId: randomUUID(), permission: write ? 'project:write' : 'project:read', durationMs: Date.now() - started });
  const answer = (body: Body): Body => ({ ...body, audit: audit() });
  if (!sameDirectoryIdentity(workspace.identity, await directoryIdentity(workspace.root)))
    return answer(
      refusal('MCP_WORKSPACE_CHANGED', 'The workspace folder changed.', 'Its identity is not the one opened.', 'Restart zplc-mcp.'),
    );
  if (write) {
    const lesson = await workspaceLesson(workspace);
    if (lesson === 'changed')
      return answer(
        refusal('MCP_WORKSPACE_CHANGED', 'The user-data folder changed.', 'Its identity is not the one opened.', 'Restart zplc-mcp.'),
      );
    if (lesson?.solutionsHidden)
      return answer(
        refusal(
          'MCP_SOLUTIONS_HIDDEN',
          'This is a lesson workspace and the classroom setting hides solutions; nothing was written.',
          workspace.userData
            ? `Lesson ${lesson.lessonId}: hideSolutions is on, or the setting cannot be read (it fails closed).`
            : `Lesson ${lesson.lessonId}: the server was started without --user-data, so it cannot read whether solutions may be shown.`,
          'Give the learner hints and let them edit the program in ZPLC; workspace_check_write still checks their files.' +
            (workspace.userData
              ? ''
              : ' If the person wants you to write here, ask them to start zplc-mcp with --user-data <the ZPLC data folder>, the ' +
                'one that holds learn-workspaces; the setting of the classroom then decides.'),
        ),
      );
  }
  // 1. every path is an allowed surface inside the real root, named once, without a case collision with a program of src
  const seen = new Set<string>();
  let srcNames: string[] = [];
  try {
    srcNames = await readdir(join(workspace.root, 'src'));
  } catch {
    srcNames = [];
  }
  const targets: Target[] = [];
  for (const file of args.files) {
    const allowed = surface(file.path);
    const forbidden = (cause: string) =>
      answer(
        refusal('MCP_PATH_FORBIDDEN', 'A path is outside what this tool may write; nothing was written.', cause, PATH_NEXT_STEP, {
          validValues: SURFACES,
        }),
      );
    if (!allowed) return forbidden(`${JSON.stringify(file.path.slice(0, 256))} is not an allowed project file.`);
    if (seen.has(file.path.toLowerCase())) return forbidden(`${file.path} is named twice.`);
    seen.add(file.path.toLowerCase());
    if (file.path.startsWith('src/')) {
      const key = sourceNameKey(basename(file.path));
      const clash = srcNames.find((name) => sourceNameKey(name) === key && name !== basename(file.path));
      if (clash) return forbidden(`${file.path} is the same program name as src/${clash} (case and .ld/.ld.json do not tell them apart).`);
    }
    const located = await locate(workspace.root, file.path);
    if ('cause' in located) return forbidden(located.cause);
    targets.push({ ...located, kind: allowed.kind, content: file.content, final: file.content });
  }
  for (const key of Object.keys(args.expectedBaseSha256 ?? {}))
    if (!targets.some((target) => target.path === key))
      return answer(
        refusal(
          'MCP_INVALID_ARGUMENTS',
          'expectedBaseSha256 names a file the batch does not write.',
          key.slice(0, 256),
          'Name only paths of files.',
          {
            validValues: targets.map((target) => target.path),
          },
        ),
      );
  // 2. no credential in the manifest (IDE-030): the field is named, the value never echoed
  for (const target of targets.filter((item) => item.kind === 'manifest')) {
    let fields: string[] = [];
    try {
      fields = manifestSensitivePaths(JSON.parse(target.content));
    } catch {
      fields = [];
    }
    if (fields.length > 0)
      return answer(
        refusal(
          'MCP_SENSITIVE_FIELD',
          'zplc.json would hold a credential; nothing was written.',
          `zplc.json sets ${fields.join(', ')}.`,
          'Remove the field; set credentials only in ZPLC or in the local environment. If it is an ordinary text, write the text ' +
            'without the word and the sign before the value.',
          { fields },
        ),
      );
  }
  // a replaced file is the version the agent read, so what the person saved since is not lost (R4-32)
  const stale = (path: string) =>
    refusal(
      'MCP_WORKSPACE_CHANGED',
      `${path} is not the file you read; nothing was written.`,
      'It was saved, created or deleted since, or zplc-mcp started again: expectedBaseSha256 names another version.',
      `Read ${readAt(path)} again, make your change on that text, and name its sha256 in expectedBaseSha256.`,
    );
  for (const { path, before } of targets) {
    const expected = args.expectedBaseSha256?.[path];
    if (expected !== undefined && (!before || fileVersion(path, before.bytes) !== expected)) return answer(stale(path));
    if (write && before && expected === undefined)
      return answer(
        refusal(
          'MCP_BASE_REQUIRED',
          `${path} already exists, and the call does not say which version of it you read; nothing was written.`,
          'The person may have changed the file since you read it, and a write replaces the whole of it.',
          `Read ${readAt(path)}, make your change on that text, and name its sha256 in expectedBaseSha256. After a write of ` +
            'yours, the version is the afterSha256 it answered.',
        ),
      );
  }
  // what the agent was not shown of the saved zplc.json is put back before anything is checked: it cannot keep it itself (R4-26)
  const manifest = targets.find((target) => target.kind === 'manifest');
  const removable = args.removeFromManifest ?? [];
  const unseen = manifest?.before && restoredManifest(manifest.before.bytes, manifest.content, removable);
  if (manifest && unseen) {
    // the size is the one of what was sent: the refusal of a file with more in it would say how much more
    if (unseen.sentBytes > MAX_SENT_MANIFEST)
      return answer(
        invalid([{ code: 'FILE_TOO_LARGE', path: manifest.path, message: 'The file is too large: send zplc.json under 96 KiB' }]),
      );
    if (unseen.kept.length > 0) manifest.content = JSON.stringify(unseen.value, null, 2);
  }
  // 3. each file alone, then the whole project on an isolated copy
  const alone: ToolDiagnostic[] = [];
  for (const target of targets) {
    const checked = checkAlone(target.path, target.kind, target.content, surface(target.path)!.maxBytes);
    if ('diagnostics' in checked) alone.push(...checked.diagnostics);
    else target.final = checked.final;
  }
  if (alone.length > 0) return answer(invalid(alone));
  // what the saved zplc.json has and the new one does not goes only when the call names it, never in silence (R4-26)
  const drops = manifest?.before ? manifestDrops(manifest.before.bytes.toString('utf8'), manifest.final) : [];
  const missing = drops.filter((place) => !isNamedDrop(place, removable)).map(({ alias }) => alias);
  const lost = unseen?.unplaced ?? [];
  const inMissing = (place: { path: string; alias: string }) => isNamedDrop(place, missing);
  const dropped = [...missing, ...lost.filter((place) => !inMissing(place)).map(({ path }) => path)].sort();
  if (dropped.length > 0)
    return answer(
      refusal(
        'MCP_MANIFEST_DROPS',
        'The new zplc.json leaves out what the saved one has; nothing was written.',
        `Missing: ${dropped.join(', ')}.`.slice(0, 512),
        lost.some(({ inList }) => inList)
          ? 'A list has something you are not shown, and the list you sent does not say where it goes. Read zplc://project/manifest and ' +
              'send that list as it is there, with new ones at the end. The person changes or renames by hand an item that omitted names.'
          : 'Read zplc://project/manifest and keep every section in the new file. If the person asked to remove one, name it in ' +
              'removeFromManifest. The fields listed in omitted are kept by the server: do not name them.',
        { dropped: dropped.slice(0, MAX_DIAGNOSTICS) },
      ),
    );
  const gone = drops.map(({ alias }) => alias);
  gone.push(...(unseen?.removed ?? []).filter((place) => !isNamedDrop(place, gone)).map(({ path }) => path));
  const said = (field: string, places: readonly string[]) =>
    places.length > 0 ? { [field]: [...places].sort().slice(0, MAX_DIAGNOSTICS) } : {};
  const removed = {
    ...said('keptInManifest', unseen?.kept ?? []),
    ...said('replacedInManifest', unseen?.replaced ?? []),
    ...said('removedFromManifest', gone),
  };
  const together = await checkTogether(workspace, targets, write || args.compileCheck !== false, write && args.requireCompile === true);
  if ('ok' in together) return answer(together);
  const files = targets.map((target) => ({
    path: target.path,
    action: target.before ? 'replace' : 'create',
    ...(['ST', 'IL', 'LD', 'FBD', 'SFC'].includes(target.kind) ? { language: target.kind } : {}),
    canonicalized: target.final !== target.content,
    // the digest of a file that was not read is not given: named back, it would pass for a reading
    ...(!target.before
      ? {}
      : args.expectedBaseSha256?.[target.path] === undefined
        ? { readFirst: readAt(target.path) }
        : { beforeSha256: fileVersion(target.path, target.before.bytes) }),
    // a check costs nothing, and its mark or its size would confirm a guess of a field the agent was not shown: it gives neither of
    // zplc.json, in any case; a write replaces the value, and gives the mark for the next one
    ...(!write && target.kind === 'manifest' ? {} : { afterSha256: fileVersion(target.path, target.final) }),
    ...(target.kind === 'manifest' ? {} : { byteLength: Buffer.byteLength(target.final, 'utf8') }),
  }));
  const left = together.notCompiled ? { notCompiled: together.notCompiled } : {};
  if (!write)
    return answer({
      ok: true,
      dryRun: true,
      loadable: true,
      ...(together.compiled === undefined ? {} : { compiled: together.compiled }),
      files,
      diagnostics: together.compileDiagnostics,
      ...left,
      ...removed,
    });
  await __workspaceWriteTestHooks.checked?.();
  // 4. every target is still what it was before the check, and the workspace is the one that was checked
  for (const target of targets) {
    const current = await locate(workspace.root, target.path);
    if ('cause' in current || !sameBytes(current.before?.bytes, target.before?.bytes)) return answer(stale(target.path));
  }
  if (!sameDirectoryIdentity(workspace.identity, await directoryIdentity(workspace.root)))
    return answer(
      refusal('MCP_WORKSPACE_CHANGED', 'The workspace folder changed.', 'Its identity is not the one opened.', 'Restart zplc-mcp.'),
    );
  const failure = await commit(workspace, targets);
  if (failure) return answer(failure);
  return answer({
    ok: true,
    written: files,
    compiled: together.compiled ?? false,
    compileDiagnostics: together.compileDiagnostics,
    ...left,
    ...removed,
  });
}
