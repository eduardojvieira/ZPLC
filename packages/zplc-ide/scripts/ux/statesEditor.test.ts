import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { plan } from './capture';
import { parseScreens } from './manifest';
import { SESSION } from './routes';
import { EDITOR_ROUTES, statesProject, writeStatesFixture } from './statesEditor';

const surfaces = parseScreens(
  readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', '014-zplc-2-1-release-quality', 'screens.md'), 'utf8'),
);
const { reached } = plan(surfaces);
const route = (surface: string, state: string) => EDITOR_ROUTES.find((entry) => entry.surface === surface && entry.state === state);

/** The owner's list of 2026-12-06 (XR-02), the editor share: each state with the launch it is reached in. */
const SHARE: Array<[string, string, string]> = [
  ['results.problems', 'errors', 'unsaved'],
  ['editor.st', 'errors while typing', 'unsaved'],
  ['results.tests', 'passed', 'simulation'],
  ['results.tests', 'failed', 'simulation'],
  ['activity.tests', 'failed', 'simulation'],
  ['results.watch', 'live values', 'simulation'],
  ['results.watch', 'forced', 'simulation'],
  ['shell.status', 'forced values', 'simulation'],
  ['editor.st', 'online values', 'simulation'],
  ['editor.fbd', 'online values', 'simulation'],
  ['editor.st', 'breakpoint', 'lesson'],
  ['editor.ld', 'breakpoint', 'main'],
  ['activity.search', 'results', 'main'],
  ['activity.search', 'no result', 'main'],
  ['secondary.assistant', 'no provider', 'main'],
  ['secondary.assistant', 'error', 'simulation'],
  ['dialog.deploy', 'confirming', 'main'],
  ['dialog.deploy', 'failed', 'main'],
];

describe('XR-02 the editor share of the states the owner named', () => {
  it.each(SHARE)('plans %s in the state "%s" in the %s launch, with a marker of its own', (surface, state, launch) => {
    const planned = reached.filter((entry) => entry.surface.id === surface && entry.state === state);
    expect(planned.map((entry): string => entry.launch ?? 'main')).toEqual([launch]);
    expect(route(surface, state)?.marker?.length ?? 0).toBeGreaterThan(20);
  });

  it('starts the simulation itself in every route that needs a running program (F-066)', () => {
    const running = SHARE.filter(([, s, launch]) => launch === 'simulation' && !/passed|failed|error/.test(s));
    for (const [surface, state] of running)
      expect([surface, state, route(surface, state)?.script?.includes(SESSION)]).toEqual([surface, state, true]);
  });

  it('forces only after the status line says the run is the native simulation, and releases the force afterwards', () => {
    for (const [surface, state] of [
      ['results.watch', 'forced'],
      ['shell.status', 'forced values'],
    ] as const) {
      const { script = '', after = '' } = route(surface, state) ?? {};
      expect(script.indexOf('[data-connection="simulation-native"]')).toBeGreaterThan(-1);
      expect(script.indexOf('[data-connection="simulation-native"]')).toBeLessThan(script.indexOf('Force '));
      expect(after).toContain('Force ');
    }
  });

  it('asks the deploy question of a made-up device and answers it No: nothing is sent', () => {
    for (const state of ['confirming', 'failed']) {
      const { script = '', after = '' } = route('dialog.deploy', state) ?? {};
      expect(script).toMatch(/confirmDeploy|showDeployRefusal/);
      expect(script).not.toMatch(/performHardwareDeploy|online\.deploy|loadProgram/);
      expect(after).toContain('was not answered No');
    }
  });

  it('points the Assistant at a closed loopback port and stores no key: no model, no network, no secret', () => {
    const { script = '', after = '' } = route('secondary.assistant', 'error') ?? {};
    expect(script).toContain('http://127.0.0.1:9/');
    expect(script).not.toContain('storeKey');
    expect(after).toContain('enabled: false');
  });

  it('sets a breakpoint only in a program of one task before Run, and runs only after the guarded build, in the native simulation', () => {
    for (const [surface, launch] of [
      ['editor.st', 'lesson'],
      ['editor.ld', 'main'],
    ] as const) {
      const { script = '', after = '' } = route(surface, 'breakpoint') ?? {};
      expect([surface, route(surface, 'breakpoint')?.launch ?? 'main']).toEqual([surface, launch]);
      const order = ["run('build.compile')", "run('debug.run')", '[data-connection="simulation-native"]'];
      const at = order.map((text) => script.lastIndexOf(text));
      expect(at.every((index) => index > 0)).toBe(true);
      expect([at[0]! < at[1]!, at[1]! < at[2]!]).toEqual([true, true]);
      expect(after).toContain('debug.stop');
    }
  });

  it('runs the tests with the buttons of the Tests view, never with the deploy or a board', () => {
    for (const [surface, state] of [
      ['results.tests', 'passed'],
      ['results.tests', 'failed'],
      ['activity.tests', 'failed'],
    ] as const)
      expect(route(surface, state)?.script ?? '').toContain('debug.stop');
  });
});

describe('XR-02 the project of the simulation launch', () => {
  it('is Blinky with a Structured Text task, a function block diagram task and a test that fails', () => {
    const root = mkdtempSync(join(tmpdir(), 'uxv-states-'));
    try {
      const project = join(root, 'blinky');
      mkdirSync(join(project, 'src'), { recursive: true });
      writeFileSync(join(project, 'zplc.json'), JSON.stringify({ name: 'Blinky', tasks: [{ name: 'MainTask', programs: ['main.ld'] }] }));
      writeFileSync(join(project, 'src', 'main.ld.json'), '{}');
      const made = writeStatesFixture(project);
      expect(made).toBe(statesProject(project));
      const config = JSON.parse(readFileSync(join(made, 'zplc.json'), 'utf8')) as { tasks: Array<{ programs: string[] }> };
      expect(config.tasks.map((task) => task.programs)).toEqual([['main.ld'], ['tank.st'], ['mixer.fbd']]);
      for (const file of ['src/main.ld.json', 'src/tank.st', 'src/mixer.fbd.json', 'tests/blinky-stays-off.scenario.json'])
        expect([file, existsSync(join(made, file))]).toEqual([file, true]);
      // the fixture the other launches open is left as it was
      expect(JSON.parse(readFileSync(join(project, 'zplc.json'), 'utf8')).tasks).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('the routes of the Tests activity and of the breakpoint show their own state (UXV baseline failures)', () => {
  it('the breakpoint goes on a statement of MotorPlant.st that runs on every scan, not one inside a branch never taken', async () => {
    const { breakpointLine } = await import('./statesEditor');
    const source = readFileSync(join(import.meta.dir, '..', '..', 'projects', 'motor_plant', 'src', 'MotorPlant.st'), 'utf8');
    const line = breakpointLine(source);
    expect(source.split('\n')[line - 1]).toBe('Command := Requested;');
    expect(route('editor.st', 'breakpoint')?.script).toContain(breakpointLine.toString());
  });

  it('the failed Tests activity is taken after the failed Test results, with the results panel closed, so the two pictures differ', () => {
    const order = (surface: string, state: string) =>
      EDITOR_ROUTES.findIndex((entry) => entry.surface === surface && entry.state === state);
    expect(order('results.tests', 'failed')).toBeLessThan(order('activity.tests', 'failed'));
    expect(route('activity.tests', 'failed')?.script).toContain('if (!ide.isConsoleCollapsed) ide.toggleConsole();');
  });
});
