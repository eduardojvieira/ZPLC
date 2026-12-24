// AIX-011: an agent creates and replaces the files of the open project through MCP, checked first. workspace_check_write runs
// the validation and writes nothing; workspace_write writes only what validates, each file by a temporary file and a rename, and
// leaves the old bytes when it refuses. Every write stays inside the workspace (no link, no "..", no absolute path, only the
// surfaces of plan-aix §4.1), refuses a credential in zplc.json (IDE-030), and touches no device (AGENTS.md rule 8).
import { afterEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, chmod, mkdir, mkdtemp, open, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { LEARN_POLICY_FILENAME } from '../../shared/learnPolicyModel';
import { canonicalManifest } from '../ai/changeSetPrepare';
import { formatById, type FormatId } from '../formats';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { serializeVisualDocument } from '../models/visualFileFormat';
import { buildMcpServer, createMcpDispatcher, openMcpUserData, openMcpWorkspace, type McpToolName, type McpWorkspace } from './server';
import { fileVersion } from './fileVersion';
import { explained } from './refusals';
import { scenarioResource, sourceResource } from './resources';
import { __workspaceWriteTestHooks } from './workspaceWrite';

const temporary: string[] = [];
afterEach(async () => {
  __workspaceWriteTestHooks.rename = undefined;
  __workspaceWriteTestHooks.checked = undefined;
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const example = (id: FormatId, index = 0): Record<string, unknown> => structuredClone(formatById(id).examples[index]!.content);
const pretty = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const MANIFEST = {
  schemaVersion: 2,
  name: 'MCP write',
  version: '1.0.0',
  target: { board: 'posix' },
  tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Belt.ld'] }],
};

/**
 * A project whose task runs the Ladder worked example, with the plain scenario that binds to it. `prepare` runs before the
 * workspace is opened.
 */
async function project(prepare?: (root: string) => Promise<void>): Promise<{ root: string; workspace: McpWorkspace }> {
  const root = await mkdtemp(join(tmpdir(), 'zplc-mcp-write-'));
  temporary.push(root);
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'tests'));
  await writeFile(join(root, 'zplc.json'), JSON.stringify(MANIFEST, null, 2));
  await writeFile(join(root, 'src', 'Belt.ld.json'), pretty(example('ld')));
  await writeFile(join(root, 'src', 'Main.st'), 'PROGRAM Main\nVAR x : BOOL; END_VAR\nEND_PROGRAM\n');
  await writeFile(join(root, 'tests', 'belt.scenario.json'), pretty(example('scenario')));
  await prepare?.(root);
  const workspace = await openMcpWorkspace(root);
  expect(workspace).toBeDefined();
  return { root, workspace: workspace! };
}

type ReadTemplate = (uri: URL, variables: Record<string, string>, ctx: unknown) => Promise<{ contents: Array<{ text: string }> }>;
type Call = (tool: McpToolName, args?: Record<string, unknown>) => Promise<Body>;
type Body = Record<string, unknown> & { isError: boolean };
/** An agent that reads before it writes: a write names the digest of each file it replaces unless the test gives its own. */
function caller(workspace: McpWorkspace): Call {
  const dispatch = createMcpDispatcher(workspace);
  return async (tool, given = {}) => {
    let args = given;
    if (tool === 'workspace_write' && !given.expectedBaseSha256) {
      const expectedBaseSha256: Record<string, string> = {};
      for (const { path } of given.files as Array<{ path: string }>)
        if (/^(?:src|tests)\/[^/]+$|^[^/]+\.json$/.test(path))
          await readFile(join(workspace.root, path)).then(
            (bytes) => (expectedBaseSha256[path] = fileVersion(path, bytes)),
            () => undefined,
          );
      args = { ...given, expectedBaseSha256 };
    }
    const result = await dispatch(tool, args, new AbortController().signal);
    expect(JSON.parse(result.content[0]!.text)).toEqual(result.structuredContent);
    return { ...result.structuredContent, isError: result.isError === true };
  };
}

/** A fixed resource as a client reads it from the server. */
async function readResource(workspace: McpWorkspace, uri: string): Promise<Record<string, unknown>> {
  const server = buildMcpServer(workspace) as unknown as {
    _registeredResources: Record<string, { readCallback: (uri: URL, ctx: unknown) => Promise<{ contents: Array<{ text: string }> }> }>;
  };
  return JSON.parse((await server._registeredResources[uri]!.readCallback(new URL(uri), {})).contents[0]!.text);
}

/** Every file under the root with the digest of its bytes: what "nothing changed" means. */
async function tree(root: string, folder = ''): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (entry.isDirectory()) Object.assign(out, await tree(root, path));
    else out[path] = entry.isSymbolicLink() ? 'link' : sha256(await readFile(join(root, path)));
  }
  return out;
}

const ST = 'PROGRAM Extra\nVAR\n  a : BOOL;\nEND_VAR\na := NOT a;\nEND_PROGRAM\n';
const IL = 'PROGRAM Lamp\nVAR\n  a : BOOL;\n  q : BOOL;\nEND_VAR\n  LD a\n  ST q\nEND_PROGRAM\n';
const compact = (value: unknown) => JSON.stringify(value);

describe('workspace_check_write: the same check, nothing written (AIX-011)', () => {
  test('checks the five languages, zplc.json, a scenario and a scene, and leaves every byte of the project as it was', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    const late = { ...example('scenario'), id: 'belt-late' };
    const body = await call('workspace_check_write', {
      files: [
        { path: 'src/Extra.st', content: ST },
        { path: 'src/Lamp.il', content: IL },
        { path: 'src/Belt.ld.json', content: compact(example('ld')) },
        { path: 'src/Guard.fbd.json', content: compact(example('fbd')) },
        { path: 'src/Cycle.sfc.json', content: compact(example('sfc')) },
        { path: 'zplc.json', content: compact(MANIFEST) },
        { path: 'tests/late.scenario.json', content: compact(late) },
        { path: 'scene.json', content: compact(example('scene')) },
      ],
    });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    expect(body).toMatchObject({ ok: true, evidenceLevel: 'host-static', dryRun: true, loadable: true, compiled: false });
    // no task runs the four new programs, so the build that passed says nothing of them (R4-25)
    expect((body.notCompiled as Array<{ path: string }>).map((item) => item.path)).toEqual([
      'src/Cycle.sfc.json',
      'src/Extra.st',
      'src/Guard.fbd.json',
      'src/Lamp.il',
      'src/Main.st',
    ]);
    const files = body.files as Array<Record<string, unknown>>;
    expect(files.map((file) => [file.path, file.action])).toEqual([
      ['src/Extra.st', 'create'],
      ['src/Lamp.il', 'create'],
      ['src/Belt.ld.json', 'replace'],
      ['src/Guard.fbd.json', 'create'],
      ['src/Cycle.sfc.json', 'create'],
      ['zplc.json', 'replace'],
      ['tests/late.scenario.json', 'create'],
      ['scene.json', 'create'],
    ]);
    expect(files.map((file) => file.language)).toEqual(['ST', 'IL', 'LD', 'FBD', 'SFC', undefined, undefined, undefined]);
    // a replaced file whose version was named answers its digest
    const belt = sha256(await readFile(join(root, 'src/Belt.ld.json')));
    const known = await call('workspace_check_write', {
      files: [{ path: 'src/Belt.ld.json', content: compact(example('ld')) }],
      expectedBaseSha256: { 'src/Belt.ld.json': belt },
    });
    expect(known).toMatchObject({ ok: true, files: [{ beforeSha256: belt }] });
    expect(body.audit).toMatchObject({ permission: 'project:read' });
    expect(await tree(root)).toEqual(before);
  });

  test('a file that would not load is answered with its place and the accepted values, the same refusal as workspace_write', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const broken = example('ld') as { rungs: Array<{ grid: Array<Array<{ element: { type: string } | null }>> }> };
    broken.rungs[0]!.grid[0]![0]!.element!.type = 'contact';
    const before = await tree(root);
    const files = [{ path: 'src/Belt.ld.json', content: compact(broken) }];
    const checked = await call('workspace_check_write', { files });
    const written = await call('workspace_write', { files });
    for (const body of [checked, written]) {
      expect(body).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED', isError: true });
      const diagnostic = (body.diagnostics as Array<Record<string, unknown>>).find((item) => item.path === 'src/Belt.ld.json')!;
      expect(diagnostic.jsonPath).toBe('rungs[0].grid[0][0].element.type');
      expect(diagnostic.acceptedValues).toContain('contact_no');
      expect(body.nextStep).toContain('workspace_check_write');
    }
    expect(checked.diagnostics).toEqual(written.diagnostics);
    expect(await tree(root)).toEqual(before);
  });
});

describe('workspace_write writes what validates, in the stable form of the editors (AIX-011)', () => {
  test('creates a program in each of the five languages; LD, FBD and SFC in their byte-stable form, ST and IL as sent', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const body = await call('workspace_write', {
      files: [
        { path: 'src/Extra.st', content: ST },
        { path: 'src/Lamp.il', content: IL },
        { path: 'src/Ladder.ld.json', content: compact(example('ld')) },
        { path: 'src/Guard.fbd.json', content: compact(example('fbd')) },
        { path: 'src/Cycle.sfc.json', content: compact(example('sfc')) },
      ],
    });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    expect(body).toMatchObject({ ok: true, evidenceLevel: 'host-static' });
    expect(body.audit).toMatchObject({ permission: 'project:write' });
    expect(await readFile(join(root, 'src/Extra.st'), 'utf8')).toBe(ST);
    expect(await readFile(join(root, 'src/Lamp.il'), 'utf8')).toBe(IL);
    for (const [path, id] of [
      ['src/Ladder.ld.json', 'ld'],
      ['src/Guard.fbd.json', 'fbd'],
      ['src/Cycle.sfc.json', 'sfc'],
    ] as const) {
      const stored = await readFile(join(root, path), 'utf8');
      expect(stored, path).toBe(serializeVisualDocument(JSON.parse(stored)));
      expect(JSON.parse(stored), path).toMatchObject(example(id));
    }
    const written = body.written as Array<Record<string, unknown>>;
    expect(written.map((file) => file.canonicalized)).toEqual([false, false, true, true, true]);
    for (const file of written)
      expect(file.afterSha256, String(file.path)).toBe(fileVersion(String(file.path), await readFile(join(root, String(file.path)))));
  });

  test('replaces zplc.json as Studio writes it, and the project still opens for the read tools', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const changed = { ...MANIFEST, version: '1.1.0' };
    const body = await call('workspace_write', { files: [{ path: 'zplc.json', content: compact(changed) }] });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    const expected = canonicalManifest(changed);
    expect('content' in expected && (await readFile(join(root, 'zplc.json'), 'utf8')) === expected.content).toBe(true);
    const inspected = await call('project_inspect');
    expect(inspected.isError, JSON.stringify(inspected)).toBe(false);
    expect((inspected.summary as { version: string }).version).toBe('1.1.0');
  });

  test('creates a scenario, a scene and a plant map as two-space JSON with a final newline', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const late = { ...example('scenario'), id: 'belt-late' };
    const plant = await call('workspace_write', {
      files: [
        { path: 'scene.json', content: compact(example('scene')) },
        { path: 'plant-map.json', content: compact(example('plant-map')) },
      ],
    });
    expect(plant.isError, JSON.stringify(plant)).toBe(false);
    const scenarios = await call('workspace_write', {
      files: [
        { path: 'tests/late.scenario.json', content: compact(late) },
        { path: 'tests/scene.scenario.json', content: compact(example('scenario', 1)) },
      ],
    });
    expect(scenarios.isError, JSON.stringify(scenarios)).toBe(false);
    expect(await readFile(join(root, 'scene.json'), 'utf8')).toBe(pretty(example('scene')));
    expect(await readFile(join(root, 'plant-map.json'), 'utf8')).toBe(pretty(example('plant-map')));
    expect(await readFile(join(root, 'tests/late.scenario.json'), 'utf8')).toBe(pretty(late));
    expect(await readFile(join(root, 'tests/scene.scenario.json'), 'utf8')).toBe(pretty(example('scenario', 1)));
  });

  test('refuses the whole batch when one file does not validate: the valid file is not written either', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    const body = await call('workspace_write', {
      files: [
        { path: 'src/Extra.st', content: ST },
        { path: 'src/Cycle.sfc.json', content: '{"name": "Cycle"' },
      ],
    });
    expect(body).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED', isError: true });
    expect(await tree(root)).toEqual(before);
  });

  test('a scenario that names a variable the program does not have is refused with the reason, and is not written', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const wrong = { ...example('scenario'), id: 'belt-wrong', events: [{ atMs: 100, set: { 'Belt.Nope': true } }] };
    const body = await call('workspace_write', { files: [{ path: 'tests/wrong.scenario.json', content: compact(wrong) }] });
    expect(body).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED' });
    const diagnostics = body.diagnostics as Array<Record<string, unknown>>;
    expect(diagnostics.some((item) => item.path === 'tests/wrong.scenario.json')).toBe(true);
    await expect(access(join(root, 'tests/wrong.scenario.json'))).rejects.toThrow();
  });

  test('requireCompile refuses a program that does not compile; without it the write lands and the compiler says why', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const broken = 'PROGRAM Main\nVAR x : BOOL; END_VAR\nx := ;\nEND_PROGRAM\n';
    const manifest = { ...MANIFEST, tasks: [{ ...MANIFEST.tasks[0]!, programs: ['Main.st'] }] };
    const strict = await call('workspace_write', {
      files: [
        { path: 'src/Main.st', content: broken },
        { path: 'zplc.json', content: compact(manifest) },
      ],
      requireCompile: true,
    });
    expect(strict).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED' });
    expect(await readFile(join(root, 'src/Main.st'), 'utf8')).not.toBe(broken);
    const loose = await call('workspace_write', { files: [{ path: 'src/Main.st', content: broken }] });
    expect(loose.isError, JSON.stringify(loose)).toBe(false);
    expect(loose.compiled).toBe(false);
    expect((loose.compileDiagnostics as Array<{ path?: string }>).some((item) => item.path === 'src/Main.st')).toBe(true);
    expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(broken);
  });

  test('compiled is true only for what the build compiled: requireCompile refuses a program no task runs (R4-25)', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const stray = { path: 'src/Bad.st', content: 'PROGRAM Bad\nVAR x : BOOL; END_VAR\nx := nope;\nEND_PROGRAM\n' };
    const strict = await call('workspace_write', { files: [stray], requireCompile: true });
    expect(strict).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED' });
    expect(String(strict.cause)).toContain('no task runs it');
    await expect(access(join(root, 'src/Bad.st'))).rejects.toThrow();
    for (const tool of ['workspace_check_write', 'workspace_write'] as const) {
      const loose = await call(tool, { files: [stray] });
      expect(loose, tool).toMatchObject({ ok: true, compiled: false });
      expect(
        (loose.notCompiled as Array<{ path: string }>).map((item) => item.path),
        tool,
      ).toContain('src/Bad.st');
    }
    for (const tool of ['compiler_check', 'compiler_compile'] as const)
      expect(
        ((await call(tool)).notCompiled as Array<{ path: string }>).map((item) => item.path),
        tool,
      ).toContain('src/Bad.st');
    // one block of a file is enough: the other one is used, and its own code is all that was checked (R4-25)
    const block = (name: string, body: string) => `FUNCTION_BLOCK ${name}\nVAR x : BOOL; END_VAR\n${body}\nEND_FUNCTION_BLOCK\n`;
    const main = 'PROGRAM Main\nVAR u : Used; END_VAR\nu();\nEND_PROGRAM\n';
    const both = [...MANIFEST.tasks, { ...MANIFEST.tasks[0]!, name: 'Second', programs: ['Main.st'] }];
    const batch = (spare: string) => [
      { path: 'src/Main.st', content: main },
      { path: 'src/Two.st', content: block('Used', 'x := TRUE;') + spare },
      { path: 'zplc.json', content: compact({ ...MANIFEST, tasks: both }) },
    ];
    expect(await call('workspace_check_write', { files: batch('') })).toMatchObject({ ok: true, compiled: true });
    const half = await call('workspace_check_write', { files: batch(block('Spare', 'x := nope;')) });
    expect(half).toMatchObject({ ok: true, compiled: false });
    const named = (half.notCompiled as Array<{ path: string; line: number; message: string }>).find((item) => item.path === 'src/Two.st');
    expect(named).toMatchObject({ line: 5, message: expect.stringContaining("'Spare'") });
    // with a task of its own in the same batch the compiler reads it, and finds the name
    const tasks = [...MANIFEST.tasks, { ...MANIFEST.tasks[0]!, name: 'Second', programs: ['Bad.st'] }];
    const run = await call('workspace_check_write', { files: [stray, { path: 'zplc.json', content: compact({ ...MANIFEST, tasks }) }] });
    expect(run).toMatchObject({ ok: true, compiled: false });
    expect(compact(run.diagnostics)).toContain('nope');
  });

  test('a project with an empty library folder can be written, and one that starts to list a folder it has', async () => {
    const { root, workspace } = await project(async (root) => {
      await mkdir(join(root, 'lib', 'motors'), { recursive: true });
      await mkdir(join(root, 'more'));
      await writeFile(join(root, 'more', 'kinds.st'), 'TYPE Kind : (Red, Green); END_TYPE\n');
      await writeFile(join(root, 'zplc.json'), pretty({ ...MANIFEST, libraries: ['lib/motors'] }));
    });
    const call = caller(workspace);
    expect(await call('workspace_write', { files: [{ path: 'src/Extra.st', content: ST }] })).toMatchObject({ ok: true });
    const list = (libraries: string[]) => ({ files: [{ path: 'zplc.json', content: compact({ ...MANIFEST, libraries }) }] });
    expect(await call('workspace_write', list(['lib/motors', 'more']))).toMatchObject({ ok: true });
    // a folder that is not there, or a link out of the project, is still refused
    await symlink(tmpdir(), join(root, 'out'));
    for (const missing of ['nothing', 'out'])
      expect(await call('workspace_write', list(['lib/motors', 'more', missing])), missing).toMatchObject({
        ok: false,
        error: 'MCP_VALIDATION_FAILED',
      });
  });

  test('a stale expectedBaseSha256 is MCP_WORKSPACE_CHANGED and nothing is written', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    const body = await call('workspace_write', {
      files: [{ path: 'src/Main.st', content: ST }],
      expectedBaseSha256: { 'src/Main.st': 'a'.repeat(64) },
    });
    expect(body).toMatchObject({ ok: false, error: 'MCP_WORKSPACE_CHANGED' });
    expect(await tree(root)).toEqual(before);
    const fresh = await call('workspace_write', {
      files: [{ path: 'src/Main.st', content: ST }],
      expectedBaseSha256: { 'src/Main.st': before['src/Main.st']! },
    });
    expect(fresh.isError, JSON.stringify(fresh)).toBe(false);
  });

  test('a replacement that does not name the version it read is refused, with the resource that gives it (R4-32)', async () => {
    const { root, workspace } = await project(async (root) => {
      await writeFile(join(root, 'scene.json'), pretty(example('scene')));
      await writeFile(join(root, 'plant-map.json'), pretty(example('plant-map')));
    });
    const call = caller(workspace);
    // the person adds a line after the agent read the program
    const kept = `${await readFile(join(root, 'src/Main.st'), 'utf8')}(* a line of the person *)\n`;
    await writeFile(join(root, 'src/Main.st'), kept);
    const before = await tree(root);
    for (const [path, content, uri] of [
      ['src/Main.st', ST, 'zplc://project/source/Main.st'],
      ['zplc.json', compact(MANIFEST), 'zplc://project/manifest'],
      ['scene.json', compact(example('scene')), 'zplc://project/scene'],
      ['plant-map.json', compact(example('plant-map')), 'zplc://project/plant-map'],
      ['tests/belt.scenario.json', compact(example('scenario')), 'zplc://project/scenario/'],
    ] as const) {
      const body = await call('workspace_write', { files: [{ path, content }], expectedBaseSha256: {} });
      expect(body, path).toMatchObject({ ok: false, error: 'MCP_BASE_REQUIRED', isError: true });
      expect(String(body.nextStep), path).toContain(uri);
      expect(String(body.nextStep), path).toContain('expectedBaseSha256');
      // the digest is not handed out here: it comes with the text, so the text gets read
      expect(JSON.stringify(body), path).not.toContain(before[path]!);
    }
    expect(await tree(root)).toEqual(before);
    // a new file has no version to name
    expect(await call('workspace_write', { files: [{ path: 'src/Fresh.st', content: ST }], expectedBaseSha256: {} })).toMatchObject({
      ok: true,
    });
    // the digest that comes with the text lets the write go on, and the answer gives the one of the next write
    const read = await sourceResource(workspace, 'Main.st');
    const first = await call('workspace_write', {
      files: [{ path: 'src/Main.st', content: ST }],
      expectedBaseSha256: { 'src/Main.st': read.sha256 },
    });
    expect(first).toMatchObject({ ok: true });
    const next = await call('workspace_write', {
      files: [{ path: 'src/Main.st', content: `${ST}\n` }],
      expectedBaseSha256: { 'src/Main.st': (first.written as Array<{ afterSha256: string }>)[0]!.afterSha256 },
    });
    expect(next).toMatchObject({ ok: true });
  });

  test('the check says so too, and does not give the digest of a file that was not named as read (R4-32)', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const files = [{ path: 'src/Main.st', content: ST }];
    const unread = await call('workspace_check_write', { files });
    expect(unread).toMatchObject({ ok: true, files: [{ action: 'replace', readFirst: 'zplc://project/source/Main.st' }] });
    expect(JSON.stringify(unread)).not.toContain(sha256(await readFile(join(root, 'src/Main.st'))));
    expect(await call('workspace_check_write', { files, expectedBaseSha256: { 'src/Main.st': 'a'.repeat(64) } })).toMatchObject({
      ok: false,
      error: 'MCP_WORKSPACE_CHANGED',
    });
  });

  test('a file the person saves while the write is being checked keeps what the person saved (R4-32)', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const late = 'PROGRAM Main\nVAR x : BOOL; END_VAR\nx := TRUE;\nEND_PROGRAM\n';
    const pending = call('workspace_write', { files: [{ path: 'src/Main.st', content: ST }] });
    // the check of the project works on a copy in the temporary folder; the save lands after the write read the file
    __workspaceWriteTestHooks.checked = () => writeFile(join(root, 'src/Main.st'), late);
    expect(await pending).toMatchObject({ ok: false, error: 'MCP_WORKSPACE_CHANGED' });
    expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(late);
  });
});

describe('an agent reads what it may replace, and drops nothing in silence (R4-26)', () => {
  const SAFE = {
    ...MANIFEST,
    safety: { incompatibleOutputs: [['Belt.Up', 'Belt.Down']] },
    communication: { mqtt: { enabled: false, broker: 'b.example' } },
    libraries: ['lib'],
  };
  const safeProject = () =>
    project(async (root) => {
      await mkdir(join(root, 'lib'));
      await writeFile(join(root, 'lib', 'kinds.st'), 'TYPE Kind : (Red, Green); END_TYPE\n');
      await writeFile(join(root, 'zplc.json'), pretty(SAFE));
    });

  test('zplc://project/manifest answers the whole zplc.json with its version', async () => {
    const { root, workspace } = await safeProject();
    const body = await readResource(workspace, 'zplc://project/manifest');
    expect(body).toMatchObject({ ok: true, manifest: { name: 'MCP write', taskCount: 1 } });
    expect(body.file).toEqual(SAFE);
    const saved = await readFile(join(root, 'zplc.json'));
    expect(body.sha256).toBe(fileVersion('zplc.json', saved));
    expect(body.omitted).toBeUndefined();
  });

  test('a field that may hold a credential is named, and its value is not answered', async () => {
    const { root, workspace } = await safeProject();
    const address = 'mqtt://plant:hunter2-secret/w@b.example';
    await writeFile(
      join(root, 'zplc.json'),
      pretty({
        ...SAFE,
        description: 'password: hunter2-secret',
        communication: { mqtt: { enabled: false, broker: address, username: 'hunter2-secret' } },
        network: { wifi: { ssid: 'lab', passphrase: 'hunter2-secret' } },
        custom: { note: 'hunter2-secret' },
      }),
    );
    const body = await readResource(workspace, 'zplc://project/manifest');
    const omitted = ['communication.mqtt.broker', 'communication.mqtt.username', 'custom', 'description', 'network.wifi.passphrase'];
    expect([...(body.omitted as string[])].sort()).toEqual(omitted);
    expect(JSON.stringify(body)).not.toContain('hunter2-secret');
    // written back as it was read, the server puts them back, and says which without their values
    const back = await caller(workspace)('workspace_check_write', { files: [{ path: 'zplc.json', content: compact(body.file) }] });
    expect([...(back.keptInManifest as string[])].sort()).toEqual(omitted);
    expect(JSON.stringify(back)).not.toContain('hunter2-secret');
  });

  test('no tool answers the name of a project that looks like a credential, nor the value of a field in its messages', async () => {
    const tools = [
      'project_inspect',
      'project_validate',
      'compiler_check',
      'compiler_compile',
      'symbols_list',
      'safety_check',
      'tests_run',
      'plant_inspect',
      'scenarios_list',
      'server_self_check',
    ] as const;
    const mark = 'ZZMARK7';
    const saves = [
      { ...MANIFEST, name: `password=${mark}` },
      { ...MANIFEST, io: { outputs: [{ name: 'Lamp', address: '%Q0.0', type: 'BOOL', safe: mark }] } },
    ];
    for (const saved of saves) {
      const { root, workspace } = await project();
      await writeFile(join(root, 'zplc.json'), pretty(saved));
      let named = 0;
      for (const tool of tools) {
        const body = await caller(workspace)(tool);
        expect(JSON.stringify(body), tool).not.toContain(mark);
        const { name } = (body.summary ?? {}) as { name?: string };
        if (name !== undefined) named += 1;
        if (name !== undefined && saved === saves[0]) expect(name, tool).toBe('<name not shown>');
      }
      if (saved === saves[0]) expect(named).toBe(4);
      expect(JSON.stringify(await readResource(workspace, 'zplc://project/manifest'))).not.toContain(mark);
    }
  });

  const HONEST = {
    ...SAFE,
    description: 'Press the key 2 times',
    author: 'Clave de paso',
    communication: {
      mqtt: { enabled: false, broker: 'mqtt://h/', username: 'operator', websocketPath: '/mqtt/token/one' },
      bindings: [
        { name: 'Ring', symbol: 'Belt.Run', type: 'BOOL', description: 'Token ring demo' },
        { name: 'Door', symbol: 'Belt.Late', type: 'BOOL', description: 'Password door: enter 4 digits' },
      ],
    },
    custom: { note: 'mine', deep: [1, 2] },
  };
  /** What the agent read, changed by `change`, and written with the version it read. */
  const rewrite = async (change: (file: typeof HONEST) => unknown, args: Record<string, unknown> = {}, saved: object = HONEST) => {
    const { root, workspace } = await safeProject();
    await writeFile(join(root, 'zplc.json'), pretty(saved));
    const read = await readResource(workspace, 'zplc://project/manifest');
    change(read.file as typeof HONEST);
    const files = [{ path: 'zplc.json', content: compact(read.file) }];
    const body = await caller(workspace)('workspace_write', { files, expectedBaseSha256: { 'zplc.json': read.sha256 as string }, ...args });
    return { body, now: JSON.parse(await readFile(join(root, 'zplc.json'), 'utf8')) as typeof HONEST };
  };

  test('a change of one field keeps every field the agent was not shown, and says so (R4-26)', async () => {
    const { body, now } = await rewrite((file) => (file.tasks[0].interval_ms = 20));
    expect(body, JSON.stringify(body)).toMatchObject({ ok: true });
    expect(now).toEqual({ ...HONEST, tasks: [{ ...HONEST.tasks[0]!, interval_ms: 20 }] });
    expect([...(body.keptInManifest as string[])].sort()).toEqual([
      'author',
      'communication.bindings[0].description',
      'communication.bindings[1].description',
      'communication.mqtt.broker',
      'communication.mqtt.username',
      'communication.mqtt.websocketPath',
      'custom',
      'description',
    ]);
    for (const hidden of ['operator', 'Token ring', 'mine']) expect(JSON.stringify(body)).not.toContain(hidden);
    expect(body.removedFromManifest).toBeUndefined();
  });

  test('a hidden field follows its item when the agent moves it, and goes with an item that goes (R4-26)', async () => {
    const { now, body } = await rewrite((file) => file.communication.bindings.reverse());
    expect(body, JSON.stringify(body)).toMatchObject({ ok: true });
    expect(now.communication.bindings).toEqual([...HONEST.communication.bindings].reverse());
    const removal = { removeFromManifest: ['communication.bindings[Ring]'] };
    const gone = await rewrite((file) => file.communication.bindings.shift(), removal);
    expect(gone.body).toMatchObject({ ok: true, removedFromManifest: ['communication.bindings[Ring]'] });
    expect(gone.now.communication.bindings).toEqual([HONEST.communication.bindings[1]]);
  });

  test('a hidden field goes only when the call names it, and a new value stays and is said (R4-26)', async () => {
    const removed = await rewrite(() => undefined, { removeFromManifest: ['custom', 'communication.mqtt.username'] });
    expect(removed.body).toMatchObject({ ok: true, removedFromManifest: ['communication.mqtt.username', 'custom'] });
    expect(removed.now.custom).toBeUndefined();
    expect(removed.now.communication.mqtt as object).toEqual({ enabled: false, broker: 'mqtt://h/', websocketPath: '/mqtt/token/one' });
    const changed = await rewrite((file) => {
      file.communication.mqtt.broker = 'mqtt://other:1883';
      file.description = 'A new text';
    });
    expect(changed.body).toMatchObject({ ok: true, replacedInManifest: ['communication.mqtt.broker', 'description'] });
    expect(changed.now).toMatchObject({ description: 'A new text', author: 'Clave de paso' });
    expect(changed.now.communication.mqtt.broker).toBe('mqtt://other:1883');
  });

  type Pin = { name: string; address: string; type: string; description?: string };
  const pin = (name: string, place: number, secret: string): Pin => ({
    name,
    address: `%M0.${place}`,
    type: 'BOOL',
    description: `password: ${secret}`,
  });
  /** The pins as they were read, changed by `change` and written; what is on the disk after it, by address. */
  const writePins = async (pins: Pin[], change: (list: Pin[]) => Pin[], names: string[] = []) => {
    const edit = (file: { io?: { virtual: Pin[] } }) => (file.io!.virtual = change(file.io!.virtual));
    const args = names.length > 0 ? { removeFromManifest: names } : {};
    const { body, now } = await rewrite(edit as never, args, { ...SAFE, io: { virtual: pins } });
    const list = (now as unknown as { io: { virtual: Pin[] } }).io.virtual;
    return { body, saved: Object.fromEntries(list.map((item) => [item.address, item.description])) };
  };

  test('a hidden field goes back to its own item or the write is refused, never to another item and never lost (R4-26)', async () => {
    const unique = [pin('a', 0, 'one'), pin('b', 1, 'two'), pin('c', 2, 'three')];
    const twins = [pin('a', 0, 'one'), pin('a', 1, 'two'), pin('c', 2, 'three')];
    const hidden = unique.map((item, index) => ({ ...item, name: `token=${index}abc` }));
    const added = { name: 'z', address: '%M1.0', type: 'BOOL' };
    const all = { '%M0.0': 'password: one', '%M0.1': 'password: two', '%M0.2': 'password: three' };
    const swap = (list: Pin[]) => list.map((item) => ({ ...item, name: { a: 'b', b: 'a' }[item.name] ?? item.name }));
    const written: Array<[string, Pin[], (list: Pin[]) => Pin[]]> = [
      ['untouched', unique, (list) => list],
      ['reversed', unique, (list) => [...list].reverse()],
      ['one added in front', unique, (list) => [added, ...list]],
      ['one added at the end', twins, (list) => [...list, added]],
      ['one repeated at the end', unique, (list) => [...list, { ...list[1]!, address: '%M2.0' }]],
      ['hidden names, one added at the end', hidden, (list) => [...list, added]],
      ['two of one name, untouched', twins, (list) => list],
      ['hidden names, untouched', hidden, (list) => list],
    ];
    for (const [label, pins, change] of written) {
      const { body, saved } = await writePins(pins, change);
      expect(body, label).toMatchObject({ ok: true });
      expect(saved, label).toMatchObject(all);
    }
    const refused: Array<[string, Pin[], (list: Pin[]) => Pin[]]> = [
      ['names exchanged', unique, swap],
      ['one repeated in front', unique, (list) => [{ ...list[1]!, address: '%M2.0' }, ...list]],
      [
        'one renamed, and a new one with its name',
        unique,
        (list) => [{ ...list[0]!, name: 'r0' }, ...list.slice(1), { ...added, name: 'a' }],
      ],
      ['one deleted, and another with its name', unique, (list) => [{ ...added, name: 'a' }, ...list.slice(1)]],
      ['the shown fields of one changed', unique, (list) => list.map((item) => (item.name === 'a' ? { ...item, address: '%M3.0' } : item))],
      ['one renamed', unique, (list) => list.map((item) => (item.name === 'b' ? { ...item, name: 'bb' } : item))],
      ['two of one name, reversed', twins, (list) => [...list].reverse()],
      ['two of one name, the first deleted', twins, (list) => list.slice(1)],
      ['two of one name, one added in front', twins, (list) => [added, ...list]],
      ['two of one name, the first deleted and one added', twins, (list) => [...list.slice(1), added]],
      ['hidden names, reversed', hidden, (list) => [...list].reverse()],
      ['hidden names, the first deleted', hidden, (list) => list.slice(1)],
      ['hidden names, the first deleted and one added', hidden, (list) => [...list.slice(1), added]],
    ];
    for (const [label, pins, change] of refused) {
      const { body, saved } = await writePins(pins, change);
      expect(body, label).toMatchObject({ ok: false, error: 'MCP_MANIFEST_DROPS' });
      expect(String(body.nextStep), label).toContain('new ones at the end');
      expect(saved, label).toEqual(all);
      for (const secret of ['one', 'two', 'three', 'abc']) expect(JSON.stringify(body.dropped), label).not.toContain(secret);
    }
    // a name in removeFromManifest does not turn a new name for an item into the loss of its hidden field
    const renamed = await writePins(unique, (list) => list.map((item) => (item.name === 'b' ? { ...item, name: 'bb' } : item)), [
      'io.virtual[b]',
    ]);
    expect(renamed.body).toMatchObject({ ok: false, error: 'MCP_MANIFEST_DROPS' });
  });

  test('a list of plain values with a hidden one takes additions at the end, and any other change says what to do (R4-26)', async () => {
    const saved = { ...SAFE, build: { entryPoints: ['Main.st', 'pwd=ZZMARK7'] } };
    const send = (change: (list: unknown[]) => unknown[]) =>
      rewrite(
        (file) => {
          const { build } = file as unknown as typeof saved;
          build.entryPoints = change(build.entryPoints) as string[];
        },
        {},
        saved,
      );
    const added = await send((list) => [...list, 'more']);
    expect(added.body).toMatchObject({ ok: true, keptInManifest: ['build.entryPoints[1]'] });
    expect((added.now as unknown as typeof saved).build.entryPoints).toEqual(['Main.st', 'pwd=ZZMARK7', 'more']);
    const moved = await send((list) => ['more', ...list]);
    expect(moved.body).toMatchObject({ error: 'MCP_MANIFEST_DROPS', dropped: ['build.entryPoints[1]'] });
    expect(String(moved.body.nextStep)).toContain('new ones at the end');
    expect(String(moved.body.nextStep)).not.toContain('name of their own');
  });

  test('a parent that becomes a text or null is refused by its own name, and the next step speaks of it and not of a list', async () => {
    for (const other of ['off', null, 3, []]) {
      const { body } = await rewrite((file) => Object.assign(file.communication, { mqtt: other }));
      expect(body, JSON.stringify(other)).toMatchObject({ ok: false, error: 'MCP_MANIFEST_DROPS', dropped: ['communication.mqtt'] });
      expect(String(body.nextStep)).toContain('keep every section');
      expect(String(body.nextStep)).not.toContain('at the end');
    }
  });

  test('removeFromManifest takes a place as omitted names it and as dropped names it (R4-26)', async () => {
    const pins = [pin('a', 0, 'one'), pin('b', 1, 'two')];
    for (const name of ['io.virtual[1].description', 'io.virtual[b].description']) {
      const { body, saved } = await writePins(pins, (list) => list, [name]);
      expect(body, name).toMatchObject({ ok: true, removedFromManifest: ['io.virtual[1].description'] });
      expect(saved, name).toEqual({ '%M0.0': 'password: one', '%M0.1': undefined });
    }
    for (const name of ['io.virtual[1]', 'io.virtual[b]']) {
      const { body, saved } = await writePins(pins, (list) => list.slice(0, 1), [name]);
      expect(body, name).toMatchObject({ ok: true });
      expect(saved, name).toEqual({ '%M0.0': 'password: one' });
    }
  });

  test('no refusal and no list looks inside a hidden place: its name is the one that omitted gives (R4-26)', async () => {
    const mark = 'ZZMARK7';
    const cases: Array<[string, object, object, string]> = [
      ['an object', { notes: { [`k${mark}`]: 1, list: [{ name: `n${mark}` }] } }, { notes: {} }, 'notes'],
      ['a list, one item right', { notes: [mark, 'b'] }, { notes: [mark] }, 'notes'],
      ['a list, one item wrong', { notes: [mark, 'b'] }, { notes: ['other'] }, 'notes'],
      ['a named list', { notes: [{ name: mark }] }, { notes: [{ name: 'q' }] }, 'notes'],
    ];
    for (const [label, saved, sent, place] of cases) {
      const { body } = await rewrite((file) => Object.assign(file, sent), {}, { ...SAFE, ...saved });
      expect(body, label).toMatchObject({ ok: true, replacedInManifest: [place] });
      expect(body.removedFromManifest, label).toBeUndefined();
      if (!JSON.stringify(sent).includes(mark)) expect(JSON.stringify(body), label).not.toContain(mark);
    }
    // the hidden name of a pin: right or wrong, the same refusal
    const answers = await Promise.all(
      [mark, 'WWMARK7'].map(async (guess) => {
        const { body } = await writePins([pin(`pwd ${mark}`, 0, 'x')], (list) => [{ ...list[0]!, name: `pwd ${guess}` }]);
        return { ...body, audit: undefined };
      }),
    );
    expect(answers[0]).toMatchObject({ ok: false, error: 'MCP_MANIFEST_DROPS' });
    expect(answers[1]).toEqual(answers[0]);
    expect(JSON.stringify(answers)).not.toContain(mark);
  });

  test('a check of zplc.json gives neither the mark nor the size of the file, and no refusal gives its size (R4-26)', async () => {
    const { root, workspace } = await safeProject();
    const check = async (file: object, args: Record<string, unknown> = {}) => {
      const body = await caller(workspace)('workspace_check_write', { files: [{ path: 'zplc.json', content: compact(file) }], ...args });
      return { body, entry: (body.files as Array<Record<string, unknown>> | undefined)?.[0] };
    };
    const names = ['communication.mqtt.username'];
    for (const saved of [SAFE, HONEST]) {
      await writeFile(join(root, 'zplc.json'), pretty(saved));
      const { file } = await readResource(workspace, 'zplc://project/manifest');
      const guess = structuredClone(file) as typeof HONEST;
      guess.communication.mqtt.username = 'operator';
      for (const [sent, args] of [
        [file, {}],
        [guess, {}],
        [guess, { removeFromManifest: names }],
        [guess, { removeFromManifest: ['communication'] }],
      ] as const) {
        const { body, entry } = await check(sent as object, args);
        expect(body, JSON.stringify(body)).toMatchObject({ ok: true });
        expect(Object.keys(entry!)).not.toContain('afterSha256');
        expect(Object.keys(entry!)).not.toContain('byteLength');
      }
      const large = await check({ ...(file as object), author: 'x '.repeat(66_000) });
      expect(large.body).toMatchObject({ ok: false });
      expect(JSON.stringify(large.body)).toContain('too large');
      expect(JSON.stringify(large.body)).not.toMatch(/\b13\d{4}\b(?<!131072)/);
    }
    // another file is all shown, so both are given
    const { files } = await caller(workspace)('workspace_check_write', { files: [{ path: 'src/Extra.st', content: ST }] });
    expect(files).toMatchObject([{ byteLength: Buffer.byteLength(ST), afterSha256: sha256(ST) }]);
  });

  test('a check does not confirm a guess of a hidden value: a right one and a wrong one get the same answer (R4-26)', async () => {
    const { root, workspace } = await safeProject();
    await writeFile(join(root, 'zplc.json'), pretty(HONEST));
    const read = await readResource(workspace, 'zplc://project/manifest');
    const answers: unknown[] = [];
    for (const username of ['operator', 'operatox']) {
      const file = structuredClone(read.file) as typeof HONEST;
      file.communication.mqtt.username = username;
      const files = [{ path: 'zplc.json', content: compact(file) }];
      const args = { files, expectedBaseSha256: { 'zplc.json': read.sha256 as string } };
      const body = await caller(workspace)('workspace_check_write', args);
      answers.push({ ...body, audit: undefined });
    }
    expect(answers[0]).toMatchObject({ ok: true, replacedInManifest: ['communication.mqtt.username'] });
    expect(answers[1]).toEqual(answers[0]);
  });

  test('an ordinary text with a colon is written; one with a credential is refused, and the refusal says what to change', async () => {
    for (const description of ['Auth: operator', 'Signature: J. Perez', 'time 10:30@noon', 'Pass: the box leaves']) {
      const { body, now } = await rewrite((file) => (file.description = description), {}, SAFE);
      expect(body, description).toMatchObject({ ok: true });
      expect(now.description).toBe(description);
    }
    for (const description of ['password: swordfish', 'auth=abc', 'sig: Zz9kQ2', 'see mqtt://u:pw@h', 'Pass: hunter2']) {
      const { body } = await rewrite((file) => (file.description = description), {}, SAFE);
      expect(body, description).toMatchObject({ ok: false, error: 'MCP_SENSITIVE_FIELD', fields: ['description'] });
      expect(String(body.nextStep)).toContain('write the text without');
    }
  });

  test('no answer about zplc.json holds a digest that a guess can be tried against outside the server', async () => {
    const { root, workspace } = await safeProject();
    const saved = await readFile(join(root, 'zplc.json'));
    const call = caller(workspace);
    const read = await readResource(workspace, 'zplc://project/manifest');
    const files = [{ path: 'zplc.json', content: pretty({ ...SAFE, name: 'Renamed' }) }];
    const expectedBaseSha256 = { 'zplc.json': read.sha256 as string };
    // the digest of the bytes themselves is not a version of the file: only the one the server gave is
    expect(await call('workspace_write', { files, expectedBaseSha256: { 'zplc.json': sha256(saved) } })).toMatchObject({
      error: 'MCP_WORKSPACE_CHANGED',
    });
    const checked = await call('workspace_check_write', { files, expectedBaseSha256 });
    const written = await call('workspace_write', { files, expectedBaseSha256 });
    expect(written).toMatchObject({ ok: true });
    const plain = [sha256(saved), sha256(await readFile(join(root, 'zplc.json')))];
    for (const answered of [read, checked, written, await readResource(workspace, 'zplc://project/manifest')])
      for (const digest of plain) expect(JSON.stringify(answered)).not.toContain(digest);
    // the answer of the write is the version for the next one
    const [{ afterSha256 }] = written.written as [{ afterSha256: string }];
    expect((await readResource(workspace, 'zplc://project/manifest')).sha256).toBe(afterSha256);
  });

  test('a folder put in the place of the project is not read: every resource refuses with the code alone', async () => {
    const { root, workspace } = await project();
    await rm(root, { recursive: true });
    const other = 'OTHERFOLDER';
    await mkdir(join(root, 'src'), { recursive: true });
    await mkdir(join(root, 'tests'));
    await writeFile(join(root, 'zplc.json'), pretty({ ...MANIFEST, name: other }));
    await writeFile(join(root, 'src', 'Belt.ld.json'), pretty(example('ld')));
    await writeFile(join(root, 'src', 'Main.st'), `PROGRAM Main\nVAR ${other} : BOOL; END_VAR\nEND_PROGRAM\n`);
    await writeFile(join(root, 'tests', 'belt.scenario.json'), pretty(example('scenario')));
    const { id } = example('scenario') as { id: string };
    const server = buildMcpServer(workspace) as unknown as {
      _registeredResources: Record<string, unknown>;
      _registeredResourceTemplates: Record<string, { readCallback: ReadTemplate }>;
    };
    const templates: Record<string, [string, Record<string, string>]> = {
      'project-source': ['zplc://project/source/Main.st', { name: 'Main.st' }],
      'project-scenario': [`zplc://project/scenario/${id}`, { scenarioId: id }],
      'runtime-trace': [`zplc://runtime/trace/${id}`, { scenarioId: id }],
      'runtime-snapshot': [
        `zplc://runtime/snapshot/${id}/0/${'a'.repeat(64)}`,
        { scenarioId: id, cursor: '0', traceSha256: 'a'.repeat(64) },
      ],
    };
    expect(Object.keys(server._registeredResourceTemplates).sort()).toEqual(Object.keys(templates).sort());
    // valid files, and files that do not validate, whose diagnostics would quote them
    for (const scene of [pretty(example('scene')).replace('{', `{\n  "${other}": 1,`), `{ "${other}": `]) {
      await writeFile(join(root, 'scene.json'), scene);
      await writeFile(join(root, 'plant-map.json'), scene);
      const answers: Array<[string, Record<string, unknown>]> = [];
      for (const uri of Object.keys(server._registeredResources)) answers.push([uri, await readResource(workspace, uri)]);
      for (const [name, [uri, variables]] of Object.entries(templates)) {
        const context = { mcpReq: { signal: new AbortController().signal } };
        const read = await server._registeredResourceTemplates[name]!.readCallback(new URL(uri), variables, context);
        answers.push([uri, JSON.parse(read.contents[0]!.text)]);
      }
      for (const [uri, body] of answers) {
        expect(JSON.stringify(body), uri).not.toContain(other);
        // the formats, the topics and the two notes on how to read a run are of the server, and the course is of the person
        if (!/^zplc:\/\/(?:formats|docs|course)\/|^zplc:\/\/runtime\/\w+$/.test(uri))
          expect([uri, body]).toEqual([uri, explained({ ok: false, error: 'MCP_WORKSPACE_CHANGED' })]);
      }
    }
  });

  test('scene.json, plant-map.json, a scenario and a program answer their whole text or JSON with its sha256', async () => {
    const { root, workspace } = await project(async (root) => {
      await writeFile(join(root, 'scene.json'), pretty(example('scene')));
      await writeFile(join(root, 'plant-map.json'), pretty(example('plant-map')));
    });
    for (const [uri, path] of [
      ['zplc://project/scene', 'scene.json'],
      ['zplc://project/plant-map', 'plant-map.json'],
    ] as const) {
      const saved = await readFile(join(root, path), 'utf8');
      expect(await readResource(workspace, uri), uri).toMatchObject({ ok: true, content: saved, sha256: sha256(saved) });
      // a file that does not validate can still be read, to be repaired
      await writeFile(join(root, path), '{ "schemaVersion": ');
      expect(await readResource(workspace, uri), uri).toMatchObject({ ok: false, content: '{ "schemaVersion": ' });
      await writeFile(join(root, path), saved);
    }
    const digest = async (path: string) => sha256(await readFile(join(root, path)));
    expect((await sourceResource(workspace, 'Main.st')).sha256).toBe(await digest('src/Main.st'));
    const { id } = example('scenario') as { id: string };
    expect((await scenarioResource(workspace, id)).sha256).toBe(await digest('tests/belt.scenario.json'));
  });

  test('a replacement that drops the interlocks or another section is refused by name, by the check and by the write', async () => {
    const { root, workspace } = await safeProject();
    const call = caller(workspace);
    const before = await tree(root);
    const files = [{ path: 'zplc.json', content: compact(MANIFEST) }];
    for (const tool of ['workspace_check_write', 'workspace_write'] as const) {
      const body = await call(tool, { files });
      expect(body, tool).toMatchObject({ ok: false, error: 'MCP_MANIFEST_DROPS', isError: true });
      expect(body.dropped).toEqual(['communication', 'libraries', 'safety']);
      expect(String(body.nextStep)).toContain('zplc://project/manifest');
      // naming some of them does not let the rest go
      const some = await call(tool, { files, removeFromManifest: ['communication', 'libraries'] });
      expect(some, tool).toMatchObject({ error: 'MCP_MANIFEST_DROPS', dropped: ['safety'] });
    }
    expect(await tree(root)).toEqual(before);
    const named = await call('workspace_write', { files, removeFromManifest: ['communication', 'libraries', 'safety'] });
    expect(named).toMatchObject({ ok: true, removedFromManifest: ['communication', 'libraries', 'safety'] });
  });

  test('one interlock pair, one nested field or one task is a drop too; a change and an addition are not', async () => {
    const { workspace } = await safeProject();
    const call = caller(workspace);
    const check = async (manifest: unknown) =>
      (await call('workspace_check_write', { files: [{ path: 'zplc.json', content: compact(manifest) }] })) as Body & {
        dropped?: string[];
      };
    const pair = ['Belt.Left', 'Belt.Right'];
    expect((await check({ ...SAFE, safety: { incompatibleOutputs: [pair] } })).dropped).toEqual(['safety.incompatibleOutputs[0]']);
    expect((await check({ ...SAFE, communication: { mqtt: { enabled: false } } })).dropped).toEqual(['communication.mqtt.broker']);
    const renamed = { ...SAFE, tasks: [{ ...MANIFEST.tasks[0]!, name: 'Other' }] };
    expect((await check(renamed)).dropped).toEqual(['tasks[Main]']);
    const kept = {
      ...SAFE,
      version: '1.2.0',
      safety: { incompatibleOutputs: [pair, ['Belt.Down', 'Belt.Up']] },
      tasks: [
        { ...MANIFEST.tasks[0]!, interval_ms: 20 },
        { ...MANIFEST.tasks[0]!, name: 'Second', programs: ['Main.st'] },
      ],
    };
    expect(await check(kept)).toMatchObject({ ok: true });
  });
});

describe('a write stays inside the workspace (AIX-011, plan-aix §4.2)', () => {
  test('refuses "..", an absolute path, a drive, a backslash, and every path outside the allowed surfaces', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    for (const path of [
      '../evil.st',
      'src/../zplc.json',
      'src/./Main.st',
      '/etc/evil.st',
      join(root, 'src', 'Abs.st'),
      'C:/evil.st',
      'src\\Evil.st',
      'README.md',
      '.git/config',
      'boards.json',
      'src/sub/Deep.st',
      'src/.hidden.st',
      'tests/plain.json',
      'specs/note.st',
      'src/belt.ld.json',
    ]) {
      for (const tool of ['workspace_check_write', 'workspace_write'] as const) {
        const body = await call(tool, { files: [{ path, content: ST }] });
        expect(body.error, `${tool} ${path}`).toBe('MCP_PATH_FORBIDDEN');
        expect(String(body.nextStep)).toContain('src/');
      }
    }
    expect(await tree(root)).toEqual(before);
  });

  test('refuses a Windows device name and a stream name on every platform: COM1 is a serial port (rule 8)', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    const devices = ['src/COM1.st', 'src/com9.il', 'src/CON.st', 'src/nul.ld.json', 'src/Aux.st', 'tests/LPT1.scenario.json'];
    for (const path of [...devices, 'src/a.st:b.st']) {
      for (const tool of ['workspace_check_write', 'workspace_write'] as const) {
        const body = await call(tool, { files: [{ path, content: ST }] });
        expect(body.error, `${tool} ${path}`).toBe('MCP_PATH_FORBIDDEN');
      }
    }
    expect(await tree(root)).toEqual(before);
  });

  test('refuses a target that is a symbolic link, and the file it points to keeps its bytes', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'zplc-mcp-outside-'));
    temporary.push(outside);
    await writeFile(join(outside, 'secret.st'), 'outside');
    const { root, workspace } = await project((root) => symlink(join(outside, 'secret.st'), join(root, 'scene.json')));
    // a link in src after opening: the reader refuses a project with one, and an entry of src leaves the root's identity alone
    await symlink(join(outside, 'secret.st'), join(root, 'src', 'Link.st'));
    const call = caller(workspace);
    for (const path of ['src/Link.st', 'scene.json']) {
      const body = await call('workspace_write', {
        files: [{ path, content: path === 'scene.json' ? compact(example('scene')) : ST }],
      });
      expect(body.error, path).toBe('MCP_PATH_FORBIDDEN');
    }
    expect(await readFile(join(outside, 'secret.st'), 'utf8')).toBe('outside');
  });

  test('refuses a target under a symlinked folder, and writes nothing where the link leads', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'zplc-mcp-outside-'));
    temporary.push(outside);
    const { workspace } = await project(async (root) => {
      await rm(join(root, 'tests'), { recursive: true });
      await symlink(outside, join(root, 'tests'));
    });
    const call = caller(workspace);
    const body = await call('workspace_write', {
      files: [{ path: 'tests/late.scenario.json', content: compact({ ...example('scenario'), id: 'late' }) }],
    });
    expect(body.error).toBe('MCP_PATH_FORBIDDEN');
    expect(await readdir(outside)).toEqual([]);
  });

  test('refuses a credential in zplc.json with the field named and never its value (IDE-030)', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const before = await tree(root);
    const leaking = { ...MANIFEST, network: { wifi: { ssid: 'plant', password: 'hunter2-secret' } } };
    for (const tool of ['workspace_check_write', 'workspace_write'] as const) {
      const body = await call(tool, { files: [{ path: 'zplc.json', content: compact(leaking) }] });
      expect(body).toMatchObject({ ok: false, error: 'MCP_SENSITIVE_FIELD', isError: true });
      expect(body.validValues ?? body.fields).toBeDefined();
      expect(JSON.stringify(body)).toContain('network.wifi.password');
      expect(JSON.stringify(body)).not.toContain('hunter2-secret');
    }
    expect(await tree(root)).toEqual(before);
  });
});

describe('the commit protocol: a temporary file and a rename per file (plan-aix §4.3, Stage 3)', () => {
  test.skipIf(process.platform === 'win32')('a replaced file keeps its mode; a new file gets 0o666 minus the umask', async () => {
    const { root, workspace } = await project();
    await chmod(join(root, 'src/Main.st'), 0o644);
    await chmod(join(root, 'src/Belt.ld.json'), 0o640);
    const call = caller(workspace);
    const body = await call('workspace_write', {
      files: [
        { path: 'src/Main.st', content: ST },
        { path: 'src/Belt.ld.json', content: compact(example('ld')) },
        { path: 'src/Fresh.st', content: ST },
      ],
    });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    const mode = async (path: string) => (await stat(join(root, path))).mode & 0o7777;
    expect(await mode('src/Main.st')).toBe(0o644);
    expect(await mode('src/Belt.ld.json')).toBe(0o640);
    const mask = process.umask();
    expect(await mode('src/Fresh.st')).toBe(0o666 & ~mask);
  });

  test('replaces a program and a scenario in one batch: new bytes, no temporary file left, still writable', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const scenario = { ...example('scenario'), durationMs: 1500 };
    const body = await call('workspace_write', {
      files: [
        { path: 'src/Main.st', content: ST },
        { path: 'tests/belt.scenario.json', content: compact(scenario) },
      ],
    });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(ST);
    expect(await readFile(join(root, 'tests/belt.scenario.json'), 'utf8')).toBe(pretty(scenario));
    for (const folder of ['', 'src', 'tests'])
      expect(
        (await readdir(join(root, folder))).filter((name) => name.endsWith('.tmp')),
        folder,
      ).toEqual([]);
    await access(join(root, 'src/Main.st'), constants.W_OK);
    await access(join(root, 'tests/belt.scenario.json'), constants.W_OK);
  });

  test('a target held open for reading is replaced, or the write fails cleanly with the old bytes', async () => {
    const { root, workspace } = await project();
    const call = caller(workspace);
    const old = await readFile(join(root, 'src/Main.st'), 'utf8');
    const handle = await open(join(root, 'src/Main.st'), 'r');
    let body: Body;
    try {
      body = await call('workspace_write', { files: [{ path: 'src/Main.st', content: ST }] });
    } finally {
      await handle.close();
    }
    if (body.isError) {
      expect(body.error).toBe('MCP_INTERNAL_ERROR');
      expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(old);
    } else expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(ST);
    expect((await readdir(join(root, 'src'))).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });

  test('a failure of the second rename of three restores the first file and its mode, and leaves the third untouched', async () => {
    const { root, workspace } = await project();
    if (process.platform !== 'win32') await chmod(join(root, 'src/Main.st'), 0o640);
    const before = await tree(root);
    const mainMode = (await stat(join(root, 'src/Main.st'))).mode & 0o7777;
    let renames = 0;
    __workspaceWriteTestHooks.rename = async () => {
      renames += 1;
      if (renames === 2) throw Object.assign(new Error('forced'), { code: 'EIO' });
    };
    const call = caller(workspace);
    const body = await call('workspace_write', {
      files: [
        { path: 'src/Main.st', content: ST },
        { path: 'src/Extra.st', content: ST },
        { path: 'tests/belt.scenario.json', content: compact({ ...example('scenario'), durationMs: 1500 }) },
      ],
    });
    expect(body).toMatchObject({ ok: false, error: 'MCP_INTERNAL_ERROR', isError: true });
    expect(await tree(root)).toEqual(before);
    expect((await stat(join(root, 'src/Main.st'))).mode & 0o7777).toBe(mainMode);
  });
});

describe('a lesson workspace with solutions hidden (D-32, AIX-002)', () => {
  const LESSON = LESSON_INDEX.lessons[0]!.id;
  async function lesson(policy: string | undefined, withUserData = true): Promise<{ root: string; workspace: McpWorkspace }> {
    const userData = await mkdtemp(join(tmpdir(), 'zplc-mcp-write-lesson-'));
    temporary.push(userData);
    const root = join(userData, 'learn-workspaces', LESSON);
    await mkdir(join(root, 'src'), { recursive: true });
    await writeFile(join(root, 'zplc.json'), JSON.stringify({ ...MANIFEST, tasks: [{ ...MANIFEST.tasks[0]!, programs: ['Main.st'] }] }));
    await writeFile(join(root, 'src', 'Main.st'), 'PROGRAM Main\nVAR x : BOOL; END_VAR\nEND_PROGRAM\n');
    if (policy !== undefined) await writeFile(join(userData, LEARN_POLICY_FILENAME), policy);
    const workspace = await openMcpWorkspace(root);
    expect(workspace).toBeDefined();
    const data = withUserData ? await openMcpUserData(userData) : undefined;
    return { root, workspace: { ...workspace!, ...(data ? { userData: data } : {}) } };
  }

  test('workspace_write is refused while solutions are hidden, failing closed; workspace_check_write still checks', async () => {
    for (const [policy, withUserData] of [
      [JSON.stringify({ hideSolutions: true }), true],
      [undefined, true],
      ['{', true],
      [JSON.stringify({ hideSolutions: false }), false],
    ] as const) {
      const { root, workspace } = await lesson(policy, withUserData);
      const call = caller(workspace);
      const before = await tree(root);
      const body = await call('workspace_write', { files: [{ path: 'src/Main.st', content: ST }] });
      expect(body.error, String(policy)).toBe('MCP_SOLUTIONS_HIDDEN');
      expect(await tree(root)).toEqual(before);
      const checked = await call('workspace_check_write', { files: [{ path: 'src/Main.st', content: ST }] });
      expect(checked.isError, JSON.stringify(checked)).toBe(false);
    }
  });

  test('with hideSolutions false in --user-data the write lands', async () => {
    const { root, workspace } = await lesson(JSON.stringify({ hideSolutions: false }));
    const body = await caller(workspace)('workspace_write', { files: [{ path: 'src/Main.st', content: ST }] });
    expect(body.isError, JSON.stringify(body)).toBe(false);
    expect(await readFile(join(root, 'src/Main.st'), 'utf8')).toBe(ST);
  });
});

describe('the two tools touch no device (AGENTS.md rule 8) and the read tools answer as before', () => {
  async function registeredTools(workspace: McpWorkspace) {
    const tools: Array<{
      name: string;
      inputSchema: { safeParse: (value: unknown) => { success: boolean } };
      annotations: Record<string, unknown>;
    }> = [];
    const proto = McpServer.prototype as unknown as Record<string, (...args: unknown[]) => unknown>;
    const registerTool = proto.registerTool;
    proto.registerTool = function (this: unknown, name: string, config: (typeof tools)[number], callback: unknown) {
      tools.push({ name, inputSchema: config.inputSchema, annotations: config.annotations });
      return registerTool.call(this, name, config, callback);
    } as never;
    try {
      buildMcpServer(workspace);
    } finally {
      proto.registerTool = registerTool;
    }
    return tools.filter((tool) => tool.name.startsWith('workspace_'));
  }

  test('each refuses a device, port or session argument, at the top and inside a file; only workspace_write is destructive', async () => {
    const { workspace } = await project();
    const tools = await registeredTools(workspace);
    expect(tools.map((tool) => tool.name)).toEqual(['workspace_check_write', 'workspace_write']);
    const file = { path: 'src/Main.st', content: ST };
    for (const tool of tools) {
      expect(tool.inputSchema.safeParse({ files: [file] }).success, tool.name).toBe(true);
      for (const extra of [
        'port',
        'serialPort',
        'device',
        'baud',
        'host',
        'address',
        'session',
        'studioSession',
        'deploy',
        'flash',
        'force',
        'command',
        'shell',
        'boardRun',
        'boardStop',
        'plantIo',
        'mirror',
      ]) {
        expect(tool.inputSchema.safeParse({ files: [file], [extra]: 'x' }).success, `${tool.name} took ${extra}`).toBe(false);
        expect(tool.inputSchema.safeParse({ files: [{ ...file, [extra]: 'x' }] }).success, `${tool.name} file took ${extra}`).toBe(false);
      }
      expect(tool.inputSchema.safeParse({ files: [] }).success).toBe(false);
      expect(
        tool.inputSchema.safeParse({ files: Array.from({ length: 9 }, (_, index) => ({ ...file, path: `src/F${index}.st` })) }).success,
      ).toBe(false);
    }
    expect(
      tools.map((tool) => [tool.name, tool.annotations.readOnlyHint, tool.annotations.destructiveHint, tool.annotations.openWorldHint]),
    ).toEqual([
      ['workspace_check_write', true, false, false],
      ['workspace_write', false, true, false],
    ]);
  });

  test('project_inspect answers the same summary and evidence before and after a check and a write of an unrelated file', async () => {
    const { workspace } = await project();
    const call = caller(workspace);
    const first = await call('project_inspect');
    await call('workspace_check_write', { files: [{ path: 'src/Extra.st', content: ST }] });
    const second = await call('project_inspect');
    await call('workspace_write', {
      files: [{ path: 'tests/late.scenario.json', content: compact({ ...example('scenario'), id: 'late' }) }],
    });
    const third = await call('project_inspect');
    for (const body of [second, third]) {
      expect(body.isError).toBe(false);
      expect(body.summary).toEqual(first.summary);
      expect(body.evidence).toEqual(first.evidence);
      expect(body.evidenceLevel).toBe(first.evidenceLevel);
    }
  });
});
