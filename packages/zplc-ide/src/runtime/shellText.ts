/**
 * What the Zephyr shell of the firmware sends while a line is typed with its echo on: the prompt is 8 columns (`zplc:~$ `),
 * the terminal is 80 columns wide, and the shell moves to the next line after the column that reaches the width. Every token of a
 * checked command is quoted and the line ends in a space, so an Enter that arrives early leaves a quote open or an argument missing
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

/** The tokens and open quote of a shell line, as z_shell_make_argv and make_argv read it. */
function shellTokens(line: string): { tokens: string[]; quote: string } {
  const tokens: string[] = [];
  let index = 0;
  let open = '';
  while (index < line.length) {
    while (index < line.length && /\s/.test(line[index]!)) index += 1;
    if (index >= line.length) break;
    let out = '';
    let quote = '';
    while (index < line.length) {
      const char = line[index]!;
      if (!quote) {
        if (/\s/.test(char)) break;
        if (char === '\\') {
          index += 1;
          if (index < line.length) {
            out += line[index]!;
            index += 1;
          }
          continue;
        }
        if (char === "'" || char === '"') {
          quote = char;
          index += 1;
          continue;
        }
        out += char;
        index += 1;
        continue;
      }
      if (char === quote) {
        quote = '';
        index += 1;
        continue;
      }
      if (char === '\\') {
        const next = index + 1 < line.length ? line[index + 1]! : '';
        if (next === quote) {
          out += quote;
          index += 2;
          continue;
        }
        if (next === '0') {
          let end = index + 2;
          let value = 0;
          let digits = 0;
          while (end < line.length && digits < 3 && /[0-7]/.test(line[end]!)) {
            value = (value << 3) | Number(line[end]);
            end += 1;
            digits += 1;
          }
          if (digits) {
            out += String.fromCharCode(value);
            index = end;
            continue;
          }
        }
        if (next === 'x') {
          let end = index + 2;
          let value = 0;
          let digits = 0;
          while (end < line.length && digits < 2 && /[0-9a-fA-F]/.test(line[end]!)) {
            value = (value << 4) | Number.parseInt(line[end]!, 16);
            end += 1;
            digits += 1;
          }
          if (digits) {
            out += String.fromCharCode(value);
            index = end;
            continue;
          }
        }
        out += '\\';
        index += 1;
        continue;
      }
      out += char;
      index += 1;
    }
    if (quote) open = quote;
    tokens.push(out);
  }
  return { tokens, quote: open };
}

function quoteToken(token: string): string {
  let out = '"';
  for (const char of token) {
    const code = char.charCodeAt(0);
    if (char === '"') out += '\\x22';
    else if (char === '\\') out += '\\x5c';
    else if (code < 0x20 || code === 0x7f) out += `\\x${code.toString(16).padStart(2, '0')}`;
    else out += char;
  }
  return `${out}"`;
}

/** The line as it is typed: every token quoted and a space at the end, so a byte added before Enter is one more argument. */
export function checkedLine(command: string): string {
  const { tokens, quote } = shellTokens(command);
  if (quote) throw new Error(`the command has an open quote: ${JSON.stringify(command)}`);
  if (!tokens.length) return '';
  return `${tokens.map(quoteToken).join(' ')} `;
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
