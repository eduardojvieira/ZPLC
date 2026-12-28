/**
 * Stop by the text shell: it names no address and no value, so a damaged line runs nothing dangerous and is sent again. Each attempt
 * writes at once, in one write: the spoil line, `shell echo on` (so echo off still echoes the mark), a numbered refused mark, then
 * `zplc stop` with its Enter. Only a confirmation after the echo of this attempt's mark counts; once the mark was seen it is remembered
 * here, so a later log burst that pushes it out of the receive buffer does not lose it.
 * After 2 s the board may be storing retained values: repeating Stop does not store again, but the shell receive ring can overflow
 * and lose bytes, so the repetition slows down.
 */
import type { SerialConnection } from '../uploader/webserial';
import { STOP_RETRY_MS, STOP_SLOW_AFTER_MS, STOP_SLOW_RETRY_MS, STOP_TIMEOUT_MS, STOP_WRITE_TIMEOUT_MS } from './serialAdapterTypes';
import { SPOIL_LINE } from './shellText';
import { StopInterruptedError } from './stopErrors';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw new StopInterruptedError();
};

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
const confirmsStop = (answer: string): boolean =>
  /^OK:.*\bstopped\b/i.test(answer) || /^WARN:.*\b(?:stopped|not running|remains faulted)\b/i.test(answer);

function confirmedInText(text: string): string | undefined {
  const lines = plain(text).split(/\r?\n/);
  lines.pop(); // a line still on its way is no answer
  for (const line of lines) {
    const trimmed = line.trim().replace(/^(?:zplc:~\$ )+/, '');
    if (confirmsStop(trimmed)) return trimmed;
  }
  return undefined;
}

export interface TextStopAttempt {
  readonly mark: string;
  write(): Promise<void>;
  confirmation(): string | undefined;
}

/** One blind text Stop, with its own refused mark in the spoil line. */
export function textStopAttempt(connection: SerialConnection): TextStopAttempt {
  connection.marks = (connection.marks ?? 0) + 1;
  const mark = `zz${connection.marks}"`;
  const text = `${SPOIL_LINE}shell echo on\r\n${mark}\r\nzplc stop\r`;
  let seenMark = false;
  return {
    mark,
    async write() {
      connection._rxBuffer = '';
      await connection.writer.write(new TextEncoder().encode(text));
    },
    confirmation() {
      if (!seenMark) {
        const at = connection._rxBuffer.lastIndexOf(mark);
        if (at < 0) return undefined;
        seenMark = true;
        connection._rxBuffer = connection._rxBuffer.slice(at + mark.length);
      }
      return confirmedInText(connection._rxBuffer);
    },
  };
}

export interface TextStopSenderOptions {
  signal?: AbortSignal;
  firstDelayMs?: number;
}

/** Sends the text Stop attempts of one Stop, without ever waiting without a limit for a write. */
export class TextStopSender {
  private readonly connection: SerialConnection;
  private readonly started: number;
  private readonly options: TextStopSenderOptions;
  private attempt: TextStopAttempt | null = null;
  private writePending = false;
  private writeStartedAt = 0;
  private nextSendAt: number;
  private fatal: Error | null = null;

  constructor(connection: SerialConnection, started: number, options: TextStopSenderOptions = {}) {
    this.connection = connection;
    this.started = started;
    this.options = options;
    this.nextSendAt = started + (options.firstDelayMs ?? 0);
  }

  private intervalAt(now: number): number {
    return now - this.started < STOP_SLOW_AFTER_MS ? STOP_RETRY_MS : STOP_SLOW_RETRY_MS;
  }

  /** Lets the next attempt go out now, for example when there is no session and the text Stop goes at once. */
  permit(now = Date.now()): void {
    if (this.attempt === null && !this.writePending && this.nextSendAt > now) this.nextSendAt = now;
  }

  poll(now = Date.now(), allowSend = true): string | undefined {
    throwIfAborted(this.options.signal);
    if (this.fatal !== null) throw this.fatal;
    if (this.connection.isConnected === false) {
      this.fatal = new Error('Command timeout');
      throw this.fatal;
    }
    if (this.attempt !== null) {
      const found = this.attempt.confirmation();
      if (found !== undefined) {
        this.connection._rxBuffer = '';
        this.connection.lineUnknown = false;
        return found;
      }
    }
    if (this.writePending && now - this.writeStartedAt >= STOP_WRITE_TIMEOUT_MS) {
      this.fatal = new Error('Command timeout');
      throw this.fatal;
    }
    if (allowSend && !this.writePending && now >= this.nextSendAt) {
      const attempt = textStopAttempt(this.connection);
      this.attempt = attempt;
      this.writePending = true;
      this.writeStartedAt = now;
      this.nextSendAt = now + this.intervalAt(now);
      attempt.write().then(
        () => {
          if (this.attempt === attempt) this.writePending = false;
        },
        () => {
          if (this.attempt !== attempt) return;
          this.writePending = false;
          if (this.connection.isConnected === false) this.fatal = new Error('Command timeout');
        },
      );
    }
    return undefined;
  }
}

export interface RunStopOptions {
  signal?: AbortSignal;
  budgetMs?: number;
}

/** Sends Stop blind, at most every 400 ms for 2 s and slower after, until the board confirms it or STORING_TIMEOUT_MS passes. */
export async function runStop(connection: SerialConnection, options: RunStopOptions = {}): Promise<string> {
  const started = Date.now();
  const deadline = started + (options.budgetMs ?? STOP_TIMEOUT_MS);
  const sender = new TextStopSender(connection, started, { signal: options.signal });
  try {
    while (Date.now() < deadline) {
      throwIfAborted(options.signal);
      const found = sender.poll(Date.now(), true);
      if (found !== undefined) return found;
      await sleep(5);
    }
    const last = sender.poll(Date.now(), false);
    if (last !== undefined) return last;
    throwIfAborted(options.signal);
    connection.lineUnknown = true;
    throw new Error('Command timeout');
  } catch (error) {
    if (error instanceof Error && error.message === 'Command timeout') connection.lineUnknown = true;
    throw error;
  }
}
