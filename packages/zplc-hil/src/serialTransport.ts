import {
  CLEAR_LINE,
  carriesSecret,
  closeLine,
  isChecked,
  isReadOnly,
  refuseNonAscii,
  stripMark,
  told,
  toldAnswer,
  typeLine,
} from './checkedLine';
import type { LineTimes, ShellLine } from './checkedLine';
import { runStop } from '../../zplc-ide/src/runtime/stopText';
import { SPOIL_LINE } from '../../zplc-ide/src/runtime/shellText';
import { assertRealSerialPort } from './ports';
import type { ListedPort } from './ports';
import type { ShellTransport } from './shellLink';

const PROMPT = 'zplc:~$';
const TIMES: LineTimes = { echoMs: 1000, syncMs: 2000 };
const CONFIRMED_RETRY_MS = 400;
const CONFIRMED_SLOW_AFTER_MS = 2_000;
const CONFIRMED_SLOW_RETRY_MS = 2_000;
const CONFIRMED_BUDGET_MS = 30_000;
const CONFIRMED_WRITE_MS = 2_000;
// eslint-disable-next-line no-control-regex
const ANSI = /\x1B\[[0-9;]*[A-Za-z]/g;

export const SERIAL_RUNTIME_LIMIT =
  'zplc-hil cannot open a serial port on Linux with Bun: the serialport package crashes before it opens the port, so no board can be ' +
  'driven from this runtime until 2.2.';

/** Why this runtime cannot open a board port at all, or undefined when it can. Bun on Linux crashes inside serialport. */
export function serialRuntimeProblem(
  platform: NodeJS.Platform = process.platform,
  bun: string | undefined = process.versions.bun,
): string | undefined {
  return platform === 'linux' && bun ? SERIAL_RUNTIME_LIMIT : undefined;
}

export class SerialRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SerialRuntimeError';
  }
}

/** What this uses of a port of `serialport`. */
interface OpenPort {
  on(event: 'data', listener: (chunk: Buffer) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  write(data: string, callback: (error?: Error | null) => void): unknown;
  close(callback: (error?: Error | null) => void): void;
  isOpen: boolean;
}

/** The serial ports that are plugged in. Asking is not opening. */
export async function listSerialPorts(): Promise<ListedPort[]> {
  const { SerialPort } = await import('serialport');
  return (await SerialPort.list()).map((port) => ({
    path: port.path,
    vendorId: port.vendorId,
    productId: port.productId,
    serialNumber: port.serialNumber,
    manufacturer: port.manufacturer,
  }));
}

/**
 * The firmware shell on a serial port. pyserial's rule applies here too: DTR and RTS are held low, because on an ESP32
 * their toggling at open is the reset sequence, and the handle is kept open for the whole run. A line that names an address or a value
 * runs only when the board echoed it whole (checkedLine.ts).
 */
export class SerialShellTransport implements ShellTransport {
  private buffer = '';
  private readonly listeners = new Set<(line: string) => void>();
  private pendingLine = '';
  /** No answer to an earlier line can still come. */
  private synced = false;
  private secretWindow = false;
  private marks = 0;
  /** The shell may still hold a line another program typed: the first line sent clears it with SPOIL_LINE. */
  private lineNeedsClear = true;
  private failure: Error | undefined;
  private readonly port: OpenPort;
  private readonly times: LineTimes;
  private readonly line: ShellLine = {
    text: () => this.buffer,
    clear: () => {
      this.buffer = '';
      this.pendingLine = '';
    },
    write: (typed) => this.write(typed),
    failed: () => this.failure,
    markConfirmed: () => {
      this.secretWindow = false;
      this.buffer = '';
      this.pendingLine = '';
    },
    secretTyped: () => {
      this.secretWindow = true;
    },
  };

  private constructor(port: OpenPort, times: LineTimes) {
    this.port = port;
    this.times = times;
  }

  /** The shell on a port that is open already. */
  static on(port: OpenPort, times = TIMES): SerialShellTransport {
    const transport = new SerialShellTransport(port, times);
    port.on('data', (chunk) => transport.take(chunk.toString('utf8')));
    port.on('error', (value: unknown) => {
      // A fake port that ignores the event name may hand over data chunks here: only a real error ends the waits.
      if (value instanceof Error) transport.fail(value);
      else if (typeof value === 'string') transport.fail(new Error(value));
    });
    return transport;
  }

  private fail(error: Error): void {
    this.failure ??= error;
  }

  static async open(path: string, baudRate = 115200): Promise<SerialShellTransport> {
    assertRealSerialPort(path);
    if (process.env.ZPLC_HIL_FORBID_SERIAL)
      throw new Error('a serial port may not be opened here (ZPLC_HIL_FORBID_SERIAL is set: this is a test run)');
    const unsupported = serialRuntimeProblem();
    if (unsupported) throw new SerialRuntimeError(unsupported);
    const { SerialPort } = await import('serialport');
    const port = new SerialPort({ path, baudRate, autoOpen: false, dsrdtr: false, rtscts: false });
    // Listen from the moment the port opens: a port error must end every wait in progress, not kill the process.
    const transport = SerialShellTransport.on(port);
    await new Promise<void>((resolve, reject) => {
      port.open((error) => (error ? reject(error) : resolve()));
    });
    await new Promise<void>((resolve) => {
      port.set({ dtr: false, rts: false }, () => resolve());
    });
    // Opening sends no newline: a line another program left typed runs only with an Enter. The first line this
    // transport sends clears it with SPOIL_LINE (see send), even with the shell echo off.
    await new Promise((resolve) => setTimeout(resolve, 1000)); // the board resets when the port opens
    return transport;
  }

  private take(text: string): void {
    this.buffer += text;
    this.pendingLine += text;
    const lines = this.pendingLine.split(/\r?\n/);
    this.pendingLine = lines.pop() ?? '';
    if (!this.secretWindow) for (const line of lines) for (const listener of this.listeners) listener(line);
  }

  private write(typed: string): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.port.write(typed, (error) => {
        if (error) {
          this.fail(error);
          reject(error);
        } else if (this.failure) reject(this.failure);
        else resolve();
      });
    });
  }

  /**
   * The text-shell Stop of the application (`packages/zplc-ide/src/runtime/stopText.ts`): it repeats a blind Stop, each
   * with its own refused mark, and only an answer after the echo of that mark confirms it.
   */
  async stop(budgetMs = CONFIRMED_BUDGET_MS): Promise<void> {
    const self = this;
    const connection = {
      get _rxBuffer(): string {
        return self.buffer;
      },
      set _rxBuffer(value: string) {
        self.buffer = value;
        if (value === '') self.pendingLine = '';
      },
      get marks(): number {
        return self.marks;
      },
      set marks(value: number) {
        self.marks = value;
      },
      get isConnected(): boolean {
        return self.port.isOpen && self.failure === undefined;
      },
      lineUnknown: false,
      writer: {
        write: (data: Uint8Array) => self.write(new TextDecoder().decode(data)),
      },
    };
    try {
      await runStop(connection as unknown as Parameters<typeof runStop>[0], { budgetMs });
    } catch (error) {
      if (this.failure) throw this.failure;
      throw new Error(`zplc stop was not confirmed in ${budgetMs} ms (${(error as Error).message})`);
    } finally {
      this.synced = false;
    }
    this.buffer = '';
    this.pendingLine = '';
  }

  /** A command without arguments that is the same when repeated: send it with its own mark until the board confirms it. */
  private async repeatConfirmed(command: string, confirms: (line: string) => boolean, budgetMs = CONFIRMED_BUDGET_MS): Promise<void> {
    const started = Date.now();
    const deadline = started + budgetMs;
    let nextAt = started;
    let mark = '';
    let seenMark = false;
    let writing = false;
    let writtenAt = 0;
    let writeError: Error | undefined;
    for (;;) {
      if (this.failure) throw this.failure;
      const now = Date.now();
      if (now >= deadline) throw new Error(`${told(command)} was not confirmed in ${budgetMs} ms`);
      if (writing && now - writtenAt >= CONFIRMED_WRITE_MS)
        throw new Error(`the write of ${told(command)} did not finish in ${CONFIRMED_WRITE_MS} ms`);
      if (writeError) throw writeError;
      if (!seenMark && mark !== '') {
        const at = this.buffer.lastIndexOf(mark);
        if (at >= 0) {
          seenMark = true;
          this.buffer = this.buffer.slice(at + mark.length);
        }
      }
      if (seenMark) {
        const lines = this.buffer.replace(ANSI, '').split(/\r?\n/);
        lines.pop(); // a line still on its way is no answer
        for (const line of lines) {
          const trimmed = line.trim().replace(/^(?:zplc:~\$ )+/, '');
          if (confirms(trimmed)) {
            this.buffer = '';
            this.pendingLine = '';
            this.synced = false;
            return;
          }
        }
      }
      if (!writing && now >= nextAt) {
        this.marks += 1;
        mark = `zz${this.marks}"`;
        seenMark = false;
        this.buffer = '';
        this.pendingLine = '';
        const text = `${SPOIL_LINE}shell echo on\r\n${mark}\r\n${command}\r`;
        writing = true;
        writtenAt = now;
        nextAt = now + (now - started < CONFIRMED_SLOW_AFTER_MS ? CONFIRMED_RETRY_MS : CONFIRMED_SLOW_RETRY_MS);
        this.write(text).then(
          () => {
            writing = false;
          },
          (error: Error) => {
            writing = false;
            writeError = error;
          },
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  }

  async clearForces(budgetMs = CONFIRMED_BUDGET_MS): Promise<void> {
    await this.repeatConfirmed('zplc dbg force clear_all', (line) => /^OK:.*\bcleared all force entries\b/i.test(line), budgetMs);
  }

  private async confirmWindow(what: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (await closeLine(this.line, this.times)) {
        this.synced = true;
        return;
      }
    }
    throw new Error(`the closing mark of the secret window was not confirmed (${what}): nothing was sent`);
  }

  async send(line: string, options: { waitFor?: string; timeoutMs?: number } = {}): Promise<string> {
    refuseNonAscii(line);
    if (this.failure) throw this.failure;
    const waitFor = options.waitFor ?? PROMPT;
    const checked = isChecked(line);
    const carries = carriesSecret(line);
    const stop = line.trim().split(/\s+/).slice(0, 2).join(' ') === 'zplc stop';
    if (this.secretWindow && !stop) await this.confirmWindow(line);
    if (checked && carries && !this.synced) {
      for (let attempt = 0; attempt < 3 && !this.synced; attempt += 1) this.synced = await closeLine(this.line, this.times);
      if (!this.synced) throw new Error('the closing mark of the new connection was not confirmed: nothing was sent');
    }
    if (this.lineNeedsClear && !checked && !stop && (await closeLine(this.line, this.times))) {
      // Clear the line of the new connection first, and read the refusal of it to its end: in one write with the command, that refusal
      // is taken for the end of the answer when the answer comes at the speed of a serial line. A Stop never waits for this.
      this.lineNeedsClear = false;
    }
    if (carries) this.secretWindow = true;
    const hidden = this.secretWindow;
    const synced = this.synced;
    this.synced = false;
    let closed = false;
    try {
      if (checked) {
        await typeLine(this.line, line, synced, this.times);
        this.lineNeedsClear = false;
      }
      this.buffer = checked ? line : ''; // the echo came before the Enter
      const rawAnswer = await new Promise<string>((resolve, reject) => {
        const started = Date.now();
        let answered: number | undefined;
        const timer = setInterval(() => {
          if (this.failure) {
            clearInterval(timer);
            reject(this.failure);
            return;
          }
          const trailing = checked
            ? true
            : (() => {
                // The command is followed by the refused mark: wait for its refusal and prompt, or that prompt would
                // answer the next command after it cleared its buffer.
                const refusal = this.buffer.lastIndexOf('not terminated: "');
                return refusal >= 0 && this.buffer.indexOf(PROMPT, refusal) >= 0;
              })();
          if (this.buffer.includes(waitFor) && trailing) {
            // an answer that comes before its prompt is given the prompt too, or the prompt would end the next command's answer early
            answered ??= Date.now();
            if (waitFor === PROMPT || this.buffer.includes(PROMPT) || Date.now() - answered > 300) {
              clearInterval(timer);
              resolve(this.buffer);
            }
          } else if (Date.now() - started > (options.timeoutMs ?? 5000)) {
            clearInterval(timer);
            const unknown = checked ? ': what it did is not known' : '';
            reject(new Error(`no ${JSON.stringify(waitFor)} after ${told(line)}${unknown}`));
          }
        }, 10);
        const clear = line.startsWith('zplc link ') ? '' : CLEAR_LINE + CLEAR_LINE;
        if (!checked) {
          const prefix = this.lineNeedsClear ? SPOIL_LINE : clear;
          this.lineNeedsClear = false;
          this.write(`${prefix}${line}\r\n${SPOIL_LINE}`).catch((error: Error) => {
            clearInterval(timer);
            reject(error);
          });
        } else
          this.write('\r').catch((error: Error) => {
            clearInterval(timer);
            reject(error);
          });
      });
      const answer = checked ? rawAnswer : stripMark(rawAnswer);
      if (checked) {
        this.synced = await closeLine(this.line, this.times);
        closed = true;
      } else this.synced = false;
      if (checked) {
        const clean = answer.replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '');
        if (!isReadOnly(line) && !/(?:^|\b)(?:OK|WARN|ERROR):/.test(clean))
          throw new Error(`no verdict for ${told(line)}: what it did is not known`);
      }
      return toldAnswer(answer, line, hidden);
    } catch (error) {
      if (checked && !closed) this.synced = await closeLine(this.line, this.times);
      throw error;
    }
  }

  onLine(listener: (line: string) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      if (this.port.isOpen) this.port.close(() => resolve());
      else resolve();
    });
  }
}
