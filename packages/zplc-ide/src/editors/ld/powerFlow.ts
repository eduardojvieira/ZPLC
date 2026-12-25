/**
 * The power on every wire of a rung online (LNG-006, UX-009). The state of an element says whether it passes the power, from the
 * debug map; the power itself is followed by `walkRung`, the walk the transpiler generates the program with, so the drawing joins
 * and splits it where the program does.
 *
 * What each element does with the power that reaches it:
 *  - a contact passes it when it conducts (a normally closed one while its variable is FALSE, an edge one in the scan of its edge),
 *    and a comparison while it holds;
 *  - a coil of any kind passes it on unchanged, as IEC 61131-3 states, and so do the other functions (ENO is EN);
 *  - a function block gives its own output (Q), which may be TRUE with no power on its left: a TOF, a counter. One with no such
 *    output passes the power of the rung on.
 *
 * The values are read after the scan. A rung also stores the power it ran with, which is another when a contact changed since: the
 * drawing is made of the values alone, so it is one line with no gap and agrees with the values it shows.
 */

import {
  branchPaths,
  convertToGridRung,
  isCoil,
  isGridBasedRung,
  normalizeGridRung,
  type LDBranch,
  type LDElement,
  type LDRung,
} from '../../models/ld';
import { ldFunctionSpec } from '../../models/ldSupport';
import { cellElement } from '../../models/sourceElements';
import type { ElementState } from '../../monitoring/elementStates';
import { SIGNAL_PAINT } from '../../theme/signalTone';
import { walkRung } from '../../transpiler/ldPower';
import { POWER_OUTPUT } from '../../transpiler/ldToSTValidation';

/** How a wire is drawn: power is the TRUE token and a heavier line, which says it where the colour cannot; an idle wire is neutral. */
export const wireOf = (live: boolean | undefined) =>
  live ? { stroke: SIGNAL_PAINT.true.border, strokeWidth: 3 } : { stroke: 'var(--color-surface-400)', strokeWidth: 2 };

export interface RungPower {
  /** The left rail feeds the rung: a value of the rung has been read. */
  rail: boolean;
  /** The power on the left and on the right side of a cell, a bare wire included. */
  into: (row: number, col: number) => boolean;
  outOf: (row: number, col: number) => boolean;
  /** The vertical wires that open and close a branch. */
  opens: (branch: LDBranch) => boolean;
  closes: (branch: LDBranch) => boolean;
  /** The wire from the last cell to the right rail. */
  end: boolean;
}

/** The element a bare cell stands in the walk with: it is told apart by identity, its type is not read. */
const BARE: LDElement = { id: '', type: 'contact_no' };
const isRead = (state: ElementState | undefined): boolean =>
  state !== undefined && [state.passes, ...Object.values(state.pins)].some((value) => value !== undefined);

/** The power that leaves an element, from the power that reaches it. */
function leaves(element: LDElement, state: ElementState | undefined, left: boolean): boolean {
  if (element === BARE || isCoil(element.type)) return left;
  const passes = state?.passes === true;
  if (element.type === 'function_block') return POWER_OUTPUT[element.fbType?.toUpperCase() ?? ''] ? passes : left;
  if (element.type === 'function' && ldFunctionSpec(element.functionName)?.kind !== 'compare') return left;
  return left && passes;
}

/** `states` is undefined with no session, or when the program does not execute; a value that was not read is never shown as power. */
export function rungPower(rung: LDRung, states: ReadonlyMap<string, ElementState> | undefined): RungPower {
  const grid = rung.grid ?? [];
  const branches = rung.branches ?? [];
  const cols = rung.gridConfig?.cols ?? 0;
  const stateAt = (row: number, col: number) => states?.get(cellElement(rung.id, row, col));
  const rail = grid.some((cells, row) => cells.some((cell, col) => cell.element && isRead(stateAt(row, col))));

  const sides = new Map<string, { left: boolean; right: boolean }>();
  // a bare cell takes part in the walk as an element that passes the power, so the walk tells the power of each cell
  const filled = grid.map((cells) => Array.from({ length: cols }, (_, col) => ({ element: cells[col]?.element ?? BARE, hasWire: true })));
  const end = walkRung<boolean>(filled, branches, cols, {
    rail,
    join: (paths) => paths.includes(true),
    element: (element, row, col, left) => {
      const right = leaves(element, stateAt(row, col), left);
      sides.set(`${row},${col}`, { left, right });
      return right;
    },
    unpowered: () => undefined,
  });
  const outOf = (row: number, col: number) => sides.get(`${row},${col}`)?.right === true;

  return {
    rail,
    into: (row, col) => sides.get(`${row},${col}`)?.left === true,
    outOf,
    opens: (branch) => sides.get(`${branch.rows[0]},${branch.startCol}`)?.left === true,
    closes: (branch) => {
      const { endCol } = branch;
      // branches that end at the same column and share a row close on one vertical wire
      const joined = new Set(branchPaths(branches, branch));
      for (let size = 0; size !== joined.size;) {
        size = joined.size;
        for (const other of branches)
          if (other.endCol === endCol && branchPaths(branches, other).some((row) => joined.has(row)))
            branchPaths(branches, other).forEach((row) => joined.add(row));
      }
      return [...joined].some((row) => outOf(row, endCol));
    },
    end: end === true,
  };
}

/**
 * What of a rung decides its power, as text to compare: its elements, their cells and its branches. A comment, a number and an id
 * do not. Two rungs with the same text have the same power, so the states of a build are those of a rung on screen only then.
 */
export function powerShape(rung: LDRung): string {
  const { grid = [], branches = [], gridConfig } = normalizeGridRung(isGridBasedRung(rung) ? rung : convertToGridRung(rung));
  const cells = grid.map((row) =>
    row.map(({ element: e }) =>
      e ? [e.type, e.variable, e.fbType, e.instance, e.parameters, e.outputs, e.functionName, e.operands, e.output] : null,
    ),
  );
  return JSON.stringify([
    gridConfig?.cols,
    cells,
    branches.map((branch) => [branch.startCol, branch.endCol, branch.rows, branches.findIndex(({ id }) => id === branch.parentBranchId)]),
  ]);
}
