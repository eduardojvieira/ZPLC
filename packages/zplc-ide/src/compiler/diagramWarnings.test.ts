// WE-13: a diagram that builds and does nothing, or acts at once, is said in the build, at its element.
import { describe, expect, it, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectLoaderStub } from '../test/projectLoaderStub';
import type { ZPLCProjectConfig } from '../types';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { compileMultiTaskProject } = await import('.');
const { diagramWarnings } = await import('../transpiler/diagramWarnings');

const PROJECTS = join(import.meta.dir, '..', '..', 'projects');
const read = (path: string) => JSON.parse(readFileSync(join(PROJECTS, path), 'utf8'));

const START = { id: 'c', type: 'contact_no', variable: 'Start' };
const LAMP = { id: 'k', type: 'coil', variable: 'Lamp' };
const TIMER = { id: 'f', type: 'function_block', fbType: 'TON', instance: 'T1', parameters: { IN: 'CONNECTED' } };
const ladder = (cells: Array<object | null>) => ({
  name: 'Main',
  version: '1.0.0',
  variables: {
    inputs: [{ name: 'Start', type: 'BOOL', address: '%I0.0' }],
    outputs: [{ name: 'Lamp', type: 'BOOL', address: '%Q0.0' }],
    local: [{ name: 'T1', type: 'TON' }],
  },
  rungs: [
    {
      id: 'rung_1',
      number: 1,
      comment: '',
      gridConfig: { cols: cells.length, rows: 1, cellWidth: 80, cellHeight: 60 },
      grid: [cells.map((cell, col) => ({ element: cell ? { ...cell, row: 0, col } : null, hasWire: true }))],
      branches: [],
    },
  ],
});

function warningsOf(model: object, language: 'LD' | 'FBD' | 'SFC', reportWarnings?: 'none') {
  const sourceRef = `src/main.${language.toLowerCase()}.json`;
  const config = {
    name: 'Test',
    version: '1.0.0',
    target: { board: 'posix' },
    compiler: { ...(reportWarnings ? { warnings: reportWarnings } : {}) },
    tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['main'] }],
  } as unknown as ZPLCProjectConfig;
  return compileMultiTaskProject(config, [{ name: 'main', content: JSON.stringify(model), language, sourceRef }])
    .warnings.filter((warning) => warning.code === 'DIAGRAM_INCOMPLETE')
    .map(({ element, message, sourceRef: file }) => {
      expect(file).toBe(sourceRef);
      return `${element} ${message}`;
    });
}

describe('a diagram that builds without doing what it shows (WE-13)', () => {
  it('Ladder: a timer with no time, a contact after the coil, a rung that writes nothing, an empty rung', () => {
    expect(warningsOf(ladder([START, null, TIMER, LAMP]), 'LD')).toEqual([
      "rung:rung_1/cell:0,2 Function block 'f' has no value on PT: the time is zero, so the timer does not wait",
    ]);
    expect(warningsOf(ladder([LAMP, null, START]), 'LD')).toEqual([
      "rung:rung_1/cell:0,2 Contact 'c' is after the coil: it does not act on it. Put the conditions before the coil",
    ]);
    expect(warningsOf(ladder([START, null, null]), 'LD')).toEqual([
      "rung:rung_1 Rung 'rung_1' writes nothing: it has no coil, so its result is lost",
    ]);
    expect(warningsOf(ladder([null, null, null]), 'LD')).toEqual(["rung:rung_1 Rung 'rung_1' is empty: it does nothing"]);
  });

  it('Ladder: a contact beside a bare wire has no effect, and one between two coils acts on the second', () => {
    const model = ladder([null, null, LAMP]);
    const rung = model.rungs[0]!;
    rung.gridConfig.rows = 2;
    rung.grid.push([{ element: { ...START, row: 1, col: 0 }, hasWire: true }, ...[1, 2].map(() => ({ element: null, hasWire: false }))]);
    (rung.branches as object[]).push({ id: 'b1', startCol: 0, endCol: 0, rows: [0, 1] });
    expect(warningsOf(model, 'LD')).toEqual([
      "rung:rung_1/cell:1,0 Contact 'c' has no effect: a wire with no element runs in parallel with it",
    ]);
    const two = ladder([LAMP, START, { id: 'k2', type: 'coil', variable: 'Bell' }]);
    two.variables.outputs.push({ name: 'Bell', type: 'BOOL', address: '%Q0.1' });
    expect(warningsOf(two, 'LD')).toEqual([]);
  });

  it('Ladder: a complete rung has none, and none are reported when the project turns warnings off', () => {
    const complete = { ...TIMER, parameters: { IN: 'CONNECTED', PT: 'T#1s' } };
    expect(warningsOf(ladder([START, null, complete, LAMP]), 'LD')).toEqual([]);
    expect(warningsOf(ladder([START, null, TIMER, LAMP]), 'LD', 'none')).toEqual([]);
  });

  it('FBD: a timer with IN or PT open', () => {
    const model = read('fbd_delays/src/Delays.fbd.json');
    expect(warningsOf(model, 'FBD')).toEqual([]);
    const timer = model.blocks.find((block: { instanceName?: string }) => block.instanceName === 'HoldTimer');
    model.connections = model.connections.filter(
      ({ to }: { to: { block: string; port: string } }) => !(to.block === timer.id && to.port === 'PT'),
    );
    expect(warningsOf(model, 'FBD')).toEqual([
      `block:${timer.id} FBD block '${timer.id}' (${timer.type}) has nothing wired to PT: the time is zero, so the timer does not wait`,
    ]);
  });

  it('FBD: two blocks that write one variable', () => {
    const model = read('blinky_fbd/src/main.fbd.json');
    expect(warningsOf(model, 'FBD')).toEqual([]);
    model.blocks.push({ id: 'again', type: 'output', variableName: 'led_output', position: { x: 0, y: 900 } });
    model.connections.push({ id: 'w_again', from: { block: 'not_led', port: 'OUT' }, to: { block: 'again', port: 'IN' } });
    expect(warningsOf(model, 'FBD')).toEqual([
      "block:again FBD block 'again' (output) writes 'led_output', which another block writes too: only the last one that runs counts. " +
        'Write it in one place',
    ]);
  });

  it('SFC: two transitions of one step, one with no priority', () => {
    const chart = read('blinky_sfc/src/main.sfc.json');
    const [first] = chart.transitions;
    const second = { ...first, id: 't_too' };
    chart.transitions.push(second);
    expect(warningsOf(chart, 'SFC')).toEqual([
      `transition:t_too Transition 't_too' leaves the same step as transition '${first.id}', and no priority says which is ` +
        'tried first: the order in the file decides. Give each its own priority',
    ]);
    [first.priority, second.priority] = [1, 2];
    expect(warningsOf(chart, 'SFC')).toEqual([]);
  });

  it('SFC: a condition with an unclosed quote and many $ is compared at once', () => {
    const chart = read('blinky_sfc/src/main.sfc.json');
    const [first] = chart.transitions;
    // 38 of them first: when each $ multiplies the time, that takes seconds and fails here, and 5000 would never end
    for (const count of [38, 5_000]) {
      first.condition = `Label = '${'$'.repeat(count)}`;
      const content = JSON.stringify({ ...chart, transitions: [first, { ...first, id: 't_too' }] });
      const start = performance.now();
      expect(diagramWarnings(content, 'SFC')).toHaveLength(1);
      expect(performance.now() - start).toBeLessThan(200);
    }
  });

  it('SFC: two transitions of one step whose conditions cannot both be true have no order to decide', () => {
    const chart = read('blinky_sfc/src/main.sfc.json');
    const [first] = chart.transitions;
    const second = { ...first, id: 't_too' };
    chart.transitions.push(second);
    chart.variables.local = [
      { name: 'Ready', type: 'BOOL' },
      { name: 'Go', type: 'BOOL' },
      { name: 'Pump', type: 'TON' },
      { name: 'Label', type: 'STRING' },
    ];
    const warned = (one: string, other: string) => {
      [first.condition, second.condition] = [one, other];
      return warningsOf(chart, 'SFC').length;
    };
    for (const [one, other] of [
      ['Ready', 'NOT Ready'],
      ['not (Ready)', 'READY'],
      ['(Ready)', 'NOT  ready'],
      ['Pump.Q', 'NOT Pump.Q'],
      ['Ready AND Go', 'NOT (Ready AND Go)'],
      ["Label = 'a'", "not (LABEL  = 'a')"],
    ] as const)
      expect([one, other, warned(one, other)]).toEqual([one, other, 0]);
    for (const [one, other] of [
      // the letter case and the spaces of a text are part of it
      ["Label = 'a'", "NOT (Label = 'A')"],
      ["Label = 'a b'", "NOT (Label = 'a  b')"],
      ['Ready', 'Ready'],
      ['Ready', 'NOT Go'],
      ['Ready AND Go', 'NOT Ready AND Go'],
      ['(Ready) OR (Go)', 'NOT (Ready) OR (Go)'],
      ['NOT Ready', 'NOT Ready'],
    ] as const)
      expect([one, other, warned(one, other)]).toEqual([one, other, 1]);
  });

  it('SFC: a second initial step, and a step that nothing reaches', () => {
    const model = read('blinky_sfc/src/main.sfc.json');
    expect(warningsOf(model, 'SFC')).toEqual([]);
    const [first, second] = model.steps;
    second.isInitial = true;
    model.steps.push({ ...second, id: 'step_lost', name: 'LOST', isInitial: false, actions: [] });
    expect(first.isInitial).toBe(true);
    expect(warningsOf(model, 'SFC')).toEqual([
      `step:${second.id} Step '${second.id}' is a second initial step: the chart starts with both active`,
      "step:step_lost Step 'step_lost' is never active: no transition leads to it",
    ]);
  });
});
