/**
 * The power of random rungs against an evaluator that shares no code with it (LNG-006): the wires as undirected nets that the branches
 * join, and the elements as one-way switches between two nets. The seed is fixed, so a failure is the same in every run.
 */
import { expect, it } from 'bun:test';
import type { LDBranch, LDRung } from '../../models/ld';
import type { ElementState } from '../../monitoring/elementStates';
import { box, coil, contact, rungsFile } from '../../transpiler/ldFunctionFixture';
import { rungPower } from './powerFlow';

type Cell = Record<string, unknown> | null;
let seed = 20261223;
const random = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) >>> 8) / 0x800000;
const int = (n: number) => Math.floor(random() * n);

const MAKE: Array<() => Record<string, unknown>> = [
  () => contact('c', 'A'),
  () => contact('c', 'B'),
  () => coil('k', 'Y'),
  () => box('g', 'GT', ['L', '5']),
  () => box('a', 'ADD', ['L', '5'], 'S'),
  () => ({ id: 't', type: 'function_block', fbType: 'TOF', instance: 'T1' }),
];

/** A rung with branches in branches, each lower row inside the columns of its branch. */
function randomRung(): LDRung {
  const cols = 2 + int(6);
  const grid: Cell[][] = [];
  const branches: LDBranch[] = [];
  const row = () => grid.push(Array.from({ length: cols }, () => null)) - 1;
  const fill = (at: number, from: number, to: number, parent?: string) => {
    for (let col = from; col <= to; col++) if (random() < 0.6) grid[at]![col] = MAKE[int(MAKE.length)]!();
    for (let col = from; col <= to && grid.length < 7; col++) {
      if (random() > 0.35) continue;
      const branch = {
        id: `b${branches.length}`,
        startCol: col,
        endCol: col + int(to - col + 1),
        rows: [at, row()],
        parentBranchId: parent,
      };
      branches.push(branch);
      fill(branch.rows[1]!, col, branch.endCol, branch.id);
      col = branch.endCol;
    }
  };
  fill(row(), 0, cols - 1);
  return (rungsFile({}, [{ cols, grid, branches }]).rungs as LDRung[])[0]!;
}

function nets(rung: LDRung, passes: (row: number, col: number) => boolean) {
  const [grid, branches, cols] = [rung.grid!, rung.branches!, rung.gridConfig!.cols];
  const parent = new Map<string, string>();
  const find = (net: string): string => (parent.has(net) ? find(parent.get(net)!) : net);
  const join = (a: string, b: string) => {
    if (find(a) !== find(b)) parent.set(find(a), find(b));
  };
  const [left, right] = [(row: number, col: number) => `L${row},${col}`, (row: number, col: number) => `R${row},${col}`];
  const inside = (row: number, col: number) => row === 0 || branches.some((b) => b.rows[1] === row && b.startCol <= col && col <= b.endCol);
  const cells = grid.flatMap((cellsOf, row) => cellsOf.map((cell, col) => ({ ...cell, row, col }))).filter((c) => inside(c.row, c.col));
  for (const { row, col } of cells) if (col + 1 < cols && inside(row, col + 1)) join(right(row, col), left(row, col + 1));
  for (const { rows, startCol, endCol } of branches) {
    join(left(rows[0]!, startCol), left(rows[1]!, startCol));
    join(right(rows[0]!, endCol), right(rows[1]!, endCol));
  }
  const live = new Set([find(left(0, 0))]);
  for (let size = 0; size !== live.size;) {
    size = live.size;
    for (const { element, row, col } of cells) {
      const reached = live.has(find(left(row, col)));
      if (element?.type === 'function_block' ? passes(row, col) : reached && (!element || passes(row, col)))
        live.add(find(right(row, col)));
    }
  }
  return {
    cells,
    into: (row: number, col: number) => live.has(find(left(row, col))),
    outOf: (row: number, col: number) => live.has(find(right(row, col))),
  };
}

it('LNG-006 the power of 400 random rungs is the one of their nets', () => {
  let [compared, live] = [0, 0];
  for (let count = 0; count < 400; count++) {
    const rung = randomRung();
    const always = new Set(['coil', 'ADD']);
    const closed = rung.grid!.map((row) => row.map(({ element: e }) => always.has(e?.functionName ?? e?.type ?? '') || random() < 0.7));
    const states = new Map<string, ElementState>();
    rung.grid!.forEach((row, r) =>
      row.forEach(({ element }, c) => {
        if (element) states.set(`rung:r1/cell:${r},${c}`, { passes: closed[r]![c], pins: {}, pinFlags: {} });
      }),
    );
    if (states.size === 0) continue;
    const power = rungPower(rung, states);
    const net = nets(rung, (row, col) => closed[row]![col]!);
    const said = { cells: net.cells.map(({ row, col }) => power.into(row, col)), end: power.end } as Record<string, unknown>;
    const wanted = {
      cells: net.cells.map(({ row, col }) => net.into(row, col)),
      end: net.outOf(0, rung.gridConfig!.cols - 1),
    } as typeof said;
    for (const branch of rung.branches!) {
      said[branch.id] = [power.opens(branch), power.closes(branch)];
      wanted[branch.id] = [net.into(branch.rows[0]!, branch.startCol), net.outOf(branch.rows[0]!, branch.endCol)];
    }
    expect({ rung, said }).toEqual({ rung, said: wanted });
    compared += net.cells.length;
    live += (wanted.cells as boolean[]).filter(Boolean).length;
  }
  // the rungs are not trivial: cells with and without power, in numbers
  expect(compared).toBeGreaterThan(3000);
  expect(live / compared).toBeGreaterThan(0.2);
  expect(live / compared).toBeLessThan(0.9);
});
