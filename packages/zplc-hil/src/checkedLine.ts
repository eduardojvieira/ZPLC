/**
 * A line of the shell that names an address or a value runs only when the board has it whole.
 *
 * The text shell has no checksum: a lost or changed digit of `force set 0x1000 01` is another force, and the answer is OK too. But the
 * shell echoes what it takes, before Enter. So the line is typed without Enter, its raw echo is compared with the echo of the line typed
 * without damage (including the breaks of a long line at the width of the terminal), and only then Enter is sent; a line that arrived
 * damaged is cleared and typed again. ZPLC does the same in packages/zplc-ide/src/runtime/checkedCommand.ts, which works on the Web
 * Serial connection of the application: this package does not depend on it, so this is a small copy of the rule.
 *
 * Every token is quoted and the line ends with a space: an early Enter before the last token leaves a missing argument or an open quote,
 * and a character added before Enter is one more argument that the firmware refuses by count. Every checked line starts by leaving a
 * harmless refused mark in the shell history, so a Ctrl+P added before Enter recalls nothing that can run.
 */
const TRIES = 3;
const ECHO_MS_PER_CHARACTER = 2;
const PROMPT_WIDTH = 'zplc:~$ '.length;
const TERMINAL_WIDTH = 80;
/** Ctrl+U: what somebody left on the line is not part of the command. */
export const CLEAR_LINE = '\x15';
/**
 * What stands on the line never runs. With its echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse the
 * line. Two Ctrl+U: if the last byte arrived as ESC, the shell's ESC state swallows the first one.
 */
const SPOIL_LINE = `${CLEAR_LINE}${CLEAR_LINE}zzz"\r\n`;

/** The line of a shell: what the board sent since the last `clear`, and what is typed. */
export interface ShellLine {
  text(): string;
  clear(): void;
  write(typed: string): Promise<void>;
}

export interface LineTimes {
  echoMs: number;
  syncMs: number;
}

/** Whether a line names something that a damaged character changes. `zplc stop` names nothing, and must not wait for an echo. */
export const isChecked = (command: string): boolean => /[^a-z_ -]|\b(?:set|connect|load|data|chunk)\b/.test(command);

// eslint-disable-next-line no-control-regex
const ANSI = /\x1B\[[0-9;?]*[A-Za-z]/g;

/** The keys that `zplc config get` never shows; tools/hil/test_hil_tester.py compares this list with the firmware. */
export const SECRET_KEYS = ['wifi_pass', 'mqtt_username', 'mqtt_password', 'azure_sas_key'];
const SECRET = new RegExp(
  `^(zplc config set (?:${SECRET_KEYS.join('|')}) |zplc cert chunk |wifi connect\\b.*?\\s(?:-p|--passphrase|--psk)[ =]?)(.+)$`,
);

/** The command as an error may show it: without its secret. */
export const told = (command: string): string => command.replace(SECRET, '$1***');

/** The same for what the shell printed. It prints the line again after each log line, in pieces, so only the verdicts stay. */
export function toldAnswer(text: string, command: string): string {
  const secret = SECRET.exec(command)?.[2];
  if (secret === undefined) return text;
  const pieces = [secret, secret.replace(/^["']|["']$/g, ''), ...secret.split(/[\s"']+/)]
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const verdicts = text
    .replace(ANSI, '')
    .split(/[\r\n]+/)
    .filter((line) => /^\s*(?:OK|WARN|ERROR):/.test(line));
  return pieces.reduce((line, piece) => line.replaceAll(piece, '***'), verdicts.join('\n'));
}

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
export function guarded(command: string): string {
  const { tokens, quote } = shellTokens(command);
  if (quote) throw new Error(`the command has an open quote: ${JSON.stringify(told(command))}`);
  if (!tokens.length) return '';
  return `${tokens.map(quoteToken).join(' ')} `;
}

/** What the shell echoes for `line` typed without damage: its bytes and the breaks at the width of the terminal. */
export function expectedEcho(line: string): string {
  const out: string[] = [];
  for (let index = 0; index < line.length; index += 1) {
    out.push(line[index]!);
    if ((PROMPT_WIDTH + index + 1) % TERMINAL_WIDTH === 0) out.push('\r\n');
  }
  return out.join('');
}

// What a log line and the prompt the shell prints after it look like before the echo of the next line arrives.
const NOISE = new RegExp(
  '^(?:(?:\\r\\n|\\r|\\n)' +
    '|(?:\\[\\d{2}:\\d{2}:\\d{2}\\.\\d{3},\\d{3}\\]\\s*<(?:err|wrn|inf|dbg)>[^\\r\\n]*)(?:\\r\\n|\\r|\\n)' +
    '|(?:-{3}\\s*\\d+\\s+messages? dropped\\s*-{3})(?:\\r\\n|\\r|\\n)' +
    '|(?:zplc:~\\$ ))*',
);

function echoMatches(raw: string, line: string): boolean {
  const expected = expectedEcho(line);
  const rest = raw.slice(NOISE.exec(raw)?.[0].length ?? 0);
  // Ctrl+U on the empty line clears from the cursor: the shell emits ESC[J, a shell without VT100 emits nothing.
  return rest === expected || rest === `\x1b[J${expected}`;
}

async function until(ms: number, seen: () => boolean): Promise<boolean> {
  const end = Date.now() + ms;
  while (!seen()) {
    if (Date.now() > end) return false;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  return true;
}

let marks = 0;

/** Leaves an empty line and the echo on, and waits until the board says so: an echo that comes later is of what is typed later. */
async function startOver(line: ShellLine, ms: number): Promise<boolean> {
  marks += 1;
  const mark = `zz${marks}"`; // an open quote: the shell never runs it
  line.clear();
  await line.write(`${SPOIL_LINE}shell echo on\r\n${mark}\r\n`);
  return until(ms, () =>
    line
      .text()
      .replace(ANSI, '')
      .replace(/[\r\n]/g, '')
      .includes(mark),
  );
}

/** Puts `command` on the line of the shell, whole and without its Enter, or throws. `synced` is kept for the callers. */
export async function typeLine(line: ShellLine, command: string, synced: boolean, times: LineTimes): Promise<void> {
  void synced;
  const guardedLine = guarded(command);
  try {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      if (!(await startOver(line, times.syncMs))) continue;
      line.clear();
      await line.write(CLEAR_LINE + guardedLine);
      if (await until(times.echoMs + guardedLine.length * ECHO_MS_PER_CHARACTER, () => echoMatches(line.text(), guardedLine))) return;
      if (/(?:^|[\r\n])(?:OK|WARN|ERROR):/.test(line.text().replace(ANSI, '')))
        throw new Error(`"${told(command)}" arrived damaged, and a part of it ran: what it did is not known`);
    }
    throw new Error(`the board did not echo "${told(command)}" whole in ${TRIES} tries: nothing was run`);
  } catch (error) {
    await line.write(SPOIL_LINE).catch(() => undefined); // what is on the line now must not wait for the Enter of the next command
    throw error;
  }
}
