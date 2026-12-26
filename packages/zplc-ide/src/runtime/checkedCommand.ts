/**
 * A command that changes the board, by the text shell. The shell has no checksum: a lost or changed digit of `force set 0x1000 01` is
 * another force, and the answer is OK too. But it echoes what it takes, one character at a time, before Enter. So the line is typed
 * without Enter, its raw echo is compared whole, and only then Enter is sent. Until Enter nothing runs, so a line that arrived damaged is
 * cleared and typed again. It needs nothing of the firmware: 2.0.x echoes in the same way.
 */
import { giveUpOn, type SerialConnection } from '../uploader/webserial';
import { WriteNotSentError } from './sharedByte';
import { checkedEcho, checkedLine } from './shellText';
import { StopInterruptedError } from './stopErrors';

const TRIES = 3;
/** For the echo of a line; a longer line has more time. */
const ECHO_MS = 1000;
const ECHO_MS_PER_CHARACTER = 2;
const SYNC_MS = 2000;
/** Repeating a Stop is harmless: the board answers OK also when it is stopped already. */
const STOP_BUDGET_MS = 1800;
const STOP_ECHO_MS = 600;
const STOP_ANSWER_MS = 400;
const STOP_SYNC_MS = 500;
const STOP_RETRY_DELAY_MS = 25;
/** Ctrl+U: what somebody left on the line is not part of the command. */
const CLEAR_LINE = '\x15';
/** What stands on the line never runs. With the echo off the shell takes no Ctrl+U: the letters and the open quote make it refuse it. */
const SPOIL_LINE = `${CLEAR_LINE}zzz"\r\n`;

const write = (connection: SerialConnection, text: string) => connection.writer.write(new TextEncoder().encode(text));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw new StopInterruptedError();
};

/** What the board sent, without colours and cursor moves. */
// eslint-disable-next-line no-control-regex
const plain = (connection: SerialConnection) => connection._rxBuffer.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
/** The same without the breaks that the shell puts in a long line. */
const shown = (connection: SerialConnection) => plain(connection).replace(/[\r\n]/g, '');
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
const promptIn = (connection: SerialConnection) => plain(connection).includes('zplc:~$');

interface Outcome {
  kind: 'answer' | 'refusal' | 'empty' | 'timeout';
  text?: string;
}

function outcomeIn(connection: SerialConnection): Outcome | undefined {
  const answer = answerIn(connection);
  if (answer !== undefined) return { kind: 'answer', text: answer };
  const refusal = refusalIn(connection);
  if (refusal !== undefined) return { kind: 'refusal', text: refusal };
  // A prompt after Enter and before any answer says that the shell ran nothing (a cleared line, for example).
  if (promptIn(connection)) return { kind: 'empty' };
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

interface StartOverOptions {
  signal?: AbortSignal;
  syncTimeoutMs?: number;
}

/**
 * Leaves an empty line and the echo on, and waits until the board says so: an echo that comes after this one is of what is typed after it.
 * The mark is a line with an open quote, which the shell never runs.
 */
async function startOver(connection: SerialConnection, options: StartOverOptions = {}): Promise<void> {
  connection.marks = (connection.marks ?? 0) + 1;
  const mark = `zz${connection.marks}"`;
  connection._rxBuffer = '';
  await write(connection, `${SPOIL_LINE}shell echo on\r\n${mark}\r\n`);
  connection.lineUnknown =
    (await until(connection, options.syncTimeoutMs ?? SYNC_MS, () => shown(connection).includes(mark) || undefined, options.signal)) ===
    undefined;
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
    await write(connection, CLEAR_LINE + line);
    if (await waitEcho(connection, echo, echoTimeout, options.signal)) {
      connection._rxBuffer = ''; // the answer to an earlier line, of the Terminal, came before the echo of this one
      await write(connection, '\r\n');
      const outcome = await waitOutcome(connection, answerTimeout, options.signal);
      if (outcome.kind === 'answer') {
        connection.lineUnknown = false;
        return outcome.text!;
      }
      if (outcome.kind === 'refusal' || outcome.kind === 'empty') {
        // The shell refused the line by count or ran nothing: no command changed the board, so another try is safe.
        connection.lineUnknown = false;
        continue;
      }
      throwIfAborted(options.signal);
      giveUpOn(connection);
      throw new Error('Command timeout');
    } else if (answerIn(connection) === undefined) {
      continue;
    }
    // No answer to Enter, or an answer before it: a damaged character was an Enter, and the first part of the line ran. What it did is
    // not known.
    throwIfAborted(options.signal);
    giveUpOn(connection);
    throw new Error('Command timeout');
  }
  throwIfAborted(options.signal);
  // What is on the line now must not wait for the Enter of the next command.
  await startOver(connection, { signal: options.signal, syncTimeoutMs: options.syncTimeoutMs });
  throw new WriteNotSentError('garbled');
}

export interface RunStopOptions {
  signal?: AbortSignal;
  budgetMs?: number;
}

const confirmsStop = (answer: string): boolean =>
  /^OK:.*\bstopped\b/i.test(answer) || /^WARN:.*\b(?:stopped|not running|remains faulted)\b/i.test(answer);

/**
 * Sends `zplc stop` again until the board confirms it. Repeating a Stop is harmless. It throws `Command timeout` when no answer
 * confirms it in time: the caller says that the machine may still be running.
 */
export async function runStop(connection: SerialConnection, options: RunStopOptions = {}): Promise<string> {
  const deadline = Date.now() + (options.budgetMs ?? STOP_BUDGET_MS);
  const line = checkedLine('zplc stop');
  const echo = checkedEcho(line);
  while (Date.now() < deadline) {
    throwIfAborted(options.signal);
    if (connection.lineUnknown) {
      await startOver(connection, {
        signal: options.signal,
        syncTimeoutMs: Math.min(STOP_SYNC_MS, Math.max(0, deadline - Date.now())),
      });
      if (connection.lineUnknown) {
        if (deadline > Date.now()) await sleep(Math.min(STOP_RETRY_DELAY_MS, deadline - Date.now()));
        continue;
      }
    }
    connection._rxBuffer = '';
    connection.lineUnknown = true;
    await write(connection, CLEAR_LINE + line);
    let failed = true;
    if (await waitEcho(connection, echo, Math.min(STOP_ECHO_MS, Math.max(0, deadline - Date.now())), options.signal)) {
      connection._rxBuffer = '';
      await write(connection, '\r\n');
      const outcome = await waitOutcome(connection, Math.min(STOP_ANSWER_MS, Math.max(0, deadline - Date.now())), options.signal);
      if (outcome.kind === 'answer' && confirmsStop(outcome.text!)) {
        connection.lineUnknown = false;
        return outcome.text!;
      }
      if (outcome.kind !== 'timeout') connection.lineUnknown = false;
      failed = false;
    }
    if (failed || Date.now() < deadline) {
      const wait = Math.min(STOP_RETRY_DELAY_MS, Math.max(0, deadline - Date.now()));
      if (wait > 0) await sleep(wait);
    }
  }
  throwIfAborted(options.signal);
  connection.lineUnknown = true;
  throw new Error('Command timeout');
}
