/**
 * What builds and is almost surely not what was meant (WE-13): a timer with no time, a rung that writes nothing, a contact after the coil,
 * two initial steps, a step that nothing reaches. The language allows each, so they are warnings and never stop a build.
 */

import type { PLCLanguage } from '../compiler/index.ts';
import {
  blockElement,
  cellElement,
  rungElement,
  stepElement,
  transitionElement,
  type ElementDiagnostic,
  type SourceElementId,
} from '../models/sourceElements.ts';
import { rungFaults, type LDRung } from '../models/ld.ts';
import { LD_COIL_TYPES, LD_CONTACT_TYPES, ldFunctionSpec } from '../models/ldSupport.ts';

/** The inputs without which a standard block does nothing, or acts at once, and what happens then. */
const NEEDED: Record<string, Record<string, string>> = {
  ...Object.fromEntries(
    ['TON', 'TOF', 'TP'].map((type) => [type, { IN: 'the timer never starts', PT: 'the time is zero, so the timer does not wait' }]),
  ),
  CTU: { CU: 'the counter never counts', PV: 'the limit is zero, so Q is TRUE from the start' },
  CTD: { CD: 'the counter never counts', PV: 'the counter has nothing to load' },
  CTUD: { PV: 'the limit is zero, so QU is TRUE from the start' },
  R_TRIG: { CLK: 'the block never sees an edge' },
  F_TRIG: { CLK: 'the block never sees an edge' },
};

type Row = Record<string, unknown>;
type Tell = (message: string, element: SourceElementId) => void;
const CONTACTS: ReadonlySet<string> = new Set(LD_CONTACT_TYPES);
const COILS: ReadonlySet<string> = new Set(LD_COIL_TYPES);

function ladder(rungs: Row[], tell: Tell): void {
  for (const rung of rungs) {
    if (!Array.isArray(rung.grid)) continue;
    const here = rungElement(String(rung.id));
    const cells = (rung.grid as Array<Array<{ element?: Row | null } | null>>).flatMap((line, row) =>
      line.flatMap((cell, col) => (cell?.element ? [{ element: cell.element, type: String(cell.element.type), row, col }] : [])),
    );
    if (cells.length === 0) {
      tell(`Rung '${String(rung.id)}' is empty: it does nothing`, here);
      continue;
    }
    const writes = ({ type, element }: (typeof cells)[number]): boolean =>
      COILS.has(type) ||
      type === 'function_block' ||
      (type === 'function' && ldFunctionSpec(String(element.functionName))?.kind !== 'compare');
    if (!cells.some(writes)) tell(`Rung '${String(rung.id)}' writes nothing: it has no coil, so its result is lost`, here);
    // the notice over the rung in the editor says the same of a contact that a bare wire goes around (R4-03)
    const short = rungFaults(rung as unknown as LDRung).flatMap((fault) => (fault.kind === 'short' ? [`${fault.row},${fault.col}`] : []));
    for (const { element, type, row, col } of cells) {
      const at = cellElement(String(rung.id), row, col);
      if (short.includes(`${row},${col}`))
        tell(`Contact '${String(element.id)}' has no effect: a wire with no element runs in parallel with it`, at);
      // one that has another coil or block after it acts on that one
      const after = cells.filter((other) => other.row === row && other.col > col).some(writes);
      if (CONTACTS.has(type) && !after && cells.some((other) => other.row === row && other.col < col && COILS.has(other.type)))
        tell(`Contact '${String(element.id)}' is after the coil: it does not act on it. Put the conditions before the coil`, at);
      if (type !== 'function_block') continue;
      const given = (element.parameters ?? {}) as Record<string, unknown>;
      // the power of the rung is the first input: only the values are missed here
      for (const [pin, effect] of Object.entries(NEEDED[String(element.fbType)] ?? {}))
        if (pin.startsWith('P') && !given[pin]) tell(`Function block '${String(element.id)}' has no value on ${pin}: ${effect}`, at);
    }
  }
}

function functionBlocks(blocks: Row[], connections: Row[], tell: Tell): void {
  const wired = new Set(connections.map(({ to }) => `${String((to as Row)?.block)}.${String((to as Row)?.port)}`));
  for (const { id, type } of blocks)
    for (const [pin, effect] of Object.entries(NEEDED[String(type)] ?? {}))
      if (!wired.has(`${String(id)}.${pin}`))
        tell(`FBD block '${String(id)}' (${String(type)}) has nothing wired to ${pin}: ${effect}`, blockElement(String(id)));
  // the last one that runs wins, and the drawing does not show which one that is
  const writers = new Set<string>();
  for (const { id, type, variableName } of blocks) {
    if ((type !== 'output' && type !== 'variable') || !wired.has(`${String(id)}.IN`)) continue;
    const name = String(variableName);
    if (writers.has(name.toUpperCase()))
      tell(
        `FBD block '${String(id)}' (${String(type)}) writes '${name}', which another block writes too: ` +
          'only the last one that runs counts. Write it in one place',
        blockElement(String(id)),
      );
    writers.add(name.toUpperCase());
  }
}

/**
 * A condition without the spaces, the letter case and the parentheses around the whole of it, none of which change what it says. What is
 * between quotes stays as it is: there `'a'` and `'A'` are two texts.
 */
function bare(condition: unknown): string {
  let text = String(condition)
    .trim()
    .replace(/(['"])(?:\$.|(?!\1|\$).)*\1|\s+|[^\s'"]+/g, (part, quote) => (quote ? part : part.trim() === '' ? ' ' : part.toUpperCase()));
  const whole = (): boolean => {
    let depth = 0;
    return (
      text.startsWith('(') &&
      [...text].every((char, at) => (depth += char === '(' ? 1 : char === ')' ? -1 : 0) > 0 || at === text.length - 1)
    );
  };
  while (whole()) text = text.slice(1, -1).trim();
  return text;
}
/** What a condition denies when it is only that: `NOT Ready`, `NOT (Ready AND Go)`. */
function denied(condition: unknown): string | undefined {
  const rest = /^NOT\b(.*)$/.exec(bare(condition))?.[1]?.trim();
  return rest !== undefined && (/^[\w.]+$/.test(rest) || bare(rest) !== rest) ? bare(rest) : undefined;
}
/** One condition is the other one denied, so they are never both true. A condition written in another way is not judged. */
const opposite = (one: Row, other: Row): boolean =>
  denied(one.condition) === bare(other.condition) || denied(other.condition) === bare(one.condition);

function chart(steps: Row[], transitions: Row[], tell: Tell): void {
  const entered = new Set(transitions.flatMap(({ toStep, toSteps }) => [toStep, ...(Array.isArray(toSteps) ? toSteps : [])]));
  const initial = steps.filter((step) => step.isInitial === true);
  for (const { id } of initial.slice(1))
    tell(`Step '${String(id)}' is a second initial step: the chart starts with both active`, stepElement(String(id)));
  for (const { id, isInitial } of steps)
    if (isInitial !== true && !entered.has(id))
      tell(`Step '${String(id)}' is never active: no transition leads to it`, stepElement(String(id)));
  // the order in which they are tried decides which one fires, and without a priority the drawing does not show it
  const leaves = ({ fromStep, fromSteps }: Row): unknown[] => (Array.isArray(fromSteps) ? fromSteps : [fromStep]);
  transitions.forEach((later, index) => {
    const told = (other: Row): boolean =>
      typeof other.priority === 'number' && typeof later.priority === 'number' && other.priority !== later.priority;
    const rival = transitions
      .slice(0, index)
      .find((other) => leaves(other).some((step) => leaves(later).includes(step)) && !told(other) && !opposite(other, later));
    if (rival)
      tell(
        `Transition '${String(later.id)}' leaves the same step as transition '${String(rival.id)}', and no priority says which is ` +
          'tried first: the order in the file decides. Give each its own priority',
        transitionElement(String(later.id)),
      );
  });
}

/** The warnings of a diagram that translated, which has therefore the form of one. */
export function diagramWarnings(content: string, language: PLCLanguage): ElementDiagnostic[] {
  if (language !== 'LD' && language !== 'FBD' && language !== 'SFC') return [];
  const model = JSON.parse(content) as Record<string, Row[] | undefined>;
  const found: ElementDiagnostic[] = [];
  const tell: Tell = (message, element) => found.push({ message, element });
  if (language === 'LD') ladder(model.rungs ?? [], tell);
  if (language === 'FBD') functionBlocks(model.blocks ?? [], model.connections ?? [], tell);
  if (language === 'SFC') chart(model.steps ?? [], model.transitions ?? [], tell);
  return found;
}
