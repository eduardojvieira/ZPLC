import { describe, expect, it } from 'bun:test';

import { describePolledDebugVariable } from '../hooks/debugPollingPaths';
import { bytesToHex, bytesToValue, getTypeSize, RUNTIME_SESSION_SOURCE, valueToBytes } from './debugAdapter';
import { normalizeNativeRuntimeSnapshot, normalizeSerialRuntimeSnapshot } from './runtimeSnapshot';
import type { NativeRuntimeSnapshot } from './nativeProtocol';

describe('bytesToHex', () => {
  it('encodes a byte array as uppercase hex without separators', () => {
    expect(bytesToHex(new Uint8Array([0x00, 0x2a, 0xff]))).toBe('002AFF');
  });
});

describe('a STRING of the runtime: its length, its capacity, then its text (docs runtime/isa.md)', () => {
  // the 25 bytes that firmware/app (native_sim) holds for `Text : STRING[20] := 'hello'`
  const held = new Uint8Array(25);
  held.set([5, 0, 20, 0, ...new TextEncoder().encode('hello')]);

  it('is read after the two counts, and its size counts them', () => {
    expect(bytesToValue(held, 'STRING')).toBe('hello');
    expect(getTypeSize('STRING', 20)).toBe(25);
    expect(bytesToValue(new Uint8Array(25), 'STRING')).toBe('');
  });

  it('is written with its capacity as it is: empty, full and with accents, and refused when it does not fit', () => {
    expect([...valueToBytes('hi', 'STRING', 20)]).toEqual([2, 0, 20, 0, 104, 105, 0]);
    expect([...valueToBytes('', 'STRING', 20)]).toEqual([0, 0, 20, 0, 0]);
    expect([...valueToBytes('vá', 'STRING', 3)]).toEqual([3, 0, 3, 0, 118, 0xc3, 0xa1, 0]);
    expect(() => valueToBytes('ááá', 'STRING', 5)).toThrow('6 bytes'); // 3 letters, 6 bytes
    expect(() => valueToBytes('hi', 'STRING')).toThrow('capacity');
    for (const text of ['', 'hello', 'válvula', 'x'.repeat(20)])
      expect(bytesToValue(valueToBytes(text, 'STRING', 20), 'STRING')).toBe(text);
  });

  it('is described to the watch table with its own capacity', () => {
    const vars = { Text: { addr: 0x2008, type: 'STRING', region: 'WORK', size: 25, capacity: 20, tags: {} } };
    const map = { pou: { Main: { type: 'PROGRAM', entryPoint: 0, vars, sourceMap: [], breakpoints: [] } } } as never;
    expect(describePolledDebugVariable(map, 'Text')).toMatchObject({ address: 0x2008, maxLength: 20 });
  });
});

describe('runtime snapshot normalization', () => {
  it('normalizes native runtime snapshots into shared renderer shape', () => {
    const native: NativeRuntimeSnapshot = {
      state: 'paused',
      uptime_ms: 1234,
      stats: {
        cycles: 7,
        active_tasks: 2,
        overruns: 1,
        program_size: 16,
      },
      focused_vm: {
        pc: 12,
        sp: 3,
        halted: true,
        error: 0,
      },
      tasks: [
        {
          task_id: 1,
          state: 'paused',
          cycles: 7,
          overruns: 1,
          interval_us: 10000,
          priority: 1,
          pc: 12,
          sp: 3,
          halted: true,
          error: 0,
        },
      ],
      opi: [0, 1, 0, 0],
      ipi: [4, 0, 0, 0, 0, 0, 0, 0],
      program_generation: 7,
      force_entries: [{ address: 0, size: 1, bytes_hex: '01', state: 'forced' }],
      host_cadence: {
        kind: 'observed_poll_cadence',
        missed_intervals: 2,
        last_dispatch_lateness_ms: 24,
      },
    };
    const snapshot = normalizeNativeRuntimeSnapshot(native);

    expect(snapshot.source).toBe(RUNTIME_SESSION_SOURCE.NATIVE);
    expect(snapshot.tasks[0]?.taskId).toBe(1);
    expect(snapshot.forceEntries[0]?.bytesHex).toBe('01');
    expect(snapshot.hostCadence).toEqual({
      kind: 'observed_poll_cadence',
      missedIntervals: 2,
      lastDispatchLatenessMs: 24,
    });
    expect(snapshot.ipi).toEqual(native.ipi);
    expect(snapshot.programGeneration).toBe(7);
    native.ipi[0] = 0;
    expect(snapshot.ipi?.[0]).toBe(4);
  });

  it('normalizes serial status snapshots into the same renderer shape', () => {
    const snapshot = normalizeSerialRuntimeSnapshot(
      {
        state: 'paused',
        uptime_ms: 5678,
        stats: {
          cycles: 22,
          active_tasks: 1,
          overruns: 0,
          program_size: 64,
        },
        tasks: [
          {
            slot: 0,
            id: 3,
            prio: 2,
            interval_us: 20000,
            cycles: 22,
            overruns: 0,
          },
        ],
        vm: {
          pc: 44,
          sp: 2,
          halted: true,
          error: 0,
        },
        opi: [1, 0, 1, 0],
      },
      [
        {
          path: '0x0000',
          address: 0,
          size: 1,
          type: 'BYTE',
          bytesHex: '01',
          state: 'forced',
        },
      ],
    );

    expect(snapshot.source).toBe(RUNTIME_SESSION_SOURCE.SERIAL);
    expect(snapshot.focusedVm?.pc).toBe(44);
    expect(snapshot.tasks[0]?.name).toBe('Task 3');
    expect(snapshot.forceEntries[0]?.state).toBe('forced');
    expect(snapshot.ipi).toBeUndefined();
    expect(snapshot.programGeneration).toBeUndefined();
  });
});
