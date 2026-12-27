/**
 * What a lesson looks for by its name and does not find as it expects, as it crosses a process: names and no text. The renderer words it
 * in the language of the interface (`learn.misfit.<kind>`).
 *
 * - `part`: the scene has no part of that name. `signal`: the part is there and has no such signal.
 * - `program`, `variable`: the project has no program, or the program `of` no variable, of that name. `point`: the plant map names a
 *   variable that the program does not have.
 * - `type`: the variable has another type than `of`. `input`, `output`: it is not at an address of that kind.
 */
export const MISFIT_KINDS = ['part', 'signal', 'program', 'variable', 'point', 'type', 'input', 'output'] as const;
export interface LessonMisfit {
  kind: (typeof MISFIT_KINDS)[number];
  names: string[];
  of?: string;
}

const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}(\.[A-Za-z_][A-Za-z0-9_]{0,63})?$/;
const isName = (value: unknown): value is string => typeof value === 'string' && NAME.test(value);

/** What another process sent: the same shape again, or undefined. */
export function parseLessonMisfit(value: unknown): LessonMisfit | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const { kind, names, of } = value as Record<string, unknown>;
  const known = MISFIT_KINDS.find((candidate) => candidate === kind);
  if (!known || !Array.isArray(names) || names.length === 0 || names.length > 8 || !names.every(isName)) return undefined;
  if ((known === 'variable' || known === 'type') !== (of !== undefined) || (of !== undefined && !isName(of))) return undefined;
  return { kind: known, names: [...names], ...(of === undefined ? {} : { of }) };
}
