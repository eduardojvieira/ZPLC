/**
 * AI-03, AI-08, AIX-015 through the dispatcher: a trace over 512 KiB is read (up to the 16 MiB internal cap, refused past it
 * with a next step), the input and watch sidecar is asked of the Tool API only by the new modes, and the recorded trace and
 * its `traceSha256` stay the 2.0 ones.
 */
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, test } from 'bun:test';
import { InMemoryTransport } from '@modelcontextprotocol/server';

import { itNative } from '../cli/nativeRuntimeGuard';
import { scenarioRun } from '../cli/toolApi';
import { buildMcpServer, createMcpDispatcher, executionSchema, openMcpWorkspace, type McpOperations } from './server';
import { MAX_INTERNAL_TRACE_BYTES } from './traceView';

const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
async function workspace(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'zplc-trace-get-'));
  temporary.push(root);
  await mkdir(join(root, 'src'));
  await mkdir(join(root, 'tests'));
  await writeFile(
    join(root, 'zplc.json'),
    JSON.stringify({
      schemaVersion: 2,
      name: 'safe',
      version: '1.0.0',
      target: { board: 'posix' },
      tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main.st'] }],
    }),
  );
  await writeFile(join(root, 'src', 'Main.st'), 'PROGRAM Main\nEND_PROGRAM\n');
  await writeFile(join(root, 'tests', 'smoke.scenario.json'), JSON.stringify({ id: 'smoke', duration: '10ms', expect: [] }));
  return root;
}

const hash = 'a'.repeat(64);
const testSummary = { backend: 'native-posix', mode: 'logical-cyclic-task-set-scan', scenarios: [] };
/** A scenario_run value of the Tool API whose recorded trace is `bytes`; `extra` are its non-enumerable sidecar fields. */
function runValue(bytes: Uint8Array, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const value: Record<string, unknown> = {
    ok: true,
    summary: testSummary,
    evidence: {
      schemaVersion: 1,
      operation: 'scenario-run',
      outcome: 'passed',
      diagnostics: [],
      artifacts: [
        { kind: 'zplc', sha256: hash, byteLength: 1 },
        { kind: 'trace', sha256: createHash('sha256').update(bytes).digest('hex'), byteLength: bytes.byteLength },
      ],
    },
  };
  Object.defineProperty(value, 'traceFile', { value: bytes });
  for (const [key, field] of Object.entries(extra)) Object.defineProperty(value, key, { value: field });
  return value;
}
/** An aggregate trace of `samples` samples, each with 20 outputs of long names: about 1 KiB a sample. */
function aggregate(samples: number): Uint8Array {
  return new TextEncoder().encode(
    JSON.stringify({
      schemaVersion: 1,
      backend: 'native-posix',
      mode: 'logical-cyclic-task-set-scan',
      scenarios: [
        {
          id: 'smoke',
          path: 'tests/smoke.scenario.json',
          passed: true,
          trace: Array.from({ length: samples }, (_, index) => ({
            atMs: index * 10,
            outputs: Object.fromEntries(Array.from({ length: 20 }, (_, n) => [`Main.LongOutputName${n}`, index >= 100])),
          })),
          assertions: [{ kind: 'AT', passed: true, atMs: 1000 }],
        },
      ],
    }),
  );
}
function operations(scenarioRun: McpOperations['scenarioRun']): McpOperations {
  const unused = async () => ({ ok: false });
  return {
    projectInspect: unused,
    projectValidate: unused,
    compilerCheck: unused,
    compilerCompile: unused,
    symbolsList: unused,
    safetyCheck: unused,
    testsRun: unused,
    scenarioRun,
    boardsList: unused,
    toolchainInspect: unused,
    firmwareBuild: unused,
  };
}
type Group = 'outputs' | 'inputs' | 'watched' | 'facts';
/** The fields of a trace_get answer or refusal the tests read. */
interface TraceBody {
  [key: string]: unknown;
  samples: Array<{ index: number; atMs: number; changed?: string[] } & Partial<Record<Group, Record<string, boolean | number>>>>;
  signalSummary: Record<string, Record<string, boolean | number>>;
  availableSignals: Record<string, string[]>;
  evidence: { artifacts: Array<{ kind: string; sha256: string }> };
  validValues: string[];
  message: string;
  nextStep: string;
}
const content = (result: { structuredContent: Record<string, unknown> }) => result.structuredContent as TraceBody;
const signal = new AbortController().signal;
/** The 2.0 envelope fields of a reply the audit and not-found tests read. */
interface Reply {
  [key: string]: unknown;
  evidence: { diagnostics: Array<{ code: string }> };
  execution: { jobId: string; permission: string; startedAt: string; finishedAt: string };
  message: string;
  nextStep: string;
}

describe('trace_get reads a trace over 512 KiB (AI-03)', () => {
  test('AI-03 a 1 MiB trace replays, its whole form says how to ask for less, and its summary is small', async () => {
    const bytes = aggregate(1000);
    expect(bytes.byteLength).toBeGreaterThan(512 * 1024);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(bytes)),
    );
    const traceSha256 = createHash('sha256').update(bytes).digest('hex');
    expect(content(await dispatch('simulation_start', { scenarioId: 'smoke' }, signal))).toMatchObject({
      ok: true,
      cursor: 0,
      traceSha256,
    });
    const whole = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'full' }, signal);
    expect(content(whole)).toMatchObject({ ok: false, error: 'MCP_OUTPUT_LIMIT', validValues: ['changes', 'summary', 'window'] });
    expect(content(whole).nextStep).toContain('mode');
    const summary = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'summary' }, signal);
    expect(content(summary)).toMatchObject({
      ok: true,
      evidenceLevel: 'host-simulation',
      mode: 'summary',
      traceSha256,
      totalSamples: 1000,
    });
    expect(summary.content[0]!.text.length).toBeLessThan(8 * 1024);
    const changes = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'changes' }, signal);
    expect((content(changes).samples as Array<{ index: number }>).map((sample) => sample.index)).toEqual([0, 100, 999]);
  });

  test('AI-03 a trace over the 16 MiB internal cap is refused with its cause and a next step, not a crash', async () => {
    const bytes = new Uint8Array(MAX_INTERNAL_TRACE_BYTES + 1).fill(0x20);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(bytes)),
    );
    const started = performance.now();
    for (const [tool, args] of [
      ['trace_get', { scenarioId: 'smoke' }],
      ['trace_get', { scenarioId: 'smoke', mode: 'full' }],
      ['trace_get', { scenarioId: 'smoke', mode: 'summary' }],
      ['simulation_start', { scenarioId: 'smoke' }],
    ] as const) {
      const result = await dispatch(tool, args, signal);
      expect(result.isError).toBe(true);
      expect(content(result)).toMatchObject({ ok: false, error: 'MCP_TRACE_TOO_LARGE' });
      expect(content(result).message).toContain('16 MiB');
      expect(content(result).nextStep).toBeString();
    }
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('trace_get asks for the sidecar only in the new modes (AI-08)', () => {
  test('AI-08 mode full asks for no sidecar; the other modes, and no mode, ask for the inputs and the watched names', async () => {
    const seen: unknown[] = [];
    const bytes = aggregate(2);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async (_root, _id, options) => {
        seen.push((options as { observe?: unknown }).observe);
        return runValue(bytes);
      }),
    );
    await dispatch('trace_get', { scenarioId: 'smoke', mode: 'full' }, signal);
    await dispatch('scenario_run', { scenarioId: 'smoke' }, signal);
    await dispatch('trace_get', { scenarioId: 'smoke', mode: 'changes', watchSignals: ['Main.Count'] }, signal);
    await dispatch('trace_get', { scenarioId: 'smoke', includeInputs: false }, signal);
    await dispatch('trace_get', { scenarioId: 'smoke' }, signal);
    expect(seen).toEqual([
      undefined,
      undefined,
      { inputs: true, watch: ['Main.Count'] },
      { inputs: false, watch: [] },
      { inputs: true, watch: [] },
    ]);
  });

  test('AIX-015 an unknown watched name is MCP_NOT_FOUND with the names that can be watched', async () => {
    const bytes = aggregate(2);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => {
        const failed = runValue(bytes, { watchUnknown: { unknown: ['Main.Cuont'], validValues: ['Main.Count', 'Main.Q'] } });
        return failed;
      }),
    );
    const result = await dispatch('trace_get', { scenarioId: 'smoke', watchSignals: ['Main.Cuont'] }, signal);
    expect(result.isError).toBe(true);
    expect(content(result)).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', validValues: ['Main.Count', 'Main.Q'] });
    expect(content(result).message).toContain('Main.Cuont');
  });

  test('AIX-015 a wrong mode is MCP_INVALID_ARGUMENTS with the valid modes', async () => {
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(aggregate(2))),
    );
    const result = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'all' }, signal);
    expect(content(result)).toMatchObject({
      ok: false,
      error: 'MCP_INVALID_ARGUMENTS',
      validValues: ['changes', 'full', 'summary', 'window'],
    });
    expect(content(result).nextStep).toBeString();
  });
});

describe('trace_get mode full takes no options (AIX-015)', () => {
  const options = {
    signals: ['Nope'],
    watchSignals: ['Nope.x'],
    limit: 1,
    fromSample: 5,
    fromMs: 0,
    toMs: 10,
    includeInputs: false,
  } as const;
  test('AIX-015 full with any other option is MCP_INVALID_ARGUMENTS naming it and pointing to changes or window', async () => {
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(aggregate(2))),
    );
    for (const [name, value] of Object.entries(options)) {
      const result = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'full', [name]: value }, signal);
      expect(result.isError, name).toBe(true);
      expect(content(result), name).toMatchObject({ ok: false, error: 'MCP_INVALID_ARGUMENTS' });
      expect(content(result).message, name).toContain(name);
      expect(content(result).message, name).toContain('whole 2.0 trace');
      expect(content(result).nextStep, name).toContain('changes');
      expect(content(result).nextStep, name).toContain('window');
    }
  });

  test('AIX-015 plain full still answers the whole trace', async () => {
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(aggregate(2))),
    );
    const result = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'full' }, signal);
    expect(content(result)).toMatchObject({ ok: true, scope: 'recorded-native-posix-host', totalSamples: 2 });
  });
});

describe('a wrong scenarioId is answered with the valid ones (AIX-015)', () => {
  test('AIX-015 every tool that takes a scenarioId answers MCP_NOT_FOUND with the sorted ids, 32 at most', async () => {
    const ids = Array.from({ length: 40 }, (_, index) => `s${String(39 - index).padStart(2, '0')}`);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => {
        const failed = {
          ok: false,
          evidence: {
            schemaVersion: 1,
            operation: 'scenario-run',
            outcome: 'failed',
            diagnostics: [{ code: 'TEST_SCENARIO_NOT_FOUND', message: 'Test execution failed', path: 'tests' }],
            artifacts: [],
          },
        };
        return Object.defineProperty(failed, 'scenarioIds', { value: ids });
      }),
    );
    for (const [tool, args] of [
      ['trace_get', { scenarioId: 'nope' }],
      ['trace_get', { scenarioId: 'nope', mode: 'summary' }],
      ['scenario_run', { scenarioId: 'nope' }],
      ['simulation_start', { scenarioId: 'nope' }],
      ['simulation_step', { scenarioId: 'nope', cursor: 0, traceSha256: hash }],
      ['runtime_snapshot', { scenarioId: 'nope', cursor: 0, traceSha256: hash }],
    ] as const) {
      const result = await dispatch(tool, args, signal);
      expect(result.isError, tool).toBe(true);
      expect(content(result), tool).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', more: 8 });
      expect(content(result).validValues, tool).toEqual([...ids].sort().slice(0, 32));
      expect(content(result).message, tool).toContain('nope');
      expect(content(result).nextStep, tool).toContain('scenarios_list');
    }
  });

  test('AIX-015 a window that does not fit is cut, and the whole answer with its evidence level stays under 512 KiB', async () => {
    const bytes = aggregate(3000);
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => runValue(bytes)),
    );
    const result = await dispatch('trace_get', { scenarioId: 'smoke', mode: 'window', limit: 1000 }, signal);
    expect(content(result)).toMatchObject({ ok: true, evidenceLevel: 'host-simulation', mode: 'window', truncated: true });
    expect(Buffer.byteLength(result.content[0]!.text)).toBeLessThanOrEqual(512 * 1024);
    expect(content(result).returnedSamples as number).toBeGreaterThan(100);
  });
});

describe('a run that recorded no trace names what failed', () => {
  test('a run that passes its time limit, as a loaded computer makes it, says so and what to do', async () => {
    const root = await workspace();
    const late = operations((folder, id, options) => scenarioRun(folder, id, { ...options, timeoutMs: 0 }));
    for (const [tool, args] of [
      ['trace_get', { scenarioId: 'smoke', mode: 'changes' }],
      ['trace_get', { scenarioId: 'smoke', mode: 'window', fromMs: 0, limit: 200 }],
      ['simulation_start', { scenarioId: 'smoke' }],
    ] as const) {
      const body = content(await createMcpDispatcher((await openMcpWorkspace(root))!, late)(tool, args, signal)) as unknown as Reply;
      expect(body, tool).toMatchObject({ ok: false, error: 'MCP_CANCELLED', evidence: { diagnostics: [{ code: 'TEST_TIMEOUT' }] } });
      expect(body.message, tool).toContain('time limit');
      expect(body.nextStep, tool).toContain('again');
      expect(executionSchema.safeParse(body.execution).success, tool).toBe(true);
    }
  });

  test('a failure that carries the evidence of its run states the evidence level once, from every tool that replays a run', async () => {
    const root = belt();
    const late = operations((folder, id, options) => scenarioRun(folder, id, { ...options, timeoutMs: 0 }));
    for (const [tool, args, ops] of [
      ['trace_get', { scenarioId: 'smoke' }, late],
      ['simulation_start', { scenarioId: 'smoke' }, late],
      ['simulation_step', { scenarioId: 'smoke', cursor: 0, traceSha256: hash }, late],
      ['runtime_snapshot', { scenarioId: 'smoke', cursor: 0, traceSha256: hash }, late],
      ['scenario_run', { scenarioId: 'nope' }, operations(scenarioRun)],
    ] as const) {
      const result = await createMcpDispatcher((await openMcpWorkspace(root))!, ops)(tool, args, signal);
      expect(content(result), tool).toMatchObject({ ok: false, evidenceLevel: 'host-simulation', evidence: { outcome: 'failed' } });
      expect(content(result).error, tool).toBeString();
      expect(result.content[0]!.text.match(/"evidenceLevel"/g), tool).toHaveLength(1);
    }
    // an error with no evidence of a run states no level
    const refused = await createMcpDispatcher((await openMcpWorkspace(root))!, late)(
      'trace_get',
      { scenarioId: 'smoke', mode: 'x' },
      signal,
    );
    expect(content(refused).evidenceLevel).toBeUndefined();
  });

  test('a program that does not compile answers its diagnostics, with no absolute path', async () => {
    const root = await workspace();
    await writeFile(join(root, 'src', 'Main.st'), 'PROGRAM Main\nMissing := TRUE;\nEND_PROGRAM\n');
    const result = await createMcpDispatcher((await openMcpWorkspace(root))!)('trace_get', { scenarioId: 'smoke' }, signal);
    const body = content(result) as unknown as Reply;
    expect(body).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED' });
    expect(body.message).toContain(body.evidence.diagnostics[0].code);
    expect(result.content[0]!.text).not.toContain(root);
  });

  test('a simulator that does not start and one that stops are told apart', async () => {
    const root = await workspace();
    for (const [code, error] of [
      ['SIMULATOR_UNAVAILABLE', 'MCP_CAPABILITY_UNAVAILABLE'],
      ['RUNTIME_FAILED', 'MCP_INTERNAL_ERROR'],
    ] as const) {
      const failed = {
        ok: false,
        evidence: {
          schemaVersion: 1,
          operation: 'scenario-run',
          outcome: 'failed',
          diagnostics: [{ code, message: 'Test execution failed', path: 'tests/smoke.scenario.json' }],
          artifacts: [{ kind: 'zplc', sha256: hash, byteLength: 1 }],
        },
      };
      const dispatch = createMcpDispatcher(
        (await openMcpWorkspace(root))!,
        operations(async () => failed),
      );
      const body = content(await dispatch('trace_get', { scenarioId: 'smoke' }, signal)) as unknown as Reply;
      expect(body).toMatchObject({ ok: false, error, evidence: { diagnostics: [{ code }] } });
      expect(body.message).toContain('host simulator');
      expect(body.nextStep).toContain('server_self_check');
    }
  });

  test('R4-09 a program that stopped with a fault is the thing to correct, not the call to repeat', async () => {
    const root = await workspace();
    const fault = { cause: 'divisionByZero', code: 3, unit: 'Main', line: 6 };
    const failed = {
      ok: false,
      evidence: {
        schemaVersion: 1,
        operation: 'scenario-run',
        outcome: 'failed',
        diagnostics: [{ code: 'RUNTIME_FAILED', message: 'Test execution failed', path: 'tests/smoke.scenario.json', fault }],
        artifacts: [{ kind: 'zplc', sha256: hash, byteLength: 1 }],
      },
    };
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(root))!,
      operations(async () => failed),
    );
    const body = content(await dispatch('trace_get', { scenarioId: 'smoke' }, signal)) as unknown as Reply;
    expect(body).toMatchObject({ ok: false, error: 'MCP_VALIDATION_FAILED', evidence: { diagnostics: [{ fault }] } });
    expect(body.message).toContain('division by zero (Main, line 6)');
    expect(body.nextStep).toStartWith('Correct the program');
  });

  test('a scenario that ran and failed an expectation is never said not to have run when its trace cannot be read', async () => {
    const bytes = new TextEncoder().encode('{}');
    const failed = runValue(bytes);
    delete failed.summary;
    failed.ok = false;
    Object.assign(failed.evidence as object, {
      outcome: 'failed',
      diagnostics: [{ code: 'SCENARIO_ASSERTION_FAILED', message: 'Test execution failed', path: 'tests/smoke.scenario.json' }],
    });
    const dispatch = createMcpDispatcher(
      (await openMcpWorkspace(await workspace()))!,
      operations(async () => failed),
    );
    const body = content(await dispatch('trace_get', { scenarioId: 'smoke' }, signal));
    expect(body).toMatchObject({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    expect(body.message).toContain('ran');
    expect(body.message).not.toContain('did not run');
    expect(body.message).toContain('trace could not be read');
  });

  test('a scenarioId in another case replays the run it names, passed or failed', async () => {
    const bytes = aggregate(3);
    const passed = runValue(bytes);
    const failed = runValue(bytes);
    delete failed.summary;
    failed.ok = false;
    Object.assign(failed.evidence as object, {
      outcome: 'failed',
      diagnostics: [{ code: 'SCENARIO_ASSERTION_FAILED', message: 'Test execution failed', path: 'tests/smoke.scenario.json' }],
    });
    const bound = (await openMcpWorkspace(await workspace()))!;
    for (const value of [passed, failed])
      for (const tool of ['trace_get', 'simulation_start'] as const) {
        const dispatch = createMcpDispatcher(
          bound,
          operations(async () => value),
        );
        const body = content(await dispatch(tool, { scenarioId: 'SMOKE' }, signal));
        expect(body, tool).toMatchObject({ ok: value.ok, totalSamples: 3 });
        expect(body.error, tool).toBeUndefined();
      }
  });

  test('an unexpected failure names the tool and the code of the error, never its text', async () => {
    const root = await workspace();
    const broken = operations(async () => {
      throw Object.assign(new Error(`too many open files, open '${root}/zplc.json'`), { code: 'EMFILE' });
    });
    const result = await createMcpDispatcher((await openMcpWorkspace(root))!, broken)('trace_get', { scenarioId: 'smoke' }, signal);
    expect(content(result)).toMatchObject({ ok: false, error: 'MCP_INTERNAL_ERROR' });
    expect(content(result).message).toContain('trace_get');
    expect(content(result).message).toContain('EMFILE');
    expect(content(result).nextStep).toContain('server_self_check');
    expect(result.content[0]!.text).not.toContain(root);
  });
});

const BELT = fileURLToPath(new URL('../../projects/plant_belt_to_sensor/', import.meta.url));
const scratch = mkdtempSync(join(tmpdir(), 'zplc-trace-get-native-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
function belt(): string {
  const root = join(scratch, `belt-${Math.random().toString(36).slice(2)}`);
  cpSync(BELT, root, { recursive: true });
  return root;
}

describe('trace_get on a shipped plant lesson (AI-03, AI-08)', () => {
  itNative(
    'AI-08 the changes of belt-to-sensor carry its inputs and a watched variable, under the 2.0 traceSha256',
    async () => {
      const dispatch = createMcpDispatcher((await openMcpWorkspace(belt()))!);
      const run = content(await dispatch('scenario_run', { scenarioId: 'belt-to-sensor' }, signal));
      const traceSha256 = run.evidence.artifacts.find((artifact: { kind: string }) => artifact.kind === 'trace')!.sha256;
      const result = await dispatch(
        'trace_get',
        { scenarioId: 'belt-to-sensor', mode: 'changes', watchSignals: ['BeltToSensor.Running'] },
        signal,
      );
      const body = content(result);
      expect(body).toMatchObject({ ok: true, mode: 'changes', traceSha256 });
      expect(body.availableSignals.inputs).toEqual(['BeltToSensor.EyeFar', 'BeltToSensor.Start']);
      expect(body.availableSignals.watched).toEqual(['BeltToSensor.Running']);
      expect(body.samples.some((sample) => sample.inputs?.['BeltToSensor.Start'] === true)).toBe(true);
      expect(body.samples.some((sample) => sample.watched?.['BeltToSensor.Running'] === true)).toBe(true);
      expect(result.content[0]!.text.length).toBeLessThan(64 * 1024);
      const summary = await dispatch('trace_get', { scenarioId: 'belt-to-sensor', mode: 'summary' }, signal);
      expect(content(summary)).toMatchObject({ ok: true, traceSha256 });
      expect(summary.content[0]!.text.length).toBeLessThan(16 * 1024);
      const unknown = await dispatch('trace_get', { scenarioId: 'belt-to-sensor', watchSignals: ['BeltToSensor.Runing'] }, signal);
      expect(content(unknown)).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND' });
      expect(content(unknown).validValues).toContain('BeltToSensor.Running');
    },
    120_000,
  );

  itNative(
    'AIX-015 a REAL output that changes is a change: tank-pid FillCmd leaves 100 at index 243, unnamed',
    async () => {
      const root = join(scratch, `pid-${Math.random().toString(36).slice(2)}`);
      cpSync(fileURLToPath(new URL('../../projects/plant_tank_pid/', import.meta.url)), root, { recursive: true });
      const dispatch = createMcpDispatcher((await openMcpWorkspace(root))!);
      const result = content(
        await dispatch(
          'trace_get',
          { scenarioId: 'tank-pid', mode: 'changes', fromSample: 240, watchSignals: ['TankLevel.FillCmd'] },
          signal,
        ),
      );
      const at = result.samples.find((sample) => sample.index === 243);
      expect(at?.changed).toContain('TankLevel.FillCmd');
      expect(at?.watched?.['TankLevel.FillCmd']).toBeLessThan(100);
    },
    120_000,
  );

  itNative(
    'AIX-015 scenario_run with a wrong id keeps its 2.0 evidence and execution, and adds the valid ids beside them',
    async () => {
      const dispatch = createMcpDispatcher((await openMcpWorkspace(belt()))!);
      const body = content(await dispatch('scenario_run', { scenarioId: 'nope' }, signal)) as unknown as Reply;
      expect(body).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', validValues: ['belt-to-sensor'] });
      expect(body.message).toContain('nope');
      expect(body.nextStep).toContain('scenarios_list');
      // the 2.0 answer, field for field: evidence with TEST_SCENARIO_NOT_FOUND, and execution of the 2.0 schema
      expect(body.evidence).toMatchObject({ operation: 'scenario-run', outcome: 'failed', artifacts: [] });
      expect(body.evidence.diagnostics[0].code).toBe('TEST_SCENARIO_NOT_FOUND');
      expect(executionSchema.safeParse(body.execution).success).toBe(true);
      expect(body.execution).toMatchObject({ actor: 'mcp', permission: 'tests:run', operation: 'scenario-run', outcome: 'failed' });
    },
    120_000,
  );

  itNative(
    'AI-12 every reply that carries execution adds audit beside it, and execution keeps its 2.0 schema',
    async () => {
      const dispatch = createMcpDispatcher((await openMcpWorkspace(belt()))!);
      for (const [tool, args] of [
        ['project_inspect', {}],
        ['compiler_check', {}],
        ['tests_run', {}],
        ['scenario_run', { scenarioId: 'belt-to-sensor' }],
        ['scenario_run', { scenarioId: 'nope' }],
        ['trace_get', { scenarioId: 'belt-to-sensor', mode: 'full' }],
        ['simulation_start', { scenarioId: 'belt-to-sensor' }],
      ] as const) {
        const body = content(await dispatch(tool, args, signal)) as unknown as Reply;
        expect(executionSchema.safeParse(body.execution).success, tool).toBe(true);
        expect(body.audit, tool).toEqual({
          jobId: body.execution.jobId,
          permission: body.execution.permission,
          durationMs: Date.parse(body.execution.finishedAt) - Date.parse(body.execution.startedAt),
        });
      }
    },
    240_000,
  );

  itNative(
    'AIX-015 the resource zplc://runtime/trace/{scenarioId} answers changes, as trace_get without a mode does',
    async () => {
      const server = buildMcpServer((await openMcpWorkspace(belt()))!);
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
      await server.connect(serverSide);
      const answers = new Map<number, { contents?: Array<{ text: string }> }>();
      clientSide.onmessage = (message) => {
        const reply = message as { id?: number; result?: { contents?: Array<{ text: string }> } };
        if (typeof reply.id === 'number') answers.set(reply.id, reply.result ?? {});
      };
      await clientSide.start();
      const request = async (id: number, method: string, params: Record<string, unknown>) => {
        await clientSide.send({ jsonrpc: '2.0', id, method, params } as never);
        for (let waited = 0; !answers.has(id) && waited < 100_000; waited += 50) await new Promise((done) => setTimeout(done, 50));
        return answers.get(id)!;
      };
      await request(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
      await clientSide.send({ jsonrpc: '2.0', method: 'notifications/initialized' } as never);
      const read = await request(2, 'resources/read', { uri: 'zplc://runtime/trace/belt-to-sensor' });
      await clientSide.close();
      const body = JSON.parse(read.contents![0]!.text) as Record<string, unknown>;
      expect(body).toMatchObject({ ok: expect.any(Boolean), mode: 'changes', scenarioId: 'belt-to-sensor' });
      expect(body.samples).toBeArray();
      expect(body.trace).toBeUndefined();
    },
    240_000,
  );

  itNative(
    'AIX-015 a wrong scenarioId on a real project is MCP_NOT_FOUND with its scenario ids',
    async () => {
      const dispatch = createMcpDispatcher((await openMcpWorkspace(belt()))!);
      const result = await dispatch('trace_get', { scenarioId: 'nope' }, signal);
      expect(content(result)).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND', validValues: ['belt-to-sensor'] });
    },
    120_000,
  );

  itNative(
    'AI-08 the sidecar is not in the Tool API result, and the recorded trace keeps its bytes',
    async () => {
      const root = belt();
      const plain = await scenarioRun(root, 'belt-to-sensor');
      const observed = await scenarioRun(root, 'belt-to-sensor', { observe: { inputs: true, watch: ['BeltToSensor.Running'] } });
      expect(JSON.stringify(observed)).toBe(JSON.stringify(plain));
      const traceFile = (value: object) => (value as { traceFile: Uint8Array }).traceFile;
      expect(Buffer.from(traceFile(observed)).equals(Buffer.from(traceFile(plain)))).toBe(true);
      expect(Object.keys(observed)).not.toContain('observed');
      const sidecar = (observed as { observed?: { inputs: unknown[] } }).observed;
      expect(sidecar?.inputs.length).toBe(observed.preview!.scenarios[0]!.totalSamples);
    },
    120_000,
  );
});
