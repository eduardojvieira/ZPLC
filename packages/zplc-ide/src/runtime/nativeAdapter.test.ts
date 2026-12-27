import { beforeEach, describe, expect, it, mock } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { assemble, ZPLC_CONSTANTS } from '@zplc/compiler';

import { withNativeCommunicationEnvironment } from '../../shared/nativeSimulationEnvironment';
import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { cleanUp } from '../test/cleanUp';

import { NATIVE_PROGRAM_MAX_BYTES } from '../../electron/security';
import { DEBUG_ADAPTER_TYPE } from './debugAdapter';
import { NativeAdapter } from './nativeAdapter';
import { createNativeRequest } from './nativeProtocol';

type NativeRequest = ReturnType<typeof createNativeRequest>;

const startSession = mock(async () => ({
  protocol_version: '1.0',
  runtime_kind: 'native-posix',
  runtime_version: '1.5.0',
  capability_profile: {
    profile_id: 'cap-01',
    features: [
      { name: 'pause', status: 'supported' as const },
      { name: 'resume', status: 'supported' as const },
      { name: 'step', status: 'supported' as const },
      { name: 'breakpoints', status: 'supported' as const },
    ],
  },
}));

const stopSession = mock(async () => undefined);
const requestMock = mock(async (message: NativeRequest) => {
  switch (message.method) {
    case 'program.load':
      return {
        program_size: typeof message.params.bytecode_hex === 'string' ? message.params.bytecode_hex.length / 2 : 0,
        program_generation: 1,
      };
    case 'status.get':
      return nativeSnapshot({
        state: 'idle',
        uptime_ms: 123,
        stats: {
          cycles: 7,
          active_tasks: 1,
          overruns: 0,
          program_size: 5,
        },
        focused_vm: { pc: 12, sp: 2, halted: false, error: 0 },
        opi: [0, 1, 0, 0, 0, 0, 0, 0],
      });
    case 'execution.step':
    case 'scenario.step':
      return {
        state: 'paused',
        uptime_ms: 124,
        program_generation: 1,
        stats: {
          cycles: 8,
          active_tasks: 1,
          overruns: 1,
          program_size: 5,
        },
        focused_vm: {
          pc: 13,
          sp: 2,
          halted: false,
          error: 0,
        },
        tasks: [
          {
            task_id: 0,
            state: 'paused',
            cycles: 8,
            overruns: 1,
            interval_us: 1000,
            priority: 1,
            pc: 13,
            sp: 2,
            halted: false,
            error: 0,
          },
        ],
        opi: [1, 0, 1, 0, 0, 0, 0, 0],
        ipi: [0, 0, 0, 0, 0, 0, 0, 0],
        force_entries: [],
        host_cadence: {
          kind: 'observed_poll_cadence',
          missed_intervals: 0,
          last_dispatch_lateness_ms: 2,
        },
      };
    case 'memory.read':
      return { bytes_hex: '2A00' };
    case 'memory.write':
      return {};
    case 'breakpoint.add':
      return { breakpoints: [12, 24, Number(message.params.pc)] };
    case 'breakpoint.remove':
      return { breakpoints: [12] };
    case 'breakpoint.clear':
      return { breakpoints: [] };
    case 'breakpoint.list':
      return { breakpoints: [12, 24] };
    case 'force.set':
      return { force_entries: [{ address: Number(message.params.address), size: 1, bytes_hex: '01', state: 'forced' }] };
    case 'force.clear':
      return { force_entries: [] };
    case 'force.clear_all':
      return { force_entries: [] };
    case 'force.list':
      return { force_entries: [{ address: 0, size: 1, bytes_hex: '01', state: 'forced' }] };
    default:
      return {};
  }
});

const request = async <TResult = unknown>(message: NativeRequest): Promise<TResult> => {
  return (await requestMock(message)) as TResult;
};

describe('R4-11 the requests that can empty the forces', () => {
  const requests: Record<string, (adapter: NativeAdapter) => Promise<unknown>> = {
    'program.load': (adapter) => adapter.loadProgram(new Uint8Array(8)),
    'execution.start': (adapter) => adapter.start(),
    'execution.stop': (adapter) => adapter.stop(),
    'execution.reset': (adapter) => adapter.reset(),
    'simulation.clock.set': (adapter) => adapter.setClockMode('free'),
  };
  for (const [method, ask] of Object.entries(requests))
    it(`${method} says so, also when it fails, and a read does not`, async () => {
      const asked: string[] = [];
      const adapter = new NativeAdapter({
        startSession,
        stopSession: async () => undefined,
        onEvent: () => () => undefined,
        request: async (message: NativeRequest) => {
          asked.push(message.method);
          throw new Error('refused');
        },
      } as never);
      let count = 0;
      Object.assign(adapter, { _connected: true });
      adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
      await ask(adapter).catch(() => undefined);
      expect(asked).toContain(method);
      expect(count).toBe(1);
      await adapter.listForcedValues().catch(() => undefined);
      expect(count).toBe(1);
    });
});

function createEventApi() {
  let eventHandler: ((event: { type: 'event'; method: string; params: Record<string, unknown> }) => void) | null = null;

  return {
    onEvent: (callback: (event: { type: 'event'; method: string; params: Record<string, unknown> }) => void) => {
      eventHandler = callback;
      return () => {
        eventHandler = null;
      };
    },
    emit: (event: { type: 'event'; method: string; params: Record<string, unknown> }) => {
      eventHandler?.(event);
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function nativeSnapshot(overrides: Record<string, unknown> = {}) {
  return {
    state: 'paused',
    uptime_ms: 124,
    program_generation: 1,
    stats: { cycles: 8, active_tasks: 1, overruns: 1, program_size: 5 },
    focused_vm: { pc: 13, sp: 2, halted: false, error: 0 },
    tasks: [
      { task_id: 0, state: 'paused', cycles: 8, overruns: 1, interval_us: 1000, priority: 1, pc: 13, sp: 2, halted: false, error: 0 },
    ],
    opi: [1, 0, 1, 0, 0, 0, 0, 0],
    ipi: [0, 0, 0, 0, 0, 0, 0, 0],
    force_entries: [],
    ...overrides,
  };
}

describe('NativeAdapter', () => {
  beforeEach(() => {
    startSession.mockClear();
    stopSession.mockClear();
    requestMock.mockClear();
  });

  it('connects through the Electron native simulation API', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });

    await adapter.connect();

    expect(adapter.type).toBe(DEBUG_ADAPTER_TYPE.NATIVE);
    expect(adapter.connected).toBe(true);
    expect(adapter.state).toBe('idle');
    expect(startSession).toHaveBeenCalledTimes(1);
  });

  it('tells the console what the simulated communication endpoints are, or that they did not start (COM-009)', async () => {
    const hello = (status: 'degraded' | 'unavailable', reason: string) => async () =>
      ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'communication-endpoints', status, reason }] },
      }) as never;
    for (const [status, reason, expected] of [
      ['degraded', 'endpoints on 127.0.0.1 (Modbus 1502, MQTT 1883)', 'Simulation endpoints on 127.0.0.1 (Modbus 1502, MQTT 1883)'],
      [
        'unavailable',
        'every block reports unavailable in simulation',
        'Simulation endpoints are unavailable: every block reports unavailable in simulation',
      ],
    ] as const) {
      const adapter = new NativeAdapter({ startSession: hello(status, reason), stopSession, request });
      const lines: string[] = [];
      adapter.setEventHandlers({ onSerialData: (line) => lines.push(line) });
      await adapter.connect();
      expect(lines).toEqual([expected]);
    }
    const quiet = new NativeAdapter({ startSession, stopSession, request });
    const none: string[] = [];
    quiet.setEventHandlers({ onSerialData: (line) => none.push(line) });
    await quiet.connect();
    expect(none).toEqual([]);
  });

  it('rejects an invalid native hello, stops the child, and stays disconnected', async () => {
    const localStop = mock(async () => undefined);
    const adapter = new NativeAdapter({
      startSession: async () =>
        ({
          protocol_version: '1.0',
          runtime_kind: 'native-posix',
          runtime_version: '1.5.0',
          capability_profile: { profile_id: 'native-posix-mvp', features: [null] },
        }) as never,
      stopSession: localStop,
      request,
    });
    const errors: string[] = [];
    adapter.setEventHandlers({ onError: (message) => errors.push(message) });

    await expect(adapter.connect()).rejects.toThrow('Invalid native simulator capability profile');
    expect(localStop).toHaveBeenCalledTimes(1);
    expect(adapter.connected).toBe(false);
    expect(adapter.state).toBe('disconnected');
    expect(errors).toEqual(['Invalid native simulator capability profile']);
  });

  it('loads bytecode and normalizes status snapshots', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    await adapter.loadProgram(new Uint8Array([0x00, 0x2a]));
    const info = await adapter.getInfo();

    expect(requestMock).toHaveBeenCalled();
    expect(info.pc).toBe(12);
    expect(info.sp).toBe(2);
    expect(info.cycles).toBe(7);
  });

  it('sends the largest program the runtime loads, whole', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();
    requestMock.mockClear();

    await adapter.loadProgram(new Uint8Array(NATIVE_PROGRAM_MAX_BYTES));

    expect(requestMock).toHaveBeenCalledTimes(1);
    const sent = requestMock.mock.calls[0]![0];
    expect(sent.method).toBe('program.load');
    expect(String(sent.params.bytecode_hex)).toHaveLength(NATIVE_PROGRAM_MAX_BYTES * 2);
  });

  it('refuses a program over the runtime limit in plain words, before sending it', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();
    requestMock.mockClear();

    await expect(adapter.loadProgram(new Uint8Array(NATIVE_PROGRAM_MAX_BYTES + 1))).rejects.toThrow(
      `the program is ${NATIVE_PROGRAM_MAX_BYTES + 1} bytes, but the native simulation loads at most ${NATIVE_PROGRAM_MAX_BYTES} bytes`,
    );
    expect(requestMock).not.toHaveBeenCalled();
    expect(adapter.connected).toBe(true);
    expect(adapter.state).toBe('idle');
  });

  // CMP-052: the runtime reports its draft contract counter in the hello; a program built for another draft is refused.
  describe('draft contract counter', () => {
    const features = [{ name: 'pause', status: 'supported' as const }];
    const connectedAdapter = async (draft: number | undefined) => {
      const adapter = new NativeAdapter({
        startSession: async () => ({
          protocol_version: '1.0',
          runtime_kind: 'native-posix',
          runtime_version: '1.5.0',
          ...(draft === undefined ? {} : { draft_counter: draft }),
          capability_profile: { profile_id: 'native-posix-mvp', features },
        }),
        stopSession,
        request,
      });
      await adapter.connect();
      requestMock.mockClear();
      return adapter;
    };
    const artifact = (draft: number) => {
      const bytes = new Uint8Array(ZPLC_CONSTANTS.HEADER_SIZE + 4);
      const view = new DataView(bytes.buffer);
      view.setUint32(0, ZPLC_CONSTANTS.MAGIC, true);
      view.setUint32(ZPLC_CONSTANTS.DRAFT_COUNTER_OFFSET, draft, true);
      return bytes;
    };

    it('refuses a program built for another draft before sending it, and shows both numbers', async () => {
      const adapter = await connectedAdapter(5);
      await expect(adapter.loadProgram(artifact(2))).rejects.toThrow('Program was built for contract draft 2, this runtime is draft 5');
      expect(requestMock).not.toHaveBeenCalled();
      expect(adapter.connected).toBe(true);
      expect(adapter.state).toBe('idle');
    });

    it('says none for a program built before the counter', async () => {
      const adapter = await connectedAdapter(5);
      await expect(adapter.loadProgram(artifact(0))).rejects.toThrow('Program was built for contract draft none, this runtime is draft 5');
      expect(requestMock).not.toHaveBeenCalled();
    });

    it('sends a program built for the draft of the runtime', async () => {
      const adapter = await connectedAdapter(5);
      await adapter.loadProgram(artifact(5));
      expect(requestMock).toHaveBeenCalledTimes(1);
      expect(requestMock.mock.calls[0]![0].method).toBe('program.load');
    });

    it('leaves the decision to a runtime that reports no counter', async () => {
      const adapter = await connectedAdapter(undefined);
      await adapter.loadProgram(artifact(2));
      expect(requestMock).toHaveBeenCalledTimes(1);
    });

    it('forgets the counter of a closed session', async () => {
      const hellos = [5, undefined];
      const adapter = new NativeAdapter({
        startSession: async () => {
          const draft = hellos.shift();
          return {
            protocol_version: '1.0',
            runtime_kind: 'native-posix',
            runtime_version: '1.5.0',
            ...(draft === undefined ? {} : { draft_counter: draft }),
            capability_profile: { profile_id: 'native-posix-mvp', features },
          };
        },
        stopSession,
        request,
      });
      await adapter.connect();
      await expect(adapter.loadProgram(artifact(2))).rejects.toThrow('this runtime is draft 5');
      await adapter.disconnect();
      await adapter.connect();
      requestMock.mockClear();
      // The second session reports no counter, so nothing of the first one is applied to it.
      await adapter.loadProgram(artifact(2));
      expect(requestMock).toHaveBeenCalledTimes(1);
    });
  });

  it('stages only closed simulation inputs after a native program activation', async () => {
    const requests: NativeRequest[] = [];
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        requests.push(message);
        if (message.method === 'program.load') return { program_size: 1, program_generation: 1 } as TResult;
        return { input_id: 'motor.start', active: true, program_generation: 1, cycle_count_at_apply: 0, state: 'staged' } as TResult;
      },
    });

    await adapter.connect();
    expect(adapter.supportsSimulationInput).toBe(true);
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('running or paused');
    await adapter.loadProgram(new Uint8Array([0x00]));
    await adapter.start();
    await adapter.setSimulationInput('motor.start', true);

    expect(requests.at(-1)).toEqual(
      createNativeRequest(expect.any(String), 'simulation.input.set', {
        input_id: 'motor.start',
        active: true,
        program_generation: 1,
      }),
    );
    await expect(adapter.setSimulationInput('motor.overload' as 'motor.start', true)).rejects.toThrow();
  });

  it('fails closed for a noncanonical native input capability session', async () => {
    for (const [runtime_kind, profile_id] of [
      ['wasm', 'native-posix-mvp'],
      ['native-posix', 'other-profile'],
    ]) {
      const adapter = new NativeAdapter({
        startSession: async () => ({
          protocol_version: '1.0',
          runtime_kind,
          runtime_version: '1.5.0',
          capability_profile: { profile_id, features: [{ name: 'simulation-inputs', status: 'supported' }] },
        }),
        stopSession,
        request: async <TResult>(message: NativeRequest): Promise<TResult> =>
          (message.method === 'program.load' ? { program_size: 1, program_generation: 1 } : {}) as TResult,
      });
      await adapter.connect();
      expect(adapter.supportsSimulationInput).toBe(false);
      await adapter.loadProgram(new Uint8Array([0x00]));
      await adapter.start();
      await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('does not support');
    }
  });

  it('rejects malformed or mismatched native simulation input acknowledgements', async () => {
    for (const acknowledgement of [
      { input_id: 'motor.start', active: true, program_generation: 1, cycle_count_at_apply: 0, state: 'applied' },
      { input_id: 'motor.stop', active: true, program_generation: 1, cycle_count_at_apply: 0, state: 'staged' },
      { input_id: 'motor.start', active: true, program_generation: 2, cycle_count_at_apply: 0, state: 'staged' },
      { input_id: 'motor.start', active: true, program_generation: 1, cycle_count_at_apply: -1, state: 'staged' },
    ]) {
      const adapter = new NativeAdapter({
        startSession: async () => ({
          protocol_version: '1.0',
          runtime_kind: 'native-posix',
          runtime_version: '1.5.0',
          capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
        }),
        stopSession,
        request: async <TResult>(message: NativeRequest): Promise<TResult> =>
          (message.method === 'program.load' ? { program_size: 1, program_generation: 1 } : acknowledgement) as TResult,
      });
      await adapter.connect();
      await adapter.loadProgram(new Uint8Array([0x00]));
      await adapter.start();
      await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('Invalid native simulation input acknowledgement');
    }
  });

  it('clears the native program token when a required snapshot field is malformed or absent', async () => {
    let invalid = false;
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        if (message.method === 'program.load') return { program_size: 1, program_generation: 1 } as TResult;
        if (message.method === 'status.get') return (invalid ? nativeSnapshot({ ipi: undefined }) : nativeSnapshot()) as TResult;
        return {} as TResult;
      },
    });
    await adapter.connect();
    await adapter.loadProgram(new Uint8Array([0]));
    await adapter.start();
    invalid = true;

    await expect(adapter.getInfo()).rejects.toThrow('Invalid native runtime snapshot');
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('current native program generation');
  });

  it('rejects malformed activation and reset acknowledgements without retaining a token', async () => {
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        if (message.method === 'program.load') return { program_size: 2, program_generation: 1 } as TResult;
        return { program_generation: 1, extra: true } as TResult;
      },
    });
    await adapter.connect();
    await expect(adapter.loadProgram(new Uint8Array([0]))).rejects.toThrow('Invalid native program activation result');
    await adapter.start();
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('current native program generation');

    const resetAdapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      request: async <TResult>(message: NativeRequest): Promise<TResult> =>
        (message.method === 'program.load'
          ? { program_size: 1, program_generation: 1 }
          : { program_generation: 1, extra: true }) as TResult,
    });
    await resetAdapter.connect();
    await resetAdapter.loadProgram(new Uint8Array([0]));
    await expect(resetAdapter.reset()).rejects.toThrow('Invalid native program reset result');
    await resetAdapter.start();
    await expect(resetAdapter.setSimulationInput('motor.start', true)).rejects.toThrow('current native program generation');
  });

  it('synchronizes a valid zero program generation from status without retaining an older token', async () => {
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        if (message.method === 'program.load') return { program_size: 1, program_generation: 1 } as TResult;
        if (message.method === 'status.get')
          return nativeSnapshot({
            state: 'running',
            program_generation: 0,
            stats: { cycles: 0, active_tasks: 1, overruns: 0, program_size: 0 },
          }) as TResult;
        return {} as TResult;
      },
    });
    await adapter.connect();
    await adapter.loadProgram(new Uint8Array([0]));
    await adapter.start();
    await adapter.getInfo();
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('current native program generation');
  });

  it('fails closed when a capability update changes or duplicates simulation input authority during a request', async () => {
    const eventApi = createEventApi();
    const acknowledgement = deferred<Record<string, unknown>>();
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      onEvent: eventApi.onEvent,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        if (message.method === 'program.load') return { program_size: 1, program_generation: 1 } as TResult;
        if (message.method === 'simulation.input.set') return acknowledgement.promise as TResult;
        return {} as TResult;
      },
    });
    await adapter.connect();
    await adapter.loadProgram(new Uint8Array([0]));
    await adapter.start();
    const pending = adapter.setSimulationInput('motor.start', true);
    eventApi.emit({
      type: 'event',
      method: 'capability.updated',
      params: {
        profile_id: 'native-posix-mvp',
        features: [
          { name: 'simulation-inputs', status: 'supported' },
          { name: 'simulation-inputs', status: 'supported' },
        ],
      },
    });
    acknowledgement.resolve({ input_id: 'motor.start', active: true, program_generation: 1, cycle_count_at_apply: 0, state: 'staged' });
    await expect(pending).rejects.toThrow('Invalid native simulation input acknowledgement');
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('does not support');
  });

  it('revokes simulation input authority when a malformed capability update arrives during a pending request', async () => {
    const eventApi = createEventApi();
    const acknowledgement = deferred<Record<string, unknown>>();
    const adapter = new NativeAdapter({
      startSession: async () => ({
        protocol_version: '1.0',
        runtime_kind: 'native-posix',
        runtime_version: '1.5.0',
        capability_profile: { profile_id: 'native-posix-mvp', features: [{ name: 'simulation-inputs', status: 'supported' }] },
      }),
      stopSession,
      onEvent: eventApi.onEvent,
      request: async <TResult>(message: NativeRequest): Promise<TResult> => {
        if (message.method === 'program.load') return { program_size: 1, program_generation: 1 } as TResult;
        if (message.method === 'simulation.input.set') return acknowledgement.promise as TResult;
        return {} as TResult;
      },
    });
    await adapter.connect();
    await adapter.loadProgram(new Uint8Array([0]));
    await adapter.start();
    const pending = adapter.setSimulationInput('motor.start', true);
    eventApi.emit({
      type: 'event',
      method: 'capability.updated',
      params: {
        profile_id: 'native-posix-mvp',
        features: [null],
      },
    });
    acknowledgement.resolve({ input_id: 'motor.start', active: true, program_generation: 1, cycle_count_at_apply: 0, state: 'staged' });

    await expect(pending).rejects.toThrow('Invalid native simulation input acknowledgement');
    await expect(adapter.setSimulationInput('motor.start', true)).rejects.toThrow('does not support');
  });

  it('reads memory and breakpoint lists through structured requests', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    const bytes = await adapter.peek(0x1000, 2);
    const breakpoints = await adapter.getBreakpoints();

    expect(Array.from(bytes)).toEqual([0x2a, 0x00]);
    expect(breakpoints).toEqual([12, 24]);
  });

  it('updates VM state and info from runtime status events', async () => {
    const eventApi = createEventApi();
    const adapter = new NativeAdapter({ startSession, stopSession, request, onEvent: eventApi.onEvent });
    const states: string[] = [];
    const pcs: number[] = [];
    const snapshots: import('./debugAdapter').RuntimeSnapshot[] = [];

    adapter.setEventHandlers({
      onStateChange: (state) => {
        states.push(state);
      },
      onInfoUpdate: (info) => {
        pcs.push(info.pc);
      },
      onRuntimeSnapshot: (snapshot) => {
        snapshots.push(snapshot);
      },
    });

    await adapter.connect();
    // only start or resume runs the program, so a running event follows one of them
    await adapter.start();

    eventApi.emit({
      type: 'event',
      method: 'status.changed',
      params: nativeSnapshot({
        state: 'running',
        uptime_ms: 200,
        stats: {
          cycles: 11,
          active_tasks: 1,
          overruns: 0,
          program_size: 5,
        },
        focused_vm: { pc: 99, sp: 3, halted: false, error: 0 },
        host_cadence: {
          kind: 'observed_poll_cadence',
          missed_intervals: 3,
          last_dispatch_lateness_ms: 7,
        },
      }),
    });

    expect(adapter.state).toBe('running');
    expect(states).toContain('running');
    expect(pcs).toContain(99);
    expect(snapshots[0]?.hostCadence).toEqual({
      kind: 'observed_poll_cadence',
      missedIntervals: 3,
      lastDispatchLatenessMs: 7,
    });
  });

  it('rejects malformed optional host cadence in runtime status events', async () => {
    const eventApi = createEventApi();
    const adapter = new NativeAdapter({ startSession, stopSession, request, onEvent: eventApi.onEvent });
    const snapshots: import('./debugAdapter').RuntimeSnapshot[] = [];
    adapter.setEventHandlers({ onRuntimeSnapshot: (snapshot) => snapshots.push(snapshot) });
    await adapter.connect();
    await adapter.start();

    eventApi.emit({
      type: 'event',
      method: 'status.changed',
      params: nativeSnapshot({
        state: 'running',
        uptime_ms: 200,
        stats: { cycles: 11, active_tasks: 1, overruns: 0, program_size: 5 },
        host_cadence: {
          kind: 'not_observed_poll_cadence',
          missed_intervals: -1,
          last_dispatch_lateness_ms: 7.5,
        },
      }),
    });

    eventApi.emit({
      type: 'event',
      method: 'status.changed',
      params: nativeSnapshot({
        state: 'running',
        uptime_ms: 200,
        stats: { cycles: 11, active_tasks: 1, overruns: 0, program_size: 5 },
        host_cadence: null,
      }),
    });

    expect(adapter.state).toBe('running');
    expect(snapshots).toEqual([]);
  });

  it('emits breakpoint hits when native runtime transitions to paused', async () => {
    const eventApi = createEventApi();
    const adapter = new NativeAdapter({ startSession, stopSession, request, onEvent: eventApi.onEvent });
    const hits: number[] = [];

    adapter.setEventHandlers({
      onBreakpointHit: (pc) => {
        hits.push(pc);
      },
    });

    await adapter.connect();

    eventApi.emit({
      type: 'event',
      method: 'status.changed',
      params: {
        state: 'paused',
        uptime_ms: 200,
        program_generation: 1,
        stats: {
          cycles: 11,
          active_tasks: 1,
          overruns: 0,
          program_size: 5,
        },
        focused_vm: {
          pc: 42,
          sp: 3,
          halted: false,
          error: 0,
        },
        tasks: [
          {
            task_id: 0,
            state: 'paused',
            cycles: 11,
            overruns: 0,
            interval_us: 13000,
            priority: 1,
            pc: 42,
            sp: 3,
            halted: false,
            error: 0,
          },
        ],
        opi: [0, 0, 0, 0, 0, 0, 0, 0],
        ipi: [0, 0, 0, 0, 0, 0, 0, 0],
        force_entries: [],
      },
    });

    expect(hits).toEqual([42]);
  });

  describe('execution.pause or execution.stop reply racing a status.changed event that predates it', () => {
    // The host delivers events and replies through different channels, so the `running` event of the
    // first scan can reach the adapter after the pause reply. Nothing resumed the program: the pause stands.
    it('stays paused when a stale running event arrives after the pause reply', async () => {
      const eventApi = createEventApi();
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        onEvent: eventApi.onEvent,
        request: async <TResult>(): Promise<TResult> => ({}) as TResult,
      });
      const states: string[] = [];
      adapter.setEventHandlers({ onStateChange: (state) => states.push(state) });
      await adapter.connect();
      await adapter.start();
      await adapter.pause();

      eventApi.emit({ type: 'event', method: 'status.changed', params: nativeSnapshot({ state: 'running' }) });

      expect(adapter.state).toBe('paused');
      expect(states).toEqual(['idle', 'running', 'paused']);
    });

    // A running program sends status.changed every scan, so the event of its last scan can reach the adapter after the
    // stop reply. A stopped program sends no more events: taken, that one would show the program running until the session ends.
    it('stays stopped when a stale running event arrives after the stop reply', async () => {
      const eventApi = createEventApi();
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        onEvent: eventApi.onEvent,
        request: async <TResult>(): Promise<TResult> => ({}) as TResult,
      });
      const states: string[] = [];
      adapter.setEventHandlers({ onStateChange: (state) => states.push(state) });
      await adapter.connect();
      await adapter.start();
      await adapter.stop();

      eventApi.emit({ type: 'event', method: 'status.changed', params: nativeSnapshot({ state: 'running' }) });

      expect(adapter.state).toBe('idle');
      expect(states).toEqual(['idle', 'running', 'idle']);
    });

    it('takes the running events of the next start after a stop', async () => {
      const eventApi = createEventApi();
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        onEvent: eventApi.onEvent,
        request: async <TResult>(): Promise<TResult> => ({}) as TResult,
      });
      const cycles: number[] = [];
      adapter.setEventHandlers({ onInfoUpdate: (info) => cycles.push(info.cycles) });
      await adapter.connect();
      await adapter.start();
      await adapter.stop();
      await adapter.start();

      eventApi.emit({ type: 'event', method: 'status.changed', params: nativeSnapshot({ state: 'running' }) });

      expect(adapter.state).toBe('running');
      expect(cycles).toEqual([8]);
    });

    // The pause reply is empty and a paused runtime sends no event, so the cycle count Studio shows would stay at
    // the last one it was told while a scan in flight still finished: the adapter asks for the status after the pause.
    it('reports the cycle count the program stopped at', async () => {
      const infos: number[] = [];
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        request: async <TResult>(message: NativeRequest): Promise<TResult> =>
          (message.method === 'status.get'
            ? nativeSnapshot({ stats: { cycles: 31, active_tasks: 1, overruns: 0, program_size: 5 } })
            : {}) as TResult,
      });
      adapter.setEventHandlers({ onInfoUpdate: (info) => infos.push(info.cycles) });
      await adapter.connect();
      infos.length = 0;
      await adapter.pause();

      expect(infos.at(-1)).toBe(31);
    });

    it('runs again on a running event once the person resumes', async () => {
      const eventApi = createEventApi();
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        onEvent: eventApi.onEvent,
        request: async <TResult>(): Promise<TResult> => ({}) as TResult,
      });
      await adapter.connect();
      await adapter.start();
      await adapter.pause();
      await adapter.resume();

      eventApi.emit({ type: 'event', method: 'status.changed', params: nativeSnapshot({ state: 'running' }) });

      expect(adapter.state).toBe('running');
    });
  });

  describe('execution.start and execution.resume replies racing a status.changed event', () => {
    // The runtime ticks (and emits status.changed) right after it answers start/resume, and the
    // host delivers events synchronously while it delivers replies through a promise, so a
    // first-scan breakpoint can reach the adapter before the reply that would set `running`.
    function racingAdapter(heldMethod: 'execution.start' | 'execution.resume') {
      const eventApi = createEventApi();
      const reply = deferred<Record<string, unknown>>();
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        onEvent: eventApi.onEvent,
        request: async <TResult>(message: NativeRequest): Promise<TResult> => {
          if (message.method === 'status.get') {
            return nativeSnapshot({ state: 'paused', focused_vm: { pc: 104, sp: 2, halted: false, error: 0 } }) as TResult;
          }
          return (message.method === heldMethod ? reply.promise : {}) as TResult;
        },
      });
      const states: string[] = [];
      const hits: number[] = [];
      adapter.setEventHandlers({
        onStateChange: (state) => states.push(state),
        onBreakpointHit: (pc) => hits.push(pc),
      });
      const emitStatus = (state: string, pc: number) =>
        eventApi.emit({
          type: 'event',
          method: 'status.changed',
          params: nativeSnapshot({ state, focused_vm: { pc, sp: 2, halted: false, error: state === 'error' ? 3 : 0 } }),
        });
      return { adapter, reply, states, hits, emitStatus };
    }

    // Fails without start() skipping its blind setState('running') after a status.changed event.
    it('keeps paused when a breakpoint event beats the start reply', async () => {
      const { adapter, reply, states, hits, emitStatus } = racingAdapter('execution.start');
      await adapter.connect();

      const starting = adapter.start();
      emitStatus('paused', 104);
      reply.resolve({});
      await starting;

      expect(adapter.state).toBe('paused');
      expect(states).toEqual(['idle', 'paused']);
      expect(hits).toEqual([104]);
    });

    // Fails without start() skipping its blind setState('running') after a status.changed event.
    it('keeps a terminal error state delivered before the start reply', async () => {
      const { adapter, reply, states, emitStatus } = racingAdapter('execution.start');
      await adapter.connect();

      const starting = adapter.start();
      emitStatus('error', 40);
      reply.resolve({});
      await starting;

      expect(adapter.state).toBe('error');
      expect(states).toEqual(['idle', 'error']);
    });

    // Passes today and must keep passing: no event during the request means the reply sets running.
    it('moves to running when no event arrives during the start reply', async () => {
      const { adapter, reply, states, hits } = racingAdapter('execution.start');
      await adapter.connect();

      const starting = adapter.start();
      reply.resolve({});
      await starting;

      expect(adapter.state).toBe('running');
      expect(states).toEqual(['idle', 'running']);
      expect(hits).toEqual([]);
    });

    // Fails without resume() skipping its blind setState('running') after a status.changed event.
    it('keeps paused when a second breakpoint event beats the resume reply', async () => {
      const { adapter, reply, states, hits, emitStatus } = racingAdapter('execution.resume');
      await adapter.connect();
      emitStatus('paused', 104);

      const resuming = adapter.resume();
      emitStatus('running', 104);
      emitStatus('paused', 140);
      reply.resolve({});
      await resuming;

      expect(adapter.state).toBe('paused');
      expect(states).toEqual(['idle', 'paused', 'running', 'paused']);
      expect(hits).toEqual([104, 140]);
    });

    // Fails if the skip is keyed on a state change instead of on a received event: the runtime
    // re-stopping inside its first scan sends paused while the adapter is still paused.
    it('keeps paused when the runtime re-stops in the same scan as the resume', async () => {
      const { adapter, reply, states, emitStatus } = racingAdapter('execution.resume');
      await adapter.connect();
      emitStatus('paused', 104);

      const resuming = adapter.resume();
      emitStatus('paused', 104);
      reply.resolve({});
      await resuming;

      expect(adapter.state).toBe('paused');
      expect(states).toEqual(['idle', 'paused']);
    });

    // Fails while onBreakpointHit fires only on a transition into paused: the runtime stops again at
    // the same breakpoint inside the first scan of Resume, so the adapter never leaves paused.
    it('reports a re-stop at the same pc while the resume reply is pending', async () => {
      const { adapter, reply, hits, emitStatus } = racingAdapter('execution.resume');
      await adapter.connect();
      emitStatus('paused', 104);

      const resuming = adapter.resume();
      emitStatus('paused', 104);
      reply.resolve({});
      await resuming;

      expect(hits).toEqual([104, 104]);
    });

    // Fails while the report depends on the previous adapter state: here the reply lands first
    // (running), then the runtime stops at the next breakpoint. This is the shape Resume has once
    // it continues the interrupted scan, and it must keep reporting exactly one hit per stop.
    it('reports the stop at the next breakpoint after the resume reply', async () => {
      const { adapter, reply, states, hits, emitStatus } = racingAdapter('execution.resume');
      await adapter.connect();
      emitStatus('paused', 104);

      const resuming = adapter.resume();
      reply.resolve({});
      await resuming;
      emitStatus('paused', 140);

      expect(states).toEqual(['idle', 'paused', 'running', 'paused']);
      expect(hits).toEqual([104, 140]);
    });

    // Fails if a status poll or a running event were counted as a stop.
    it('reports each stop once: polls and running events do not repeat it', async () => {
      const { adapter, reply, hits, emitStatus } = racingAdapter('execution.start');
      await adapter.connect();

      const starting = adapter.start();
      reply.resolve({});
      await starting;
      emitStatus('running', 56);
      emitStatus('paused', 104);
      await adapter.getRuntimeSnapshot();
      await adapter.getInfo();

      expect(hits).toEqual([104]);
    });

    // Fails if the event count is read when the adapter connects instead of when resume() is called.
    it('moves to running when only earlier events preceded the resume reply', async () => {
      const { adapter, reply, states, emitStatus } = racingAdapter('execution.resume');
      await adapter.connect();
      emitStatus('paused', 104);

      const resuming = adapter.resume();
      reply.resolve({});
      await resuming;

      expect(adapter.state).toBe('running');
      expect(states).toEqual(['idle', 'paused', 'running']);
    });
  });

  it('marks the adapter disconnected when the native session exits', async () => {
    const eventApi = createEventApi();
    const adapter = new NativeAdapter({ startSession, stopSession, request, onEvent: eventApi.onEvent });
    const errors: string[] = [];

    let lost = 0;
    adapter.setEventHandlers({
      onSessionLost: () => (lost += 1),
      onError: (message) => {
        errors.push(message);
      },
    });

    await adapter.connect();

    eventApi.emit({
      type: 'event',
      method: 'session.exited',
      params: {},
    });

    expect(adapter.connected).toBe(false);
    expect(adapter.state).toBe('disconnected');
    expect(errors).toEqual(['Native simulator session exited']);
    expect(lost).toBe(1);

    // Leaving the simulator is not losing it.
    await adapter.connect();
    await adapter.disconnect();
    expect(lost).toBe(1);
  });

  it('supports runtime-owned memory, breakpoint, and force commands', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    await adapter.pokeN(0x2000, new Uint8Array([0x2a, 0x00]));
    const breakpointAdded = await adapter.setBreakpoint(64);
    const breakpointRemoved = await adapter.removeBreakpoint(24);
    await adapter.clearBreakpoints();
    await adapter.forceValue(0, new Uint8Array([0x01]));
    const forcedValues = await adapter.listForcedValues();
    await adapter.clearForcedValue(0);
    await adapter.clearAllForcedValues();

    expect(breakpointAdded).toBe(true);
    expect(breakpointRemoved).toBe(true);
    expect(forcedValues).toEqual([
      {
        path: '0x0000',
        address: 0,
        size: 1,
        type: 'BYTE',
        bytesHex: '01',
        state: 'forced',
      },
    ]);
  });

  it('returns normalized runtime snapshots for shared workflow consumers', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    const snapshot = await adapter.getRuntimeSnapshot();

    expect(snapshot.source).toBe('native');
    expect(snapshot.stats.cycles).toBeGreaterThanOrEqual(0);
    expect(snapshot.focusedVm?.pc).toBeTypeOf('number');
    expect(snapshot.hostCadence).toBeUndefined();
  });

  it('publishes a validated step snapshot before step completion without inventing a breakpoint', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    const events: string[] = [];
    const snapshots: import('./debugAdapter').RuntimeSnapshot[] = [];
    const breakpoints: number[] = [];
    adapter.setEventHandlers({
      onInfoUpdate: (info) => events.push(`info:${info.pc}:${info.cycles}`),
      onRuntimeSnapshot: (snapshot) => {
        events.push(`snapshot:${snapshot.uptimeMs}:${snapshot.stats.overruns}`);
        snapshots.push(snapshot);
      },
      onStepComplete: (pc) => events.push(`step:${pc}`),
      onBreakpointHit: (pc) => breakpoints.push(pc),
    });
    await adapter.connect();

    await adapter.step();

    expect(adapter.state).toBe('paused');
    expect(events).toEqual(['info:13:8', 'snapshot:0:1', 'step:13']);
    expect(snapshots[0]).toMatchObject({
      uptimeMs: 0,
      state: 'paused',
      stats: { cycles: 8, overruns: 1 },
      focusedVm: { pc: 13 },
      opi: [1, 0, 1, 0, 0, 0, 0, 0],
      hostCadence: { missedIntervals: 0, lastDispatchLatenessMs: 2 },
    });
    expect(snapshots[0]?.tasks).toHaveLength(1);
    expect(breakpoints).toEqual([]);
  });

  it('counts the time in motion from each run, not from the clock of the computer', async () => {
    let emit: ((event: { type: 'event'; method: string; params: Record<string, unknown> }) => void) | undefined;
    let tick = 0;
    let state = 'idle';
    const now = () => nativeSnapshot({ state, uptime_ms: tick });
    const host = async <TResult = unknown>(message: NativeRequest): Promise<TResult> => {
      if (message.method === 'execution.reset') {
        tick = 0;
        return { program_generation: 2 } as TResult;
      }
      if (message.method === 'execution.step') state = 'paused';
      if (message.method === 'execution.step' || message.method === 'status.get') return now() as TResult;
      return request<TResult>(message);
    };
    const onEvent = (callback: NonNullable<typeof emit>) => {
      emit = callback;
      return () => undefined;
    };
    const adapter = new NativeAdapter({ startSession, stopSession, request: host, onEvent } as never);
    const seen: number[] = [];
    adapter.setEventHandlers({ onRuntimeSnapshot: (snapshot) => seen.push(snapshot.uptimeMs) });
    const scan = (at: number, next = 'running') => {
      tick = at;
      state = next;
      emit!({ type: 'event', method: 'status.changed', params: now() as never });
      return seen.at(-1);
    };
    const reading = async () => (await adapter.getRuntimeSnapshot()).uptimeMs;
    await adapter.connect();
    expect(await reading()).toBe(0);

    await adapter.start();
    expect([scan(72_030_416), scan(72_030_426), scan(72_033_396)]).toEqual([0, 10, 2980]);
    // a pause does not end the run: it stands while the program does, and the wait counts when it goes on
    state = 'paused';
    await adapter.pause();
    expect(seen.at(-1)).toBe(2980);
    await adapter.step();
    expect(seen.at(-1)).toBe(2980);
    await adapter.resume();
    expect(scan(72_040_416)).toBe(10_000);

    // Stop and Run: a reading before the first scan is still of the run before
    await adapter.stop();
    expect(await reading()).toBe(10_000);
    await adapter.start();
    expect(await reading()).toBe(0);
    expect([scan(72_050_000), scan(72_050_010)]).toEqual([0, 10]);

    // a fault, Reset and Run
    expect(scan(72_050_020, 'error')).toBe(20);
    await adapter.reset();
    expect(await reading()).toBe(0);
    await adapter.start();
    expect([scan(72_060_000), scan(72_060_010)]).toEqual([0, 10]);

    // a first step from Stop begins a run of its own
    await adapter.stop();
    state = 'idle';
    await adapter.step();
    expect(seen.at(-1)).toBe(0);
    await adapter.resume();
    expect([scan(72_070_000), scan(72_070_010)]).toEqual([0, 10]);
  });

  it('sends a strict logical timestamp for scenario steps', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    await adapter.scenarioStep(20);
    expect(requestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'scenario.step',
        params: { at_ms: 20 },
      }),
    );
    await expect(adapter.scenarioStep(-1)).rejects.toThrow('uint32');
    await expect(adapter.scenarioStep(1.5)).rejects.toThrow('uint32');
  });

  it('LNK-004 setClockMode sends simulation.clock.set and returns the scan interval', async () => {
    const calls: NativeRequest[] = [];
    const clockRequest = async <TResult = unknown>(message: NativeRequest): Promise<TResult> => {
      calls.push(message);
      if (message.method !== 'simulation.clock.set') return requestMock(message) as TResult;
      return {
        ...nativeSnapshot({ state: 'idle' }),
        clock_mode: message.params.mode,
        scan_interval_ms: message.params.mode === 'virtual' ? 10 : 0,
      } as TResult;
    };
    const adapter = new NativeAdapter({ startSession, stopSession, request: clockRequest });
    await adapter.connect();

    await expect(adapter.setClockMode('virtual')).resolves.toEqual({ scanIntervalMs: 10 });
    expect(calls.at(-1)).toMatchObject({ method: 'simulation.clock.set', params: { mode: 'virtual' } });
    await expect(adapter.setClockMode('free')).resolves.toEqual({ scanIntervalMs: 0 });
    expect(calls.at(-1)).toMatchObject({ method: 'simulation.clock.set', params: { mode: 'free' } });
    expect(adapter.state).toBe('idle');
  });

  it('LNK-004 setClockMode refuses a mode other than virtual or free before sending anything', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();
    requestMock.mockClear();
    await expect(adapter.setClockMode('real' as never)).rejects.toThrow('virtual');
    expect(requestMock).not.toHaveBeenCalled();
  });

  it('LNK-004 a malformed simulation.clock.set reply is an error', async () => {
    const bad = (reply: Record<string, unknown>) =>
      new NativeAdapter({
        startSession,
        stopSession,
        request: async <TResult = unknown>(message: NativeRequest): Promise<TResult> =>
          (message.method === 'simulation.clock.set'
            ? { ...nativeSnapshot({ state: 'idle' }), ...reply }
            : requestMock(message)) as TResult,
      });
    for (const reply of [
      {},
      { clock_mode: 'virtual' },
      { clock_mode: 'free', scan_interval_ms: 5 },
      { clock_mode: 'virtual', scan_interval_ms: -1 },
      { clock_mode: 'virtual', scan_interval_ms: 1.5 },
      { clock_mode: 'virtual', scan_interval_ms: '10' },
    ]) {
      const adapter = bad(reply);
      await adapter.connect();
      await expect(adapter.setClockMode('virtual')).rejects.toThrow('Invalid native clock reply');
    }
  });

  it('rejects malformed step snapshots before state or event updates', async () => {
    const malformedRequest = async <TResult = unknown>(message: NativeRequest): Promise<TResult> => {
      if (message.method === 'execution.step') {
        return {
          state: 'paused',
          uptime_ms: 124,
          stats: { cycles: 8, active_tasks: 1, overruns: 1, program_size: 5 },
          focused_vm: { pc: 13, sp: 2, halted: false, error: 0 },
          tasks: [],
          opi: [256],
          force_entries: [],
        } as TResult;
      }
      return request<TResult>(message);
    };
    const adapter = new NativeAdapter({ startSession, stopSession, request: malformedRequest });
    const events: string[] = [];
    adapter.setEventHandlers({
      onInfoUpdate: () => events.push('info'),
      onRuntimeSnapshot: () => events.push('snapshot'),
      onStepComplete: () => events.push('step'),
    });
    await adapter.connect();

    await expect(adapter.step()).rejects.toThrow('Invalid native runtime snapshot');

    expect(adapter.state).toBe('idle');
    expect(events).toEqual([]);
  });

  it('does not publish a late step response after disconnecting the native session', async () => {
    const stepResponse = deferred<unknown>();
    const request = async <TResult = unknown>(message: NativeRequest): Promise<TResult> => {
      if (message.method === 'execution.step') return stepResponse.promise as TResult;
      return requestMock(message) as TResult;
    };
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    const events: string[] = [];
    adapter.setEventHandlers({
      onInfoUpdate: () => events.push('info'),
      onRuntimeSnapshot: () => events.push('snapshot'),
      onStepComplete: () => events.push('step'),
    });
    await adapter.connect();

    const stepping = adapter.step();
    await adapter.disconnect();
    stepResponse.resolve(nativeSnapshot());

    await expect(stepping).rejects.toThrow('Native simulator session is no longer active');
    expect(adapter.connected).toBe(false);
    expect(adapter.state).toBe('disconnected');
    expect(events).toEqual([]);
  });

  it('becomes logically disconnected even when native session shutdown fails', async () => {
    stopSession.mockImplementationOnce(async () => {
      throw new Error('raw shutdown detail');
    });
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    await adapter.connect();

    await expect(adapter.disconnect()).rejects.toThrow('Failed to stop native simulator session');

    expect(adapter.connected).toBe(false);
    expect(adapter.state).toBe('disconnected');
  });

  it('rejects native snapshots outside the exact POSIX session contract', async () => {
    const task = (task_id: number, priority: number, interval_us = 10_000) => ({
      task_id,
      state: 'paused',
      cycles: 8,
      overruns: 1,
      interval_us,
      priority,
      pc: 13,
      sp: 2,
      halted: false,
      error: 0,
    });
    const validTaskSet = nativeSnapshot({
      stats: { cycles: 8, active_tasks: 2, overruns: 1, program_size: 5 },
      focused_vm: { pc: 0xffff, sp: 0xffff, halted: false, error: 0xff },
      tasks: [task(2, 1), { ...task(0xffff, 0xff), pc: 0xffff, sp: 0xffff, error: 0xff }],
    });
    const validAdapter = new NativeAdapter({
      startSession,
      stopSession,
      request: async <TResult = unknown>(message: NativeRequest): Promise<TResult> =>
        (message.method === 'status.get' ? validTaskSet : requestMock(message)) as TResult,
    });
    await validAdapter.connect();
    await expect(validAdapter.getRuntimeSnapshot()).resolves.toMatchObject({ stats: { activeTasks: 2 } });

    // RT-015: tasks of different intervals are one valid task set; the interval of each is kept
    const multirate = nativeSnapshot({
      stats: { cycles: 8, active_tasks: 2, overruns: 1, program_size: 5 },
      tasks: [task(1, 1), task(2, 2, 50_000)],
    });
    const multirateAdapter = new NativeAdapter({
      startSession,
      stopSession,
      request: async <TResult = unknown>(message: NativeRequest): Promise<TResult> =>
        (message.method === 'status.get' ? multirate : requestMock(message)) as TResult,
    });
    await multirateAdapter.connect();
    const multirateSnapshot = await multirateAdapter.getRuntimeSnapshot();
    expect(multirateSnapshot.tasks.map((entry) => entry.intervalUs)).toEqual([10_000, 50_000]);

    const invalidSnapshots = [
      nativeSnapshot({ uptime_ms: 0x1_0000_0000 }),
      nativeSnapshot({ opi: [0, 0, 0, 0, 0, 0, 0] }),
      nativeSnapshot({ stats: { cycles: 8, active_tasks: 2, overruns: 1, program_size: 5 } }),
      nativeSnapshot({ stats: { cycles: 8, active_tasks: 2, overruns: 1, program_size: 5 }, tasks: [task(1, 1), task(1, 2)] }),
      nativeSnapshot({ stats: { cycles: 8, active_tasks: 2, overruns: 1, program_size: 5 }, tasks: [task(2, 2), task(1, 1)] }),
      nativeSnapshot({ tasks: [{ ...task(0x1_0000, 1) }] }),
      nativeSnapshot({ tasks: [{ ...task(1, 0x100) }] }),
      nativeSnapshot({ tasks: [{ ...task(1, 1), pc: 0x1_0000, sp: 0x1_0000 }] }),
      nativeSnapshot({ tasks: [{ ...task(1, 1), error: 0x100 }] }),
      nativeSnapshot({ focused_vm: { pc: 0x1_0000, sp: 2, halted: false, error: 0 } }),
      nativeSnapshot({ focused_vm: { pc: 2, sp: 0x1_0000, halted: false, error: 0x100 } }),
      nativeSnapshot({ force_entries: [{ address: 0x0fff, size: 2, bytes_hex: '0000', state: 'forced' }] }),
      nativeSnapshot({
        force_entries: [
          { address: 0, size: 2, bytes_hex: '0000', state: 'forced' },
          { address: 1, size: 1, bytes_hex: '00', state: 'forced' },
        ],
      }),
    ];

    for (const invalidSnapshot of invalidSnapshots) {
      const adapter = new NativeAdapter({
        startSession,
        stopSession,
        request: async <TResult = unknown>(message: NativeRequest): Promise<TResult> =>
          (message.method === 'status.get' ? invalidSnapshot : requestMock(message)) as TResult,
      });
      await adapter.connect();
      await expect(adapter.getRuntimeSnapshot()).rejects.toThrow('Invalid native runtime snapshot');
      expect(adapter.state).toBe('idle');
    }
  });

  it('stores parity evidence records for release-boundary reporting', async () => {
    const adapter = new NativeAdapter({ startSession, stopSession, request });
    adapter.setParityEvidence([
      {
        evidence_id: 'evidence-1',
        reference_project_id: 'ref-project',
        capability_scope: ['logic', 'breakpoints'],
        native_result: 'degraded',
        hardware_result: 'pass',
        mismatches: [
          {
            feature: 'tasks',
            native_observation: 'single focused task only',
            hardware_observation: 'full scheduler task table',
            severity: 'degrading',
            resolution: 'downgrade-claim',
          },
        ],
        owner: 'qa-industrial',
        recorded_at: '2026-03-20T10:00:00Z',
      },
    ]);

    expect(adapter.getParityEvidence()).toHaveLength(1);
    expect(adapter.getParityEvidence()[0]?.mismatches[0]?.feature).toBe('tasks');
  });
});

/**
 * The error a request to the runtime is refused with. Bun on Windows never settles `expect(pending).rejects` while
 * the answer still has to come through the pipe of a runtime the test started, so the request is awaited first.
 */
async function refusalOf(request: Promise<unknown>): Promise<Error> {
  try {
    await request;
  } catch (error) {
    return error as Error;
  }
  throw new Error('the runtime accepted the request');
}

describe('NativeAdapter on the native runtime (LNK-004)', () => {
  itNative('LNK-004 a Studio-path session switches to the virtual clock and steps', async () => {
    const persistRoot = await mkdtemp(join(tmpdir(), 'zplc-clock-'));
    // the Studio path: the clock is requested by the method, never by ZPLC_NATIVE_SCENARIO_VIRTUAL_CLOCK
    const supervisor = new NativeSimulationSupervisor({
      clientName: 'zplc-test',
      clientVersion: '0.0.0',
      environment: {
        ...withNativeCommunicationEnvironment(process.env),
        ZPLC_PERSIST_ROOT: persistRoot,
        ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary,
      },
    });
    const adapter = new NativeAdapter(supervisor);
    try {
      await adapter.connect();
      await adapter.loadProgram(assemble('    PUSH8 9\n    STORE8 0x1000\n    HALT\n').zplcFile);
      await refusalOf(adapter.scenarioStep(0)); // a free-clock session refuses scenario.step
      const { scanIntervalMs } = await adapter.setClockMode('virtual');
      expect(Number.isInteger(scanIntervalMs) && scanIntervalMs > 0).toBe(true);
      await adapter.scenarioStep(0);
      await adapter.scenarioStep(scanIntervalMs);
      expect((await adapter.peek(0x1000, 1))[0]).toBe(9);
      expect((await refusalOf(adapter.start())).message).toContain('scenario');
      await adapter.reset(); // the program halted: a reset returns the session to idle, where the clock may change
      await adapter.setClockMode('free');
      await refusalOf(adapter.scenarioStep(2 * scanIntervalMs));
    } finally {
      await adapter.disconnect().catch(() => undefined);
      await cleanUp(() => supervisor.stopSession().catch(() => undefined), persistRoot);
    }
  });
});
