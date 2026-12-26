/**
 * What the Zephyr shell of the firmware sends while a line is typed with its echo on: the prompt is 8 columns (`zplc:~$ `),
 * the terminal is 80 columns wide, and the shell moves to the next line after the column that reaches the width. The line of a
 * checked command quotes its last word and ends in a space, so an Enter that arrives early leaves a quote open and an extra
 * character at Enter is one more argument.
 */
const PROMPT_COLUMNS = 'zplc:~$ '.length;
const TERMINAL_COLUMNS = 80;
/** Ctrl+U at the start of a line clears to the end of the screen. */
export const CLEAR_ECHO = '\x1b[J';

/** The echo of `line` typed at the end of an empty shell line, with the breaks the shell prints on a long line. */
export function shellWrap(line: string): string {
  let out = '';
  for (let index = 0; index < line.length; index++) {
    out += line[index]!;
    if ((PROMPT_COLUMNS + index + 1) % TERMINAL_COLUMNS === 0) out += '\r\n';
  }
  return out;
}

/** The line that is typed for a checked command: its last word in quotes and a space at the end. */
export function checkedLine(command: string): string {
  const trimmed = command.trim();
  const split = trimmed.lastIndexOf(' ');
  if (split < 0) return `"${trimmed}" `;
  return `${trimmed.slice(0, split + 1)}"${trimmed.slice(split + 1)}" `;
}

/** The raw echo the real shell sends for CLEAR_LINE followed by the checked line. */
export const checkedEcho = (line: string): string => CLEAR_ECHO + shellWrap(line);
