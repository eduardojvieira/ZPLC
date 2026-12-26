/**
 * What the Zephyr shell of the firmware sends while a line is typed with its echo on: the prompt is 8 columns (`zplc:~$ `),
 * the terminal is 80 columns wide, and the shell moves to the next line after the column that reaches the width. The last word of a
 * checked command is quoted and the line ends in a space, so an Enter that arrives early leaves an open quote or a missing argument
 * and a character added before Enter is one more argument. The rules are the same as tools/hil/checked_line.py and
 * packages/zplc-hil/src/checkedLine.ts.
 */
const PROMPT_COLUMNS = 'zplc:~$ '.length;
const TERMINAL_COLUMNS = 80;
/** Ctrl+U at the start of a line clears to the end of the screen. */
export const CLEAR_ECHO = '\x1b[J';
/** Ctrl+U: what somebody left on the line is not part of the command. */
export const CLEAR_LINE = '\x15';
/**
 * What stands on the line never runs. With the echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse the
 * line. Two Ctrl+U: if the last byte arrived as ESC, the shell's ESC state swallows the first one.
 */
export const SPOIL_LINE = `${CLEAR_LINE}${CLEAR_LINE}zzz"\r\n`;

const alreadyQuoted = (word: string): boolean =>
  word.length >= 2 && ((word.startsWith('"') && word.endsWith('"')) || (word.startsWith("'") && word.endsWith("'")));

/** The line as it is typed: the last word quoted and a space at the end, unless that word is already in quotes. */
export function checkedLine(command: string): string {
  const trimmed = command.trim();
  const split = trimmed.lastIndexOf(' ');
  if (split < 0) return alreadyQuoted(trimmed) ? `${trimmed} ` : `"${trimmed}" `;
  const last = trimmed.slice(split + 1);
  if (alreadyQuoted(last)) return `${trimmed} `;
  return `${trimmed.slice(0, split + 1)}"${last}" `;
}

/** The echo of `line` typed at the end of an empty shell line, with the breaks the shell prints on a long line. */
export function shellWrap(line: string): string {
  let out = '';
  for (let index = 0; index < line.length; index++) {
    out += line[index]!;
    if ((PROMPT_COLUMNS + index + 1) % TERMINAL_COLUMNS === 0) out += '\r\n';
  }
  return out;
}

/** The raw echo the real shell sends for CLEAR_LINE followed by the checked line. */
export const checkedEcho = (line: string): string => CLEAR_ECHO + shellWrap(line);
