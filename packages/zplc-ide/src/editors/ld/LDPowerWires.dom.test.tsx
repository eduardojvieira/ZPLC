/**
 * The power on the wires of a running rung (LNG-006, UX-009): live from the left rail to the first element that cuts it, through
 * the branches, and neutral after it. The states are the ones the transpiler's monitor entries give for the values read, so a
 * rung is drawn here with the power its program has.
 */
import { describe, expect, it } from 'bun:test';
import { setupDom } from '../../test/dom';
import { normalizeGridRung, type LDBranch, type LDModel } from '../../models/ld';
import type { ProjectBlock } from '../../models/projectBlocks';
import { readElementStates, type Reading } from '../../monitoring/elementStates';
import { box, coil, contact, rungsFile, variable } from '../../transpiler/ldFunctionFixture';
import { transpileLDToST } from '../../transpiler/ldToST';

const dom = await setupDom();
const { default: LDRungGrid } = await import('./LDRungGrid');

type Cell = Record<string, unknown> | null;
type Values = Record<string, Reading>;

const typed = (type: string, id: string, name: string): Cell => ({ ...contact(id, name), type });
const block = (id: string, fbType: string, instance: string, parameters: Record<string, string>): Cell => ({
  id,
  type: 'function_block',
  fbType,
  instance,
  parameters,
});

const DECLARED = {
  local: [
    ...['A', 'B', 'C', 'D', 'Y', 'Z'].map((name) => variable(name, 'BOOL')),
    variable('Level', 'INT'),
    variable('Sum', 'INT'),
    variable('T1', 'TOF'),
  ],
};

/** Draws a rung with the values read (`undefined`: no session) and returns what each wire shows: `live`, `idle` or a mix. */
function draw(
  grid: Cell[][],
  values: Values | undefined,
  branches: LDBranch[] = [],
  readOnly = true,
  blocks: readonly ProjectBlock[] = [],
) {
  const instances = blocks.map(({ name }) => variable('H1', name));
  const file = rungsFile({ local: [...DECLARED.local, ...instances] }, [{ cols: grid[0]!.length, grid, branches }]) as unknown as LDModel;
  const rung = normalizeGridRung(file.rungs[0]!);
  const built = transpileLDToST({ ...file, rungs: [rung] }, blocks);
  expect(built.errors).toEqual([]);
  const states = values && readElementStates(built.monitor ?? [], (name) => values[name]);
  const { container } = dom.render(<LDRungGrid rung={rung} readOnly={readOnly} elementStates={states} />);
  const shown = (selector: string): string => {
    const lines = [...container.querySelectorAll(selector)];
    expect({ selector, found: lines.length > 0 }).toEqual({ selector, found: true });
    const looks = lines.map((line) => `${line.getAttribute('stroke')} ${line.getAttribute('stroke-width')}`);
    return [...new Set(looks)]
      .map((look) => ({ 'var(--signal-true-border) 3': 'live', 'var(--color-surface-400) 2': 'idle' })[look] ?? look)
      .join('+');
  };
  return {
    container,
    wire: (name: string) => shown(`[data-wire="${name}"]`),
    /** The left and the right wire of the element of a cell. */
    cell: (at: string) => [`in`, `out`].map((side) => shown(`[data-ld-cell="${at}"] [data-wire="${side}"]`)).join(' '),
    box: (at: string) => [`en`, `eno`].map((side) => shown(`[data-ld-cell="${at}"] [data-wire="${side}"]`)).join(' '),
    all: () => shown('[data-wire]'),
  };
}

// A in column 0, a bare wire, B in column 2, a bare wire, the coil Y in column 4
const SERIES: Cell[][] = [[contact('c1', 'A'), null, contact('c2', 'B'), null, coil('k1', 'Y')]];

describe('LNG-006 the power along a series rung', () => {
  it('is live from the left rail to the right rail when both contacts pass it', () => {
    expect(draw(SERIES, { A: true, B: true, Y: true, _rung1_result: true }).all()).toBe('live');
  });

  it('stops at the first contact when it is open: its left wire is live and its right wire is not', () => {
    const rung = draw(SERIES, { A: false, B: true, Y: false, _rung1_result: false });
    expect(rung.wire('rail-left')).toBe('live');
    expect(rung.cell('0,0')).toBe('live idle');
    expect(rung.wire('cell:0,1')).toBe('idle');
    // B is closed, and no power reaches it
    expect(rung.cell('0,2')).toBe('idle idle');
    expect(rung.wire('cell:0,3')).toBe('idle');
    expect(rung.cell('0,4')).toBe('idle idle');
    expect(rung.wire('rail-right')).toBe('idle');
  });

  it('stops at the second contact when it is open: the bare wire before it carries the power', () => {
    const rung = draw(SERIES, { A: true, B: false, Y: false, _rung1_result: false });
    expect(rung.cell('0,0')).toBe('live live');
    expect(rung.wire('cell:0,1')).toBe('live');
    expect(rung.cell('0,2')).toBe('live idle');
    expect(rung.wire('cell:0,3')).toBe('idle');
    expect(rung.cell('0,4')).toBe('idle idle');
  });

  it('passes a normally closed contact while its variable is FALSE and is cut while it is TRUE', () => {
    const grid: Cell[][] = [[typed('contact_nc', 'c1', 'A'), coil('k1', 'Y')]];
    expect(draw(grid, { A: false, Y: true, _rung1_result: true }).all()).toBe('live');
    const cut = draw(grid, { A: true, Y: false, _rung1_result: false });
    expect(cut.cell('0,0')).toBe('live idle');
    expect(cut.cell('0,1')).toBe('idle idle');
  });

  it('passes an edge contact only in the scan of its edge, not while its variable is TRUE', () => {
    for (const type of ['contact_p', 'contact_n']) {
      const grid: Cell[][] = [[typed(type, 'c1', 'A'), coil('k1', 'Y')]];
      expect(draw(grid, { A: true, '_edge_r1_c1.Q': true, Y: true, _rung1_result: true }).cell('0,0')).toBe('live live');
      expect(draw(grid, { A: true, '_edge_r1_c1.Q': false, Y: false, _rung1_result: false }).cell('0,0')).toBe('live idle');
    }
  });

  it('a coil of every kind passes the power that reaches it to the right rail, whatever its variable holds', () => {
    for (const type of ['coil', 'coil_negated', 'coil_set', 'coil_reset', 'coil_p', 'coil_n']) {
      const grid: Cell[][] = [[contact('c1', 'A'), typed(type, 'k1', 'Y')]];
      const on = draw(grid, { A: true, Y: false, _rung1_result: true });
      expect([type, on.cell('0,1'), on.wire('rail-right')]).toEqual([type, 'live live', 'live']);
      const off = draw(grid, { A: false, Y: true, _rung1_result: false });
      expect([type, off.cell('0,1'), off.wire('rail-right')]).toEqual([type, 'idle idle', 'idle']);
    }
  });

  it('the right wire of a coil and ENO of a function are their left wire, when the stored power of the rung says otherwise', () => {
    // the values are read after the scan: another rung, or a pause, changed A after the rung ran and stored its power
    for (const [A, ran] of [
      [true, false],
      [false, true],
    ]) {
      const both = A ? 'live live' : 'idle idle';
      const values = { A, Y: ran, Level: 1, Sum: 4, _rung1_result: ran };
      for (const type of ['coil', 'coil_negated', 'coil_set', 'coil_reset', 'coil_p', 'coil_n']) {
        const rung = draw([[contact('c1', 'A'), typed(type, 'k1', 'Y')]], values);
        expect([type, rung.cell('0,1'), rung.wire('rail-right')]).toEqual([type, both, A ? 'live' : 'idle']);
      }
      expect(draw([[contact('c1', 'A'), box('f1', 'ADD', ['Level', '3'], 'Sum')]], values).box('0,1')).toBe(both);
    }
  });

  it('a contact after a coil passes by its own value, not by the power the rung stored', () => {
    const grid: Cell[][] = [[contact('c1', 'A'), coil('k1', 'Y'), contact('c2', 'B'), typed('contact_nc', 'c3', 'C'), coil('k2', 'Z')]];
    const values = { A: true, B: true, C: false, Y: false, Z: false, _rung1_result: false, _rung1_result_2: false };
    expect(draw(grid, values).all()).toBe('live');
    expect(draw(grid, { ...values, B: false }).cell('0,2')).toBe('live idle');
  });

  it('a rung that writes its own contact shows one line with no gap at the coil', () => {
    const grid: Cell[][] = [[typed('contact_nc', 'c1', 'Y'), coil('k1', 'Y')]];
    expect(draw(grid, { Y: true, _rung1_result: true }).cell('0,1')).toBe('idle idle');
    expect(draw(grid, { Y: false, _rung1_result: false }).cell('0,1')).toBe('live live');
  });
});

describe('LNG-006 the power through a box', () => {
  const grid: Cell[][] = [[contact('c1', 'A'), box('f1', 'GT', ['Level', '100']), null, coil('k1', 'Y')]];

  it('a comparison that fails cuts the power, and the wire after it is neutral', () => {
    const rung = draw(grid, { A: true, Level: 5, Y: false, _rung1_result: false, _rung1_result_2: false });
    expect(rung.cell('0,0')).toBe('live live');
    expect(rung.box('0,1')).toBe('live idle');
    expect(rung.wire('cell:0,2')).toBe('idle');
    expect(rung.cell('0,3')).toBe('idle idle');
  });

  it('a comparison that holds passes it', () => {
    expect(draw(grid, { A: true, Level: 500, Y: true, _rung1_result: true, _rung1_result_2: true }).all()).toBe('live');
  });

  it('a comparison keeps its own result, also after a coil whose stored power is another', () => {
    const after: Cell[][] = [[contact('c1', 'A'), coil('k1', 'Y'), box('f1', 'GT', ['Level', '100'])]];
    const values = { A: true, Y: false, Level: 5, _rung1_result: false };
    expect(draw(after, { ...values, _rung1_result_2: true }).box('0,2')).toBe('live live');
    expect(draw(after, { ...values, _rung1_result_2: false }).box('0,2')).toBe('live idle');
  });

  it('a rung with no variable to read shows its power once the runtime stored its result', () => {
    const lone: Cell[][] = [[box('f1', 'GT', ['5', '3']), null]];
    expect(draw(lone, { _rung1_result: true }).all()).toBe('live');
    expect(draw(lone, { _rung1_result: false }).box('0,0')).toBe('live idle');
    expect(draw(lone, {}).all()).toBe('idle');
  });

  it('a block with no output of power passes on the power of the rung, and one read output feeds the rail', () => {
    const hold: ProjectBlock[] = [
      { name: 'Hold', kind: 'FUNCTION_BLOCK', inputs: [{ name: 'IN', type: 'INT' }], outputs: [{ name: 'OUT', type: 'INT' }], source: '' },
    ];
    const pass: Cell[][] = [[block('b1', 'Hold', 'H1', { IN: 'Level' }), contact('c1', 'A')]];
    const rung = draw(pass, { 'H1.OUT': 3 }, [], true, hold);
    expect(rung.cell('0,0')).toBe('live live');
    expect(rung.cell('0,1')).toBe('live idle');
    const cut: Cell[][] = [[contact('c1', 'A'), block('b1', 'Hold', 'H1', { IN: 'Level' })]];
    expect(draw(cut, { A: false, 'H1.OUT': 3 }, [], true, hold).cell('0,1')).toBe('idle idle');
  });

  it('a function block gives its own output: a TOF holds the power after the one that reached it is gone', () => {
    const timed: Cell[][] = [[contact('c1', 'A'), block('b1', 'TOF', 'T1', { PT: 'T#1s' }), null, coil('k1', 'Y')]];
    const holding = draw(timed, { A: false, 'T1.Q': true, 'T1.ET': 300, Y: true, _rung1_result: false, _rung1_result_2: true });
    expect(holding.cell('0,1')).toBe('idle live');
    expect(holding.wire('cell:0,2')).toBe('live');
    expect(holding.cell('0,3')).toBe('live live');
    const done = draw(timed, { A: true, 'T1.Q': false, 'T1.ET': 0, Y: false, _rung1_result: true, _rung1_result_2: false });
    expect(done.cell('0,1')).toBe('live idle');
    expect(done.wire('cell:0,2')).toBe('idle');
  });
});

describe('LNG-006 the power through a branch', () => {
  // A | B in parallel over columns 1 and 2 (each with a bare wire), after D and before the coil
  const grid: Cell[][] = [
    [contact('c0', 'D'), contact('c1', 'A'), null, coil('k1', 'Y')],
    [null, null, contact('c2', 'B'), null],
  ];
  const branches: LDBranch[] = [{ id: 'b', startCol: 1, endCol: 2, rows: [0, 1] }];
  const at = (values: Values) => draw(grid, values, branches);

  it('shows each path with its own power, and the join live while one path is', () => {
    const rung = at({ D: true, A: false, B: true, Y: true, _rung1_result: true });
    expect(rung.wire('branch:b:open')).toBe('live');
    expect(rung.cell('0,1')).toBe('live idle');
    expect(rung.wire('cell:0,2')).toBe('idle');
    expect(rung.wire('branch:b:open:1')).toBe('live');
    expect(rung.wire('cell:1,1')).toBe('live');
    expect(rung.cell('1,2')).toBe('live live');
    expect(rung.wire('branch:b:close:1')).toBe('live');
    expect(rung.wire('branch:b:close')).toBe('live');
    expect(rung.cell('0,3')).toBe('live live');
  });

  it('is live after the join by the main path alone, and the lower path stays neutral after its open contact', () => {
    const rung = at({ D: true, A: true, B: false, Y: true, _rung1_result: true });
    expect(rung.wire('cell:0,2')).toBe('live');
    expect(rung.cell('1,2')).toBe('live idle');
    expect(rung.wire('branch:b:close:1')).toBe('idle');
    expect(rung.wire('branch:b:close')).toBe('live');
    expect(rung.cell('0,3')).toBe('live live');
  });

  it('is neutral after the join when no path is live, and the vertical that opens it still is live', () => {
    const rung = at({ D: true, A: false, B: false, Y: false, _rung1_result: false });
    expect(rung.wire('branch:b:open')).toBe('live');
    expect(rung.wire('branch:b:close')).toBe('idle');
    expect(rung.cell('0,3')).toBe('idle idle');
  });

  it('is neutral whole when the power is cut before it, with both contacts closed', () => {
    const rung = at({ D: false, A: true, B: true, Y: false, _rung1_result: false });
    expect(rung.wire('branch:b:open')).toBe('idle');
    expect(rung.wire('branch:b:open:1')).toBe('idle');
    expect(rung.cell('1,2')).toBe('idle idle');
    expect(rung.wire('branch:b:close')).toBe('idle');
  });

  it('a branch in a branch: only the rows with power are live, and both joins are', () => {
    const nested: Cell[][] = [
      [contact('c0', 'A'), null, coil('k1', 'Y')],
      [contact('c1', 'B'), contact('c2', 'C'), null],
      [null, contact('c3', 'D'), null],
    ];
    const both: LDBranch[] = [
      { id: 'outer', startCol: 0, endCol: 1, rows: [0, 1] },
      { id: 'inner', startCol: 1, endCol: 1, rows: [1, 2], parentBranchId: 'outer' },
    ];
    const rung = draw(nested, { A: false, B: true, C: false, D: true, Y: true, _rung1_result: true }, both);
    expect(rung.wire('cell:0,1')).toBe('idle');
    expect(rung.wire('branch:inner:open')).toBe('live');
    expect(rung.cell('1,1')).toBe('live idle');
    expect(rung.wire('branch:inner:close:2')).toBe('live');
    expect(rung.wire('branch:inner:close')).toBe('live');
    expect(rung.wire('branch:outer:close')).toBe('live');
    expect(rung.wire('rail-right')).toBe('live');
  });

  it('the stub that opens a lower row carries the power that reaches it, though its first contact is open', () => {
    const first: Cell[][] = [
      [contact('c1', 'A'), null, coil('k1', 'Y')],
      [contact('c2', 'B'), null, null],
    ];
    const rung = draw(first, { A: true, B: false, Y: true, _rung1_result: true }, [{ id: 'b', startCol: 0, endCol: 1, rows: [0, 1] }]);
    expect(rung.wire('branch:b:open:1')).toBe('live');
    expect(rung.cell('1,0')).toBe('live idle');
    expect(rung.wire('branch:b:close:1')).toBe('idle');
  });

  it('only the main row has a wire at the rails: the others do not reach them (R4-03)', () => {
    const rung = at({ D: true, A: true, B: true, Y: true, _rung1_result: true });
    const heights = [...rung.container.querySelectorAll('[data-wire^="rail-"]')].map((line) => line.getAttribute('y1'));
    expect(heights).toHaveLength(4);
    expect(new Set(heights).size).toBe(1);
  });
});

describe('a rung with no live values', () => {
  it('draws every wire neutral with no session, read-only or in the editor', () => {
    for (const readOnly of [true, false]) expect(draw(SERIES, undefined, [], readOnly).all()).toBe('idle');
  });

  it('draws every wire neutral while the session has read no value of the rung', () => {
    const rung = draw(SERIES, {});
    expect(rung.all()).toBe('idle');
    expect(rung.container.querySelector('[data-ld-cell="0,0"]')!.getAttribute('data-powered')).toBe('false');
  });

  it('shows the power up to a contact whose value was not read, and none after it', () => {
    const rung = draw(SERIES, { A: true, Y: false });
    expect(rung.wire('cell:0,1')).toBe('live');
    expect(rung.cell('0,2')).toBe('live idle');
  });
});
