/**
 * A device for the journeys that deploy (LNG-001): the real native runtime in its `--device-link` mode behind the text shell
 * of a board, reached through a WebSerial port that the page is given in place of a physical one. The page's own serial
 * code, handshake, deploy preflight and dialog run unchanged; only the wire is replaced. There is no serial port, no adapter
 * and no board: the "device" is a child process of the journey, and nothing outside the machine is touched. What the shell says is
 * what the firmware said (src/test/firmwareShell.ts), so the page cannot pass here with an answer that no board gives.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FrameDecoder, KIND } from '../src/runtime/link/frame';
import { decodeEvent, decodeResponse, eventNameOf, messageNameOf } from '../src/runtime/link/messages';
import { bytesToLowerHex, hexToBytes } from '../src/runtime/link/shellTransport';
import { frameLine, shellAnswer, type ShellState } from '../src/test/firmwareShell';
import type { App } from './journeyApp';

export interface EmulatedDevice {
  /** The shell lines the page wrote, in order. */
  readonly transcript: string[];
  stop(): void;
}

/** Starts the device and gives the page a serial port to it, as the one `navigator.serial.requestPort()` returns. */
export async function attachEmulatedDevice(app: App, runtime: string, board: string): Promise<EmulatedDevice> {
  const persist = mkdtempSync(join(tmpdir(), 'zplc-emulated-device-'));
  const child: ChildProcessWithoutNullStreams = spawn(runtime, ['--device-link'], {
    env: { ...process.env, ZPLC_PERSIST_ROOT: persist },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  child.stderr.on('data', () => undefined);
  const transcript: string[] = [];
  const toPage = (text: string) => {
    void app.eval(`window.__emulatedDevicePush(${JSON.stringify(text)})`).catch(() => undefined);
  };
  // what the runtime says of its own state, read from the frames it writes: the text `zplc status` of the shell must tell the same
  let state: ShellState['state'] = 'idle';
  let cycles = 0;
  const frames = new FrameDecoder();
  const NAMES: readonly ShellState['state'][] = ['idle', 'running', 'paused', 'error'];
  // a frame the device writes is a line of the shell, after a newline
  child.stdout.on('data', (chunk: Buffer) => {
    const bytes = new Uint8Array(chunk);
    for (const frame of frames.push(bytes)) {
      if (frame.kind === KIND.EVENT && eventNameOf(frame.message) === 'EVT_STATUS') {
        const values = decodeEvent('EVT_STATUS', frame.payload);
        state = NAMES[values.state] ?? 'error';
        cycles = values.cycles;
      } else if (frame.kind === KIND.RESPONSE) {
        const name = messageNameOf(frame.message);
        const answer = name === null ? null : decodeResponse(name, frame.payload);
        const values = answer?.ok ? (answer.values as { state?: number; cycles?: number }) : null;
        if (typeof values?.state === 'number') state = NAMES[values.state] ?? 'error';
        if (typeof values?.cycles === 'number') cycles = values.cycles;
      }
    }
    toPage(frameLine(bytesToLowerHex(bytes)));
  });
  await app.cdp.command('Runtime.addBinding', { name: '__emulatedDeviceWrite' });
  app.cdp.on('Runtime.bindingCalled', (params) => {
    const { name, payload } = params as { name?: string; payload?: string };
    if (name !== '__emulatedDeviceWrite' || payload === undefined) return;
    for (const raw of payload.split(/\r?\n/)) {
      const line = raw.trim();
      if (line === '') continue;
      transcript.push(line);
      if (line.startsWith('zplc link ')) {
        toPage(`${line}\r\n`); // the shell echoes what it is typed
        child.stdin.write(hexToBytes(line.slice('zplc link '.length)));
      } else {
        // the firmware's own words; a line that nobody recorded gets no answer, and the journey reads why in the transcript
        try {
          toPage(shellAnswer(line, board, { state, cycles }));
        } catch (error) {
          transcript.push(`! ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    }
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
    transcript,
    stop: () => {
      child.stdin.end();
      setTimeout(() => child.kill('SIGTERM'), 500).unref();
      rmSync(persist, { recursive: true, force: true });
    },
  };
}
