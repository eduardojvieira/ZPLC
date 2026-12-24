// AIX-010, AIX-015 (external review 4, AJ-12 to AJ-15): every refusal says what happened and what to do next, and one that touches the
// physical boundary (AGENTS.md rule 8) says so. The calls go through the real server and its transport, as a client sends them.
import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { itNative } from '../cli/nativeRuntimeGuard';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { runMcpEntrypoint } from './index';
import { validNames } from './refusals';
import { buildMcpServer, openMcpWorkspace, type McpWorkspace } from './server';

const temporary: string[] = [];
const closing: Array<() => Promise<void>> = [];
afterEach(async () => {
  await Promise.all(closing.splice(0).map((close) => close()));
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
type Json = Record<string, unknown> & { summary?: { scenarios: Array<{ traceSha256: string }> } };

async function folder(name = 'plant_belt_to_sensor_starter', at?: string): Promise<string> {
  const base = at ?? (await mkdtemp(join(tmpdir(), 'zplc-mcp-refusals-')));
  if (!at) temporary.push(base);
  const root = join(base, at ? LESSON_INDEX.lessons[0]!.id : 'p');
  await cp(fileURLToPath(new URL(`../../projects/${name}`, import.meta.url)), root, { recursive: true });
  return root;
}

/** The server over a transport in memory: what a client of the 2025 era sends and reads. */
async function client(workspace: McpWorkspace) {
  const [mine, theirs] = InMemoryTransport.createLinkedPair();
  const waiting = new Map<unknown, (message: Json) => void>();
  mine.onmessage = (message) => waiting.get((message as unknown as Json).id)?.(message as unknown as Json);
  const server = buildMcpServer(workspace);
  await server.connect(theirs);
  await mine.start();
  closing.push(() => server.close());
  let id = 0;
  const send = (method: string, params: unknown) =>
    new Promise<Json>((resolve) => {
      id += 1;
      waiting.set(id, resolve);
      void mine.send({ jsonrpc: '2.0', id, method, params } as never);
    });
  await send('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  await mine.send({ jsonrpc: '2.0', method: 'notifications/initialized' } as never);
  return {
    async call(name: string, args: unknown = {}): Promise<Json> {
      const { result, error } = (await send('tools/call', { name, arguments: args })) as { result?: Json; error?: Json };
      expect(error, name).toBeUndefined();
      return (result!.structuredContent ?? { bare: (result!.content as Array<{ text: string }>)[0]!.text }) as Json;
    },
    async read(uri: string): Promise<Json> {
      const { result } = (await send('resources/read', { uri })) as { result: { contents: Array<{ text: string }> } };
      return JSON.parse(result.contents[0]!.text) as Json;
    },
  };
}
const open = async (root: string) => client((await openMcpWorkspace(root))!);

itNative(
  'a run in a lesson says whether it ran the scenario of the lesson, and a pass is answered without its samples (AJ-19, AJ-24)',
  async () => {
    const base = await mkdtemp(join(tmpdir(), 'zplc-mcp-lesson-run-'));
    temporary.push(base);
    const root = join(base, 'learn-workspaces', 'plant-belt-to-sensor');
    await cp(fileURLToPath(new URL('../../projects/plant_belt_to_sensor', import.meta.url)), root, { recursive: true });
    const { call } = await open(root);
    type Run = Json & { lesson: Json; preview: { samplesNote?: string; scenarios: Array<{ samples: unknown[]; assertions: unknown[] }> } };
    const own = (await call('scenario_run', { scenarioId: 'belt-to-sensor' })) as Run;
    expect(own).toMatchObject({ ok: true, lesson: { lessonId: 'plant-belt-to-sensor', ownScenario: true } });
    expect(String(own.lesson.note)).toContain('Only Check in ZPLC passes a lesson');
    expect(own.preview.scenarios[0]!.samples).toEqual([]);
    expect(own.preview.samplesNote).toContain('trace_get');
    expect(own.preview.scenarios[0]!.assertions).toHaveLength(5);
    expect(JSON.stringify(own).length).toBeLessThan(2600);

    const weaker = {
      schemaVersion: 1,
      id: 'belt-to-sensor',
      tickMs: 10,
      durationMs: 100,
      events: [],
      expectations: [{ kind: 'AT', atMs: 0, condition: { 'BeltToSensor.Run': false } }],
    };
    await writeFile(join(root, 'tests', 'belt-to-sensor.scenario.json'), JSON.stringify(weaker));
    for (const [tool, args] of [
      ['scenario_run', { scenarioId: 'belt-to-sensor' }],
      ['tests_run', {}],
    ] as const) {
      const run = (await call(tool, args)) as Run;
      expect(run, tool).toMatchObject({ ok: true, lesson: { ownScenario: false } });
      expect(String(run.lesson.note), tool).toContain('says nothing about the lesson');
    }
    // outside a lesson nothing is said of one
    expect((await (await open(await folder('plant_belt_to_sensor'))).call('tests_run')).lesson).toBeUndefined();
  },
);

test('the valid names of every refusal are sorted, at most 32, and more counts the rest (AJ-21)', () => {
  const names = Array.from({ length: 40 }, (_, index) => `n${String(39 - index).padStart(2, '0')}`);
  expect(validNames(names)).toEqual({ validValues: [...names].sort().slice(0, 32), more: 8 });
  expect(validNames(['b', 'a', 'b'])).toEqual({ validValues: ['a', 'b'] });
});
const explains = (body: Json, label: string) => {
  expect(String(body.message ?? '').length, `${label}: ${JSON.stringify(body)}`).toBeGreaterThan(20);
  expect(String(body.nextStep ?? '').length, label).toBeGreaterThan(20);
};

describe('a refusal says the cause and the next step (AJ-13)', () => {
  test('a tool or an argument that would reach a device names the boundary and sends the step to the person', async () => {
    const { call } = await open(await folder());
    for (const tool of [
      'deploy',
      'flash_board',
      'force_output',
      'serial_open',
      'run',
      'stop',
      'board_reset',
      'shell',
      'exec',
      'plant_io_start',
    ]) {
      const body = await call(tool);
      expect(body, tool).toMatchObject({ ok: false, error: 'MCP_BOUNDARY_REFUSED' });
      expect(String(body.cause)).toContain('rule 8');
      expect(String(body.nextStep)).toContain('person');
    }
    for (const [tool, args] of [
      ['project_inspect', { port: '/dev/ttyACM0' }],
      ['scenario_run', { scenarioId: 'belt-to-sensor', device: 'x' }],
      ['trace_get', { scenarioId: 'belt-to-sensor', serialPort: 'COM3' }],
      ['workspace_write', { files: [{ path: 'src/A.st', content: 'x' }], deploy: true }],
      ['firmware_build', { ideId: 'pico', flash: true }],
    ] as const)
      expect(await call(tool, args), tool).toMatchObject({ ok: false, error: 'MCP_BOUNDARY_REFUSED' });
  });

  test('another unknown tool or argument is answered with the ones there are', async () => {
    const { call } = await open(await folder());
    const tool = await call('project_delete');
    expect(tool).toMatchObject({ ok: false, error: 'MCP_NOT_FOUND' });
    expect(tool.validValues).toContain('project_inspect');
    expect(await call('scenario_run', { id: 'x' })).toMatchObject({ error: 'MCP_INVALID_ARGUMENTS', validValues: ['scenarioId'] });
    const none = await call('project_inspect', { verbose: true });
    expect(none).toMatchObject({ error: 'MCP_INVALID_ARGUMENTS' });
    expect(String(none.nextStep)).toContain('takes no arguments');
  });

  test('no refusal is a bare code: a missing folder, a missing option, an unknown program, a folder that changed', async () => {
    const root = await folder();
    const { call, read } = await open(root);
    explains(await call('boards_list'), 'boards_list');
    expect(String((await call('boards_list')).nextStep)).toContain('--repository');
    const course = await read('zplc://course/progress');
    explains(course, 'course');
    expect(String(course.nextStep)).toContain('--user-data');
    const unknown = await read('zplc://project/source/Nope.st');
    explains(unknown, 'source');
    expect(unknown.validValues).toEqual(['BeltToSensor.st']);
    explains(await read('zplc://project/source/a%2Fb.st'), 'separator');
    await rm(root, { recursive: true });
    explains(await call('project_inspect'), 'changed');
    explains(await read('zplc://project/programs'), 'changed resource');
  });

  test('a wrong trigger and a task program that is not there name the accepted values', async () => {
    const root = await folder();
    const { call } = await open(root);
    const manifest = (task: object) =>
      JSON.stringify({
        schemaVersion: 2,
        name: 'P',
        version: '1.0.0',
        target: { board: 'posix' },
        tasks: [{ name: 'M', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['BeltToSensor.st'], ...task }],
      });
    const check = async (task: object) =>
      JSON.stringify(await call('workspace_check_write', { files: [{ path: 'zplc.json', content: manifest(task) }] }));
    expect(await check({ name: 'MainTask', trigger: 'periodic' })).toContain('cyclic, event or freewheeling');
    await writeFile(join(root, 'zplc.json'), manifest({ programs: ['Belt.st'] }));
    const [diagnostic] = ((await call('project_validate')).evidence as { diagnostics: Json[] }).diagnostics;
    expect(diagnostic).toMatchObject({ code: 'PROGRAM_NOT_FOUND', found: 'Belt.st', acceptedValues: ['BeltToSensor.st'] });
  });
});

describe('the digest of a run (AJ-12)', () => {
  itNative('the traceSha256 of scenario_run reads the same samples as the one of trace_get; another digest says what to do', async () => {
    const { call } = await open(await folder('plant_belt_to_sensor'));
    const scenarioId = 'belt-to-sensor';
    const run = await call('scenario_run', { scenarioId });
    const digest = run.summary!.scenarios[0]!.traceSha256;
    const whole = (await call('trace_get', { scenarioId, mode: 'summary' })).traceSha256;
    const first = await call('runtime_snapshot', { scenarioId, cursor: 5, traceSha256: digest });
    expect(first).toMatchObject({ ok: true, cursor: 5 });
    expect((await call('runtime_snapshot', { scenarioId, cursor: 5, traceSha256: whole })).snapshot).toEqual(first.snapshot);
    const other = await call('runtime_snapshot', { scenarioId, cursor: 5, traceSha256: 'a'.repeat(64) });
    expect(other).toMatchObject({ ok: false, error: 'MCP_WORKSPACE_CHANGED' });
    expect(String(other.nextStep)).toContain('traceSha256');
    const past = await call('runtime_snapshot', { scenarioId, cursor: 99_999, traceSha256: whole });
    expect(String(past.message)).toContain(`${first.totalSamples as number} samples`);
  });
});

describe('a start that fails names its cause (AJ-14)', () => {
  test('a broken or incomplete zplc.json, a missing src and a link in src each say which one it is', async () => {
    const errors: string[] = [];
    const out: string[] = [];
    const spies = [
      spyOn(process.stderr, 'write').mockImplementation(((text: string) => errors.push(text) > 0) as never),
      spyOn(process.stdout, 'write').mockImplementation(((text: string) => out.push(text) > 0) as never),
    ];
    try {
      for (const [prepare, cause] of [
        [(root: string) => writeFile(join(root, 'zplc.json'), '{ "name": '), 'zplc.json: Manifest is not valid JSON'],
        [(root: string) => writeFile(join(root, 'zplc.json'), '{"name":"P","version":"1.0.0"}'), 'tasks: '],
        [(root: string) => rm(join(root, 'src'), { recursive: true }), 'src: Source directory is unavailable'],
        [(root: string) => symlink('/etc/hosts', join(root, 'src', 'Link.st')), 'src/Link.st: Symbolic links are not allowed'],
      ] as const) {
        const root = await folder();
        await prepare(root);
        errors.length = out.length = 0;
        expect(await runMcpEntrypoint(['--workspace', root])).toBe(1);
        expect(errors.join('')).toContain(`${root} cannot be served: ${cause}`);
        expect(await runMcpEntrypoint(['--workspace', root, '--self-check'])).toBe(1);
        const [problem] = (JSON.parse(out.join('')) as { problems: Array<{ cause: string; nextStep: string }> }).problems;
        expect(problem!.cause).toContain(cause);
        expect(problem!.nextStep).toContain('Fix what the cause names');
      }
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
});

describe('a lesson folder without --user-data (AJ-15)', () => {
  test('the refused write names the missing option, not only the setting', async () => {
    const base = await mkdtemp(join(tmpdir(), 'zplc-mcp-refusals-'));
    temporary.push(base);
    await mkdir(join(base, 'learn-workspaces'));
    const { call } = await open(await folder(undefined, join(base, 'learn-workspaces')));
    const body = await call('workspace_write', { files: [{ path: 'src/New.st', content: 'PROGRAM New\nEND_PROGRAM\n' }] });
    expect(body.error).toBe('MCP_SOLUTIONS_HIDDEN');
    expect(String(body.cause)).toContain('without --user-data');
    expect(String(body.nextStep)).toContain('--user-data');
  });
});
