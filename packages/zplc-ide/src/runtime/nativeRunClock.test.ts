// The uptime of the trace over the real zplc_runtime, whose clock is the one of the computer (hours or days since it was started): each
// run counts from its own first scan.
import { expect } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { compileSingleFileWithTask } from '../compiler';
import { cleanUp } from '../test/cleanUp';
import { NativeAdapter } from './nativeAdapter';

const SOURCE = 'PROGRAM Main\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM';

itNative(
  'each run of the native simulation counts its uptime from zero',
  async () => {
    const persistRoot = await mkdtemp(join(tmpdir(), 'zplc-run-clock-'));
    const supervisor = new NativeSimulationSupervisor({
      clientName: 'zplc-run-clock-test',
      clientVersion: '0',
      environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: persistRoot },
    });
    const adapter = new NativeAdapter({
      startSession: () => supervisor.startSession(),
      stopSession: () => supervisor.stopSession(),
      request: (request: never) => supervisor.request(request),
      onEvent: (callback: never) => supervisor.onEvent(callback),
    } as never);
    let seen: number[] = [];
    adapter.setEventHandlers({ onRuntimeSnapshot: (snapshot) => seen.push(snapshot.uptimeMs) });
    /** The uptimes of a run from its start until it has gone on for 100 ms. */
    const run = async (start: () => Promise<void>) => {
      seen = [];
      await start();
      const deadline = Date.now() + 10_000;
      while ((seen.at(-1) ?? 0) < 100 && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
      return seen;
    };
    try {
      await adapter.connect();
      await adapter.loadProgram(compileSingleFileWithTask(SOURCE, 'ST', { sourceRef: 'src/main.st', programName: 'Main' }).zplcFile);
      const starts = [await run(() => adapter.start())];
      await adapter.pause();
      const paused = seen.at(-1)!;
      await adapter.step();
      expect(seen.at(-1)).toBe(paused);
      await adapter.stop();
      starts.push(await run(() => adapter.start()));
      await adapter.reset();
      starts.push(await run(() => adapter.start()));
      for (const uptimes of starts) {
        expect(uptimes[0]).toBe(0);
        expect(uptimes.at(-1)).toBeWithin(100, 10_000);
        expect([...uptimes].sort((left, right) => left - right)).toEqual(uptimes);
      }
    } finally {
      await adapter.disconnect().catch(() => undefined);
      await cleanUp(() => supervisor.stopSession().catch(() => undefined), persistRoot);
    }
  },
  30_000,
);
