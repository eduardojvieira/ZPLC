import { describe, expect, it } from 'bun:test';
import type { LDBranch, LDRung } from '../../models/ld';
import type { ElementState, Reading } from '../../monitoring/elementStates';
import { box, coil, contact, rungsFile } from '../../transpiler/ldFunctionFixture';
import { powerShape, rungPower } from './powerFlow';

type Cell = Record<string, unknown> | null;
const rungOf = (grid: Cell[][], branches: LDBranch[] = []): LDRung =>
  (rungsFile({}, [{ cols: grid[0]!.length, grid, branches }]).rungs as LDRung[])[0]!;
const states = (cells: Record<string, { out: boolean | undefined; value?: Reading; pins?: ElementState['pins'] }>) =>
  new Map<string, ElementState>(
    Object.entries(cells).map(([at, { out, value, pins }]) => [
      `rung:r1/cell:${at}`,
      { power: true, powerOut: out, passes: out, value, pins: pins ?? {}, pinFlags: {} },
    ]),
  );
const [A, B, C, K] = [contact('a', 'A'), contact('b', 'B'), contact('c', 'C'), coil('k', 'Y')];

describe('LNG-006 what of a rung decides its power', () => {
  const branch: LDBranch = { id: 'x', startCol: 0, endCol: 1, rows: [0, 1] };
  const top: Cell[] = [A, null, K];
  const grid: Cell[][] = [top, [B, C, null]];
  const shape = powerShape(rungOf(grid, [branch]));

  it('not its number, its comment, nor the ids of its elements and branches', () => {
    const renamed = grid.map((row) => row.map((cell) => cell && { ...cell, id: 'other' + String(cell.id), comment: 'note' }));
    const rung = rungOf(renamed, [{ ...branch, id: 'y' }]);
    expect(powerShape({ ...rung, number: 7, comment: 'a comment' })).toBe(shape);
  });

  it('its elements, their cells, its columns and its branches', () => {
    for (const other of [
      rungOf([top, [C, B, null]], [branch]),
      rungOf([[null, A, K], grid[1]!], [branch]),
      rungOf(
        [
          [...top, null],
          [...grid[1]!, null],
        ],
        [branch],
      ),
      rungOf(grid, [{ ...branch, endCol: 0 }]),
      rungOf(grid),
    ])
      expect(powerShape(other)).not.toBe(shape);
  });
});

describe('LNG-006 the power on every wire of a rung', () => {
  it('has none with no session, and none while no value of the rung was read', () => {
    const rung = rungOf([[A, null, K]]);
    const unread = states({ '0,0': { out: undefined }, '0,2': { out: undefined } });
    for (const at of [undefined, new Map<string, ElementState>(), unread]) {
      const power = rungPower(rung, at);
      expect([power.rail, power.end, power.into(0, 0), power.outOf(0, 0), power.into(0, 1)]).toEqual([false, false, false, false, false]);
    }
  });

  it('a value read as FALSE feeds the rail: the rung runs, and its contact cuts the power', () => {
    const power = rungPower(rungOf([[A, null, K]]), states({ '0,0': { out: false, value: false }, '0,2': { out: false, value: false } }));
    expect([power.rail, power.into(0, 0), power.outOf(0, 0), power.outOf(0, 1), power.end]).toEqual([true, true, false, false, false]);
  });

  it('a rung with no element takes no power: nothing in it is read', () => {
    expect(rungPower(rungOf([[null, null]]), states({})).end).toBe(false);
  });

  it('only a function block has power on its right with none on its left', () => {
    const read = { '0,0': { out: false, value: false }, '0,1': { out: true, pins: { Q: true } } };
    const after = (element: Cell) => rungPower(rungOf([[A, element, null]]), states(read)).outOf(0, 2);
    expect(after({ id: 't', type: 'function_block', fbType: 'TOF', instance: 'T1' })).toBe(true);
    expect(after(box('f', 'ADD', ['L', '1'], 'S'))).toBe(false);
    expect(after(B)).toBe(false);
    expect(after(K)).toBe(false);
  });

  it('a cell of a lower row outside its branch has no power', () => {
    const branch: LDBranch = { id: 'x', startCol: 1, endCol: 1, rows: [0, 1] };
    const rung = rungOf(
      [
        [A, B, K],
        [null, C, null],
      ],
      [branch],
    );
    const all = { out: true, value: true };
    const power = rungPower(rung, states({ '0,0': all, '0,1': all, '1,1': all, '0,2': all }));
    expect([power.into(1, 0), power.into(1, 1), power.outOf(1, 1), power.into(1, 2)]).toEqual([false, true, true, false]);
  });

  it('two branches from one row that end at one column close on one wire: it is live when either path is', () => {
    const outer: LDBranch = { id: 'o', startCol: 0, endCol: 1, rows: [0, 1] };
    const inner: LDBranch = { id: 'i', startCol: 1, endCol: 1, rows: [1, 2], parentBranchId: 'o' };
    const rung = rungOf(
      [
        [A, null],
        [B, null],
        [null, C],
      ],
      [outer, inner],
    );
    const on = { out: true, value: true };
    const off = { out: false, value: false };
    const lower = rungPower(rung, states({ '0,0': off, '1,0': on, '1,1': off, '2,1': on }));
    expect([lower.opens(outer), lower.opens(inner), lower.closes(inner), lower.closes(outer), lower.end]).toEqual([
      true,
      true,
      true,
      true,
      true,
    ]);
    const none = rungPower(rung, states({ '0,0': off, '1,0': off, '2,1': off }));
    expect([none.opens(outer), none.opens(inner), none.closes(inner), none.closes(outer), none.end]).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});
