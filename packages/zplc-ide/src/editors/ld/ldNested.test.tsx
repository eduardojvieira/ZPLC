/** R4-03: a branch inside another, the ids that two rungs of a file share, and the rungs that files of before hold. */
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  branchPaths,
  createEmptyRung,
  inPathOrder,
  normalizeGridRung,
  parseLDModel,
  rungFaults,
  type LDModel,
  type LDRung,
} from '../../models/ld';
import { stubProjectLoader } from '../../test/dom';
import { transpileLDToST } from '../../transpiler/ldToST';
import { changedField } from './graphModel';

await stubProjectLoader();
const { LDRungFaults } = await import('./LDRungFaults');
const { default: LDRungGrid } = await import('./LDRungGrid');
const { dragBranchEnd, moveElementTo, runLDCommand } = await import('./keyboard');
const { orderPaths } = await import('./pathOrder');
type LDCursor = import('./keyboard').LDCursor;

const ROOT = join(import.meta.dir, '../../../../..');
const KEYS: Record<string, string> = {
  B: 'insertBranch',
  Left: 'cursorLeft',
  Right: 'cursorRight',
  Up: 'cursorUp',
  Down: 'cursorDown',
  Home: 'rowStart',
  End: 'rowEnd',
  Widen: 'widenBranch',
};

/** Keys on an empty rung: `C:Start` inserts a contact and binds it, `O:Lamp` a coil. Gives the model and what was refused. */
function draw(keys: string) {
  let model = { name: 'Main', variables: { local: [], inputs: [], outputs: [] }, rungs: [createEmptyRung(1)] } as LDModel;
  let cursor: LDCursor | null = { rungId: 'rung_1', row: 0, col: 0 };
  const refused: string[] = [];
  const names: string[] = [];
  const run = (key: string, command: string, variable?: string): boolean => {
    const outcome = runLDCommand(model, cursor, command, variable ? { variable } : {});
    [model, cursor] = [outcome.model, outcome.cursor];
    if (outcome.refused) refused.push(`${key}: ${outcome.say}`);
    return !outcome.refused;
  };
  for (const key of keys.split(' ')) {
    const [kind, name] = key.split(':');
    if (name === undefined) run(key, KEYS[kind!]!);
    else if (run(key, kind === 'C' ? 'insertContact' : 'insertCoil')) {
      names.push(name);
      run(key, 'bindVariable', name);
    }
  }
  model.variables.local = names.map((name) => ({ name, type: 'BOOL' }));
  return { model, refused, rung: model.rungs[0]! };
}
const programOf = (model: LDModel): string => {
  const built = transpileLDToST(model);
  expect(built.errors).toEqual([]);
  return /_rung1_result := ([^;]+);/.exec(built.source)![1]!;
};

describe('a branch inside another', () => {
  it('has wire only in its own columns: a contact before it is refused, with the reason', () => {
    const { model, refused } = draw('B C:Start Down C:Aux Right B C:Sensor Down C:Bypass Left C:Interlock Up Up End O:Lamp');
    expect(refused).toEqual(['C:Interlock: No power reaches this cell: a lower row is wired only inside a parallel branch.']);
    expect(programOf(model)).toBe('Start OR (Aux AND (Sensor OR Bypass))');
  });

  it('gets the third path itself when the element it goes around is given one more', () => {
    const { model, rung } = draw('C:A Right C:B Left B C:D Widen Right C:E B C:F Up B C:G Up Up End O:Lamp');
    expect(rung.branches!.map((branch) => branchPaths(rung.branches!, branch).length)).toEqual([2, 3]);
    expect(programOf(model)).toBe('(A AND B) OR (D AND (E OR F OR G))');
  });

  it('is under the path it starts from, and the path that was after it goes further down', () => {
    // three paths, widened, and a branch around the first contact of the second one: its wires crossed the third path
    const { model, rung } = draw('C:A B C:B B C:D Up Widen Right C:E Left B C:F Home Up Up End O:Lamp');
    expect(rung.grid!.map((row) => row.flatMap(({ element }) => (element ? [element.variable] : [])))).toEqual([
      ['A', 'Lamp'],
      ['B', 'E'],
      ['F'],
      ['D'],
    ]);
    expect(rungFaults(rung)).toEqual([]);
    expect(programOf(model)).toBe('A OR ((B OR F) AND E) OR D');
  });
});

describe('two rungs that use the same ids, as 22 files of the course do', () => {
  const starter = () => parseLDModel(readFileSync(join(ROOT, 'packages/zplc-ide/projects/ld_edges_starter/src/BoxEdges.ld.json'), 'utf8'));
  const elements = (rung: LDRung) => rung.grid!.flat().flatMap(({ element }) => (element ? [[element.id, element.col]] : []));

  it('moves the element of the cursor, not the one of the first rung', () => {
    const model = starter();
    const before = elements(model.rungs[0]!);
    const outcome = runLDCommand(model, { rungId: 'rung_2', row: 0, col: 0 }, 'moveElementRight');
    expect(elements(outcome.model.rungs[0]!)).toEqual(before);
    expect(elements(outcome.model.rungs[1]!)).toEqual([
      ['no_BoxSensor_00', 1],
      ['coil_BoxLeft_07', 7],
    ]);
    expect(transpileLDToST(outcome.model).errors).toEqual([]);
  });

  it('gives an element another id when the rung it goes to uses its own', () => {
    const outcome = moveElementTo(starter(), null, { rungId: 'rung_2', row: 0, col: 0 }, { rungId: 'rung_1', row: 0, col: 3 });
    expect(elements(outcome.model.rungs[0]!)).toEqual([
      ['no_BoxSensor_00', 0],
      ['no_BoxSensor_00_1', 3],
      ['coil_BoxArrived_07', 7],
    ]);
    expect(elements(outcome.model.rungs[1]!)).toEqual([['coil_BoxLeft_07', 7]]);
    expect(outcome.selection).toEqual({ rungId: 'rung_1', elementId: 'no_BoxSensor_00_1' });
    expect(transpileLDToST(outcome.model).errors).toEqual([]);
  });

  it('deletes and binds in the rung of the cursor', () => {
    const at = { rungId: 'rung_2', row: 0, col: 0 };
    const deleted = runLDCommand(starter(), at, 'deleteElement').model;
    expect(elements(deleted.rungs[0]!)).toHaveLength(2);
    expect(elements(deleted.rungs[1]!)).toHaveLength(1);
    const bound = runLDCommand(starter(), at, 'bindVariable', { variable: 'Other' }).model;
    expect(bound.rungs.map((rung) => rung.grid![0]![0]!.element!.variable)).toEqual(['BoxSensor', 'Other']);
  });
});

describe('the rungs of a file of before', () => {
  /** What 2.0.1 wrote: the outer branch lists the row of the inner one, and Interlock is on it before the inner branch starts. */
  const old = (): LDModel => {
    const { model } = draw('C:Start B C:Aux Widen Right C:Sensor B C:Bypass Home Up Up End O:Lamp');
    const rung = model.rungs[0]!;
    rung.branches![0]!.rows = [0, 1, 2];
    rung.grid![2]![0] = { element: { id: 'lost', type: 'contact_no', variable: 'Interlock', row: 2, col: 0 }, hasWire: true };
    model.variables.local.push({ name: 'Interlock', type: 'BOOL' });
    return model;
  };

  it('a contact that no wire reaches is said over the rung, and the build refuses it at its cell', () => {
    const model = old();
    expect(rungFaults(model.rungs[0]!)).toEqual([{ kind: 'off', row: 2, col: 0 }]);
    const shown = renderToStaticMarkup(<LDRungFaults rung={model.rungs[0]!} variables={model.variables} />);
    expect(shown).toContain('no wire reaches the element at row 3, column 1');
    // 2.0.1 left a contact out and ran a coil: who deletes a coil removes an output that worked
    expect(shown).toContain('ZPLC 2.0.1');
    expect(shown).not.toContain('does nothing');
    // 2.0.1 refused an element on a row that no branch lists: nothing of it is said there
    model.rungs[0]!.branches![0]!.rows = [0, 1];
    model.rungs[0]!.branches = [model.rungs[0]!.branches![0]!];
    const never = renderToStaticMarkup(<LDRungFaults rung={model.rungs[0]!} variables={model.variables} />);
    expect(never).toContain('at row 3, column 1');
    expect(never).not.toContain('2.0.1');
    model.rungs[0]!.branches = old().rungs[0]!.branches;
    const built = transpileLDToST(model);
    expect(built.success).toBe(false);
    expect(built.diagnostics).toContainEqual({
      message: 'Rung 1, row 3, column 1: no wire reaches this element. Move it onto a wire, or delete it',
      element: 'rung:rung_1/cell:2,0',
    });
  });

  it('without that contact it keeps its program', () => {
    const model = old();
    model.rungs[0]!.grid![2]![0]!.element = null;
    expect(rungFaults(model.rungs[0]!)).toEqual([]);
    expect(programOf(model)).toBe('Start OR (Aux AND (Sensor OR Bypass))');
  });

  it('a vertical wire over the wire of another path is said, and the paths are put in order with the same program', () => {
    const file = join(ROOT, 'conformance/lng/lng-021-ld-nested-parallel-branches.ld.json');
    const model = parseLDModel(readFileSync(file, 'utf8'));
    const rung = model.rungs[0]!;
    expect(rungFaults(rung)).toEqual([{ kind: 'crossed' }]);
    expect(renderToStaticMarkup(<LDRungFaults rung={rung} variables={model.variables} onArrange={() => undefined} />)).toContain(
      'Put the paths in order',
    );
    const ordered = inPathOrder(rung).rung;
    expect(rungFaults(ordered)).toEqual([]);
    const assigned = (source: string) => source.split('END_VAR').at(-1);
    const [before, after] = [transpileLDToST(model), transpileLDToST({ ...model, rungs: [ordered, ...model.rungs.slice(1)] })];
    expect(before.errors).toEqual([]);
    expect(after.errors).toEqual([]);
    // an OR has no order: the terms are the same
    const terms = (source: string) => assigned(source)!.match(/\w+/g)!.sort();
    expect(terms(after.source)).toEqual(terms(before.source));
  });

  it('a contact beside a bare wire has no effect, and it is said', () => {
    const { model, rung } = draw('Right B Down C:Aux Up End O:Lamp');
    expect(rungFaults(rung)).toEqual([{ kind: 'short', row: 1, col: 1 }]);
    expect(renderToStaticMarkup(<LDRungFaults rung={rung} variables={model.variables} />)).toContain('the contact has no effect');
  });

  it('a file whose branches name each other as parents is read without end', () => {
    const { rung } = draw('B C:A Down C:B Right B');
    const [first, second] = rung.branches!;
    const round = { ...rung, branches: [{ ...first!, parentBranchId: second!.id }, second!] };
    expect(branchPaths(round.branches, round.branches[0]!)).toContain(0);
    expect(rungFaults(round)).toBeDefined();
    expect(inPathOrder(round).rung.grid).toHaveLength(rung.grid!.length);
  });
});

describe('the order of the paths is the order in which their coils and blocks run', () => {
  const cell = (row: number, col: number, type: string, variable: string, more = {}) => ({
    element: { id: `e${row}_${col}`, type, variable, row, col, ...more },
    hasWire: true,
  });
  /** Rows of 8 columns, wired between two columns, with the cells that are given in their place. */
  const rung = (rows: Array<{ from: number; to: number; cells: ReturnType<typeof cell>[] }>, branches: LDRung['branches']): LDRung =>
    ({
      ...createEmptyRung(1),
      grid: rows.map(({ from, to, cells }) =>
        Array.from(
          { length: 8 },
          (_, col) => cells.find(({ element }) => element.col === col) ?? { element: null, hasWire: col >= from && col <= to },
        ),
      ),
      gridConfig: { rows: rows.length, cols: 8, cellWidth: 80, cellHeight: 60 },
      branches,
    }) as LDRung;
  const modelOf = (each: LDRung): LDModel =>
    ({
      name: 'Main',
      variables: { local: [...'ABCDMXYZ'].map((name) => ({ name, type: 'BOOL' })), inputs: [], outputs: [] },
      rungs: [each],
    }) as LDModel;
  const main = { from: 0, to: 7, cells: [cell(0, 0, 'contact_no', 'A'), cell(0, 1, 'contact_no', 'B'), cell(0, 7, 'coil', 'Y')] };
  /** M is written on the second row and read by the third one, in the same column: the wires cross, and the order must stay. */
  const crossed = (reads = 'M') =>
    rung(
      [
        main,
        { from: 0, to: 3, cells: [cell(1, 0, 'contact_no', 'C'), cell(1, 2, 'coil', 'M')] },
        { from: 0, to: 3, cells: [cell(2, 1, 'contact_no', reads), cell(2, 2, 'coil', 'X')] },
      ],
      [
        { id: 'p', startCol: 0, endCol: 3, rows: [0, 1, 2] },
        { id: 'q', startCol: 1, endCol: 2, rows: [0, 2], parentBranchId: 'p' },
      ],
    );
  const written = (model: LDModel): string[] => {
    const built = transpileLDToST(model);
    expect(built.errors).toEqual([]);
    return [...built.source.matchAll(/^\s*([MXY]) :=/gm)].map(([, name]) => name!);
  };

  it('keeps two rows whose exchange would make X come one scan late, and says why instead of the button', () => {
    const each = crossed();
    expect(written(modelOf(each))).toEqual(['M', 'X', 'Y']);
    expect(orderPaths(each, modelOf(each).variables)).toMatchObject({
      rung: each,
      kept: { first: { row: 1, col: 2 }, second: { row: 2, col: 2 }, names: ['M', 'M'] },
    });
    const shown = renderToStaticMarkup(<LDRungFaults rung={each} variables={modelOf(each).variables} onArrange={() => undefined} />);
    expect(shown).not.toContain('Put the paths in order');
    expect(shown).toContain('row 2, column 3');
    expect(shown).toContain('row 3, column 3');
    expect(shown).toContain('one scan');
  });

  it('exchanges them when neither uses what the other writes', () => {
    const each = crossed('D');
    const { rung: ordered, kept } = orderPaths(each, modelOf(each).variables);
    expect(kept).toBeUndefined();
    expect(rungFaults(ordered)).toEqual([]);
    expect(written(modelOf(ordered))).toEqual(['X', 'M', 'Y']);
  });

  it('keeps the rows of a timer that reads what a coil of the same column writes, and of a block of the project', () => {
    const with_ = (more: object) => {
      const each = crossed('D');
      each.grid![2]![2] = cell(2, 2, 'function_block', '', more) as never;
      return orderPaths(each, modelOf(each).variables).kept;
    };
    expect(with_({ fbType: 'TON', instance: 'T1', parameters: { PT: 'T#1s' } })).toBeUndefined();
    expect(with_({ fbType: 'TON', instance: 'T1', parameters: { IN: 'M', PT: 'T#1s' } })).toMatchObject({ names: ['M', 'M'] });
    expect(with_({ fbType: 'Mixer', instance: 'Mix' })).toBeDefined();
  });

  it('a new branch does not exchange them either', () => {
    const outcome = runLDCommand(modelOf(crossed()), { rungId: 'rung_1', row: 0, col: 5 }, 'insertBranch');
    expect(outcome.refused).toBeFalsy();
    const grid = outcome.model.rungs[0]!.grid!;
    expect(grid.map((row) => row.flatMap(({ element }) => (element?.type === 'coil' ? [element.variable] : [])).join())).toEqual([
      'Y',
      'M',
      'X',
      '',
    ]);
    expect(outcome.cursor).toMatchObject({ row: 0, col: 5 });
  });

  it('nor does a branch that is widened', () => {
    const outcome = dragBranchEnd(modelOf(crossed()), null, 'rung_1', 'p', 4);
    expect(outcome.refused).toBeFalsy();
    expect(written(outcome.model)).toEqual(['M', 'X', 'Y']);
    // the crossing that is left is said over the rung
    expect(rungFaults(outcome.model.rungs[0]!)).toContainEqual({ kind: 'crossed' });
  });

  it('a branch that starts where no wire brings power is said over the rung, at the cell the build refuses', () => {
    const each = rung(
      [main, { from: 0, to: 1, cells: [cell(1, 0, 'contact_no', 'C')] }, { from: 3, to: 4, cells: [cell(2, 3, 'contact_no', 'D')] }],
      [
        { id: 'p', startCol: 0, endCol: 1, rows: [0, 1] },
        { id: 'late', startCol: 3, endCol: 4, rows: [1, 2] },
      ],
    );
    each.grid![1]![3]!.hasWire = each.grid![1]![4]!.hasWire = true;
    expect(rungFaults(each)).toContainEqual({ kind: 'start', row: 1, col: 3 });
    const shown = renderToStaticMarkup(<LDRungFaults rung={each} variables={modelOf(each).variables} />);
    expect(shown).toContain('row 2, column 4');
    const first = transpileLDToST(modelOf(each)).diagnostics?.[0];
    expect(first).toMatchObject({ element: 'rung:rung_1/cell:1,3', message: expect.stringContaining('Rung 1, row 2, column 4') });
  });
});

const LISTED: number[][][] = [
  // as the keys of 2.0.1 wrote them, in the branch around; and with a row listed by the outermost branch alone
  [
    [0, 1, 2],
    [1, 2, 3],
    [2, 3],
  ],
  [
    [0, 1, 2, 3],
    [1, 2],
    [2, 3],
  ],
];
it.each(LISTED)('the rows of an inner branch that outer ones list are wires only of the inner one: %j %j %j', (...listed) => {
  const { model, rung } = draw('C:A B C:B Widen Widen Right C:C B C:D Widen Right C:E B C:F Up Up Up End O:Lamp');
  expect(rung.branches!.map((branch) => branch.rows)).toEqual([
    [0, 1],
    [1, 2],
    [2, 3],
  ]);
  const old = parseLDModel(
    JSON.stringify({
      ...model,
      rungs: [{ ...rung, branches: rung.branches!.map((branch, depth) => ({ ...branch, rows: listed[depth] })) }],
    }),
  );
  const before = old.rungs[0]!;
  expect(before.branches!.map((branch) => branch.rows)).toEqual(listed);
  expect(before.branches!.map((branch) => branchPaths(before.branches!, branch).length)).toEqual([2, 2, 2]);
  expect(rungFaults(before)).toEqual([]);
  expect(programOf(old)).toBe(programOf(model));
  // the picture, and the wires that the file is given back with, are those of the rung of today
  expect(renderToStaticMarkup(<LDRungGrid rung={before} />)).toBe(renderToStaticMarkup(<LDRungGrid rung={rung} />));
  expect(normalizeGridRung(before).grid!.map((row) => row.map(({ hasWire }) => hasWire))).toEqual(
    rung.grid!.map((row) => row.map(({ hasWire }) => hasWire)),
  );
  const refused = runLDCommand(old, { rungId: 'rung_1', row: 3, col: 0 }, 'insertContact');
  expect(refused.refused).toBe(true);
});

it('LNG-010 the field that an edit changed is part of its gesture, so undo does not join two of them', () => {
  const timer = { id: 'f', type: 'function_block', parameters: { IN: 'A', PT: 'T#1s' } };
  expect(changedField(timer, { ...timer, parameters: { IN: 'A', PT: 'T#2s' } })).toBe('parameters.PT.');
  expect(changedField({ id: 'c', variable: 'A' }, { id: 'c', variable: 'AB' })).toBe('variable.');
  expect(changedField({ id: 'c', variable: 'A' }, { id: 'c', variable: 'A', comment: 'x' })).toBe('comment.');
});
