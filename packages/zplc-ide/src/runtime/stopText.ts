/**
 * Stop by the text shell: it names no address and no value, so a damaged line runs nothing dangerous and is sent again. Each attempt
 * writes at once, in one write: a numbered refused mark, then `zplc stop` with its Enter. Only a confirmation after the echo of this
 * attempt's mark counts; when the echo is lost no answer confirms it and Stop goes on repeating, which is harmless.
 * After 2 s the board may be storing retained values: repeating Stop does not store again, but the shell receive ring can overflow
 * and lose bytes, so the repetition slows down.
 */
import type { SerialConnection } from '../uploader/webserial';
import { STOP_RETRY_MS, STOP_SLOW_AFTER_MS, STOP_SLOW_RETRY_MS, STOP_TIMEOUT_MS } from './serialAdapterTypes';
import { CLEAR_LINE } from './shellText';
import { StopInterruptedError } from './stopErrors';

const write = (connection: SerialConnection, text: string) => connection.writer.write(new TextEncoder().encode(text));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw new StopInterruptedError();
};

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
const confirmsStop = (answer: string): boolean =>
  /^OK:.*\bstopped\b/i.test(answer) || /^WARN:.*\b(?:stopped|not running|remains faulted)\b/i.test(answer);

export interface TextStopAttempt {
  readonly mark: string;
  write(): Promise<void>;
  confirmation(): string | undefined;
}

/** One blind text Stop, with its own refused mark in the spoil line. */
export function textStopAttempt(connection: SerialConnection): TextStopAttempt {
  connection.marks = (connection.marks ?? 0) + 1;
  const mark = `zz${connection.marks}"`;
  const text = `${CLEAR_LINE}${CLEAR_LINE}${mark}\r\nzplc stop\r`;
  return {
    mark,
    async write() {
      connection._rxBuffer = '';
      await write(connection, text);
    },
    confirmation() {
      const seen = plain(connection._rxBuffer);
      const at = seen.lastIndexOf(mark);
      if (at < 0) return undefined;
      const lines = seen.slice(at + mark.length).split(/\r?\n/);
      lines.pop(); // a line still on its way is no answer
      for (const line of lines) {
        const trimmed = line.trim();
        if (confirmsStop(trimmed)) return trimmed;
      }
      return undefined;
    },
  };
}

async function waitConfirmed(
  attempt: TextStopAttempt,
  connection: SerialConnection,
  ms: number,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    throwIfAborted(signal);
    const found = attempt.confirmation();
    if (found !== undefined) return found;
    if (connection.isConnected === false) throw new Error('Connection closed');
    if (Date.now() >= end) return undefined;
    await sleep(5);
  }
}

export interface RunStopOptions {
  signal?: AbortSignal;
  budgetMs?: number;
}

/** Sends Stop blind, at most every 400 ms for 2 s and slower after, until the board confirms it or STORING_TIMEOUT_MS passes. */
export async function runStop(connection: SerialConnection, options: RunStopOptions = {}): Promise<string> {
  const deadline = Date.now() + (options.budgetMs ?? STOP_TIMEOUT_MS);
  const started = Date.now();
  let lastSent = 0;
  let attempt: TextStopAttempt | null = null;
  while (Date.now() < deadline) {
    throwIfAborted(options.signal);
    if (attempt !== null) {
      const found = attempt.confirmation();
      if (found !== undefined) {
        connection._rxBuffer = '';
        connection.lineUnknown = false;
        return found;
      }
    }
    const now = Date.now();
    const interval = lastSent - started < STOP_SLOW_AFTER_MS ? STOP_RETRY_MS : STOP_SLOW_RETRY_MS;
    if (attempt === null || now - lastSent >= interval) {
      attempt = textStopAttempt(connection);
      await attempt.write();
      lastSent = Date.now();
    }
    const intervalNow = lastSent - started < STOP_SLOW_AFTER_MS ? STOP_RETRY_MS : STOP_SLOW_RETRY_MS;
    const next = Math.min(deadline, lastSent + intervalNow);
    const found = await waitConfirmed(attempt, connection, next - Date.now(), options.signal);
    if (found !== undefined) {
      connection._rxBuffer = '';
      connection.lineUnknown = false;
      return found;
    }
  }
  throwIfAborted(options.signal);
  if (attempt !== null) {
    const last = attempt.confirmation();
    if (last !== undefined) {
      connection._rxBuffer = '';
      connection.lineUnknown = false;
      return last;
    }
  }
  connection.lineUnknown = true;
  throw new Error('Command timeout');
}
