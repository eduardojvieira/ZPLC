import { describe, expect, it } from 'bun:test';

import type { IDebugAdapter, RuntimeSnapshot, VMState } from './debugAdapter';
import {
  type NativeTraceSample,
  NATIVE_TRACE_LIMIT,
  appendNativeTrace,
  canCaptureNativeTrace,
  canCommitNativeLoad,
  createNativeTraceBatcher,
  projectNativeTrace,
} from './nativeTrace';

function snapshot(overrides: Partial<RuntimeSnapshot> = {}): RuntimeSnapshot {
  return {
    source: 'native',
    state: 'paused',
    uptimeMs: 40,
    stats: { cycles: 4, activeTasks: 1, overruns: 2, programSize: 9 },
    focusedVm: { pc: 12, sp: 1, halted: false, cycles: 4, error: 3 },
    tasks: [],
    opi: [0, 0, 0, 0, 0, 0, 0, 0],
    ipi: [0, 0, 0, 0, 0, 0, 0, 0],
    programGeneration: 1,
    forceEntries: [],
    ...overrides,
  };
}

const project = projectNativeTrace;

describe('native trace', () => {
  it('projects bounded host-safe fields, copies OPI, and accepts a missing focused VM', () => {
    const source = snapshot({ opi: [1, 0, 0, 0, 0, 0, 0, 0] });
    const projected = project(source);
    expect(project(snapshot())).toEqual({
      source: 'native',
      uptimeMs: 40,
      cycles: 4,
      state: 'paused',
      pc: 12,
      error: 3,
      overruns: 2,
      opi: [0, 0, 0, 0, 0, 0, 0, 0],
      ipi: [0, 0, 0, 0, 0, 0, 0, 0],
      programGeneration: 1,
      forceCount: 0,
    });
    expect(project(snapshot({ focusedVm: null }))).toMatchObject({ pc: null, error: null });
    expect(projected).not.toBeNull();
    source.opi![0] = 0;
    source.ipi![0] = 1;
    expect(projected?.opi[0]).toBe(1);
    expect(projected?.ipi[0]).toBe(0);
  });

  it('fails closed when native OPI or force evidence is malformed', () => {
    expect(project(snapshot({ opi: [0, 0, 0, 0, 0, 0, 0] }))).toBeNull();
    expect(project(snapshot({ ipi: undefined }))).toBeNull();
    expect(project(snapshot({ programGeneration: 0 }))).not.toBeNull();
    expect(project(snapshot({ programGeneration: -1 }))).toBeNull();
    expect(project(snapshot({ opi: [0, 0, 0, 0, 0, 0, 0, 256] }))).toBeNull();
    expect(project(snapshot({ forceEntries: [{}] as RuntimeSnapshot['forceEntries'] }))).toBeNull();
    expect(
      project(snapshot({ forceEntries: [{ path: 'F', address: 0, size: 1, type: 'BOOL', bytesHex: '', state: 'forced' }] })),
    ).toBeNull();
    expect(
      project(snapshot({ forceEntries: [{ path: 'F', address: 0, size: 1, type: 'BOOL', bytesHex: '01', state: 'idle' }] })),
    ).toBeNull();
    expect(
      project(
        snapshot({
          forceEntries: Array.from({ length: 9 }, () => ({
            path: 'F',
            address: 0,
            size: 1,
            type: 'BOOL',
            bytesHex: '01',
            state: 'forced',
          })) as RuntimeSnapshot['forceEntries'],
        }),
      ),
    ).toBeNull();
  });

  it('ignores non-native snapshots and stale adapter owners', () => {
    const current = { type: 'native' } as IDebugAdapter;
    const stale = { type: 'native' } as IDebugAdapter;
    const serial = { type: 'serial' } as IDebugAdapter;
    expect(project(snapshot({ source: 'serial' }))).toBeNull();
    expect(appendNativeTrace([], current, stale, snapshot())).toEqual([]);
    expect(appendNativeTrace([], serial, serial, snapshot())).toEqual([]);
    expect(appendNativeTrace([], current, current, snapshot())).toHaveLength(1);
  });

  it('takes no sample from before the trace was emptied', () => {
    const owner = { type: 'native' } as IDebugAdapter;
    const capture = (currentTraceEpoch: number) =>
      canCaptureNativeTrace({ activeAdapter: owner, owner, snapshot: snapshot(), capturedTraceEpoch: 4, currentTraceEpoch });
    expect(capture(4)).toBe(true);
    expect(capture(5)).toBe(false);
  });

  it('does not commit a load that an edit made stale', () => {
    expect(canCommitNativeLoad(true, 3, 3)).toBe(true);
    expect(canCommitNativeLoad(true, 3, 4)).toBe(false);
    expect(canCommitNativeLoad(false, 3, 3)).toBe(false);
  });

  it('keeps exactly the newest 200 samples', () => {
    const owner = { type: 'native' } as IDebugAdapter;
    let trace: NativeTraceSample[] = [];
    for (let index = 0; index <= NATIVE_TRACE_LIMIT; index += 1) {
      trace = appendNativeTrace(trace, owner, owner, snapshot({ uptimeMs: index }));
    }

    expect(trace).toHaveLength(NATIVE_TRACE_LIMIT);
    expect(trace[0]?.uptimeMs).toBe(1);
    expect(trace.at(-1)?.uptimeMs).toBe(NATIVE_TRACE_LIMIT);
  });
});

describe('native trace batching', () => {
  const sample = (cycles: number, state: VMState = 'running') =>
    project(snapshot({ state, uptimeMs: cycles * 10, stats: { cycles, activeTasks: 1, overruns: 0, programSize: 9 } }))!;
  const settle = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const cyclesOf = (flushes: NativeTraceSample[][]) => flushes.map((batch) => batch.map((item) => item.cycles));

  it('hands the samples of one state to one flush, in arrival order, after the delay', async () => {
    const flushes: NativeTraceSample[][] = [];
    const batcher = createNativeTraceBatcher((samples) => flushes.push(samples), 5);
    batcher.push(sample(1));
    expect(cyclesOf(flushes)).toEqual([[1]]);
    for (const cycles of [2, 3, 4]) batcher.push(sample(cycles));
    expect(cyclesOf(flushes)).toEqual([[1]]);
    await settle(20);
    expect(cyclesOf(flushes)).toEqual([[1], [2, 3, 4]]);
    batcher.push(sample(5));
    await settle(20);
    expect(cyclesOf(flushes)).toEqual([[1], [2, 3, 4], [5]]);
  });

  it('flushes at once, with the samples pending, when the runtime state changes', () => {
    const flushes: NativeTraceSample[][] = [];
    const batcher = createNativeTraceBatcher((samples) => flushes.push(samples), 5);
    batcher.push(sample(1));
    batcher.push(sample(2));
    batcher.push(sample(3, 'paused'));
    expect(cyclesOf(flushes)).toEqual([[1], [2, 3]]);
    batcher.push(sample(4));
    expect(cyclesOf(flushes)).toEqual([[1], [2, 3], [4]]);
    batcher.cancel();
  });

  it('holds at most the newest 200 samples between flushes', async () => {
    const flushes: NativeTraceSample[][] = [];
    const batcher = createNativeTraceBatcher((samples) => flushes.push(samples), 5);
    for (let cycles = 1; cycles <= NATIVE_TRACE_LIMIT + 6; cycles++) batcher.push(sample(cycles));
    await settle(20);
    expect(flushes).toHaveLength(2);
    expect(flushes[1]).toHaveLength(NATIVE_TRACE_LIMIT);
    expect(flushes[1]![0]!.cycles).toBe(7);
    expect(flushes[1]!.at(-1)!.cycles).toBe(NATIVE_TRACE_LIMIT + 6);
  });

  it('drops the samples not yet flushed when cancelled, and batches again afterwards', async () => {
    const flushes: NativeTraceSample[][] = [];
    const batcher = createNativeTraceBatcher((samples) => flushes.push(samples), 5);
    batcher.push(sample(1));
    batcher.push(sample(2));
    batcher.cancel();
    await settle(20);
    expect(cyclesOf(flushes)).toEqual([[1]]);
    batcher.push(sample(3));
    batcher.push(sample(4));
    await settle(20);
    expect(cyclesOf(flushes)).toEqual([[1], [3], [4]]);
  });
});
