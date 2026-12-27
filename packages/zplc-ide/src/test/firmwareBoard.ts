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

/**
 * `port` with a line that damages: `on` can change what ZPLC types, and hold back what the board says until `release`.
 * With `byteMs`, the board's output leaves at that time for each byte, as a serial line does.
 */
export function damaged(port: SerialPort, options: { byteMs?: number } = {}) {
  const on: { typed: (line: string) => string; hold: boolean } = { typed: (line) => line, hold: false };
  const held: Uint8Array[] = [];
  const byteMs = options.byteMs ?? 0;
  const queue: Array<{ byte: number; at: number }> = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let due = 0;
  let toZplc: ReadableStreamDefaultController<Uint8Array> | undefined;
  let writable: WritableStream<Uint8Array> | null = null;
  let readable: ReadableStream<Uint8Array> | null = null;
  const schedule = (): void => {
    if (timer !== null || queue.length === 0) return;
    const wait = Math.max(0, Math.ceil(queue[0]!.at - performance.now()));
    timer = setTimeout(() => {
      timer = null;
      try {
        const now = performance.now();
        while (queue.length > 0 && queue[0]!.at <= now + 0.001) toZplc?.enqueue(Uint8Array.of(queue.shift()!.byte));
      } catch {
        // the stream was cancelled while bytes were on their way
      }
      schedule();
    }, wait);
  };
  const deliver = (chunk: Uint8Array): void => {
    if (byteMs <= 0) {
      toZplc?.enqueue(chunk);
      return;
    }
    for (const byte of chunk) {
      due = Math.max(due, performance.now()) + byteMs;
      queue.push({ byte, at: due });
    }
    schedule();
  };
  const line = Object.create(port) as SerialPort;
  Object.defineProperties(line, {
    open: {
      value: async (options: never) => {
        await port.open(options);
        const writer = port.writable!.getWriter();
        const decoder = new TextDecoder();
        writable = new WritableStream({
          write: (chunk) => writer.write(new TextEncoder().encode(on.typed(decoder.decode(chunk)))),
        });
        const reader = port.readable!.getReader();
        readable = new ReadableStream({
          start: (controller) => void (toZplc = controller),
          cancel: () => {
            if (timer !== null) clearTimeout(timer);
            timer = null;
            queue.length = 0;
            return reader.cancel();
          },
        });
        void (async () => {
          for (let read = await reader.read(); !read.done; read = await reader.read())
            if (on.hold) held.push(read.value);
            else deliver(read.value);
        })().catch((error) => toZplc?.error(error));
      },
    },
    writable: { get: () => writable },
    readable: { get: () => readable },
  });
  const release = () => {
    on.hold = false;
    for (const chunk of held.splice(0)) deliver(chunk);
  };
  return { line, on, release };
}

/** Makes `port` the one that the browser API gives. */
export function plugIn(port: SerialPort): void {
  const serial = { requestPort: async () => port, getPorts: async () => [port], addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
}
