/**
 * A device for the journeys that deploy (LNG-001): the real native runtime in its `--device-link` mode behind the text shell
 * of a board, reached through a WebSerial port that the page is given in place of a physical one. The page's own serial
 * code, handshake, deploy preflight and dialog run unchanged; only the wire is replaced. There is no serial port, no adapter
 * and no board: the "device" is a child process of the journey, and nothing outside the machine is touched. Its answers are
 * compared with those of the firmware only for the questions of src/test/linkQuestions.ts. src/test/boardDouble.ts lists where it is
 * known to differ: a journey that depends on one of those says nothing of a board.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BoardDouble } from '../src/test/boardDouble';
import type { App } from './journeyApp';

export interface EmulatedDevice {
  /** The shell lines the page wrote, in order. */
  readonly transcript: string[];
  stop(): void;
}

/**
 * Starts the device and gives the page a serial port to it, as the one `navigator.serial.requestPort()` returns. `oldProgramInfo` is a
 * board with a firmware that cannot be trusted to say which program it holds (BoardDouble).
 */
export async function attachEmulatedDevice(
  app: App,
  runtime: string,
  board: string,
  options: { oldProgramInfo?: boolean } = {},
): Promise<EmulatedDevice> {
  const persist = mkdtempSync(join(tmpdir(), 'zplc-emulated-device-'));
  const push = (text: string) => void app.eval(`window.__emulatedDevicePush(${JSON.stringify(text)})`).catch(() => undefined);
  const double = new BoardDouble(runtime, board, persist, push, options);
  await app.cdp.command('Runtime.addBinding', { name: '__emulatedDeviceWrite' });
  app.cdp.on('Runtime.bindingCalled', (params) => {
    const { name, payload } = params as { name?: string; payload?: string };
    if (name === '__emulatedDeviceWrite' && payload !== undefined) double.type(payload);
  });
  await app.eval(
    `(() => {
    const encoder = new TextEncoder(); const decoder = new TextDecoder(); let controller;
    const readable = new ReadableStream({ start(c) { controller = c; } });
    window.__emulatedDevicePush = (text) => controller.enqueue(encoder.encode(text));
    const writable = new WritableStream({ write(chunk) { window.__emulatedDeviceWrite(decoder.decode(chunk)); } });
    const port = { readable, writable, open: async () => undefined, close: async () => undefined, getInfo: () => ({ usbVendorId: 0x2e8a, ` +
      `usbProductId: 0x000a }) };
    Object.defineProperty(navigator, 'serial', { configurable: true, value: { requestPort: async () => port, getPorts: async () => ` +
      `[port], addEventListener() {}, removeEventListener() {} } });
  })()`,
  );
  return {
    transcript: double.transcript,
    stop: () => {
      void double.stop();
      rmSync(persist, { recursive: true, force: true });
    },
  };
}
