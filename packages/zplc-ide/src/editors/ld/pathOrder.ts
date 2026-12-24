/**
 * The paths of a rung in order, only while the program stays the same (R4-03). A column of a rung runs from top to bottom, so to
 * exchange two rows is to exchange the statements of their coils and blocks: `M := C; X := A AND M` would become `X := A AND M; M := C`,
 * and X would come one scan late. The rows are then left where they are, and the drawing says why.
 */

import { inPathOrder, isCoil, type LDElement, type LDRung } from '../../models/ld';
import { ldFunctionHasOutput, ldFunctionSpec } from '../../models/ldSupport';
import { walkRung } from '../../transpiler/ldPower';
import { POWER_OUTPUT } from '../../transpiler/ldToSTValidation';

interface Cell {
  row: number;
  col: number;
}
export interface PathOrder {
  rung: LDRung;
  /** Where a row went. */
  rowOf: (row: number) => number;
  /** Two elements that would run in the other order, and what one writes and the other uses; no name when a block may act on anything. */
  kept?: { first: Cell; second: Cell; name?: string };
}

type Names = ReadonlySet<string>;
/** One element with statements of its own: what they write and what they read, the power that reaches the element included. */
interface Step extends Cell {
  writes: Names;
  reads: Names;
  /** A block whose effects are not in the rung: one of the project, or one that talks to the network. */
  outside: boolean;
}

const union = (...sets: Names[]): Names => new Set(sets.flatMap((set) => [...set]));
/** The variables a text names, a member by its owner. The language does not tell the case of a letter. */
const named = (...texts: Array<string | undefined>): Names =>
  new Set(texts.flatMap((text) => text?.match(/(?<![\w.#])[A-Za-z_]\w*/g) ?? []).map((name) => name.toUpperCase()));

function stepsOf(rung: LDRung): Step[] {
  const steps: Step[] = [];
  const cols = rung.gridConfig?.cols ?? rung.grid?.[0]?.length ?? 0;
  walkRung<Names>(rung.grid ?? [], rung.branches ?? [], cols, {
    rail: new Set(),
    join: (paths) => union(...paths),
    unpowered: () => undefined,
    element: (element: LDElement, row, col, power) => {
      const step = (writes: Names, uses: Names, outside = false) => steps.push({ row, col, writes, reads: union(power, uses), outside });
      const own = named(element.variable);
      // a plain contact has no statement: its variable is read by what comes after it
      if (element.type === 'contact_no' || element.type === 'contact_nc') return union(power, own);
      if (element.type === 'function_block') {
        const instance = named(element.instance);
        const standard = POWER_OUTPUT[element.fbType?.toUpperCase() ?? ''] !== undefined;
        step(union(instance, named(...Object.values(element.outputs ?? {}))), named(...Object.values(element.parameters ?? {})), !standard);
        return standard ? instance : union(power, instance);
      }
      if (element.type === 'function') {
        const spec = ldFunctionSpec(element.functionName);
        const operands = named(...(element.operands ?? []));
        if (spec?.kind === 'compare') {
          step(new Set(), operands);
          return power;
        }
        step(named(element.output), operands, !spec || !ldFunctionHasOutput(spec));
        return new Set();
      }
      if (isCoil(element.type)) {
        step(own, new Set());
        return new Set();
      }
      // a contact of an edge reads its variable where it is
      step(new Set(), own);
      return power;
    },
  });
  return steps;
}

export function orderPaths(rung: LDRung): PathOrder {
  const ordered = inPathOrder(rung);
  if (ordered.rung === rung) return ordered;
  const steps = stepsOf(rung);
  for (const [index, first] of steps.entries())
    for (const second of steps.slice(index + 1)) {
      if (first.col !== second.col || ordered.rowOf(first.row) < ordered.rowOf(second.row)) continue;
      const name =
        [...first.writes].find((each) => second.reads.has(each) || second.writes.has(each)) ??
        [...second.writes].find((each) => first.reads.has(each));
      if (name === undefined && !first.outside && !second.outside) continue;
      const cell = ({ row, col }: Step): Cell => ({ row, col });
      return { rung, rowOf: (row) => row, kept: { first: cell(first), second: cell(second), ...(name ? { name } : {}) } };
    }
  return ordered;
}
