/**
 * A line of the shell that names an address or a value runs only when the board has it whole.
 *
 * The text shell has no checksum: a lost or changed digit of `force set 0x1000 01` is another force, and the answer is OK too. But the
 * shell echoes what it takes, before Enter. So the line is typed without Enter, its raw echo is compared from the last clear of the line
 * on, and only then Enter is sent; a line that arrived damaged is cleared and typed again. ZPLC does the same in
 * packages/zplc-ide/src/runtime/checkedCommand.ts, which works on the Web Serial connection of the application: this package does not
 * depend on it, so this is a small copy of the rule.
 *
 * Every token is quoted and the line ends with a space: an early Enter before the last token leaves a missing argument or an open quote,
 * and a character added before Enter is one more argument that the firmware refuses by count. After a checked command, a mark is left
 * at the end of the shell history: one damaged byte of that closing mark can repeat the command that has just run, at once, with the
 * same address and value; commands that are not the same when repeated show a count that does not match.
 */
const TRIES = 3;
const ECHO_MS_PER_CHARACTER = 2;
const ECHO_QUIET_MS = 250;
const PROMPT_WIDTH = 'zplc:~$ '.length;
const PROMPT_ECHO = 'zplc:~$ ';
const REFUSAL_TEXT = 'not terminated: "';
const TERMINAL_WIDTH = 80;
/** Ctrl+U at the start of a line clears to the end of the screen. */
const CLEAR_ECHO = '\x1b[J';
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
  /** The port failed while this line was waiting: every wait ends with that error. */
  failed?(): Error | undefined;
  /** A confirmed refused mark closes a secret window and discards what came before it. */
  markConfirmed?(): void;
  /** A line with a secret goes out now: its echo comes before Enter. */
  secretTyped?(): void;
}

export interface LineTimes {
  echoMs: number;
  syncMs: number;
}

/** Whether a line names something that a damaged character changes. `zplc stop` names nothing, and must not wait for an echo. */
export const isChecked = (command: string): boolean => /[^a-z_ -]|\b(?:set|connect|load|data|chunk)\b/.test(command);

const READ_ONLY = new RegExp(
  '^(?:zplc (?:dbg (?:peek|mpeek|mem|watch|timer|task|info|force list|bp list|trace)|status|sys (?:info|build|io|reset)|' +
    'version|sched (?:status|tasks)|mqtt status|comm map|net status|config get|ntp status|cert status)|wifi connect\\b)',
);

export const isReadOnly = (command: string): boolean => READ_ONLY.test(command);

// eslint-disable-next-line no-control-regex
const ANSI = /\x1B\[[0-9;?]*[A-Za-z]/g;

/** The keys that `zplc config get` never shows; tools/hil/test_hil_tester.py compares this list with the firmware. */
export const SECRET_KEYS = ['wifi_pass', 'mqtt_username', 'mqtt_password', 'azure_sas_key'];
const SECRET = new RegExp(
  `^(zplc config set (?:${SECRET_KEYS.join('|')}) |zplc cert chunk |wifi connect\\b.*?\\s(?:-p|--passphrase|--psk)[ =]?)(.+)$`,
);
export const HIDDEN = '(text hidden because the command carries a secret)';

/** The command as an error may show it: without its secret. */
export const told = (command: string): string => command.replace(SECRET, '$1***');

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
            value = ((value << 3) | Number(line[end])) & 0xff;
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
            value = ((value << 4) | Number.parseInt(line[end]!, 16)) & 0xff;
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

/**
 * The line as it is typed: every token quoted and a space at the end, so a byte added before Enter is one more argument.
 * `zplc dbg peek` accepts one optional length and only reads memory, and `wifi connect` ignores its arguments, so the extra
 * argument there changes no write; every command that writes refuses it by count.
 */
export function guarded(command: string): string {
  const { tokens, quote } = shellTokens(command);
  if (quote) throw new Error(`the command has an open quote: ${JSON.stringify(told(command))}`);
  if (!tokens.length) return '';
  return `${tokens.map(quoteToken).join(' ')} `;
}

function verdictOf(text: string): string | undefined {
  for (const line of text.replace(ANSI, '').split(/\r?\n/)) {
    const match = /\b(OK|WARN|ERROR):/.exec(line);
    if (match) return match[1];
  }
  return undefined;
}

/**
 * Whether a command carries a secret that opens a secret window. A KeyboardInterrupt or other end while the window is
 * open leaves it open until the next command that is not Stop; Stop goes out at once and its answer stays hidden.
 */
export const carriesSecret = (command: string): boolean => SECRET.test(command);

/** What may be returned and logged: inside a secret window, or for a secret command, only verdict and a fixed sentence. */
export function toldAnswer(text: string, command: string, window = false): string {
  if (!window && !carriesSecret(command)) return text;
  const verdict = verdictOf(text);
  return verdict ? `${verdict}: ${HIDDEN}` : HIDDEN;
}

/** Refuses a command with a byte over 0x7F before anything is sent: the shell drops such bytes. */
export function refuseNonAscii(command: string): void {
  for (let at = 0; at < command.length; at += 1) {
    if (command.charCodeAt(at) > 0x7f) throw new Error('the shell drops every byte over 0x7F: the command was refused, nothing was sent');
  }
}

const MARK_LINE = /^(?:zplc:~\$\s*)?zzz"$/;
const REFUSAL_LINE = /^not terminated:\s*"$/;

/** Remove the refused mark line (with or without the prompt before it) and its refusal line, line by line. */
export function stripMark(text: string): string {
  return text
    .split(/(?<=\n)/)
    .filter((line) => {
      const plain = line.replace(ANSI, '').trim();
      return !MARK_LINE.test(plain) && !REFUSAL_LINE.test(plain);
    })
    .join('');
}

function wrappedEcho(line: string): string {
  const out: string[] = [];
  for (let index = 0; index < line.length; index += 1) {
    out.push(line[index]!);
    if ((PROMPT_WIDTH + index + 1) % TERMINAL_WIDTH === 0) out.push('\r\n');
  }
  return out.join('');
}

/** What the shell echoes for `line` typed without damage: its bytes and the breaks at the width of the terminal. */
export function expectedEcho(line: string): string {
  return CLEAR_ECHO + wrappedEcho(line);
}

function tailState(tail: string, wrapped: string): 'match' | 'possible' | 'mismatch' {
  if (tail === wrapped) return 'match';
  if (wrapped.startsWith(tail)) return 'possible';
  return 'mismatch';
}

/** Whether the text from the last clear or the last prompt could still become the expected echo, has become it, or cannot. */
export function echoState(raw: string, line: string): 'match' | 'possible' | 'mismatch' {
  const wrapped = wrappedEcho(line);
  const states: Array<'match' | 'possible' | 'mismatch'> = [];
  const clearAt = raw.lastIndexOf(CLEAR_ECHO);
  if (clearAt >= 0) states.push(tailState(raw.slice(clearAt + CLEAR_ECHO.length), wrapped));
  const promptAt = raw.lastIndexOf(PROMPT_ECHO);
  if (promptAt >= 0) {
    let tail = raw.slice(promptAt + PROMPT_ECHO.length);
    const colour = /^\x1b\[[0-9;]*m/.exec(tail);
    if (colour) tail = tail.slice(colour[0].length);
    states.push(tailState(tail, wrapped));
  }
  if (states.includes('match')) return 'match';
  if (states.includes('possible') || states.length === 0) return 'possible';
  return 'mismatch';
}

export type MarkState = 'waiting' | 'settled' | 'damaged';

/** The mark line is settled after the mark echo, a break, the refusal, a break and the prompt, with nothing else between. */
export function markState(raw: string, mark: string): MarkState {
  const plain = raw.replace(ANSI, '');
  const at = plain.lastIndexOf(mark);
  if (at < 0) return 'waiting';
  const rest = plain.slice(at + mark.length);
  let index = 0;
  const breaks = (from: number): number => {
    let at = from;
    while (at < rest.length && (rest[at] === '\r' || rest[at] === '\n')) at += 1;
    return at > from ? at : -1;
  };
  const literal = (from: number, text: string): { index: number; state: MarkState | 'ok' } => {
    let at = from;
    for (const char of text) {
      if (at >= rest.length) return { index: at, state: 'waiting' };
      if (rest[at] !== char) return { index: at, state: 'damaged' };
      at += 1;
    }
    return { index: at, state: 'ok' };
  };
  index = breaks(0);
  if (index < 0) return rest.length === 0 ? 'waiting' : 'damaged';
  const refusal = literal(index, REFUSAL_TEXT);
  if (refusal.state !== 'ok') return refusal.state;
  index = refusal.index;
  const beforeBreaks = index;
  index = breaks(index);
  if (index < 0) return beforeBreaks >= rest.length ? 'waiting' : 'damaged';
  const prompt = literal(index, 'zplc:~$');
  if (prompt.state !== 'ok') return prompt.state;
  return 'settled';
}

let marks = 0;

/**
 * Leaves an empty line, the echo on and a refused mark as the last history entry, and waits until the prompt is back.
 * On a new connection the history can hold a command of somebody else, and one byte 0x10 in one position of this first
 * line could repeat it. After every line sent by these tools the refused mark is already last.
 */
export async function startOver(line: ShellLine, ms: number): Promise<boolean> {
  marks += 1;
  const mark = `zz${marks}"`; // an open quote: the shell never runs it, and it is the last history entry
  line.clear();
  await line.write(`${SPOIL_LINE}shell echo on\r\n${mark}\r\n`);
  const end = Date.now() + Math.max(0, ms);
  let last = line.text();
  let changed = Date.now();
  for (;;) {
    const failure = line.failed?.();
    if (failure) throw failure;
    const now = Date.now();
    const text = line.text();
    if (text !== last) {
      last = text;
      changed = now;
    }
    const state = markState(text, mark);
    if (state === 'settled') {
      line.markConfirmed?.();
      return true;
    }
    if (state === 'damaged' && now - changed >= ECHO_QUIET_MS) return false;
    if (now >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** After the answer of a checked command, leave the refused mark last in the history; true when the prompt confirmed it. */
export async function closeLine(line: ShellLine, times: LineTimes): Promise<boolean> {
  try {
    return await startOver(line, times.syncMs);
  } catch {
    return false;
  }
}

export async function waitEcho(line: ShellLine, expectedLine: string, ms: number): Promise<boolean> {
  const end = Date.now() + Math.max(0, ms);
  let last = line.text();
  let changed = Date.now();
  for (;;) {
    const failure = line.failed?.();
    if (failure) throw failure;
    const now = Date.now();
    const text = line.text();
    if (text !== last) {
      last = text;
      changed = now;
    }
    const state = echoState(text, expectedLine);
    if (state === 'match') return true;
    if (state === 'mismatch' && now - changed >= ECHO_QUIET_MS) return false;
    if (now >= end) return false;
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** Puts `command` on the line of the shell, whole and without its Enter, or throws. */
export async function typeLine(line: ShellLine, command: string, synced: boolean, times: LineTimes): Promise<void> {
  refuseNonAscii(command);
  const guardedLine = guarded(command);
  try {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const failure = line.failed?.();
      if (failure) throw failure;
      if ((attempt > 0 || !synced) && !(await startOver(line, times.syncMs))) continue;
      line.clear();
      if (carriesSecret(command)) line.secretTyped?.();
      await line.write(CLEAR_LINE + guardedLine);
      if (await waitEcho(line, guardedLine, times.echoMs + guardedLine.length * ECHO_MS_PER_CHARACTER)) return;
      if (/(?:^|[\r\n])(?:OK|WARN|ERROR):/.test(line.text().replace(ANSI, '')))
        throw new Error(`"${told(command)}" arrived damaged, and a part of it ran: what it did is not known`);
    }
    throw new Error(`the board did not echo "${told(command)}" whole in ${TRIES} tries: nothing was run`);
  } catch (error) {
    await line.write(SPOIL_LINE).catch(() => undefined); // what is on the line now must not wait for the Enter of the next command
    throw error;
  }
}
