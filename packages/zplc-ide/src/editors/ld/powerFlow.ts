/**
 * The power on every wire of a rung online (LNG-006, UX-009). The state of an element says the power that leaves it, from the
 * debug map; the wires, the bare cells and the branches are followed by `walkRung`, the walk the transpiler generates the program
 * with, so the drawing joins and splits the power where the program does.
 *
 * What each element does with the power that reaches it:
 *  - a contact passes it when it conducts (a normally closed one while its variable is FALSE, an edge one in the scan of its edge);
 *  - a coil, of any kind, passes it on unchanged, as IEC 61131-3 states: its variable does not matter to the wire on its right;
 *  - a function box passes EN on, and a comparison only while it holds;
 *  - a function block gives its own output (Q), which may be TRUE with no power on its left: a TOF, a counter.
 *
 * The values are read after the scan, and a rung keeps the power it ran with in a variable: when another rung writes a contact
 * later in the scan the two differ. Only a function block is a source, so nothing else shows power on its right without it on its left.
 */

import type { LDBranch, LDElement, LDRung } from '../../models/ld';
import { cellElement } from '../../models/sourceElements';
import type { ElementState } from '../../monitoring/elementStates';
import { SIGNAL_PAINT } from '../../theme/signalTone';
import { walkRung } from '../../transpiler/ldPower';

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
  state !== undefined && [state.value, ...Object.values(state.pins)].some((value) => value !== undefined);

/** `states` is undefined with no session; a value that was not read is never shown as power. */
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
      const out = element === BARE || stateAt(row, col)?.powerOut === true;
      const right = element.type === 'function_block' ? rail && out : left && out;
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
    closes: ({ rows, endCol }) => {
      // branches that end at the same column and share a row close on one vertical wire
      const joined = new Set(rows);
      for (let size = 0; size !== joined.size;) {
        size = joined.size;
        for (const other of branches)
          if (other.endCol === endCol && other.rows.some((row) => joined.has(row))) other.rows.forEach((row) => joined.add(row));
      }
      return [...joined].some((row) => outOf(row, endCol));
    },
    end: end === true,
  };
}
