/**
 * The firmware application itself as the board on a serial port: firmware/app built for native_sim with the channel map of the
 * Raspberry Pi Pico (`tools/firmware-test/run.sh app-native`), its shell joined to a `SerialPort` that ZPLC's own code opens. No
 * physical board and no serial port of the computer take part, and what passes here is not evidence of one.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { resolve } from 'node:path';

const SERVE = resolve(import.meta.dir, '../../../../tools/hil/emulator/native_sim.py');

export interface FirmwareBoard {
  readonly port: SerialPort;
  /** Everything the firmware wrote, as it came. */
  readonly received: () => string;
  /** The lines ZPLC typed. */
  readonly typed: () => string;
  /** Types into the shell beside ZPLC, as the emulated pins need (`emu pin`, `emu out`); not while ZPLC waits for an answer. */
  type: (line: string) => Promise<string>;
  /** Pulls the cable: the port fails under whoever has it open. The firmware goes on. */
  unplug: () => void;
  stop: () => Promise<void>;
}

/** Starts the image on the flash file `flash`: a new file is a blank board, the same one again is a power cycle. */
export async function startFirmwareBoard(image: string, flash: string): Promise<FirmwareBoard> {
  const child: ChildProcessWithoutNullStreams = spawn('python3', ['-B', SERVE, '--serve', image, flash]);
  let received = '';
  let typed = '';
  let push: ((chunk: Uint8Array) => void) | undefined;
  let fail: (() => void) | undefined;
  let stderr = '';
  child.stderr.on('data', (chunk: Buffer) => void (stderr += chunk.toString()));
  await new Promise<void>((ready, reject) => {
    child.once('close', () => reject(new Error(`the firmware image did not start: ${stderr.slice(-400)}`)));
    child.stdout.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      if (text.startsWith('READY\n')) ready();
      received += text;
      push?.(new Uint8Array(chunk));
    });
  });
  const port = {
    readable: null as ReadableStream<Uint8Array> | null,
    writable: null as WritableStream<Uint8Array> | null,
    open: async () => {
      port.readable = new ReadableStream<Uint8Array>({
        start: (controller) => {
          push = (chunk) => controller.enqueue(chunk);
          fail = () => controller.error(new DOMException('The device has been lost.', 'NetworkError'));
        },
        cancel: () => void (push = undefined),
      });
      port.writable = new WritableStream<Uint8Array>({
        write: (chunk) => {
          typed += new TextDecoder().decode(chunk);
          child.stdin.write(chunk);
        },
      });
    },
    close: async () => {
      push = undefined;
      port.readable = null;
      port.writable = null;
    },
    setSignals: async () => undefined,
    getInfo: () => ({ usbVendorId: 0x2e8a, usbProductId: 0x000a }),
  };
  return {
    port: port as unknown as SerialPort,
    received: () => received,
    typed: () => typed,
    type: async (line) => {
      const from = received.length;
      child.stdin.write(`${line}\r`);
      const end = Date.now() + 5000;
      while (Date.now() < end) {
        const answer = received.slice(from);
        if (answer.includes(line) && answer.includes('zplc:~$')) return answer;
        await Bun.sleep(10);
      }
      throw new Error(`no answer to "${line}"`);
    },
    unplug: () => {
      push = undefined;
      fail?.();
    },
    stop: () =>
      new Promise((done) => {
        child.once('close', () => done());
        child.stdin.end();
      }),
  };
}

/** Makes `port` the one that the browser API gives. */
export function plugIn(port: SerialPort): void {
  const serial = { requestPort: async () => port, getPorts: async () => [port], addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
}
