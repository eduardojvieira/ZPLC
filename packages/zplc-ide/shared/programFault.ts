/**
 * The fault that stopped a program, as it crosses a process (R4-08, R4-09): its cause and its place in the source. No text: the
 * renderer words it in the language of the interface (`faultText` of src/runtime/programFault.ts).
 */
export const FAULT_CAUSES = ['divisionByZero', 'outOfRange', 'endless', 'deadline', 'other'] as const;
export type FaultCause = (typeof FAULT_CAUSES)[number];

export interface LocatedFault {
  cause: FaultCause;
  /** The error number of the VM, 0 when the fault is not of the VM. */
  code: number;
  unit?: string;
  /** Only for a text program: the lines of a diagram are of the Structured Text generated from it. */
  line?: number;
}

/** One line of plain text, in the place of a fault and in the status rail: every sign that a name or a sentence can have, but no control character and no markup. */
export const PLAIN_LINE = /^[^\p{C}<>]+$/u;

/** The name of a program or of a file, which a person names freely; never a path. */
export const isFaultUnit = (unit: string): boolean => unit.length <= 128 && PLAIN_LINE.test(unit) && !/[\\/]/.test(unit);

/** A fault that another process sent: the same shape again, or undefined. */
export function parseLocatedFault(value: unknown): LocatedFault | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { cause, code, unit, line } = value as Record<string, unknown>;
  const known = FAULT_CAUSES.find((candidate) => candidate === cause);
  if (!known || typeof code !== 'number' || !Number.isInteger(code) || code < 0 || code > 0xff) return undefined;
  if (unit !== undefined && (typeof unit !== 'string' || !isFaultUnit(unit))) return undefined;
  if (line !== undefined && (typeof line !== 'number' || !Number.isInteger(line) || line < 1 || line > 1_000_000)) return undefined;
  return { cause: known, code, ...(unit === undefined ? {} : { unit }), ...(line === undefined ? {} : { line }) };
}
