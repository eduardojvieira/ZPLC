/**
 * A command that changes the board, by the text shell. The shell has no checksum: a lost or changed digit of `force set 0x1000 01` is
 * another force, and the answer is OK too. But it echoes what it takes, one character at a time, before Enter. So every line starts
 * over with a refused mark in the history, is typed without Enter, its raw echo is compared whole, and only then a single Enter is sent.
 * Until Enter nothing runs, so a line that arrived damaged is cleared and typed again. It needs nothing of the firmware: 2.0.x echoes in
 * the same way.
 */
import type { SerialConnection } from '../uploader/webserial';
import { WriteNotSentError } from './sharedByte';
import { CLEAR_LINE, SPOIL_LINE, checkedEcho, checkedLine } from './shellText';
import { abortable } from './abortable';
import { StopInterruptedError } from './stopErrors';

export { runStop } from './stopText';

const TRIES = 3;
/** For the echo of a line; a longer line has more time. */
const ECHO_MS = 1000;
const ECHO_MS_PER_CHARACTER = 2;
const SYNC_MS = 2000;

const write = (connection: SerialConnection, text: string, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) return Promise.reject(new StopInterruptedError());
  return abortable(connection.writer.write(new TextEncoder().encode(text)), signal);
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw new StopInterruptedError();
};

// eslint-disable-next-line no-control-regex
const ansi = /\x1B\[[0-9;]*[a-zA-Z]/g;
/** What the board sent, without colours and cursor moves. */
const plain = (connection: SerialConnection) => connection._rxBuffer.replace(ansi, '');
// eslint-disable-next-line no-control-regex
const incomplete = /(?:\x1B(?:\[[0-9;]*)?|\[(?:\d[^\r\n]*)?)$/;
/** A line of the log of the board, which can come at any moment. After it the shell prints its prompt and the line again. */
const LOG_LINE = /\[\d{2}:\d{2}:\d{2}\.[^\r\n]*[\r\n]+/g;
const REFUSAL = 'not terminated: "';
const PROMPT = 'zplc:~$ ';

export type LineMarkState = 'waiting' | 'settled' | 'damaged';

/**
 * Whether a refused mark has finished its line: its echo, then the refusal `not terminated: "` and then the prompt. Anything else after
 * the mark (a repeated command's OK, an ERROR, a prompt without the refusal) means the mark was damaged.
 */
export function lineMarkState(connection: SerialConnection, mark: string): LineMarkState {
  const text = connection._rxBuffer.replace(ansi, '').replace(LOG_LINE, '');
  const at = text.lastIndexOf(mark);
  if (at < 0) return 'waiting';
  let after = text.slice(at + mark.length);
  const pending = incomplete.exec(after);
  if (pending) after = after.slice(0, pending.index);
  let index = 0;
  const skipBreaks = (): void => {
    while (index < after.length && (after[index] === '\r' || after[index] === '\n')) index += 1;
  };
  skipBreaks();
  for (const character of REFUSAL) {
    if (index >= after.length) return 'waiting';
    if (after[index] !== character) return 'damaged';
    index += 1;
  }
  skipBreaks();
  for (const character of PROMPT) {
    if (index >= after.length) return 'waiting';
    if (after[index] !== character) return 'damaged';
    index += 1;
  }
  return pending ? 'waiting' : 'settled';
}
/** Text of a whole terminal line (terminated by a break), or a refusal of the shell itself. */
const lineIn = (text: string, pattern: RegExp) => {
  const lines = text.split(/\r?\n/);
  lines.pop(); // a line still on its way is no answer
  return lines.map((line) => line.trim()).find((line) => pattern.test(line));
};
const answerPattern = /^(?:OK|WARN|ERROR):/;
const refusalPattern = /(?:wrong parameter count|not terminated:|command not found)|^Too many arguments in the command\.$/;
const answerIn = (connection: SerialConnection) => lineIn(plain(connection), answerPattern);
const refusalIn = (connection: SerialConnection) => lineIn(plain(connection), refusalPattern);

interface Outcome {
  kind: 'answer' | 'refusal' | 'timeout';
  text?: string;
}

function outcomeIn(connection: SerialConnection): Outcome | undefined {
  const answer = answerIn(connection);
  if (answer !== undefined) return { kind: 'answer', text: answer };
  const refusal = refusalIn(connection);
  if (refusal !== undefined) return { kind: 'refusal', text: refusal };
  return undefined;
}

async function until<T>(connection: SerialConnection, ms: number, read: () => T | undefined, signal?: AbortSignal): Promise<T | undefined> {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    throwIfAborted(signal);
    const found = read();
    if (found !== undefined) return found;
    if (connection.isConnected === false) throw new Error('Connection closed');
    if (Date.now() >= end) return undefined;
    await sleep(5);
  }
}

/** Whether the bytes after the last clear could still become the expected echo, have become it, or cannot. */
function echoState(raw: string, expected: string): 'match' | 'possible' | 'mismatch' {
  if (raw.endsWith(expected)) return 'match';
  const marker = '\x1b[J';
  let at = raw.indexOf(marker);
  if (at < 0) return 'possible'; // something older can still precede the echo
  while (at >= 0) {
    const tail = raw.slice(at);
    if (expected.startsWith(tail)) return 'possible';
    at = raw.indexOf(marker, at + 1);
  }
  return 'mismatch';
}

async function waitEcho(connection: SerialConnection, expected: string, ms: number, signal?: AbortSignal): Promise<boolean> {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    throwIfAborted(signal);
    const state = echoState(connection._rxBuffer, expected);
    if (state === 'match') return true;
    if (state === 'mismatch') return false;
    if (connection.isConnected === false) throw new Error('Connection closed');
    if (Date.now() >= end) return false;
    await sleep(5);
  }
}

async function waitOutcome(connection: SerialConnection, ms: number, signal?: AbortSignal): Promise<Outcome> {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    throwIfAborted(signal);
    const outcome = outcomeIn(connection);
    if (outcome !== undefined) return outcome;
    if (connection.isConnected === false) throw new Error('Connection closed');
    if (Date.now() >= end) return { kind: 'timeout' };
    await sleep(5);
  }
}

export interface StartOverOptions {
  signal?: AbortSignal;
  syncTimeoutMs?: number;
}

const nextMark = (connection: SerialConnection): string => {
  connection.marks = (connection.marks ?? 0) + 1;
  return `zz${connection.marks}"`;
};

/**
 * Leaves a refused mark as the newest shell history entry without waiting for its echo. A damaged byte in this closing mark can repeat
 * at once the command that has just run, with the same address and value.
 */
function leaveMark(connection: SerialConnection, echoOn = false, signal?: AbortSignal): void {
  if (signal?.aborted) return;
  const mark = nextMark(connection);
  connection.lineMark = mark;
  const lines = echoOn ? `shell echo on\r\n${mark}\r\n` : `${mark}\r\n`;
  void write(connection, CLEAR_LINE + CLEAR_LINE + lines, signal).catch(() => undefined);
}

/**
 * Leaves an empty line and the echo on, and waits until the board says so: an echo that comes after this one is of what is typed after it.
 * The mark is a line with an open quote, which the shell never runs.
 */
export async function startOver(connection: SerialConnection, options: StartOverOptions = {}): Promise<void> {
  throwIfAborted(options.signal);
  const mark = nextMark(connection);
  connection._rxBuffer = '';
  await write(connection, `${SPOIL_LINE}shell echo on\r\n${mark}\r\n`, options.signal);
  const state = await until(
    connection,
    options.syncTimeoutMs ?? SYNC_MS,
    () => {
      const current = lineMarkState(connection, mark);
      return current === 'waiting' ? undefined : current;
    },
    options.signal,
  );
  connection.lineUnknown = state !== 'settled';
}

function leaveUnknown(connection: SerialConnection, signal?: AbortSignal): void {
  connection.gaveUp = true;
  connection.lineUnknown = false;
  leaveMark(connection, true, signal);
}

export interface RunCheckedOptions {
  signal?: AbortSignal;
  echoTimeoutMs?: number;
  answerTimeoutMs?: number;
  syncTimeoutMs?: number;
}

/** Runs `command` and gives its first OK, WARN or ERROR line. Throws WriteNotSentError when it could not be typed whole: nothing ran. */
export async function runChecked(
  connection: SerialConnection,
  command: string,
  timeoutMs: number,
  options: RunCheckedOptions = {},
): Promise<string> {
  const line = checkedLine(command);
  const echo = checkedEcho(line);
  const echoTimeout = options.echoTimeoutMs ?? ECHO_MS + line.length * ECHO_MS_PER_CHARACTER;
  const answerTimeout = options.answerTimeoutMs ?? timeoutMs;
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    throwIfAborted(options.signal);
    if (connection.lineUnknown) {
      await startOver(connection, { signal: options.signal, syncTimeoutMs: options.syncTimeoutMs });
    }
    if (connection.lineUnknown) continue;
    connection._rxBuffer = '';
    connection.lineUnknown = true;
    await write(connection, CLEAR_LINE + line, options.signal);
    if (await waitEcho(connection, echo, echoTimeout, options.signal)) {
      connection._rxBuffer = ''; // the answer to an earlier line, of the Terminal, came before the echo of this one
      await write(connection, '\r', options.signal);
      const outcome = await waitOutcome(connection, answerTimeout, options.signal);
      if (outcome.kind === 'answer') {
        throwIfAborted(options.signal);
        connection.lineUnknown = false;
        leaveMark(connection, false, options.signal);
        return outcome.text!;
      }
      if (outcome.kind === 'refusal') {
        // The shell refused the line by count or left a quote open: nothing ran, so another try is safe.
        throwIfAborted(options.signal);
        connection.lineUnknown = false;
        continue;
      }
      throwIfAborted(options.signal);
      leaveUnknown(connection, options.signal);
      throw new Error('Command timeout');
    } else if (answerIn(connection) === undefined) {
      continue;
    }
    // No answer to Enter, or an answer before it: a damaged character was an Enter, and the first part of the line ran. What it did is
    // not known.
    throwIfAborted(options.signal);
    leaveUnknown(connection);
    throw new Error('Command timeout');
  }
  throwIfAborted(options.signal);
  // What is on the line now must not wait for the Enter of the next command.
  await startOver(connection, { signal: options.signal, syncTimeoutMs: options.syncTimeoutMs });
  throw new WriteNotSentError('garbled');
}
