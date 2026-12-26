/**
 * Stop by the text shell: it names no address and no value, so a damaged line runs nothing dangerous and is sent again. Each attempt
 * writes at once, in one write: the spoil line leaves whatever somebody typed refused, and then `zplc stop` with its Enter. The
 * answer only decides when to stop repeating; the echo is not waited for.
 */
import type { SerialConnection } from '../uploader/webserial';
import { STOP_RETRY_MS, STOP_TIMEOUT_MS } from './serialAdapterTypes';
import { SPOIL_LINE } from './shellText';
import { StopInterruptedError } from './stopErrors';

const STOP_WRITE = `${SPOIL_LINE}zplc stop\r`;
const write = (connection: SerialConnection, text: string) => connection.writer.write(new TextEncoder().encode(text));
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw new StopInterruptedError();
};

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
const confirmsStop = (answer: string): boolean =>
  /^OK:.*\bstopped\b/i.test(answer) || /^WARN:.*\b(?:stopped|not running|remains faulted)\b/i.test(answer);

function confirmedStop(connection: SerialConnection): string | undefined {
  const lines = plain(connection._rxBuffer).split(/\r?\n/);
  lines.pop(); // a line still on its way is no answer
  for (const line of lines) {
    const trimmed = line.trim();
    if (confirmsStop(trimmed)) return trimmed;
  }
  return undefined;
}

async function waitConfirmed(connection: SerialConnection, ms: number, signal?: AbortSignal): Promise<string | undefined> {
  const end = Date.now() + Math.max(0, ms);
  for (;;) {
    throwIfAborted(signal);
    const found = confirmedStop(connection);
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

/** Sends Stop blind and repeats at most every 400 ms until the board confirms it or 10 s pass. */
export async function runStop(connection: SerialConnection, options: RunStopOptions = {}): Promise<string> {
  const deadline = Date.now() + (options.budgetMs ?? STOP_TIMEOUT_MS);
  let lastSent = 0;
  while (Date.now() < deadline) {
    throwIfAborted(options.signal);
    const already = confirmedStop(connection);
    if (already !== undefined) {
      connection.lineUnknown = false;
      return already;
    }
    const now = Date.now();
    if (lastSent === 0 || now - lastSent >= STOP_RETRY_MS) {
      connection._rxBuffer = '';
      await write(connection, STOP_WRITE);
      lastSent = Date.now();
    }
    const next = Math.min(deadline, lastSent + STOP_RETRY_MS);
    const found = await waitConfirmed(connection, next - Date.now(), options.signal);
    if (found !== undefined) {
      connection.lineUnknown = false;
      return found;
    }
  }
  throwIfAborted(options.signal);
  const last = confirmedStop(connection);
  if (last !== undefined) {
    connection.lineUnknown = false;
    return last;
  }
  connection.lineUnknown = true;
  throw new Error('Command timeout');
}
