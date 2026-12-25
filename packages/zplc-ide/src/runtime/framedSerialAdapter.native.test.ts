// The serial adapter over the framed device link against the real native runtime (COM-019 to COM-025, COM-028,
// COM-029): the text shell of a device is a bridge in this test (`zplc link <hex>` becomes the raw frames the
// runtime reads, and what it writes comes back as `ZF:<hex>` lines), so the engine and the program store are the
// real ones and the adapter, the transport and the router are Studio's.
import { afterEach, describe, expect } from 'bun:test';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { compileToBinary } from '@zplc/compiler';

import type { SerialConnection } from '../uploader/webserial';
import { itNative as itNativeRuntime, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { firmwareAnswer, shellAnswer } from '../test/firmwareShell';
import { FramedSerialAdapter } from './framedSerialAdapter';
import { MemoryAccessError } from './memoryAccess';
import { bytesToLowerHex, hexToBytes } from './link/shellTransport';

// The device link (--device-link) is served only on POSIX hosts (native_device_link.c, #ifndef _WIN32): on Windows the
// runtime says so and exits 1. There this file asserts that rule and registers no link test: a skip would read as a missing
// binary to the VF-023 guard. itNative keeps its name so that tools/ci/requirement-coverage.ts still reads the titles.
const LINK_UNAVAILABLE = 'the device link is not available on this platform';
const itNative = (process.platform === 'win32' ? () => undefined : itNativeRuntime) as typeof itNativeRuntime;

// Registered only on Windows, not skipped elsewhere: a skip on Linux would read as a missing binary to the VF-023 guard.
if (process.platform === 'win32') {
  itNativeRuntime(`on Windows the runtime says "${LINK_UNAVAILABLE}" and exits 1`, async () => {
    // Not spawnSync with a timeout: Bun 1.3.14 on Windows reports ETIMEDOUT at once in a process that has run for a while.
    const child = spawn(nativeRuntimeBinary, ['--device-link'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => void (stderr += chunk.toString()));
    const status = await new Promise((resolve, reject) => child.once('error', reject).once('close', resolve));
    expect(status).toBe(1);
    expect(stderr).toContain(LINK_UNAVAILABLE);
  });
}

/** What the firmware answers to a line of the text shell (test/firmwareShell.ts); to a write of any byte, what it answered to one. */
const textAnswer = (line: string): string =>
  line.startsWith('zplc dbg poke ') ? firmwareAnswer('poke') : shellAnswer(line, 'rpi_pico', { state: 'idle', cycles: 0 });

interface Bridge {
  connection: SerialConnection;
  transcript: string[];
  child: ChildProcessWithoutNullStreams | null;
  stop(): Promise<void>;
}

const roots: string[] = [];
const bridges: Bridge[] = [];

/** `withLink` false is a firmware that has the text shell only: it does not know `zplc link`. */
async function bridge(withLink: boolean): Promise<Bridge> {
  const transcript: string[] = [];
  const listeners = new Set<(chunk: string) => void>();
  let child: ChildProcessWithoutNullStreams | null = null;
  const connection = {
    _rxBuffer: '',
    isConnected: true,
    port: { close: async () => undefined } as unknown as SerialPort,
    _dataListeners: listeners,
    _reader: null,
    _readerTask: null,
    writer: {
      releaseLock: () => undefined,
      write: async (data: Uint8Array) => {
        for (const raw of new TextDecoder().decode(data).split(/\r?\n/)) {
          const line = raw.trim();
          if (line === '') continue;
          transcript.push(line);
          const deliver = (text: string) => {
            connection._rxBuffer += text;
            listeners.forEach((listener) => listener(text));
          };
          if (line.startsWith('zplc link ') && withLink && child) {
            child.stdin.write(hexToBytes(line.slice('zplc link '.length)));
          } else if (line.startsWith('zplc link ')) {
            deliver(firmwareAnswer('unknown command')); // as a firmware older than the link answers a subcommand it does not know
          } else {
            deliver(textAnswer(line));
          }
        }
      },
    },
  } as unknown as SerialConnection;
  if (withLink) {
    const root = await mkdtemp(join(tmpdir(), 'zplc-framed-adapter-'));
    roots.push(root);
    child = spawn(nativeRuntimeBinary, ['--device-link'], {
      env: { ...process.env, ZPLC_PERSIST_ROOT: root },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stderr.on('data', () => undefined);
    child.stdout.on('data', (chunk: Buffer) => {
      // a frame that the device writes is a line of the shell, after a newline
      const text = `\nZF:${bytesToLowerHex(new Uint8Array(chunk))}\n`;
      connection._rxBuffer += text;
      listeners.forEach((listener) => listener(text));
    });
  }
  const made: Bridge = {
    connection,
    transcript,
    child,
    stop: async () => {
      if (child) {
        child.stdin.end();
        await new Promise((resolve) => {
          child!.once('close', resolve);
          setTimeout(() => child!.kill('SIGTERM'), 500).unref();
        });
      }
    },
  };
  bridges.push(made);
  return made;
}

afterEach(async () => {
  for (const made of bridges.splice(0)) await made.stop();
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

/** `requestTimeoutMs` stays short for firmware that never answers (the wait IS the test); a firmware that speaks the link gets a
 *  long one, because a loaded shared machine can hold an answer far longer than the 1.2 s of a bench. */
async function connected(made: Bridge, requestTimeoutMs = 1200): Promise<FramedSerialAdapter> {
  const adapter = new FramedSerialAdapter();
  adapter.linkRequestTimeoutMs = requestTimeoutMs;
  const internals = adapter as unknown as { connection: SerialConnection; _connected: boolean; negotiate: () => Promise<void> };
  internals.connection = made.connection;
  internals._connected = true;
  await internals.negotiate();
  return adapter;
}

const program = (): Uint8Array =>
  new Uint8Array(compileToBinary('PROGRAM Adapter\nVAR counter : DINT; END_VAR\n counter := counter + 1;\nEND_PROGRAM\n').zplcFile);

describe('the serial adapter on firmware that speaks the link (COM-019, COM-023, COM-025, COM-028)', () => {
  itNative('recognises it, writes whole values, forces and releases them, and reports a refused range before any frame', async () => {
    const made = await bridge(true);
    const adapter = await connected(made, 15_000);
    expect(adapter.framed).toBe(true);
    expect(adapter.firmware).toMatchObject({
      action: 'use-link',
      features: { sessions: true, atomicWrite: true, events: true, checkedDownload: true },
    });
    expect(adapter.linkStatus()).toMatchObject({ source: 'events', label: 'state pushed by the device' });

    await adapter.pokeN(0x2010, new Uint8Array([0x78, 0x56, 0x34, 0x12]));
    expect([...(await adapter.peek(0x2010, 4))]).toEqual([0x78, 0x56, 0x34, 0x12]);
    // no `poke` command of the text shell: one frame did it
    expect(made.transcript.some((line) => /zplc dbg poke/.test(line))).toBe(false);

    await adapter.forceValue(0x2020, new Uint8Array([0xaa, 0xbb]));
    expect(await adapter.listForcedValues()).toEqual([
      { path: '0x2020', address: 0x2020, size: 2, type: 'WORD', bytesHex: 'AABB', state: 'forced' },
    ]);
    await adapter.clearForcedValue(0x2020);
    expect(await adapter.listForcedValues()).toEqual([]);

    const before = made.transcript.length;
    await expect(adapter.pokeN(0x3ffe, new Uint8Array(4))).rejects.toBeInstanceOf(MemoryAccessError);
    await expect(adapter.pokeN(0x1000, new Uint8Array(1))).rejects.toThrow('written by the program');
    expect(made.transcript.length).toBe(before);
    await expect(adapter.pokeN(0x2000, new Uint8Array(600))).rejects.toThrow('does not fit one frame');
    await adapter.disconnect().catch(() => undefined);
  });

  itNative('downloads a program with progress and a read-back, runs and stops it, and is told the state', async () => {
    const made = await bridge(true);
    const adapter = await connected(made, 15_000);
    const states: string[] = [];
    adapter.setEventHandlers({ onStateChange: (state) => states.push(state) });
    const trace: string[] = [];
    await adapter.loadProgram(program(), { trace: (event) => trace.push(`${event.kind}: ${event.message}`) });
    expect(trace[0]).toContain('over the device link');
    expect(trace.at(-1)).toContain('The device holds');
    await adapter.start();
    expect(adapter.state).toBe('running');
    await adapter.stop();
    expect(adapter.state).toBe('idle');
    expect(states).toContain('running');
    expect(made.transcript.filter((line) => line.startsWith('zplc load') || line.startsWith('zplc data'))).toEqual([]);
    await adapter.disconnect().catch(() => undefined);
  });

  itNative('a step tells where it stopped, as on the text link', async () => {
    const made = await bridge(true);
    const adapter = await connected(made, 15_000);
    const steps: number[] = [];
    adapter.setEventHandlers({ onStepComplete: (pc) => steps.push(pc) });
    await adapter.loadProgram(program());
    await adapter.start();
    await adapter.pause();
    await adapter.step();
    expect(steps).toEqual([(await adapter.getInfo()).pc]);
    await adapter.disconnect().catch(() => undefined);
  });

  itNative('R4-10 R4-11 what Studio does to leave a board releases its forces and leaves its program running', async () => {
    const made = await bridge(true);
    const adapter = await connected(made, 15_000);
    await adapter.loadProgram(program());
    await adapter.start();
    await adapter.forceValue(0x2020, new Uint8Array([7]));
    // useDebugController.disconnect
    await adapter.clearAllForcedValues();
    await adapter.disconnect();

    const again = await connected(made, 15_000);
    expect(await again.listForcedValues()).toEqual([]);
    const scans = async () => new DataView((await again.peek(0x2000, 4)).buffer).getInt32(0, true);
    const first = await scans();
    const deadline = Date.now() + 10_000;
    while ((await scans()) <= first && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await scans()).toBeGreaterThan(first);
    await again.disconnect().catch(() => undefined);
  });

  itNative('R4-08 a device whose program faulted refuses to run until a reset, as the notice of the fault says', async () => {
    const adapter = await connected(await bridge(true), 15_000);
    const divides = 'PROGRAM Adapter\nVAR n : INT; z : INT; END_VAR\nn := n / z;\nEND_PROGRAM\n';
    await adapter.loadProgram(new Uint8Array(compileToBinary(divides).zplcFile));
    await adapter.start();
    const deadline = Date.now() + 10_000;
    while (adapter.state !== 'error' && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(adapter.state).toBe('error');
    await expect(adapter.start()).rejects.toThrow();
    await adapter.reset();
    expect(adapter.state).toBe('idle');
    await adapter.start();
    await adapter.disconnect().catch(() => undefined);
  });

  itNative('breakpoints go through the link and come back from the device', async () => {
    const made = await bridge(true);
    const adapter = await connected(made, 15_000);
    await adapter.loadProgram(program());
    expect(await adapter.setBreakpoint(2)).toBe(true);
    expect(await adapter.getBreakpoints()).toEqual([2]);
    expect(await adapter.removeBreakpoint(2)).toBe(true);
    await adapter.disconnect().catch(() => undefined);
  });
});

describe('the serial adapter on firmware that speaks only the text shell (COM-029)', () => {
  itNativeRuntime('says so, says what to install, and keeps writing as the text shell does', async () => {
    const made = await bridge(false);
    const adapter = await connected(made);
    expect(adapter.framed).toBe(false);
    expect(adapter.firmware).toMatchObject({ action: 'use-shell-and-offer-update', protocol: { kind: 'shell-only' } });
    expect(adapter.firmware?.message).toContain('Install the firmware of release');
    expect(adapter.linkStatus().label).toContain('polled');
    await adapter.pokeN(0x2010, new Uint8Array([1, 2]));
    expect(made.transcript.filter((line) => /zplc dbg poke/.test(line))).toHaveLength(2); // one byte at a time, as before
    await adapter.disconnect().catch(() => undefined);
  });
});
