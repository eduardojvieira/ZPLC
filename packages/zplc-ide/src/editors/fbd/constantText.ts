/** A value as a person writes it, for a constant block (LNG-012) and for the initial value of a variable (LNG-031). */

const CONSTANT_BOOL = /^(TRUE|FALSE)$/i;
const CONSTANT_TIME = /^(?:T|TIME)#(.+)$/i;
const CONSTANT_INTEGER = /^[+-]?\d+$/;
const CONSTANT_REAL = /^[+-]?\d+\.\d+(?:[eE][+-]?\d+)?$/;
const CONSTANT_STRING = /^'((?:[^']|'')*)'$/;

/**
 * The type and value of a constant from what was typed: TRUE or FALSE, a whole number (which names no type, so that it
 * goes where any number does), a real number, a time `T#500ms`, or a string in single quotes. Nothing else is a value.
 */
export function parseConstant(text: string): { dataType?: string; value: boolean | number | string } | undefined {
  const typed = text.trim();
  if (CONSTANT_BOOL.test(typed)) return { dataType: 'BOOL', value: typed.toUpperCase() === 'TRUE' };
  const time = CONSTANT_TIME.exec(typed);
  if (time) return { dataType: 'TIME', value: `T#${time[1]}` };
  if (CONSTANT_INTEGER.test(typed)) return { value: Number(typed) };
  if (CONSTANT_REAL.test(typed)) return { dataType: 'REAL', value: Number(typed) };
  const string = CONSTANT_STRING.exec(typed);
  if (string) return { dataType: 'STRING', value: string[1]!.replaceAll("''", "'") };
  return undefined;
}
