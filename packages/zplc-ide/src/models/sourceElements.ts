/**
 * The elements of a source file that the author edited, and the map from the Structured Text that a visual or IL
 * source is translated to back to them (LNG-003, LNG-004, LNG-026).
 *
 * An element is named by a short id whose form says what it is:
 *
 *   IL    line:12                      a line of the IL source
 *   LD    rung:rung_1                  a rung
 *         rung:rung_1/cell:0,3         the cell at row 0, column 3 of a rung
 *         rung:rung_1/element:c1       an element of a rung that has no grid (a file written as a list of elements)
 *   FBD   block:and_1                  a block
 *         connection:w3                a wire
 *   SFC   step:s1  transition:t1       a step, a transition (and its condition)
 *         step:s1/enter                the statement that makes the step active when a transition enters it
 *         transition:t1/fire           the statement that deactivates the steps a transition leaves when it fires
 *         action:a1                    an action (and its body)
 *
 * Ids written by the author are percent-encoded where they hold `:`, `/` or `,`, so the form is unambiguous.
 */

import { t } from '../i18n';
import type { ElementNames } from './elementNames';
import type { DebugMonitorEntry, DebugPowerExpr } from '@zplc/compiler';

export type SourceElementId = string;

/**
 * How an online display reads the state of an element: which variable of the program holds it (LNG-006). A transpiler
 * returns these beside its source map; the build puts them in the debug map, so the display reads what the map says
 * and not what the name of a variable suggests.
 */
export type MonitorEntry = DebugMonitorEntry;
/** The power at a point of a Ladder rung, as an expression of the variables that make it up. */
export type PowerExpr = DebugPowerExpr;

export type ElementLanguage = 'IL' | 'LD' | 'FBD' | 'SFC';

export interface ParsedElement {
  language: ElementLanguage;
  kind: 'line' | 'rung' | 'cell' | 'element' | 'block' | 'connection' | 'step' | 'transition' | 'action';
  /** The id the file gives it; the number of the line for an IL line. */
  id: string;
  /** For a step or a transition: the statement of the chart that the id names (`enter`, `fire`), when it is not the whole. */
  role?: 'enter' | 'fire';
  /** For a cell or an element of a rung: the rung. */
  rung?: string;
  row?: number;
  col?: number;
}

const encode = (id: string | number): string => encodeURIComponent(String(id));

export const ilLineElement = (line: number): SourceElementId => `line:${line}`;
export const rungElement = (rung: string | number): SourceElementId => `rung:${encode(rung)}`;
export const cellElement = (rung: string | number, row: number, col: number): SourceElementId => `${rungElement(rung)}/cell:${row},${col}`;
export const rungItemElement = (rung: string | number, id: string): SourceElementId => `${rungElement(rung)}/element:${encode(id)}`;
export const blockElement = (id: string): SourceElementId => `block:${encode(id)}`;
export const connectionElement = (id: string): SourceElementId => `connection:${encode(id)}`;
export const stepElement = (id: string): SourceElementId => `step:${encode(id)}`;
export const transitionElement = (id: string): SourceElementId => `transition:${encode(id)}`;
export const actionElement = (id: string): SourceElementId => `action:${encode(id)}`;

/** The longest element id a diagnostic may carry across the main process and the window. */
export const SOURCE_ELEMENT_ID_MAX_CHARS = 256;
const ELEMENT_ID_FORM = new RegExp(
  String.raw`^(?:line|rung|block|connection|step|transition|action):[A-Za-z0-9_%.,!~*'()` +
    String.raw`-]+(?:\/(?:cell:\d+,\d+|element:[A-Za-z0-9_%.,!~*'()-]+|enter|fire))?$`,
);

/**
 * Whether a value is an element id as the ids above are written: the part before the first `:` names the kind, the ids are
 * percent-encoded, at most 256 characters. A diagnostic carries its element across the process boundary only when it is
 * (`electron/workspaceCompileFailure.ts` keeps a copy of this form, and its test holds the two equal).
 */
export function isSourceElementId(value: unknown): value is SourceElementId {
  return typeof value === 'string' && value.length <= SOURCE_ELEMENT_ID_MAX_CHARS && ELEMENT_ID_FORM.test(value);
}

const LANGUAGE_OF: Record<string, ElementLanguage> = {
  line: 'IL',
  rung: 'LD',
  block: 'FBD',
  connection: 'FBD',
  step: 'SFC',
  transition: 'SFC',
  action: 'SFC',
};

export function parseElement(element: SourceElementId): ParsedElement | undefined {
  const [head, tail, extra] = element.split('/');
  if (extra !== undefined) return undefined;
  const split = (part: string): [string, string] | undefined => {
    const at = part.indexOf(':');
    return at > 0 ? [part.slice(0, at), part.slice(at + 1)] : undefined;
  };
  const first = split(head ?? '');
  if (!first || !LANGUAGE_OF[first[0]]) return undefined;
  const [kind, raw] = first;
  const id = decodeURIComponent(raw);
  if (tail === undefined) return { language: LANGUAGE_OF[kind]!, kind: kind as ParsedElement['kind'], id };
  if ((kind === 'step' && tail === 'enter') || (kind === 'transition' && tail === 'fire')) {
    return { language: 'SFC', kind, id, role: tail };
  }
  const second = split(tail);
  if (kind !== 'rung' || !second) return undefined;
  if (second[0] === 'cell') {
    const match = /^(\d+),(\d+)$/.exec(second[1]);
    return match
      ? { language: 'LD', kind: 'cell', id: `${match[1]},${match[2]}`, rung: id, row: Number(match[1]), col: Number(match[2]) }
      : undefined;
  }
  return second[0] === 'element' ? { language: 'LD', kind: 'element', id: decodeURIComponent(second[1]), rung: id } : undefined;
}

/** Whether `inner` is `outer` or a part of it (a cell is part of its rung). */
export function elementWithin(outer: SourceElementId, inner: SourceElementId): boolean {
  return inner === outer || inner.startsWith(`${outer}/`);
}

/** The element in words, for a message: `LD rung 'rung_1', cell 0,3`. */
export function describeElement(element: SourceElementId): string {
  const parsed = parseElement(element);
  if (!parsed) return element;
  switch (parsed.kind) {
    case 'line':
      return `IL line ${parsed.id}`;
    case 'rung':
      return `LD rung '${parsed.id}'`;
    case 'cell':
      return `LD rung '${parsed.rung}', cell ${parsed.row},${parsed.col}`;
    case 'element':
      return `LD rung '${parsed.rung}', element '${parsed.id}'`;
    case 'block':
      return `FBD block '${parsed.id}'`;
    case 'connection':
      return `FBD wire '${parsed.id}'`;
    case 'step':
      return `SFC step '${parsed.id}'`;
    case 'transition':
      return `SFC transition '${parsed.id}' condition`;
    case 'action':
      return `SFC action '${parsed.id}' body`;
  }
}

// =============================================================================
// Source map: generated Structured Text line -> element
// =============================================================================

/** Lines `line` to `endLine` (1-based, inclusive) of the generated Structured Text were written for `element`. */
export interface SourceMapRange {
  line: number;
  endLine: number;
  element: SourceElementId;
}

/** One diagnostic of a transpiler: the message, and the element it is about when it has one. */
export interface ElementDiagnostic {
  message: string;
  element?: SourceElementId;
  /** The line of the IL source, for an IL diagnostic. */
  line?: number;
}

/**
 * The element a line of the generated source belongs to: the narrowest range that holds it (a cell inside a rung),
 * or undefined for a line that is scaffolding (a declaration the author did not write, the header, the END_PROGRAM).
 */
export function elementAtLine(map: readonly SourceMapRange[] | undefined, line: number): SourceElementId | undefined {
  let best: SourceMapRange | undefined;
  for (const range of map ?? []) {
    if (line < range.line || line > range.endLine) continue;
    if (
      !best ||
      range.endLine - range.line < best.endLine - best.line ||
      (range.endLine - range.line === best.endLine - best.line && range.element.length > best.element.length)
    )
      best = range;
  }
  return best?.element;
}

/**
 * The names that a transpiler made, in capitals, each with what the person writes for it: `X_STEP_INIT` is `Init.X`. One that only the
 * program uses has nothing.
 */
export type GeneratedNames = ReadonlyMap<string, string | undefined>;

const NEAR = '. Nearest valid names: ';

/** What the compiler says, with the names of the person in place of the generated ones, and none offered that a person cannot write. */
function asWritten(detail: string, names: GeneratedNames | undefined): string {
  if (!names) return detail;
  // the time of a step is a member of its timer: `T_step_run.ET`, or `T_step_run` alone when the compiler names the first word
  const back = (text: string): string =>
    text.replace(/(?<![\w.])([A-Za-z_]\w*)(?:\.ET\b)?/g, (word, name: string) => names.get(name.toUpperCase()) ?? word);
  const [said, near] = detail.split(NEAR) as [string, string?];
  if (near === undefined) return back(detail);
  const only = (name: string): boolean => names.has(name.toUpperCase()) && names.get(name.toUpperCase()) === undefined;
  const offered = near.split(', ').filter((name) => !only(name));
  return back(said) + (offered.length > 0 ? NEAR + back(offered.join(', ')) : '');
}

/**
 * What the compiler says at a place of the Structured Text generated from a chart, with the names that the person reads on it.
 * When the text of an action or of a condition ends too soon, the compiler finds the word that the transpiler writes after it,
 * `END_IF;` alone in its line or the `);` that closes the assignment: the person did not write that one, so the
 * message says that their text ends there. Nor does it ask them for that `)` when a condition goes on
 * after its expression: it says that the rest is one too many.
 */
export function inTheTextOf(
  element: SourceElementId | undefined,
  generated: string,
  at: { detail: string; line: number; column: number },
  names?: GeneratedNames,
): string {
  const detail = asWritten(at.detail, names);
  const lines = generated.split('\n').slice(0, at.line);
  const line = lines.pop() ?? '';
  const condition = element?.startsWith('transition:') === true;
  if (condition ? line.slice(at.column - 1) === ');' : element?.startsWith('action:') && at.column === 1 && line === 'END_IF;')
    return detail.replace(/\bgot '(?:END_IF|\))'/, 'got the end of the text');
  if (!condition) return detail;
  // a condition can take more than one line: from its assignment to the word that was found
  const before = [...lines, line.slice(0, at.column - 1)].join('\n');
  const written = before.slice(before.lastIndexOf('\n_C_') + 1).replace(/'(?:\$.|[^'$])*'|"(?:\$.|[^"$])*"/g, '');
  if (written.split('(').length - written.split(')').length !== 1) return detail;
  return detail.replace(
    /\bExpected \) after expression, got ('[^']*')/,
    'Unexpected $1 after the condition: it is one expression, so join its parts with an operator, such as AND or OR',
  );
}

/** The generated lines written for `element` and for the parts of it, ascending. */
export function linesOfElement(map: readonly SourceMapRange[] | undefined, element: SourceElementId): number[] {
  const lines = new Set<number>();
  for (const range of map ?? []) {
    if (!elementWithin(element, range.element)) continue;
    for (let line = range.line; line <= range.endLine; line += 1) lines.add(line);
  }
  return [...lines].sort((a, b) => a - b);
}

/**
 * The lines of a generated source as a transpiler writes them, each with the element it is for. An entry may hold more
 * than one line (a comment or an action body with line breaks): the numbers of the map count them.
 */
export class Listing {
  private readonly texts: string[] = [];
  private readonly owners: Array<SourceElementId | undefined> = [];

  push(text: string, element?: SourceElementId): void {
    this.texts.push(text);
    this.owners.push(element);
  }

  /** Append the lines of another listing, those of an element it holds keeping their element. */
  append(other: Listing, element?: SourceElementId): void {
    other.texts.forEach((text, index) => this.push(text, other.owners[index] ?? element));
  }

  get length(): number {
    return this.texts.length;
  }

  toString(): string {
    return this.texts.join('\n');
  }

  /** The map: adjacent lines of one element are one range. */
  sourceMap(): SourceMapRange[] {
    const ranges: SourceMapRange[] = [];
    let line = 1;
    this.texts.forEach((text, index) => {
      const lines = text.split('\n').length;
      const element = this.owners[index];
      if (element !== undefined) {
        const last = ranges[ranges.length - 1];
        if (last && last.element === element && last.endLine === line - 1) last.endLine = line + lines - 1;
        else ranges.push({ line, endLine: line + lines - 1, element });
      }
      line += lines;
    });
    return ranges;
  }
}

/**
 * The problems a transpiler finds, as the messages it has always returned and, for each, the element it is about.
 * `within` sets the element of the problems pushed while it runs.
 */
export class Problems {
  readonly messages: string[] = [];
  readonly diagnostics: ElementDiagnostic[] = [];
  private current: SourceElementId | undefined;

  push(message: string, element: SourceElementId | undefined = this.current): void {
    this.messages.push(message);
    this.diagnostics.push(element === undefined ? { message } : { message, element });
  }

  /** The element the problems pushed now are about. */
  get element(): SourceElementId | undefined {
    return this.current;
  }

  /** Set the element of the problems pushed from now on, for a loop that has `continue` in it; `undefined` ends it. */
  focus(element: SourceElementId | undefined): void {
    this.current = element;
  }

  within<T>(element: SourceElementId | undefined, run: () => T): T {
    const outer = this.current;
    this.current = element;
    try {
      return run();
    } finally {
      this.current = outer;
    }
  }

  get length(): number {
    return this.messages.length;
  }
}

/** An error that is about one element: the transpilers throw it where the element is known. */
export class ElementError extends Error {
  readonly element: SourceElementId | undefined;

  constructor(message: string, element?: SourceElementId) {
    super(message);
    this.name = 'ElementError';
    this.element = element;
  }
}

/** `describeElement` in the interface language, for what the author reads in the Studio (search results, the place bar). */
export function describeElementInUi(element: SourceElementId, names?: ElementNames): string {
  const parsed = parseElement(element);
  if (!parsed) return element;
  const id = names?.of(parsed.kind, parsed.id) ?? parsed.id;
  const rung = parsed.rung === undefined ? '' : (names?.of('rung', parsed.rung) ?? parsed.rung);
  switch (parsed.kind) {
    case 'line':
      return t('place.ilLine', { id });
    case 'rung':
      return t('place.rung', { id });
    case 'cell':
      return t(parsed.row ? 'place.cellInRow' : 'place.cell', { rung, row: (parsed.row ?? 0) + 1, col: (parsed.col ?? 0) + 1 });
    case 'element':
      return t('place.element', { rung, id });
    case 'block':
      return t('place.block', { id });
    case 'connection':
      return t('place.wire', { id });
    case 'step':
      return t('place.step', { id });
    case 'transition':
      return t('place.transition', { id });
    case 'action':
      return t('place.action', { id });
  }
}
