import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { hardwareGradeRecordOf } from '../learn/hardwareCheck';
import { cp, mkdtemp, mkdir, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZPLC_CONSTANTS } from '@zplc/compiler';
import { afterEach, describe, expect, test } from 'bun:test';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { alternativePairs } from '../learn/lessonSiblings';
import { parseMcpWorkspaceArgument } from './index';
import {
  MCP_RESOURCE_URIS,
  MCP_SERVER_VERSION,
  MCP_TOOL_NAMES,
  courseProgressResource,
  createMcpDispatcher,
  openMcpRepository,
  openMcpUserData,
  openMcpWorkspace,
  programsResource,
  projectResource,
  sourceResource,
  toMcpToolResult,
  type McpOperations,
} from './server';
import { opaqueMark } from './fileVersion';

const temporary: string[] = [];
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'zplc-mcp-test-'));
  temporary.push(root);
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'tests'));
  await writeFile(
    join(root, 'zplc.json'),
    JSON.stringify({
      schemaVersion: 2,
      name: 'MCP test',
      version: '1.0.0',
      target: { board: 'posix' },
      tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }],
    }),
  );
  await writeFile(join(root, 'src', 'Main.st'), 'PROGRAM Main\nEND_PROGRAM\n');
  await writeFile(join(root, 'tests', 'smoke.scenario.json'), JSON.stringify({ id: 'smoke', duration: '10ms', expect: [] }));
  return root;
}
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const hash = 'a'.repeat(64);
function evidence(operation: string, outcome: 'passed' | 'failed' = 'passed') {
  const artifacts =
    outcome === 'failed'
      ? []
      : operation === 'check' || operation === 'compile'
        ? [{ kind: 'zplc', sha256: hash, byteLength: 1 }]
        : operation === 'test' || operation === 'scenario-run'
          ? [
              { kind: 'zplc', sha256: hash, byteLength: 1 },
              { kind: 'trace', sha256: hash, byteLength: 1 },
            ]
          : [];
  return { schemaVersion: 1, operation, outcome, diagnostics: [], artifacts };
}
const inspectSummary = {
  schemaVersion: 2,
  sourceSchemaVersion: 2,
  migrated: false,
  name: 'safe',
  version: '1.0.0',
  taskCount: 1,
  sources: [{ name: 'Main.st', language: 'ST' }],
};
const validateSummary = { name: 'safe', taskCount: 1 };
const compilerSummary = { name: 'safe', version: '1.0.0', taskCount: 1, codeSize: 1 };
const testSummary = { backend: 'native-posix', mode: 'logical-cyclic-task-set-scan', scenarios: [] };
function operations(overrides: Partial<McpOperations> = {}): McpOperations {
  return {
    projectInspect: async () => ({ ok: true as const, summary: inspectSummary, evidence: evidence('inspect') }),
    projectValidate: async () => ({ ok: true as const, summary: validateSummary, evidence: evidence('validate') }),
    compilerCheck: async () => ({ ok: true as const, summary: compilerSummary, evidence: evidence('check') }),
    compilerCompile: async () => ({ ok: true as const, summary: compilerSummary, evidence: evidence('compile') }),
    symbolsList: async () => ({ ok: true as const, summary: { symbols: [] }, evidence: evidence('symbols-list') }),
    safetyCheck: async () => ({
      ok: true as const,
      summary: { configured: false, declared: [], covered: [], uncovered: [] },
      evidence: evidence('safety-check'),
    }),
    testsRun: async () => ({ ok: true as const, summary: testSummary, evidence: evidence('test') }),
    scenarioRun: async () => ({ ok: true as const, summary: testSummary, evidence: evidence('scenario-run') }),
    boardsList: async () => ({ ok: true as const, summary: { boards: [] }, evidence: evidence('boards-list') }),
    toolchainInspect: async () => ({
      ok: true as const,
      summary: { scope: 'local-firmware-build-prerequisites', ready: false, checks: [], boards: [] },
      evidence: evidence('toolchain-inspect'),
    }),
    firmwareBuild: async () => ({ ok: false as const, evidence: evidence('firmware-build', 'failed') }),
    ...overrides,
  };
}

describe('local MCP adapter', () => {
  test('exposes only the fixed safe tool allowlist', () => {
    expect(MCP_SERVER_VERSION).toBe('2.0.1');
    expect(MCP_TOOL_NAMES).toEqual([
      'project_inspect',
      'project_validate',
      'compiler_check',
      'compiler_compile',
      'symbols_list',
      'safety_check',
      'tests_run',
      'scenario_run',
      'simulation_start',
      'simulation_step',
      'runtime_snapshot',
      'trace_get',
      'boards_list',
      'toolchain_inspect',
      'firmware_build',
      'plant_inspect',
      'scenarios_list',
      'server_self_check',
      'workspace_check_write',
      'workspace_write',
      'debug_session_start',
      'debug_session_stop',
      'debug_set_inputs',
      'debug_breakpoints',
      'debug_step',
      'debug_inspect',
    ]);
    expect(MCP_RESOURCE_URIS).toEqual([
      'zplc://project/manifest',
      'zplc://project/programs',
      'zplc://project/symbols',
      'zplc://project/io-map',
      'zplc://project/diagnostics',
      'zplc://target/capabilities',
      'zplc://runtime/trace',
      'zplc://runtime/snapshot',
      'zplc://course/progress',
      'zplc://docs/evidence',
      'zplc://docs/safety',
      'zplc://docs/testing',
      'zplc://project/scene',
      'zplc://project/plant-map',
      'zplc://project/scenarios',
      'zplc://lesson/current',
      'zplc://formats/ld',
      'zplc://formats/fbd',
      'zplc://formats/sfc',
      'zplc://formats/scene',
      'zplc://formats/plant-map',
      'zplc://formats/scenario',
    ]);
    // debug_session_stop stops a private debug session the server started for the agent, never a program a person runs (AIX-014)
    expect(
      MCP_TOOL_NAMES.filter((name) =>
        ['flash', 'deploy', 'force', 'stop', 'serial', 'shell'].some((forbidden) => name.includes(forbidden)),
      ),
    ).toEqual(['debug_session_stop']);
    // the only tools that write are the two of project files (AIX-011)
    expect(MCP_TOOL_NAMES.filter((name) => name.includes('write'))).toEqual(['workspace_check_write', 'workspace_write']);
  });

  test(
    "has no tool that sets a simulation input or writes memory: the faceplate is the person's control, not the agent's (LRN-017, " +
      'AGENTS rule 8)',
    () => {
      // the one exception is the private debugger (AIX-014, plan-aix §2.1a): it sets the inputs of a simulation the server
      // started for the agent alone, never of the person's simulation or a device, and never by raw address
      expect(MCP_TOOL_NAMES.filter((name) => /input|memory|poke|faceplate|hold|press/.test(name))).toEqual(['debug_set_inputs']);
    },
  );

  test('accepts exactly one explicit workspace option and no extra CLI surface', () => {
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe'])).toEqual({ workspace: '/safe' });
    expect(parseMcpWorkspaceArgument(['--workspace=/safe'])).toEqual({ workspace: '/safe' });
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe', '--repository', '/repo'])).toEqual({
      workspace: '/safe',
      repository: '/repo',
    });
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe', '--user-data', '/user-data'])).toEqual({
      workspace: '/safe',
      userData: '/user-data',
    });
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe', '--workspace', '/other'])).toBeUndefined();
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe', '--other'])).toBeUndefined();
    expect(parseMcpWorkspaceArgument(['--workspace'])).toBeUndefined();
    expect(parseMcpWorkspaceArgument(['--workspace', '/safe', '--user-data', '/one', '--user-data', '/two'])).toBeUndefined();
  });

  test('rejects relative, symlink, and invalid workspace roots', async () => {
    const root = await workspace();
    const link = `${root}-link`;
    temporary.push(link);
    await symlink(root, link);
    expect(await openMcpWorkspace('relative')).toBeUndefined();
    expect(await openMcpWorkspace(link)).toBeUndefined();
    const invalid = await mkdtemp(join(tmpdir(), 'zplc-mcp-invalid-'));
    temporary.push(invalid);
    expect(await openMcpWorkspace(invalid)).toBeUndefined();
    expect(await openMcpWorkspace(root)).toBeDefined();
  });

  test('projects explicit current Learn progress and fails closed for malformed or linked data', async () => {
    const root = await workspace();
    const userData = await mkdtemp(join(tmpdir(), 'zplc-mcp-user-data-'));
    temporary.push(userData);
    const bound = await openMcpWorkspace(root);
    const user = await openMcpUserData(userData);
    expect(bound).toBeDefined();
    expect(user).toBeDefined();
    if (!bound || !user) return;
    const progress = (extra: Record<string, unknown> = {}) => ({
      ok: true,
      schemaVersion: 1,
      mastered: [],
      completed: 0,
      total: LESSON_INDEX.lessons.length - alternativePairs(LESSON_INDEX).length,
      ...extra,
    });
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual(progress());
    // The file of the first release is read as it is: migrated in memory, never written back.
    await writeFile(join(userData, 'zplc-learn-mastery.v1.json'), '{"schemaVersion":1,"mastered":["motor-start-stop-safe"]}');
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual(
      progress({ mastered: ['motor-start-stop-safe'], completed: 1 }),
    );
    expect(await readdir(userData)).toEqual(['zplc-learn-mastery.v1.json']);
    // A lesson this build does not know is kept inert: it is not reported and it is not an error.
    await writeFile(join(userData, 'zplc-learn-mastery.v1.json'), '{"schemaVersion":1,"mastered":["a-lesson-of-a-newer-build"]}');
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual(progress());
    await writeFile(join(userData, 'zplc-learn-mastery.v1.json'), '{"schemaVersion":1,"mastered":["Not A Lesson Id"]}');
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    // The current file wins over the file of the first release. Mastered lessons come in course order, where the scan cycle now
    // comes before the edge counter.
    const lesson = { state: 'passed', grade: null, passedAt: null, startedAt: null, hintsShown: [], solutionShown: false };
    await writeFile(
      join(userData, 'zplc-learn-progress.v2.json'),
      JSON.stringify({ schemaVersion: 3, last: null, lessons: { 'edge-counter-pulses': lesson, 'scan-cycle-one-scan-memory': lesson } }),
    );
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual(
      progress({ mastered: ['scan-cycle-one-scan-memory', 'edge-counter-pulses'], completed: 2 }),
    );
    // LRN-024: a hardware-only lesson is passed by its passing hardware check, as the course counts it; a hardware run of a
    // lesson that has a simulation track does not pass it.
    const hardwareRun = (lessonId: string) =>
      hardwareGradeRecordOf({
        lessonId,
        lessonVersion: 1,
        scenario: {
          schemaVersion: 1,
          id: 'S',
          tickMs: 10,
          durationMs: 10,
          events: [],
          expectations: [{ kind: 'AT', atMs: 0, condition: { Led: true } }],
        },
        scenarioSha256: 'b'.repeat(64),
        programSha256: 'c'.repeat(64),
        runtimeVersion: '2.0.0',
        time: new Date('2026-10-20T10:00:00.000Z'),
        trace: [{ atMs: 0, values: { Led: true } }],
        traceSha256: 'd'.repeat(64),
        tolerances: { timeMs: 20, analogPercent: 5 },
      });
    const onBoard = (lessonId: string) => ({
      state: 'in-progress',
      grade: null,
      passedAt: null,
      startedAt: null,
      hintsShown: [],
      solutionShown: false,
      hardware: hardwareRun(lessonId),
    });
    await writeFile(
      join(userData, 'zplc-learn-progress.v2.json'),
      JSON.stringify({
        schemaVersion: 4,
        last: null,
        lessons: { 'verify-my-board': onBoard('verify-my-board'), 'blink-structured-text': onBoard('blink-structured-text') },
      }),
    );
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual(
      progress({ mastered: ['verify-my-board'], completed: 1 }),
    );
    await writeFile(join(userData, 'zplc-learn-progress.v2.json'), '{"schemaVersion":2,"last":null,"lessons":{"x":{}}}');
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    await rm(join(userData, 'zplc-learn-progress.v2.json'));
    await rm(join(userData, 'zplc-learn-mastery.v1.json'));
    await symlink('/etc/passwd', join(userData, 'zplc-learn-mastery.v1.json'));
    await expect(courseProgressResource({ ...bound, userData: user })).resolves.toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
  });

  test(
    'cannot mark a lesson passed: no tool takes a lesson or progress, and no tool or resource read changes the progress files ' +
      '(LRN-034)',
    async () => {
      const root = await workspace();
      const userData = await mkdtemp(join(tmpdir(), 'zplc-mcp-user-data-'));
      temporary.push(userData);
      const progressText = JSON.stringify({
        schemaVersion: 2,
        last: null,
        lessons: {
          'edge-counter-pulses': { state: 'passed', grade: null, passedAt: null, startedAt: null, hintsUsed: 0, solutionShown: false },
        },
      });
      await writeFile(join(userData, 'zplc-learn-progress.v2.json'), progressText);
      await writeFile(join(userData, 'zplc-learn-mastery.v1.json'), '{"schemaVersion":1,"mastered":["motor-start-stop-safe"]}');
      const bound = await openMcpWorkspace(root);
      const user = await openMcpUserData(userData);
      expect(bound).toBeDefined();
      expect(user).toBeDefined();
      if (!bound || !user) return;
      const withUserData = { ...bound, userData: user };
      const snapshot = async () =>
        Object.fromEntries(
          await Promise.all((await readdir(userData)).sort().map(async (name) => [name, await readFile(join(userData, name), 'utf8')])),
        );
      const before = await snapshot();
      const dispatcher = createMcpDispatcher(withUserData, operations());
      const signal = new AbortController().signal;
      const argumentsOf: Record<string, Record<string, unknown>> = {
        scenario_run: { scenarioId: 'smoke' },
        simulation_start: { scenarioId: 'smoke' },
        trace_get: { scenarioId: 'smoke' },
        simulation_step: { scenarioId: 'smoke', cursor: 0, traceSha256: hash },
        runtime_snapshot: { scenarioId: 'smoke', cursor: 0, traceSha256: hash },
      };
      for (const tool of MCP_TOOL_NAMES.filter((name) => name !== 'firmware_build')) {
        await dispatcher(tool, argumentsOf[tool] ?? {}, signal);
        // A tool refuses an argument that names a lesson, so a client cannot pass one in.
        expect(await dispatcher(tool, { lessonId: 'edge-counter-pulses', passed: true }, signal)).toMatchObject({
          isError: true,
          structuredContent: { error: 'MCP_INVALID_ARGUMENTS' },
        });
      }
      expect(MCP_TOOL_NAMES.filter((name) => /lesson|learn|progress|course|mastery|grade/i.test(name))).toEqual([]);
      for (let read = 0; read < 3; read += 1) await courseProgressResource(withUserData);
      expect(await snapshot()).toEqual(before);
    },
  );

  test(
    'cannot produce a hardware grade: no tool takes a trace, a track or a board, no answer is a grade record, and a hardware run is ' +
      'no pass (LRN-024, LRN-034)',
    async () => {
      const root = await workspace();
      const userData = await mkdtemp(join(tmpdir(), 'zplc-mcp-user-data-'));
      temporary.push(userData);
      const hardware = {
        schemaVersion: 1,
        lessonId: 'edge-counter-pulses',
        lessonVersion: 1,
        track: 'hardware',
        scenarioId: 'S',
        scenarioSha256: hash,
        programSha256: hash,
        runtimeVersion: '2.0.0',
        time: '2026-10-20T10:00:00.000Z',
        result: 'passed',
        assertions: { total: 1, passed: 1 },
        failedAssertions: [],
      };
      const lesson = {
        state: 'in-progress',
        grade: null,
        passedAt: null,
        startedAt: '2026-10-20T10:00:00.000Z',
        hintsShown: [],
        solutionShown: false,
        hardware,
      };
      await writeFile(
        join(userData, 'zplc-learn-progress.v2.json'),
        JSON.stringify({ schemaVersion: 4, last: null, lessons: { 'edge-counter-pulses': lesson } }),
      );
      const bound = await openMcpWorkspace(root);
      const user = await openMcpUserData(userData);
      expect(bound).toBeDefined();
      expect(user).toBeDefined();
      if (!bound || !user) return;
      const withUserData = { ...bound, userData: user };
      const snapshot = async () =>
        Object.fromEntries(
          await Promise.all((await readdir(userData)).sort().map(async (name) => [name, await readFile(join(userData, name), 'utf8')])),
        );
      const before = await snapshot();
      const dispatcher = createMcpDispatcher(withUserData, operations());
      const signal = new AbortController().signal;
      const argumentsOf: Record<string, Record<string, unknown>> = {
        scenario_run: { scenarioId: 'smoke' },
        simulation_start: { scenarioId: 'smoke' },
        trace_get: { scenarioId: 'smoke' },
        simulation_step: { scenarioId: 'smoke', cursor: 0, traceSha256: hash },
        runtime_snapshot: { scenarioId: 'smoke', cursor: 0, traceSha256: hash },
      };
      // A grade record is any object with a track and a scenario hash; no answer of any tool holds one.
      const holdsGrade = (value: unknown): boolean =>
        typeof value === 'object' &&
        value !== null &&
        (('track' in value && 'scenarioSha256' in value) || Object.values(value).some(holdsGrade));
      for (const tool of MCP_TOOL_NAMES.filter((name) => name !== 'firmware_build')) {
        expect(holdsGrade(await dispatcher(tool, argumentsOf[tool] ?? {}, signal))).toBe(false);
        expect(
          await dispatcher(
            tool,
            { ...argumentsOf[tool], track: 'hardware', board: 'rpi-pico-rp2040', trace: [{ atMs: 0, values: { Lamp: true } }] },
            signal,
          ),
        ).toMatchObject({ isError: true, structuredContent: { error: 'MCP_INVALID_ARGUMENTS' } });
      }
      expect(MCP_TOOL_NAMES.filter((name) => /hardware|grade|track|record|board_check|lesson/i.test(name))).toEqual([]);
      // The course resource reads the hardware run and does not count it as a pass.
      expect(await courseProgressResource(withUserData)).toMatchObject({ ok: true, mastered: [], completed: 0 });
      expect(await snapshot()).toEqual(before);
    },
  );

  test('serializes only public data and rejects accessors, buffers, prototypes, symbols, and oversize results', () => {
    const root = '/not-for-output';
    const source = 'secret source';
    const value: Record<string, unknown> = { ok: true, summary: compilerSummary, evidence: evidence('compile'), root, source };
    Object.defineProperty(value, 'bytes', { value: Buffer.from('private'), enumerable: false });
    Object.defineProperty(value, 'leak', {
      enumerable: true,
      get: () => {
        throw new Error('must not execute');
      },
    });
    const result = toMcpToolResult('compiler_compile', value);
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain(root);
    expect(JSON.stringify(result)).not.toContain(source);
    const compiled: Record<string, unknown> = { ok: true, summary: compilerSummary, evidence: evidence('compile'), root, source };
    Object.defineProperty(compiled, 'bytes', { value: Buffer.from('private'), enumerable: false });
    expect(JSON.stringify(toMcpToolResult('compiler_compile', compiled))).not.toContain(root);
    expect(JSON.stringify(toMcpToolResult('compiler_compile', compiled))).not.toContain(source);
    expect(
      toMcpToolResult('compiler_compile', {
        ok: true,
        summary: { ...compilerSummary, name: 'x'.repeat(512 * 1024) },
        evidence: evidence('compile'),
      }).isError,
    ).toBe(true);
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: Object.create({ inherited: 'no' }), evidence: evidence('compile') }).isError,
    ).toBe(true);
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: { [Symbol('hidden')]: 'no' }, evidence: evidence('compile') }).isError,
    ).toBe(true);
  });

  test('projects exact tool shapes without reading hostile arrays, unknown summary fields, or proxies', () => {
    const source = 'PRIVATE_SOURCE_TEXT';
    expect(
      JSON.stringify(
        toMcpToolResult('compiler_compile', {
          ok: true,
          summary: { ...compilerSummary, sourceText: source },
          evidence: evidence('compile'),
        }),
      ),
    ).not.toContain(source);
    expect(toMcpToolResult('compiler_compile', { ok: true, summary: compilerSummary, evidence: evidence('check') }).isError).toBe(true);
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: compilerSummary, evidence: evidence('compile', 'failed') }).isError,
    ).toBe(true);
    let getterReads = 0;
    const getterArray: unknown[] = [];
    Object.defineProperty(getterArray, '0', {
      enumerable: true,
      get: () => {
        getterReads += 1;
        return {};
      },
    });
    getterArray.length = 1;
    expect(
      toMcpToolResult('compiler_compile', {
        ok: true,
        summary: compilerSummary,
        evidence: { ...evidence('compile'), diagnostics: getterArray },
      }).isError,
    ).toBe(true);
    expect(getterReads).toBe(0);
    const sparse = new Array(1);
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: compilerSummary, evidence: { ...evidence('compile'), diagnostics: sparse } })
        .isError,
    ).toBe(true);
    const extra: unknown[] = [];
    Object.defineProperty(extra, 'extra', { value: true, enumerable: true });
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: compilerSummary, evidence: { ...evidence('compile'), diagnostics: extra } })
        .isError,
    ).toBe(true);
    const revocable = Proxy.revocable([], {});
    revocable.revoke();
    expect(() =>
      toMcpToolResult('compiler_compile', {
        ok: true,
        summary: compilerSummary,
        evidence: { ...evidence('compile'), diagnostics: revocable.proxy },
      }),
    ).not.toThrow();
    expect(
      toMcpToolResult(
        'compiler_compile',
        { ok: true, summary: compilerSummary, evidence: evidence('compile') },
        {
          schemaVersion: 1,
          actor: 'mcp',
          permission: 'compiler:check',
          operation: 'compile',
          outcome: 'passed',
          startedAt: '2026-08-31T00:00:00.000Z',
          finishedAt: '2026-08-31T00:00:01.000Z',
          extra: true,
        },
      ).isError,
    ).toBe(true);
  });

  test('rejects root-bearing logical paths and incomplete successful artifact evidence', () => {
    const root = '/home/eduardo/private-workspace';
    const windows = 'C:\\private\\workspace';
    const diagnostic = { ...evidence('compile'), diagnostics: [{ code: 'NOPE', message: 'Nope', path: root }] };
    expect(
      JSON.stringify(toMcpToolResult('compiler_compile', { ok: false, evidence: { ...diagnostic, outcome: 'failed' } })),
    ).not.toContain(root);
    expect(
      JSON.stringify(
        toMcpToolResult('symbols_list', {
          ok: true,
          summary: { symbols: [{ pou: 'Main', name: 'Out', type: 'BOOL', region: 'OPI', address: 0, size: 1, sourceRef: windows }] },
          evidence: evidence('symbols-list'),
        }),
      ),
    ).not.toContain(windows);
    expect(
      JSON.stringify(
        toMcpToolResult('tests_run', {
          ok: true,
          summary: { ...testSummary, scenarios: [{ id: 'one', path: root, passed: true, traceSha256: hash, traceByteLength: 1 }] },
          evidence: evidence('test'),
        }),
      ),
    ).not.toContain(root);
    expect(
      toMcpToolResult('compiler_compile', { ok: true, summary: compilerSummary, evidence: { ...evidence('compile'), artifacts: [] } })
        .isError,
    ).toBe(true);
    expect(
      toMcpToolResult('compiler_compile', {
        ok: true,
        summary: compilerSummary,
        evidence: { ...evidence('compile'), artifacts: [{ kind: 'trace', sha256: hash, byteLength: 1 }] },
      }).isError,
    ).toBe(true);
    expect(
      toMcpToolResult('compiler_compile', {
        ok: true,
        summary: compilerSummary,
        evidence: { ...evidence('compile'), artifacts: [{ kind: 'zplc', sha256: 'A'.repeat(64), byteLength: 1 }] },
      }).isError,
    ).toBe(true);
    expect(
      toMcpToolResult('tests_run', {
        ok: true,
        summary: testSummary,
        evidence: {
          ...evidence('test'),
          artifacts: [
            { kind: 'zplc', sha256: hash, byteLength: 1 },
            { kind: 'zplc', sha256: hash, byteLength: 1 },
          ],
        },
      }).isError,
    ).toBe(true);
    expect(toMcpToolResult('tests_run', { ok: true, summary: testSummary, evidence: evidence('test') }).isError).toBeUndefined();
    expect(
      toMcpToolResult('tests_run', {
        ok: true,
        summary: testSummary,
        evidence: evidence('test'),
        savedTestInputIdentity: { schemaVersion: 1, sha256: hash, fileCount: 1 },
      }).structuredContent.savedTestInputIdentity,
      // it covers zplc.json, which the agent does not see whole: the digest itself stays in the server
    ).toEqual({ schemaVersion: 1, sha256: opaqueMark(hash), fileCount: 1 });
    expect(
      toMcpToolResult('tests_run', {
        ok: true,
        summary: testSummary,
        evidence: evidence('test'),
        savedTestInputIdentity: { schemaVersion: 1, sha256: 'A'.repeat(64), fileCount: 0 },
      }).isError,
    ).toBe(true);
  });

  test('LNG-003 carries the element a diagnostic is about, and only an element', () => {
    const failed = (diagnostic: Record<string, unknown>) =>
      toMcpToolResult('compiler_compile', {
        ok: false,
        evidence: {
          ...evidence('compile'),
          outcome: 'failed',
          artifacts: [],
          diagnostics: [{ code: 'UNKNOWN_IDENTIFIER', message: 'Nope', path: 'src/main.ld.json', line: 4, column: 1, ...diagnostic }],
        },
      });
    for (const element of [
      'rung:rung_1',
      'rung:rung_1/cell:0,2',
      'rung:r%201/element:c1',
      'block:and_1',
      'connection:w3',
      'step:s1',
      'transition:t1',
      'action:a1',
      'line:12',
    ]) {
      expect(failed({ element }).structuredContent).toMatchObject({
        ok: false,
        evidence: { diagnostics: [{ code: 'UNKNOWN_IDENTIFIER', path: 'src/main.ld.json', line: 4, element }] },
      });
    }
    // an element is a short id of the source: a path, a command or free text is not one, and the result is refused whole
    for (const element of ['/etc/passwd', '../x', 'rung 1', 'block:a b', '', 'x'.repeat(300), 'block:']) {
      expect(failed({ element }).structuredContent).toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    }
  });

  test('the real project and compiler operations answer through the dispatcher over a bundled project', async () => {
    // Fakes cannot catch a summary the strict result schema does not know (the compiler gained draftCounter and
    // compiler_check answered MCP_INTERNAL_ERROR): run the shipped operations, not stand-ins.
    const bound = await openMcpWorkspace(fileURLToPath(new URL('../../projects/multitask_demo', import.meta.url)));
    expect(bound).toBeDefined();
    if (!bound) return;
    const dispatcher = createMcpDispatcher(bound);
    const signal = new AbortController().signal;
    for (const tool of [
      'project_inspect',
      'project_validate',
      'compiler_check',
      'compiler_compile',
      'symbols_list',
      'safety_check',
    ] as const) {
      const result = await dispatcher(tool, {}, signal);
      expect({ tool, error: (result.structuredContent as { error?: string } | undefined)?.error, isError: result.isError }).toEqual({
        tool,
        error: undefined,
        isError: undefined,
      });
    }
    for (const tool of ['compiler_check', 'compiler_compile'] as const) {
      expect((await dispatcher(tool, {}, signal)).structuredContent).toMatchObject({
        ok: true,
        summary: { draftCounter: ZPLC_CONSTANTS.DRAFT_COUNTER, codeSize: expect.any(Number) },
      });
    }
  });

  test('rejects all tool arguments except a bounded scenario selector', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const dispatcher = createMcpDispatcher(bound, operations());
    const signal = new AbortController().signal;
    expect(await dispatcher('project_inspect', { path: '../escape' }, signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_INVALID_ARGUMENTS' },
    });
    expect(await dispatcher('scenario_run', { scenarioId: '../escape' }, signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_INVALID_ARGUMENTS' },
    });
    expect(await dispatcher('scenario_run', { scenarioId: 'safe-id:1.0' }, signal)).toMatchObject({
      structuredContent: {
        ok: true,
        execution: {
          schemaVersion: 1,
          actor: 'mcp',
          permission: 'tests:run',
          operation: 'scenario-run',
          outcome: 'passed',
          jobId: expect.any(String),
          startedAt: expect.any(String),
          finishedAt: expect.any(String),
        },
      },
    });
  });

  test('fails closed when the bound root identity changes and gates concurrent calls', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    let release!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    const dispatcher = createMcpDispatcher(
      bound,
      operations({
        projectInspect: async () => {
          await delayed;
          return { ok: true as const, summary: inspectSummary, evidence: evidence('inspect') };
        },
      }),
    );
    const first = dispatcher('project_inspect', {}, new AbortController().signal);
    expect(await dispatcher('project_validate', {}, new AbortController().signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_BUSY' },
    });
    await rm(root, { recursive: true, force: true });
    await mkdir(root);
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'zplc.json'), '{}');
    release();
    expect(await first).toMatchObject({ isError: true, structuredContent: { error: 'MCP_WORKSPACE_CHANGED' } });
  });

  test('a file saved over at the top keeps the folder open; another folder in its place does not (R4-24)', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const dispatcher = createMcpDispatcher(bound);
    const check = () => dispatcher('server_self_check', {}, new AbortController().signal);
    // what Studio does on each save of zplc.json and plant-map.json (electron/projectFiles.ts)
    for (const name of ['zplc.json', 'plant-map.json']) {
      const bytes = name === 'zplc.json' ? await readFile(join(root, name)) : '{}';
      await writeFile(join(root, `.${name}.0123.tmp`), bytes);
      await rename(join(root, `.${name}.0123.tmp`), join(root, name));
      expect((await check()).structuredContent, name).toMatchObject({ ok: true, summary: { workspaceValid: true } });
    }
    // a copy with the same files under the same path is another folder
    await cp(root, `${root}-copy`, { recursive: true });
    await rm(root, { recursive: true, force: true });
    await rename(`${root}-copy`, root);
    expect((await check()).structuredContent).toMatchObject({ ok: false, error: 'MCP_WORKSPACE_CHANGED' });
  });

  test('forwards cancellation to test operations and maps failed tool results to MCP errors', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    let received: AbortSignal | undefined;
    const controller = new AbortController();
    controller.abort();
    const dispatcher = createMcpDispatcher(
      bound,
      operations({
        testsRun: async (_root, options) => {
          received = options?.signal;
          return { ok: true as const, summary: testSummary, evidence: evidence('test') };
        },
        scenarioRun: async () => ({ ok: false as const, evidence: evidence('scenario-run', 'failed') }),
      }),
    );
    expect(await dispatcher('tests_run', {}, controller.signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_CANCELLED' },
    });
    expect(received).toBeUndefined();
    const live = new AbortController();
    await dispatcher('tests_run', {}, live.signal);
    expect(received).toBe(live.signal);
    expect(await dispatcher('scenario_run', { scenarioId: 'smoke' }, live.signal)).toMatchObject({
      isError: true,
      structuredContent: { ok: false },
    });
  });

  test('replays a deterministic host trace without retaining a session and fences every cursor by hash', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    let calls = 0;
    const replayBytes = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: 1,
        backend: 'native-posix',
        mode: 'logical-cyclic-task-set-scan',
        scenarios: [
          {
            id: 'smoke',
            path: 'tests/smoke.scenario.json',
            passed: true,
            trace: [
              { atMs: 0, outputs: { 'Main.Q': false } },
              { atMs: 10, outputs: { 'Main.Q': true } },
            ],
            assertions: [{ kind: 'AT', passed: true, atMs: 10 }],
          },
        ],
      }),
    );
    const replayHash = createHash('sha256').update(replayBytes).digest('hex');
    const replayValue = () => {
      const value: Record<string, unknown> = {
        ok: true,
        summary: testSummary,
        evidence: {
          ...evidence('scenario-run'),
          artifacts: [
            { kind: 'zplc', sha256: hash, byteLength: 1 },
            { kind: 'trace', sha256: replayHash, byteLength: replayBytes.byteLength },
          ],
        },
      };
      Object.defineProperty(value, 'traceFile', { value: replayBytes });
      return value;
    };
    const dispatcher = createMcpDispatcher(
      bound,
      operations({
        scenarioRun: async () => {
          calls++;
          return replayValue();
        },
      }),
    );
    const signal = new AbortController().signal;
    const started = await dispatcher('simulation_start', { scenarioId: 'smoke' }, signal);
    expect(started).toMatchObject({
      structuredContent: { ok: true, scope: 'recorded-native-posix-host', cursor: 0, totalSamples: 2, traceSha256: replayHash },
    });
    expect(await dispatcher('simulation_step', { scenarioId: 'smoke', cursor: 0, traceSha256: replayHash }, signal)).toMatchObject({
      structuredContent: { cursor: 1, done: true },
    });
    expect(await dispatcher('runtime_snapshot', { scenarioId: 'smoke', cursor: 2, traceSha256: replayHash }, signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_INVALID_ARGUMENTS' },
    });
    expect(await dispatcher('simulation_step', { scenarioId: 'smoke', cursor: 0, traceSha256: 'b'.repeat(64) }, signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_WORKSPACE_CHANGED' },
    });
    expect(calls).toBe(4);
  });

  test('fails closed for replay artifact mismatches and every non-canonical aggregate trace shape', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const aggregate = {
      schemaVersion: 1,
      backend: 'native-posix',
      mode: 'logical-cyclic-task-set-scan',
      scenarios: [
        {
          id: 'smoke',
          path: 'tests/smoke.scenario.json',
          passed: true,
          trace: [{ atMs: 0, outputs: { 'Main.Q': false } }],
          assertions: [{ kind: 'AT', passed: true, atMs: 0 }],
        },
      ],
    };
    const cases: Array<{ name: string; payload: unknown; mutation?: 'hash' | 'byteLength' }> = [
      { name: 'actual byte hash mismatch', payload: aggregate, mutation: 'hash' },
      { name: 'actual byte length mismatch', payload: aggregate, mutation: 'byteLength' },
      { name: 'aggregate extra key', payload: { ...aggregate, private: true } },
      { name: 'scenario extra key', payload: { ...aggregate, scenarios: [{ ...aggregate.scenarios[0], private: true }] } },
      {
        name: 'absolute scenario path',
        payload: { ...aggregate, scenarios: [{ ...aggregate.scenarios[0], path: '/tests/smoke.scenario.json' }] },
      },
      {
        name: 'escaping scenario path',
        payload: { ...aggregate, scenarios: [{ ...aggregate.scenarios[0], path: 'tests/../secret.scenario.json' }] },
      },
      {
        name: 'invalid output value',
        payload: { ...aggregate, scenarios: [{ ...aggregate.scenarios[0], trace: [{ atMs: 0, outputs: { 'Main.Q': 'true' } }] }] },
      },
    ];
    for (const entry of cases) {
      const bytes = new TextEncoder().encode(JSON.stringify(entry.payload));
      const actualHash = createHash('sha256').update(bytes).digest('hex');
      const trace = {
        sha256: entry.mutation === 'hash' ? 'b'.repeat(64) : actualHash,
        byteLength: entry.mutation === 'byteLength' ? bytes.byteLength + 1 : bytes.byteLength,
      };
      const result: Record<string, unknown> = {
        ok: true,
        summary: testSummary,
        evidence: {
          ...evidence('scenario-run'),
          artifacts: [
            { kind: 'zplc', sha256: hash, byteLength: 1 },
            { kind: 'trace', ...trace },
          ],
        },
      };
      Object.defineProperty(result, 'traceFile', { value: bytes });
      const dispatcher = createMcpDispatcher(bound, operations({ scenarioRun: async () => result }));
      expect(await dispatcher('simulation_start', { scenarioId: 'smoke' }, new AbortController().signal), entry.name).toMatchObject({
        isError: true,
        structuredContent: { error: 'MCP_INTERNAL_ERROR' },
      });
    }
  });

  test('keeps failed scenario evidence while replaying it as an MCP error', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const bytes = new TextEncoder().encode(
      JSON.stringify({
        schemaVersion: 1,
        backend: 'native-posix',
        mode: 'logical-cyclic-task-set-scan',
        scenarios: [
          {
            id: 'smoke',
            path: 'tests/smoke.scenario.json',
            passed: false,
            trace: [{ atMs: 0, outputs: { 'Main.Q': false } }],
            assertions: [{ kind: 'NEVER', passed: false, atMs: 0 }],
          },
        ],
      }),
    );
    const traceSha256 = createHash('sha256').update(bytes).digest('hex');
    const failed: Record<string, unknown> = {
      ok: false,
      summary: testSummary,
      evidence: {
        ...evidence('scenario-run', 'failed'),
        artifacts: [
          { kind: 'zplc', sha256: hash, byteLength: 1 },
          { kind: 'trace', sha256: traceSha256, byteLength: bytes.byteLength },
        ],
      },
    };
    Object.defineProperty(failed, 'traceFile', { value: bytes });
    const result = await createMcpDispatcher(bound, operations({ scenarioRun: async () => failed }))(
      'simulation_start',
      { scenarioId: 'smoke' },
      new AbortController().signal,
    );
    expect(result).toMatchObject({
      isError: true,
      structuredContent: {
        ok: false,
        evidence: {
          operation: 'scenario-run',
          outcome: 'failed',
          artifacts: [{ kind: 'zplc' }, { kind: 'trace', sha256: traceSha256, byteLength: bytes.byteLength }],
        },
      },
    });
  });

  test('fences replay after workspace replacement during its awaited scenario operation', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    let release!: () => void;
    let entered!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const dispatcher = createMcpDispatcher(
      bound,
      operations({
        scenarioRun: async () => {
          entered();
          await delayed;
          return { ok: false as const, evidence: evidence('scenario-run', 'failed') };
        },
      }),
    );
    const pending = dispatcher('simulation_start', { scenarioId: 'smoke' }, new AbortController().signal);
    await started;
    await rm(root, { recursive: true, force: true });
    await mkdir(root);
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'zplc.json'), '{}');
    release();
    expect(await pending).toMatchObject({ isError: true, structuredContent: { error: 'MCP_WORKSPACE_CHANGED' } });
  });

  test('fences separate repository replacement while repository operations await', async () => {
    for (const tool of ['boards_list', 'toolchain_inspect'] as const) {
      const root = await workspace();
      const bound = await openMcpWorkspace(root);
      expect(bound).toBeDefined();
      if (!bound) return;
      const repositoryRoot = await workspace();
      const repository = await openMcpWorkspace(repositoryRoot);
      expect(repository).toBeDefined();
      if (!repository) return;
      let release!: () => void;
      let entered!: () => void;
      const delayed = new Promise<void>((resolve) => {
        release = resolve;
      });
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const dispatcher = createMcpDispatcher(
        { ...bound, repository: { root: repository.root, identity: repository.identity } },
        operations({
          boardsList: async () => {
            entered();
            await delayed;
            return { ok: true as const, summary: { boards: [] }, evidence: evidence('boards-list') };
          },
          toolchainInspect: async () => {
            entered();
            await delayed;
            return {
              ok: true as const,
              summary: { scope: 'local-firmware-build-prerequisites', ready: false, checks: [], boards: [] },
              evidence: evidence('toolchain-inspect'),
            };
          },
        }),
      );
      const pending = dispatcher(tool, {}, new AbortController().signal);
      await started;
      await rm(repositoryRoot, { recursive: true, force: true });
      await mkdir(repositoryRoot);
      release();
      expect(await pending).toMatchObject({ isError: true, structuredContent: { error: 'MCP_WORKSPACE_CHANGED' } });
    }
  });

  test('cancels a pending firmware build without exposing its result', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const repository = await openMcpWorkspace(await workspace());
    expect(repository).toBeDefined();
    if (!repository) return;
    let release!: () => void;
    let entered!: () => void;
    const delayed = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const controller = new AbortController();
    const dispatcher = createMcpDispatcher(
      { ...bound, repository: { root: repository.root, identity: repository.identity } },
      operations({
        firmwareBuild: async () => {
          entered();
          await delayed;
          return {
            ok: true as const,
            summary: {
              schemaVersion: 1,
              scope: 'local-ephemeral-cross-build',
              sourceIdentity: 'unverified',
              board: { boardId: 'posix', ideId: 'posix', zephyrBoard: 'native_sim', validationLevel: 'cross-build' },
              artifact: { kind: 'firmware-elf', sha256: hash, byteLength: 1 },
              output: { stdoutBytes: 0, stderrBytes: 0, truncated: false },
            },
            evidence: { ...evidence('firmware-build'), artifacts: [{ kind: 'firmware-elf', sha256: hash, byteLength: 1 }] },
          };
        },
      }),
    );
    const pending = dispatcher('firmware_build', { ideId: 'posix' }, controller.signal);
    await started;
    controller.abort();
    release();
    const result = await pending;
    expect(result).toMatchObject({ isError: true, structuredContent: { error: 'MCP_CANCELLED' } });
    expect(JSON.stringify(result)).not.toContain('firmware-elf');
  });

  test('rejects an explicit non-repository root without throwing', async () => {
    const invalid = await mkdtemp(join(tmpdir(), 'zplc-mcp-repository-invalid-'));
    temporary.push(invalid);
    await expect(openMcpRepository(invalid)).resolves.toBeUndefined();
  });

  test('does not invoke repository tools without an explicit repository identity', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    let calls = 0;
    const dispatcher = createMcpDispatcher(
      bound,
      operations({
        boardsList: async () => {
          calls++;
          return { ok: true as const, summary: { boards: [] }, evidence: evidence('boards-list') };
        },
      }),
    );
    expect(await dispatcher('boards_list', {}, new AbortController().signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_CAPABILITY_UNAVAILABLE' },
    });
    expect(calls).toBe(0);
  });

  test('projects repository results through exact schemas and never accepts extra fields', async () => {
    const root = await workspace();
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    if (!bound) return;
    const withRepository = { ...bound, repository: { root: bound.root, identity: bound.identity } };
    const dispatcher = createMcpDispatcher(
      withRepository,
      operations({
        boardsList: async () => ({ ok: true as const, summary: { boards: [], privatePath: '/secret' }, evidence: evidence('boards-list') }),
      }),
    );
    expect(await dispatcher('boards_list', {}, new AbortController().signal)).toMatchObject({
      isError: true,
      structuredContent: { error: 'MCP_INTERNAL_ERROR' },
    });
  });

  test('fails closed when a resource source contains private fields or accessors', () => {
    const hostile: Record<string, unknown> = { ok: true, summary: { ...compilerSummary, source: '/private' }, evidence: evidence('check') };
    Object.defineProperty(hostile, 'leak', {
      enumerable: true,
      get: () => {
        throw new Error('/private');
      },
    });
    const projected = projectResource('compiler_check', hostile, 'diagnostics');
    expect(projected).toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    expect(JSON.stringify(projected)).not.toContain('/private');
  });
});

describe('read-only program source resources (IDE-030)', () => {
  const files: Record<string, string> = {
    'Main.st': 'PROGRAM Main\nEND_PROGRAM\n',
    'Boot.il': 'LD 1\nST Q\n',
    'Lamp.ld.json': '{"name":"Lamp"}',
    'Flow.fbd.json': '{"name":"Flow"}',
    'Seq.sfc.json': '{"name":"Seq"}',
  };
  async function projectWithAllLanguages() {
    const root = await workspace();
    for (const [name, text] of Object.entries(files)) await writeFile(join(root, 'src', name), text);
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    return { root, bound: bound! };
  }

  test('lists the programs of src with their language, and nothing of the manifest or the tests', async () => {
    const { bound } = await projectWithAllLanguages();
    const listed = await programsResource(bound);
    expect(listed).toEqual({
      ok: true,
      programs: [
        { name: 'Boot.il', path: 'src/Boot.il', language: 'IL' },
        { name: 'Flow.fbd.json', path: 'src/Flow.fbd.json', language: 'FBD' },
        { name: 'Lamp.ld.json', path: 'src/Lamp.ld.json', language: 'LD' },
        { name: 'Main.st', path: 'src/Main.st', language: 'ST' },
        { name: 'Seq.sfc.json', path: 'src/Seq.sfc.json', language: 'SFC' },
      ],
    });
    expect(JSON.stringify(listed)).not.toContain('smoke.scenario');
  });

  test('returns the text and the language of a program in each of the five languages', async () => {
    const { bound } = await projectWithAllLanguages();
    for (const [name, source] of Object.entries(files)) {
      const language = name.endsWith('.il')
        ? 'IL'
        : name.endsWith('.ld.json')
          ? 'LD'
          : name.endsWith('.fbd.json')
            ? 'FBD'
            : name.endsWith('.sfc.json')
              ? 'SFC'
              : 'ST';
      expect(await sourceResource(bound, name)).toEqual({
        ok: true,
        name,
        path: `src/${name}`,
        language,
        source,
        sha256: createHash('sha256').update(source).digest('hex'),
      });
    }
  });

  test('refuses a name that is not a program of src, whatever it tries to reach', async () => {
    const { bound } = await projectWithAllLanguages();
    for (const name of ['Missing.st', 'zplc.json', 'smoke.scenario.json'])
      expect(await sourceResource(bound, name), name).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', validValues: expect.any(Array) });
    for (const name of [
      '',
      '../zplc.json',
      'src/Main.st',
      'a/b.st',
      '..',
      'Main.st\0',
      'Main.st/',
      'x'.repeat(300),
      'tests/smoke.scenario.json',
    ])
      expect(await sourceResource(bound, name), JSON.stringify(name)).toEqual({ ok: false, error: 'MCP_INVALID_ARGUMENTS' });
  });

  test('reads through the workspace reader, so a link or an oversized file is refused, and the root is still checked', async () => {
    const { root, bound } = await projectWithAllLanguages();
    await writeFile(join(root, 'tests', 'outside.st'), 'PROGRAM Outside\nEND_PROGRAM\n');
    await symlink(join(root, 'tests', 'outside.st'), join(root, 'src', 'Link.st'));
    expect(await sourceResource(bound, 'Main.st')).toEqual({ ok: false, error: 'MCP_WORKSPACE_UNREADABLE' });
    expect(await programsResource(bound)).toEqual({ ok: false, error: 'MCP_WORKSPACE_UNREADABLE' });
  });

  test('a program is written only by workspace_write, checked first (AIX-011); the other tool names did not change', () => {
    expect(MCP_TOOL_NAMES.filter((name) => /write|save|edit|create|apply|propose/.test(name))).toEqual([
      'workspace_check_write',
      'workspace_write',
    ]);
  });
});

describe('a failed start says why and what to do (AIX-007, AI-10)', () => {
  const ENTRY = fileURLToPath(new URL('./index.ts', import.meta.url));
  const BLINKY = fileURLToPath(new URL('../../projects/blinky_st/', import.meta.url));
  const run = (...args: string[]) => {
    const done = Bun.spawnSync([process.execPath, ENTRY, ...args], { stdout: 'pipe', stderr: 'pipe' });
    return { code: done.exitCode, out: done.stdout.toString(), err: done.stderr.toString() };
  };
  const folder = () => mkdtempSync(join(tmpdir(), 'zplc-mcp-start-'));

  test('no arguments prints the usage and exits with 2', () => {
    const r = run();
    expect(r.code).toBe(2);
    expect(r.err).toContain('no arguments given');
    expect(r.err).toContain('Usage: zplc-mcp --workspace <absolute-path-of-a-project>');
  });
  test('--version prints the version on stdout and exits with 0', () => {
    const r = run('--version');
    expect(r.code).toBe(0);
    expect(r.out).toBe(`zplc-mcp ${MCP_SERVER_VERSION}\n`);
  });
  test('a relative path says it must be absolute and exits with 2', () => {
    const r = run('--workspace', 'plants/line-3');
    expect(r.code).toBe(2);
    expect(r.err).toBe('ZPLC MCP: the workspace folder must be an absolute path: plants/line-3\n');
  });
  test('a missing folder says it does not exist and exits with 1', () => {
    const missing = join(folder(), 'nope');
    const r = run('--workspace', missing);
    expect(r.code).toBe(1);
    expect(r.err).toBe(`ZPLC MCP: ${missing} does not exist\n`);
  });
  test('a folder that is not a project says it has no zplc.json and exits with 1', () => {
    const empty = folder();
    const r = run('--workspace', empty);
    expect(r.code).toBe(1);
    expect(r.err).toBe(`ZPLC MCP: ${empty} is not a ZPLC project: it has no zplc.json\n`);
  });
  test('a bad repository keeps its line and adds the cause', () => {
    const empty = folder();
    const r = run('--workspace', BLINKY, '--repository', empty);
    expect(r.code).toBe(1);
    expect(r.err).toBe(`ZPLC MCP: repository is unavailable: ${empty} is not a ZPLC checkout: it has no firmware/app/boards/boards.json\n`);
  });

  test('AIX-007 a client that opens with initialize of 2025-11-25 lists the tools', async () => {
    const child = Bun.spawn([process.execPath, ENTRY, '--workspace', BLINKY], { stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' });
    const lines = child.stdout.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    const next = async (id: number) => {
      for (;;) {
        const at = buffer.indexOf('\n');
        if (at >= 0) {
          const message = JSON.parse(buffer.slice(0, at));
          buffer = buffer.slice(at + 1);
          if (message.id === id) return message;
          continue;
        }
        const chunk = await lines.read();
        if (chunk.done) throw new Error('server closed before answering');
        buffer += chunk.value;
      }
    };
    const send = (message: object) => {
      void child.stdin.write(`${JSON.stringify(message)}\n`);
      void child.stdin.flush();
    };
    try {
      send({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'old-client', version: '1' } },
      });
      const init = await next(1);
      expect(init.error).toBeUndefined();
      expect(init.result.protocolVersion).toBe('2025-11-25');
      send({ jsonrpc: '2.0', method: 'notifications/initialized' });
      send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      const listed = await next(2);
      expect(listed.result.tools.map((tool: { name: string }) => tool.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());
    } finally {
      child.kill();
    }
  });
});

describe('AIX-013 the MCP returns the located diagnostic of a refused file', () => {
  /** A copy of a bundled project with one change in one of its files. */
  async function changed(project: string, file: string, from: string, to: string): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), 'zplc-mcp-located-'));
    temporary.push(root);
    await cp(fileURLToPath(new URL(`../../projects/${project}`, import.meta.url)), root, { recursive: true });
    const text = await readFile(join(root, file), 'utf8');
    expect(text).toContain(from);
    await writeFile(join(root, file), text.replace(from, to));
    return root;
  }
  async function call(root: string, tool: 'project_validate' | 'tests_run') {
    const bound = await openMcpWorkspace(root);
    expect(bound).toBeDefined();
    return createMcpDispatcher(bound!)(tool, {}, new AbortController().signal);
  }

  test('project_validate answers a Ladder element type outside the accepted ones with its place and the accepted types', async () => {
    const root = await changed('blinky', 'src/main.ld.json', '"type": "contact_no"', '"type": "contact"');
    const result = await call(root, 'project_validate');
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      ok: false,
      evidence: {
        diagnostics: [
          {
            code: 'VISUAL_FILE_INVALID',
            path: 'src/main.ld.json',
            jsonPath: expect.stringMatching(/^rungs\[\d+\]\.grid\[\d+\]\[\d+\]\.element\.type$/),
            found: 'contact',
            acceptedValues: expect.arrayContaining(['contact_no', 'coil']),
            message: expect.stringContaining("invalid value 'contact'"),
          },
        ],
      },
    });
  });

  test('tests_run answers an expectation kind outside the accepted ones with its place and the accepted kinds', async () => {
    const root = await changed('alarm_latch', 'tests/alarm-latch.scenario.json', '"kind": "AT"', '"kind": "ATT"');
    const result = await call(root, 'tests_run');
    expect(result.structuredContent).toMatchObject({
      ok: false,
      evidence: {
        diagnostics: [
          {
            code: 'TEST_SCENARIO_INVALID',
            jsonPath: expect.stringMatching(/^expectations\[\d+\]\.kind$/),
            found: 'ATT',
            acceptedValues: expect.arrayContaining(['AT', 'WITHIN']),
            detail: expect.any(String),
          },
        ],
      },
    });
  });

  test('the located fields are bounded: within the bounds the result passes, beyond them it is refused whole', () => {
    const answer = (diagnostic: Record<string, unknown>) =>
      toMcpToolResult('project_validate', {
        ok: false,
        evidence: {
          ...evidence('validate'),
          outcome: 'failed',
          artifacts: [],
          diagnostics: [{ code: 'VISUAL_FILE_INVALID', message: 'Refused', path: 'src/main.ld.json', ...diagnostic }],
        },
      }).structuredContent;
    const widest = {
      jsonPath: 'p'.repeat(256),
      found: 'f'.repeat(256),
      file: 'scene.json',
      detail: 'd'.repeat(512),
      acceptedValues: Array.from({ length: 400 }, (_, index) => `${index}`.padEnd(64, 'v')),
    };
    expect(answer(widest)).toMatchObject({ ok: false, evidence: { diagnostics: [widest] } });
    for (const over of [
      { jsonPath: 'p'.repeat(257) },
      { found: 'f'.repeat(257) },
      { file: 'f'.repeat(257) },
      { detail: 'd'.repeat(513) },
      { acceptedValues: Array.from({ length: 401 }, () => 'v') },
      { acceptedValues: ['v'.repeat(65)] },
      { unknownField: 'x' },
    ])
      expect(answer(over)).toEqual({ ok: false, error: 'MCP_INTERNAL_ERROR' });
  });
});
