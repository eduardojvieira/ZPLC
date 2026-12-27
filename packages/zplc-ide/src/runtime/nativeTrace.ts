import { ZPLC_CONTRACT } from '@zplc/compiler';
import { MEMORY_MAP, bytesToValue, getTypeSize, type IDebugAdapter, type RuntimeSnapshot, type VMState } from './debugAdapter';
import type { DebugMap } from '../compiler';
import { readTypeOf, type ReadType } from '../monitoring/debugVariables';

export const NATIVE_TRACE_LIMIT = 200;
/** How many bytes of each I/O image a snapshot of the native runtime brings. */
const TRACE_IMAGE_BYTES = 8;

export interface NativeTraceSample {
  source: 'native';
  uptimeMs: number;
  cycles: number;
  state: VMState;
  pc: number | null;
  error: number | null;
  overruns: number;
  opi: number[];
  ipi: number[];
  programGeneration: number;
  forceCount: number;
}

function isByteArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === TRACE_IMAGE_BYTES &&
    value.every((entry) => Number.isInteger(entry) && entry >= 0 && entry <= 0xff)
  );
}

function hasValidForceEntries(value: unknown): value is RuntimeSnapshot['forceEntries'] {
  return (
    Array.isArray(value) &&
    value.length <= 8 &&
    value.every(
      (entry) =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof entry.path === 'string' &&
        entry.path.length > 0 &&
        Number.isSafeInteger(entry.address) &&
        entry.address >= 0 &&
        entry.address <= 0xffff &&
        Number.isSafeInteger(entry.size) &&
        entry.size >= 1 &&
        entry.size <= 260 &&
        (entry.type === 'BOOL' ||
          entry.type === 'INT' ||
          entry.type === 'DINT' ||
          entry.type === 'REAL' ||
          entry.type === 'BYTE' ||
          entry.type === 'WORD' ||
          entry.type === 'DWORD' ||
          entry.type === 'TIME' ||
          entry.type === 'STRING') &&
        typeof entry.bytesHex === 'string' &&
        entry.bytesHex.length > 0 &&
        entry.bytesHex.length % 2 === 0 &&
        entry.bytesHex.length === entry.size * 2 &&
        /^[0-9a-f]+$/i.test(entry.bytesHex) &&
        entry.state === 'forced',
    )
  );
}

export function projectNativeTrace(snapshot: RuntimeSnapshot): NativeTraceSample | null {
  const programGeneration = snapshot.programGeneration;
  if (
    snapshot.source !== 'native' ||
    !isByteArray(snapshot.opi) ||
    !isByteArray(snapshot.ipi) ||
    typeof programGeneration !== 'number' ||
    !Number.isSafeInteger(programGeneration) ||
    programGeneration < 0 ||
    programGeneration > 0xffff_ffff ||
    !hasValidForceEntries(snapshot.forceEntries)
  ) {
    return null;
  }

  return {
    source: 'native',
    uptimeMs: snapshot.uptimeMs,
    cycles: snapshot.stats.cycles,
    state: snapshot.state,
    pc: snapshot.focusedVm?.pc ?? null,
    error: snapshot.focusedVm?.error ?? null,
    overruns: snapshot.stats.overruns,
    opi: [...snapshot.opi],
    ipi: [...snapshot.ipi],
    programGeneration,
    forceCount: snapshot.forceEntries.length,
  };
}

/**
 * A sample is taken from the adapter in use, since the trace was last emptied. An edit does not end the trace: the program that runs is
 * still the one that was loaded, and the debug map that names its signals is of that program too.
 */
export function canCaptureNativeTrace({
  activeAdapter,
  owner,
  snapshot,
  capturedTraceEpoch,
  currentTraceEpoch,
}: {
  activeAdapter: IDebugAdapter | null;
  owner: IDebugAdapter;
  snapshot: RuntimeSnapshot;
  capturedTraceEpoch: number;
  currentTraceEpoch: number;
}): boolean {
  return activeAdapter === owner && owner.type === 'native' && snapshot.source === 'native' && capturedTraceEpoch === currentTraceEpoch;
}

export function canCommitNativeLoad(ownerIsCurrent: boolean, loadedCompilerRunId: number, currentCompilerRunId: number): boolean {
  return ownerIsCurrent && loadedCompilerRunId === currentCompilerRunId;
}

export function appendNativeTrace(
  trace: NativeTraceSample[],
  activeAdapter: IDebugAdapter | null,
  owner: IDebugAdapter,
  snapshot: RuntimeSnapshot,
): NativeTraceSample[] {
  if (
    !canCaptureNativeTrace({
      activeAdapter,
      owner,
      snapshot,
      capturedTraceEpoch: 0,
      currentTraceEpoch: 0,
    })
  ) {
    return trace;
  }
  const sample = projectNativeTrace(snapshot);
  if (!sample) {
    return trace;
  }
  return [...trace, sample].slice(-NATIVE_TRACE_LIMIT);
}

/**
 * How long native trace samples gather before they reach the store together. The native runtime reports every scan (100
 * a second at a 10 ms interval), and one store update a scan rendered the console that often: a loaded renderer fell
 * behind, its queue grew, and the replies waiting in it came seconds late.
 */
export const NATIVE_TRACE_FLUSH_MS = 50;

export interface NativeTraceBatcher {
  push(sample: NativeTraceSample): void;
  /** Drops the samples not flushed yet: the trace they belong to was emptied. */
  cancel(): void;
}

/**
 * One `flush` per `delayMs` with every sample that arrived meanwhile, in order, at most the newest NATIVE_TRACE_LIMIT.
 * A sample whose state differs from the one before it (the first one included) flushes at once: a start or a pause shows without a delay.
 */
export function createNativeTraceBatcher(
  flush: (samples: NativeTraceSample[]) => void,
  delayMs = NATIVE_TRACE_FLUSH_MS,
): NativeTraceBatcher {
  let pending: NativeTraceSample[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastState: VMState | undefined;
  const flushPending = () => {
    clearTimeout(timer);
    timer = undefined;
    const samples = pending;
    pending = [];
    flush(samples);
  };
  return {
    push(sample) {
      pending.push(sample);
      if (pending.length > NATIVE_TRACE_LIMIT) pending.shift();
      const changed = sample.state !== lastState;
      lastState = sample.state;
      if (changed) flushPending();
      else timer ??= setTimeout(flushPending, delayMs);
    },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      pending = [];
      lastState = undefined;
    },
  };
}

/** An output or an input of the program that every trace sample holds the value of. */
export interface TraceSignal {
  name: string;
  image: 'opi' | 'ipi';
  offset: number;
  size: number;
  bitOffset?: number;
  /** How its bytes are read, and the type it is declared as, which says how the value is written. */
  readAs: ReadType;
  type: string;
}

/**
 * The outputs of the program, then its inputs, that lie in the bytes of the images a sample keeps, and how many inputs and outputs the
 * program has in all: the ones past those bytes are not shown, and the note of the table counts them.
 */
export function traceSignals(debugMap: DebugMap | null): { signals: TraceSignal[]; total: number } {
  const found = new Map<string, TraceSignal>();
  const places = new Set<string>();
  for (const [pou, { vars }] of Object.entries(debugMap?.pou ?? {}))
    for (const [variable, info] of Object.entries(vars)) {
      if (info.region !== 'OPI' && info.region !== 'IPI') continue;
      const image = info.region === 'OPI' ? 'opi' : 'ipi';
      const offset = info.addr - MEMORY_MAP[image].baseAddress;
      const readAs = readTypeOf(info);
      const place = `${info.addr}:${info.bitOffset ?? ''}`;
      places.add(place);
      if (readAs === null || readAs === 'STRING' || offset + info.size > TRACE_IMAGE_BYTES || found.has(place)) continue;
      found.set(place, { name: `${pou}.${variable}`, image, offset, size: info.size, bitOffset: info.bitOffset, readAs, type: info.type });
    }
  const signals = [...found.values()].sort((left, right) => Number(left.image === 'ipi') - Number(right.image === 'ipi'));
  return { signals, total: places.size };
}

/** What a sample holds for a signal; null when the sample does not hold all of its bytes. */
export function traceValue(
  sample: NativeTraceSample,
  { image, offset, size, bitOffset, readAs }: TraceSignal,
): number | boolean | string | null {
  const bytes = sample[image].slice(offset, offset + size);
  return bytes.length === size && size >= getTypeSize(readAs) ? bytesToValue(Uint8Array.from(bytes), readAs, bitOffset) : null;
}

/** The words for the state of the program: the ones of the status bar. */
export const VM_STATE_KEY = {
  idle: 'studio.status.state.stopped',
  running: 'studio.status.state.running',
  paused: 'studio.status.state.paused',
  error: 'studio.status.state.fault',
  disconnected: 'studio.status.state.notConnected',
} as const satisfies Record<VMState, string>;

export interface VmErrorCode {
  name: string;
  code: number;
  label: string;
}

/** The words the Console trace shows next to the number of each VM error, by the C name of the code. */
const VM_ERROR_LABELS: Readonly<Record<string, string>> = {
  ZPLC_VM_OK: 'ok',
  ZPLC_VM_STACK_OVERFLOW: 'stack overflow',
  ZPLC_VM_STACK_UNDERFLOW: 'stack underflow',
  ZPLC_VM_DIV_BY_ZERO: 'division by zero',
  ZPLC_VM_INVALID_OPCODE: 'invalid opcode',
  ZPLC_VM_OUT_OF_BOUNDS: 'memory access out of bounds',
  ZPLC_VM_CALL_OVERFLOW: 'call stack overflow',
  ZPLC_VM_INVALID_JUMP: 'invalid jump',
  ZPLC_VM_WATCHDOG: 'watchdog timeout',
  ZPLC_VM_HALTED: 'halted',
  ZPLC_VM_PAUSED: 'paused',
};

/**
 * zplc_vm_error_t of firmware/lib/zplc_core/include/zplc_isa.h, from the generated contract
 * (tools/contract/contract.json), with the words the Console trace shows next to the number.
 * A code the contract gains and this table has no words for is shown under its own name.
 */
export const VM_ERRORS: readonly VmErrorCode[] = ZPLC_CONTRACT.VM_ERRORS.map((entry) => ({
  name: entry.name,
  code: entry.code,
  label:
    VM_ERROR_LABELS[entry.name] ??
    entry.name
      .replace(/^ZPLC_VM_/, '')
      .toLowerCase()
      .replace(/_/g, ' '),
}));

/**
 * What the trace table shows in its Error column: "10 paused" for a known code, the bare number for an unknown one, a dash for none.
 * HALTED is none: it says that the program ended its scan, which a healthy program does every time.
 */
export function describeVmError(code: number | null): string {
  const known = VM_ERRORS.find((entry) => entry.code === code);
  if (code === null || known?.name === 'ZPLC_VM_HALTED') return '—';
  return known ? `${code} ${known.label}` : String(code);
}
