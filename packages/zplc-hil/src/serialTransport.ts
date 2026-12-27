import { CLEAR_LINE, carriesSecret, closeLine, isChecked, isReadOnly, refuseNonAscii, told, toldAnswer, typeLine } from './checkedLine';
import type { LineTimes, ShellLine } from './checkedLine';
import type { ListedPort } from './ports';
import type { ShellTransport } from './shellLink';

const PROMPT = 'zplc:~$';
const SPOIL_LINE = `${CLEAR_LINE}${CLEAR_LINE}zzz"\r\n`;
// eslint-disable-next-line no-control-regex
const UNCHECKED_MARK = new RegExp(
  '(?:\\x1B\\[[0-9;?]*[A-Za-z])*zzz"[ \\r\\n]*(?:\\x1B\\[[0-9;?]*[A-Za-z])*not terminated: "' +
    '[ \\r\\n]*(?:\\x1B\\[[0-9;?]*[A-Za-z])*zplc:~\\$ ',
  'g',
);
const TIMES: LineTimes = { echoMs: 1000, syncMs: 2000 };

/** What this uses of a port of `serialport`. */
interface OpenPort {
  on(event: 'data', listener: (chunk: Buffer) => void): unknown;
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
  private readonly port: OpenPort;
  private readonly times: LineTimes;
  private readonly line: ShellLine = {
    text: () => this.buffer,
    clear: () => {
      this.buffer = '';
      this.pendingLine = '';
    },
    write: (typed) => this.write(typed),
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
    return transport;
  }

  static async open(path: string, baudRate = 115200): Promise<SerialShellTransport> {
    if (process.env.ZPLC_HIL_FORBID_SERIAL)
      throw new Error('a serial port may not be opened here (ZPLC_HIL_FORBID_SERIAL is set: this is a test run)');
    const { SerialPort } = await import('serialport');
    const port = new SerialPort({ path, baudRate, autoOpen: false, dsrdtr: false, rtscts: false });
    await new Promise<void>((resolve, reject) => {
      port.open((error) => (error ? reject(error) : resolve()));
    });
    await new Promise<void>((resolve) => {
      port.set({ dtr: false, rts: false }, () => resolve());
    });
    const transport = SerialShellTransport.on(port);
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
    return new Promise((resolve, reject) => {
      this.port.write(typed, (error) => (error ? reject(error) : resolve()));
    });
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
    const waitFor = options.waitFor ?? PROMPT;
    const checked = isChecked(line);
    const carries = carriesSecret(line);
    const stop = line.trim().split(/\s+/).slice(0, 2).join(' ') === 'zplc stop';
    if (this.secretWindow && !stop) await this.confirmWindow(line);
    if (checked && carries && !this.synced) {
      for (let attempt = 0; attempt < 3 && !this.synced; attempt += 1) this.synced = await closeLine(this.line, this.times);
      if (!this.synced) throw new Error('the closing mark of the new connection was not confirmed: nothing was sent');
    }
    if (carries) this.secretWindow = true;
    const hidden = this.secretWindow;
    const synced = this.synced;
    this.synced = false;
    let closed = false;
    try {
      if (checked) await typeLine(this.line, line, synced, this.times);
      this.buffer = checked ? line : ''; // the echo came before the Enter
      const rawAnswer = await new Promise<string>((resolve, reject) => {
        const started = Date.now();
        let answered: number | undefined;
        const timer = setInterval(() => {
          if (this.buffer.includes(waitFor)) {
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
        this.write(checked ? '\r' : `${clear}${line}\r\n${SPOIL_LINE}`).catch((error: Error) => {
          clearInterval(timer);
          reject(error);
        });
      });
      const answer = checked ? rawAnswer : rawAnswer.replace(UNCHECKED_MARK, '');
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
