import { describe, expect, it, jest } from 'bun:test';

import { ConnectionManager } from './connectionManager';
import { DeviceAdmissionError, DEVICE_ADMISSION_CODE } from './deviceHandshake';
import { DeployInterruptedError } from './stopErrors';
import { deployRefusalText, deployRefusalTitle } from './refusalText';
import { SerialAdapter } from './serialAdapter';
import { shellLine } from '../test/shellLine';
import { translatorFor } from '../i18n';
import { LinkError, LinkTimeoutError } from './link/deviceLink';
import { ZPLC_CONSTANTS } from '@zplc/compiler';
import type { SerialConnection } from '../uploader/webserial';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
}

function createAdapter(overrides: Partial<Record<string, unknown>> = {}) {
  const adapter = {
    connected: false,
    disableAutoPolling: false,
    connect: async () => {
      adapter.connected = true;
    },
    disconnect: async () => {
      adapter.connected = false;
    },
    setPassthroughMode: () => undefined,
    getSystemInfo: async () => validSystemInfo(),
    getCommunicationMap: async () => [],
    getMqttStatus: async () => null,
    getStatus: async () => ({ state: 'idle', uptime_ms: 0, stats: { cycles: 0 }, opi: [] }),
    getRuntimeSnapshot: async () => ({}),
    holdsProgram: async () => false,
    ...overrides,
  };
  return adapter;
}

function injectAdapter(manager: ConnectionManager, adapter: object): void {
  (manager as unknown as { adapter: object | null }).adapter = adapter;
}

function validSystemInfo() {
  return {
    board: 'stm32f746g_disco',
    board_profile: 'stm32f746g_disco/stm32f746xx',
    zplc_version: '1.0.0',
    zephyr_version: '4.0.0',
    uptime_ms: 0,
    cpu_freq_mhz: 216,
    device_protocol_version: 1,
    bytecode_abi_major: 1,
    bytecode_abi_minor: 0,
    draft_counter: ZPLC_CONSTANTS.DRAFT_COUNTER,
    capabilities: { fpu: true, mpu: true, scheduler: true, max_tasks: 4 },
    memory: { work_size: 1, retain_size: 1, ipi_size: 1, opi_size: 1 },
  };
}

function validArtifact(draft: number = ZPLC_CONSTANTS.DRAFT_COUNTER): Uint8Array {
  const bytes = new Uint8Array(ZPLC_CONSTANTS.HEADER_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, ZPLC_CONSTANTS.MAGIC, true);
  view.setUint16(4, 1, true);
  view.setUint16(6, 0, true);
  view.setUint32(ZPLC_CONSTANTS.DRAFT_COUNTER_OFFSET, draft, true);
  return bytes;
}

function readyManager(adapter: ReturnType<typeof createAdapter>): ConnectionManager {
  const manager = new ConnectionManager();
  injectAdapter(manager, adapter);
  const internals = manager as unknown as { connectionPublished: boolean; _systemInfo: unknown };
  internals.connectionPublished = true;
  internals._systemInfo = validSystemInfo();
  adapter.connected = true;
  return manager;
}

describe('ConnectionManager lifecycle', () => {
  it('never starts a physical load for denied or stale hardware admission', async () => {
    let loads = 0;
    const adapter = createAdapter({
      connected: true,
      loadProgram: async () => {
        loads += 1;
      },
    });
    const manager = readyManager(adapter);
    await expect(manager.deployProgram(validArtifact(), 'nucleo_h743zi')).rejects.toThrow('ZPLC_DEVICE_BOARD_PROFILE_MISMATCH');
    await expect(manager.deployProgram(validArtifact(), undefined)).rejects.toThrow('ZPLC_DEVICE_PROJECT_TARGET_MISSING');
    let connectedChecks = 0;
    Object.defineProperty(adapter, 'connected', {
      configurable: true,
      get: () => ++connectedChecks === 1,
    });
    await expect(manager.deployProgram(validArtifact(), 'stm32f746g_disco')).rejects.toThrow('ZPLC_DEVICE_PREFLIGHT_STALE');
    expect(loads).toBe(0);
  });

  it('never starts a physical load for another contract draft, and says which two (CMP-052)', async () => {
    let loads = 0;
    const adapter = createAdapter({
      connected: true,
      loadProgram: async () => {
        loads += 1;
      },
    });
    const manager = readyManager(adapter);
    const other = ZPLC_CONSTANTS.DRAFT_COUNTER + 2;

    const built = await manager.deployProgram(validArtifact(other), 'stm32f746g_disco').catch((error: unknown) => error);
    expect(built).toBeInstanceOf(DeviceAdmissionError);
    expect((built as DeviceAdmissionError).code).toBe('ZPLC_DEVICE_BYTECODE_ABI_MISMATCH');
    expect((built as DeviceAdmissionError).detail).toBe(
      `Program was built for contract draft ${other}, this runtime is draft ${ZPLC_CONSTANTS.DRAFT_COUNTER}`,
    );

    // A board that was not reflashed after an update: its handshake carries another counter, or none.
    for (const reported of [{ draft_counter: other }, {}] as const) {
      const stale = createAdapter({
        connected: true,
        getSystemInfo: async () => {
          // The board of an image that was not reflashed: no counter at all, or another one.
          const withoutCounter: Record<string, unknown> = { ...validSystemInfo() };
          delete withoutCounter.draft_counter;
          return { ...withoutCounter, ...reported };
        },
        loadProgram: async () => {
          loads += 1;
        },
      });
      const board = await readyManager(stale)
        .deployProgram(validArtifact(), 'stm32f746g_disco')
        .catch((error: unknown) => error);
      expect((board as DeviceAdmissionError).detail).toBe(
        `Program was built for contract draft ${ZPLC_CONSTANTS.DRAFT_COUNTER}, this runtime is draft ${
          'draft_counter' in reported ? other : 'none'
        }`,
      );
    }
    expect(loads).toBe(0);
  });

  it('rechecks a fresh handshake immediately before send and treats refresh failure as pre-send', async () => {
    let loads = 0;
    const adapter = createAdapter({
      connected: true,
      getSystemInfo: async () => ({ ...validSystemInfo(), board_profile: 'nucleo_h743zi/stm32h743xx' }),
      loadProgram: async () => {
        loads += 1;
      },
    });
    await expect(readyManager(adapter).deployProgram(validArtifact(), 'stm32f746g_disco')).rejects.toThrow(
      'ZPLC_DEVICE_BOARD_PROFILE_MISMATCH',
    );
    expect(loads).toBe(0);

    const unavailable = createAdapter({
      connected: true,
      getSystemInfo: async () => {
        throw new Error('unavailable');
      },
      loadProgram: async () => {
        loads += 1;
      },
    });
    await expect(readyManager(unavailable).deployProgram(validArtifact(), 'stm32f746g_disco')).rejects.toThrow(
      'ZPLC_DEVICE_PREFLIGHT_STALE',
    );
    expect(loads).toBe(0);
  });

  it('loads the exact admitted artifact once and reports an unknown result after a session change', async () => {
    const gate = deferred<void>();
    // Assigned inside the adapter callback, which the type narrowing cannot see.
    let loaded = null as Uint8Array | null;
    const adapter = createAdapter({
      connected: true,
      loadProgram: async (bytes: Uint8Array) => {
        loaded = bytes;
        await gate.promise;
      },
    });
    const manager = readyManager(adapter);
    const bytes = validArtifact();
    const deploy = manager.deployProgram(bytes, 'stm32f746g_disco');
    for (let turns = 0; turns < 50 && loaded === null; turns += 1) await Promise.resolve();
    expect(loaded).toBe(bytes);
    (manager as unknown as { generation: number }).generation = 1;
    gate.resolve();
    await expect(deploy).rejects.toThrow('ZPLC_DEVICE_RESULT_UNKNOWN');
  });
  /** A board that runs a program, as the framed link refuses to replace it: the load works only once it is stopped. */
  function runningBoard(overrides: Partial<Record<string, unknown>> = {}) {
    const did: string[] = [];
    let state = 'running';
    const adapter = createAdapter({
      connected: true,
      getStatus: async () => ({ state, uptime_ms: 0, stats: { cycles: 1 } }),
      holdsProgram: async () => true,
      stop: async () => {
        did.push('stop');
        state = 'idle';
      },
      loadProgram: async () => {
        if (state !== 'idle') throw new Error('PROGRAM_BEGIN was refused: STATE');
        did.push('load');
      },
      ...overrides,
    });
    return { did, manager: readyManager(adapter) };
  }
  const codeOf = (deploy: Promise<void>) =>
    deploy.then(
      () => 'deployed',
      (error: DeviceAdmissionError) => error.code,
    );

  it('stops a running program before it sends another, and only when the person accepted the stop (COM-028, RT-023)', async () => {
    for (const state of ['running', 'paused']) {
      const accepted = runningBoard({
        getStatus: async () => ({ state, uptime_ms: 0, stats: { cycles: 1 } }),
        loadProgram: async () => undefined,
      });
      await accepted.manager.deployProgram(validArtifact(), 'stm32f746g_disco', { stopAccepted: true });
      expect(accepted.did).toEqual(['stop']);
    }
    const inOrder = runningBoard();
    await inOrder.manager.deployProgram(validArtifact(), 'stm32f746g_disco', { stopAccepted: true });
    expect(inOrder.did).toEqual(['stop', 'load']);

    // it started while the dialog said that it was stopped
    const notAsked = runningBoard();
    expect(await codeOf(notAsked.manager.deployProgram(validArtifact(), 'stm32f746g_disco'))).toBe('ZPLC_DEVICE_RUNNING');
    expect(notAsked.did).toEqual([]);
  });

  it('sends nothing when the stop fails', async () => {
    const stuck = runningBoard({
      stop: async () => {
        throw new Error('STOP was refused: BUSY');
      },
    });
    expect(await codeOf(stuck.manager.deployProgram(validArtifact(), 'stm32f746g_disco', { stopAccepted: true }))).toBe(
      'ZPLC_DEVICE_STOP_FAILED',
    );
    expect(stuck.did).toEqual([]);
  });

  it('says which program a stopped board holds after an upload that failed, and says so only when it knows', async () => {
    const refused = new LinkError('PROGRAM_COMMIT was refused: PROGRAM_INVALID', 1, 'PROGRAM_INVALID');
    const outcome = async (failure: Error, holdsProgram: boolean, after = 'idle') => {
      let state = 'running';
      const { manager } = runningBoard({
        holdsProgram: async () => holdsProgram,
        getStatus: async () => ({ state, uptime_ms: 0, stats: { cycles: 1 } }),
        loadProgram: async () => {
          state = after;
          throw failure;
        },
      });
      const deploy = manager.deployProgram(validArtifact(), 'stm32f746g_disco', { stopAccepted: true });
      const error = (await deploy.catch((reason: unknown) => reason)) as DeviceAdmissionError;
      return [error.code, error.detail] as unknown[];
    };
    expect(await outcome(refused, true)).toEqual(['ZPLC_DEVICE_PROGRAM_KEPT', refused.message]);
    // a board that held nothing has no program from before
    expect(await outcome(refused, false)).toEqual(['ZPLC_DEVICE_PROGRAM_REFUSED', refused.message]);
    // FAILED before the commit changed nothing; at the commit the store can have the new program, or none (lk_program_commit)
    const failed = (request: string) => new LinkError(`${request} was refused: FAILED`, 9, 'FAILED', null, request);
    expect((await outcome(failed('PROGRAM_CHUNK'), true))[0]).toBe('ZPLC_DEVICE_PROGRAM_KEPT');
    // The answer to the commit was lost: the board can have taken it, lost its power, and be back as after any other boot.
    const lost = [new LinkTimeoutError('No answer to message 1 within 2000 ms'), new Error('The link is closed')];
    for (const unknown of [failed('PROGRAM_COMMIT'), ...lost])
      expect(await outcome(unknown, true)).toEqual(['ZPLC_DEVICE_RESULT_UNKNOWN', undefined]);
    expect(await outcome(refused, true, 'running')).toEqual(['ZPLC_DEVICE_RESULT_UNKNOWN', undefined]);
  });

  it('says that Stop interrupted a deploy before or after its last part, in both languages', async () => {
    const outcome = async (kept: boolean) =>
      runningBoard({
        loadProgram: async () => {
          throw new DeployInterruptedError(kept);
        },
      }).manager.deployProgram(validArtifact(), 'stm32f746g_disco', { stopAccepted: true });
    const kept = (await outcome(true).catch((error: unknown) => error)) as DeviceAdmissionError;
    const unknown = (await outcome(false).catch((error: unknown) => error)) as DeviceAdmissionError;
    expect(kept.code).toBe(DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_KEPT);
    expect(unknown.code).toBe(DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_UNKNOWN);
    const en = translatorFor('en');
    const es = translatorFor('es');
    expect(deployRefusalTitle(kept)).toBe('refusal.title.deployInterrupted');
    expect(deployRefusalTitle(unknown)).toBe('refusal.title.deployInterrupted');
    expect(en.t('refusal.title.deployInterrupted')).toBe('Stop interrupted the deploy');
    expect(es.t('refusal.title.deployInterrupted')).toContain('Detener');
    expect(deployRefusalText(kept, en.t)).toContain('Stop interrupted the deploy');
    expect(deployRefusalText(kept, en.t)).toContain('keeps the program');
    expect(deployRefusalText(kept, es.t)).toContain('Detener interrumpió la carga');
    expect(deployRefusalText(kept, es.t)).toContain('conserva el programa');
    expect(deployRefusalText(unknown, en.t)).toContain('not known');
    expect(deployRefusalText(unknown, es.t)).toContain('No se sabe');
  });

  it('shares concurrent connects and publishes connected once', async () => {
    const gate = deferred<void>();
    const adapter = createAdapter({
      connect: async () => {
        await gate.promise;
        adapter.connected = true;
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const notifications: boolean[] = [];
    manager.onConnectionChange((connected) => notifications.push(connected));

    const first = manager.connect();
    const second = manager.connect();
    expect(first).toBe(second);
    gate.resolve();
    await first;
    await manager.disconnect();

    expect(notifications).toEqual([false, true, false]);
  });

  it('cancels a deferred connect when disconnected and never publishes stale success', async () => {
    const gate = deferred<void>();
    const adapter = createAdapter({
      connect: async () => {
        await gate.promise;
        adapter.connected = true;
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const notifications: boolean[] = [];
    manager.onConnectionChange((connected) => notifications.push(connected));

    const connectAttempt = manager.connect();
    const disconnectAttempt = manager.disconnect();
    gate.resolve();
    await expect(connectAttempt).rejects.toThrow('Connection attempt cancelled');
    await disconnectAttempt;

    expect(manager.serialAdapter).toBeNull();
    expect(notifications).toEqual([false]);
  });

  it('discards auxiliary results that resolve after disconnect', async () => {
    const systemInfo = deferred<{ board: string }>();
    const adapter = createAdapter({ getSystemInfo: async () => systemInfo.promise });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const notifications: boolean[] = [];
    manager.onConnectionChange((connected) => notifications.push(connected));

    const connectAttempt = manager.connect();
    await Promise.resolve();
    const disconnectAttempt = manager.disconnect();
    systemInfo.resolve({ board: 'stale' });
    await expect(connectAttempt).rejects.toThrow('Connection attempt cancelled');
    await disconnectAttempt;

    expect(manager.systemInfo).toBeNull();
    expect(notifications).toEqual([false, true, false]);
  });

  it('shares a failed disconnect and publishes false once', async () => {
    const close = deferred<void>();
    const closeError = new Error('close failed');
    const adapter = createAdapter({ connected: true, disconnect: async () => close.promise });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    (manager as unknown as { connectionPublished: boolean }).connectionPublished = true;
    const notifications: boolean[] = [];
    manager.onConnectionChange((connected) => notifications.push(connected));

    const first = manager.disconnect();
    const second = manager.disconnect();
    expect(first).toBe(second);
    close.reject(closeError);
    await expect(first).rejects.toBe(closeError);
    await expect(second).rejects.toBe(closeError);

    expect(manager.serialAdapter).toBeNull();
    expect(notifications).toEqual([true, false]);
  });

  it('discards a system-info refresh that resolves after disconnect', async () => {
    const result = deferred<{ board: string }>();
    const adapter = createAdapter({ connected: true, getSystemInfo: async () => result.promise });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    (manager as unknown as { connectionPublished: boolean }).connectionPublished = true;
    const updates: { board: string }[] = [];
    manager.onSystemInfoUpdate((info) => updates.push(info));

    const refresh = manager.refreshSystemInfo();
    const close = manager.disconnect();
    result.resolve({ board: 'stale' });

    await close;
    await expect(refresh).resolves.toBeNull();
    expect(manager.systemInfo).toBeNull();
    expect(updates).toEqual([]);
  });

  it('discards a communication-map refresh that resolves after disconnect', async () => {
    const result = deferred<{ index: number }[]>();
    const adapter = createAdapter({ connected: true, getCommunicationMap: async () => result.promise });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    (manager as unknown as { connectionPublished: boolean }).connectionPublished = true;
    const updates: { index: number }[][] = [];
    manager.onCommunicationMapUpdate((entries) => updates.push(entries as { index: number }[]));

    const refresh = manager.refreshCommunicationMap();
    const close = manager.disconnect();
    result.resolve([{ index: 1 }]);

    await close;
    await expect(refresh).resolves.toEqual([]);
    expect(manager.communicationMap).toEqual([]);
    expect(updates).toEqual([[], []]);
  });

  it('COM-025 a state that the board pushes while a pass reads the state before it is not overwritten by that answer', async () => {
    const before = deferred<unknown>();
    const read = { uptime_ms: 0, stats: { cycles: 0 }, opi: [] };
    let passes = 0;
    let push: (event: { name: string }) => void = () => undefined;
    const adapter = createAdapter({
      linkStatus: () => ({ source: 'events' }),
      linkEvents: { subscribe: (handler: typeof push) => ((push = handler), () => undefined) },
      getStatus: async () => {
        passes += 1;
        return passes === 1 ? before.promise : { state: 'paused', ...read };
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    await manager.connect();
    const states: string[] = [];
    manager.onStatusUpdate((value) => value && states.push(value.state));
    push({ name: 'EVT_STATUS' }); // it runs: a pass reads the status
    push({ name: 'EVT_STATUS' }); // and it pauses at a breakpoint before that answer is read
    before.resolve({ state: 'running', ...read });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await manager.disconnect();
    expect(passes).toBe(2);
    expect(states).toEqual(['paused']);
  });

  it('COM-025 a pass gives up on a damaged answer long before a command of a person does', async () => {
    const limits: unknown[] = [];
    const adapter = createAdapter({
      connected: true,
      getStatus: async (timeoutMs?: number) => {
        limits.push(timeoutMs);
        throw new Error('Command timeout');
      },
    });
    readyManager(adapter).refreshStatus();
    await Promise.resolve();
    expect(limits).toEqual([3000]);
  });

  it('R4-08 a status asked for while a pass is in flight is read again after it, once', async () => {
    const first = deferred<{ state: string; uptime_ms: number; stats: { cycles: number }; opi: number[] }>();
    const read = { uptime_ms: 0, stats: { cycles: 0 }, opi: [] };
    let passes = 0;
    const adapter = createAdapter({
      connected: true,
      getStatus: async () => {
        passes += 1;
        return passes === 1 ? first.promise : { state: 'error', ...read };
      },
    });
    const manager = readyManager(adapter);
    const states: string[] = [];
    manager.onStatusUpdate((value) => value && states.push(value.state));
    manager.refreshStatus();
    manager.refreshStatus(); // the board faulted after the first pass had read
    manager.refreshStatus();
    first.resolve({ state: 'running', ...read });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(states).toEqual(['running', 'error']);
    expect(passes).toBe(2);
  });

  it('R4-08 the status is not read while the Terminal has the link, and is read at once when it is left', async () => {
    let passes = 0;
    const adapter = createAdapter({
      connected: true,
      getStatus: async () => {
        passes += 1;
        return { state: 'error', uptime_ms: 0, stats: { cycles: 0 }, opi: [] };
      },
    });
    const manager = readyManager(adapter);
    manager.enablePassthrough();
    manager.refreshStatus();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(passes).toBe(0);
    manager.disablePassthrough();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(passes).toBe(1);
    await manager.disconnect();
  });

  it('reads the status once after a line of the Terminal, without showing its command or answer there', async () => {
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      _dataListeners: new Set(),
      _reader: null,
      _readerTask: null,
      port: { close: async () => undefined },
    } as unknown as SerialConnection;
    let machine = 'idle';
    const type = shellLine(
      (text) => (connection._rxBuffer += text),
      (line, reply) => {
        if (line === 'zplc start') {
          machine = 'running';
          reply('OK: Scheduler started\r\n');
        } else if (line === 'zplc stop') {
          machine = 'idle';
          reply('OK: Scheduler stopped\r\n');
        } else if (line === 'zplc status --json') reply(`{"state":"${machine}","uptime_ms":1,"stats":{"cycles":1}}\r\n`);
      },
    );
    connection.writer = {
      write: async (data: Uint8Array) => type(new TextDecoder().decode(data)),
      releaseLock: () => undefined,
    } as unknown as SerialConnection['writer'];
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { connection: SerialConnection; _connected: boolean };
    internals.connection = connection;
    internals._connected = true;
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    (manager as unknown as { connectionPublished: boolean }).connectionPublished = true;
    const states: string[] = [];
    manager.onStatusUpdate((status) => states.push(status.state));
    manager.enablePassthrough();
    await manager.sendRaw('zplc start\r\n');
    const end = Date.now() + 2000;
    while (!states.includes('running') && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(states).toContain('running');
    expect(adapter.state).toBe('running');
    expect(connection._rxBuffer).toContain('OK: Scheduler started');
    expect(connection._rxBuffer).not.toContain('zplc status --json');
    expect(connection._rxBuffer).not.toContain('"state"');
    await manager.sendRaw('zplc stop\r\n');
    const stopEnd = Date.now() + 2000;
    while (!states.includes('idle') && Date.now() < stopEnd) await new Promise((resolve) => setTimeout(resolve, 10));
    expect(states.at(-1)).toBe('idle');
    expect(adapter.state).toBe('idle');
    await manager.disconnect();
  });

  it('sends the spoil line before the status read of the Terminal', async () => {
    const writes: string[] = [];
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      _dataListeners: new Set(),
      _reader: null,
      _readerTask: null,
      port: { close: async () => undefined },
    } as unknown as SerialConnection;
    const type = shellLine(
      (text) => (connection._rxBuffer += text),
      (line, reply) => {
        if (line === 'zplc status --json') reply('{"state":"running","uptime_ms":1,"stats":{"cycles":1}}\r\n');
      },
    );
    connection.writer = {
      write: async (data: Uint8Array) => {
        const text = new TextDecoder().decode(data);
        writes.push(text);
        type(text);
      },
      releaseLock: () => undefined,
    } as unknown as SerialConnection['writer'];
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { connection: SerialConnection; _connected: boolean };
    internals.connection = connection;
    internals._connected = true;
    const status = await adapter.readStatusAfterTerminalLine(2000);
    expect(status?.state).toBe('running');
    const spoil = writes.findIndex((text) => text.includes('\x15\x15zzz"'));
    const statusWrite = writes.findIndex((text) => text.includes('zplc status --json'));
    expect(spoil).toBeGreaterThanOrEqual(0);
    expect(spoil).toBeLessThan(statusWrite);
  });

  it('puts back the answer of the person that came after the wait, before the echo of the status read', async () => {
    const writes: string[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          writes.push(text);
          if (text.includes('zplc config save')) return;
          if (text.includes('zplc status --json')) {
            timer = setTimeout(() => {
              connection._rxBuffer +=
                'zplc config save\r\nOK: Config saved\r\n' +
                '\x1b[J\x1b[Jzzz"\r\nnot terminated: "\r\n\x1b[1;32mzplc:~$ \x1b[m' +
                'zplc status --json\r\n{"state":"running","uptime_ms":1,"stats":{"cycles":1}}\r\n' +
                '\x1b[1;32mzplc:~$ \x1b[m';
            }, 20);
          }
        },
      },
    } as unknown as SerialConnection;
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { connection: SerialConnection; _connected: boolean };
    internals.connection = connection;
    internals._connected = true;
    try {
      await adapter.sendRaw('zplc config save\r\n');
      const status = await adapter.readStatusAfterTerminalLine(2000);
      expect(status?.state).toBe('running');
      expect(adapter.state).toBe('running');
      expect(connection._rxBuffer).toContain('OK: Config saved');
      expect(connection._rxBuffer).not.toContain('zplc status --json');
      expect(connection._rxBuffer).not.toContain('"state"');
      expect(connection._rxBuffer).not.toContain('not terminated');
      const spoil = writes.findIndex((text) => text.includes('\x15\x15zzz"'));
      const statusWrite = writes.findIndex((text) => text.includes('zplc status --json'));
      expect(spoil).toBeGreaterThanOrEqual(0);
      expect(spoil).toBeLessThan(statusWrite);
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  });

  it('R6 starts no automatic pass while the page is hidden and one pass after it has been shown for 500 ms', async () => {
    jest.useFakeTimers();
    const listeners = new Set<() => void>();
    const fakeDocument = {
      hidden: true,
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.delete(listener);
      },
    };
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: fakeDocument });
    let passes = 0;
    const adapter = createAdapter({
      getStatus: async () => {
        passes += 1;
        return { state: 'idle', uptime_ms: 0, stats: { cycles: 0 } };
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const internals = manager as unknown as { connectionPublished: boolean; _systemInfo: unknown; startPolling: () => void };
    internals.connectionPublished = true;
    internals._systemInfo = validSystemInfo();
    adapter.connected = true;
    try {
      internals.startPolling();
      jest.advanceTimersByTime(6000);
      expect(passes).toBe(0);

      fakeDocument.hidden = false;
      listeners.forEach((listener) => listener());
      jest.advanceTimersByTime(499);
      expect(passes).toBe(0);
      jest.advanceTimersByTime(1);
      expect(passes).toBe(1);
      await Promise.resolve();
      expect(passes).toBe(1);
      await manager.disconnect();
    } finally {
      jest.useRealTimers();
      if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
      else Object.defineProperty(globalThis, 'document', previousDocument);
    }
  });

  it('P4 stops the automatic passes of a page hidden while they already run', async () => {
    jest.useFakeTimers();
    const listeners = new Set<() => void>();
    const fakeDocument = {
      hidden: false,
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.delete(listener);
      },
    };
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: fakeDocument });
    let passes = 0;
    const adapter = createAdapter({
      getStatus: async () => {
        passes += 1;
        return { state: 'idle', uptime_ms: 0, stats: { cycles: 0 } };
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const internals = manager as unknown as { connectionPublished: boolean; _systemInfo: unknown; startPolling: () => void };
    internals.connectionPublished = true;
    internals._systemInfo = validSystemInfo();
    adapter.connected = true;
    try {
      internals.startPolling();
      jest.advanceTimersByTime(1000);
      for (let turn = 0; turn < 10; turn += 1) await Promise.resolve();
      expect(passes).toBe(1);

      fakeDocument.hidden = true;
      listeners.forEach((listener) => listener());
      jest.advanceTimersByTime(5000);
      expect(passes).toBe(1);
      await manager.disconnect();
    } finally {
      jest.useRealTimers();
      if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
      else Object.defineProperty(globalThis, 'document', previousDocument);
    }
  });

  it('P3 a page shown briefly 12 times starts no pass, and one shown for 600 ms starts one', async () => {
    jest.useFakeTimers();
    const listeners = new Set<() => void>();
    const fakeDocument = {
      hidden: true,
      addEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.add(listener);
      },
      removeEventListener: (type: string, listener: () => void) => {
        if (type === 'visibilitychange') listeners.delete(listener);
      },
    };
    const previousDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
    Object.defineProperty(globalThis, 'document', { configurable: true, writable: true, value: fakeDocument });
    let passes = 0;
    const adapter = createAdapter({
      getStatus: async () => {
        passes += 1;
        return { state: 'idle', uptime_ms: 0, stats: { cycles: 0 } };
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    const internals = manager as unknown as { connectionPublished: boolean; _systemInfo: unknown };
    internals.connectionPublished = true;
    internals._systemInfo = validSystemInfo();
    adapter.connected = true;
    const show = (visible: boolean) => {
      fakeDocument.hidden = !visible;
      listeners.forEach((listener) => listener());
    };
    try {
      for (let round = 1; round <= 12; round += 1) {
        show(true);
        jest.advanceTimersByTime(round * 8);
        show(false);
        jest.advanceTimersByTime(2500);
      }
      expect(passes).toBe(0);
      show(true);
      jest.advanceTimersByTime(600);
      expect(passes).toBe(1);
      // the passes run now: covered for long and shown for 60 ms, their next tick must not come as soon as the page is shown
      for (let round = 0; round < 100; round += 1) {
        for (let turn = 0; turn < 20; turn += 1) await Promise.resolve(); // the pass before ends
        show(false);
        jest.advanceTimersByTime(2000 + round * 55);
        show(true);
        jest.advanceTimersByTime(60);
      }
      expect(passes).toBe(1);
      jest.advanceTimersByTime(600);
      expect(passes).toBe(2);
      await manager.disconnect();
    } finally {
      jest.useRealTimers();
      if (previousDocument === undefined) delete (globalThis as { document?: unknown }).document;
      else Object.defineProperty(globalThis, 'document', previousDocument);
    }
  });

  it('does not publish an in-flight poll after passthrough is enabled', async () => {
    const status = deferred<{ state: string; uptime_ms: number; stats: { cycles: number }; opi: number[] }>();
    let snapshots = 0;
    let mqtt = 0;
    const adapter = createAdapter({
      connected: true,
      getStatus: async () => status.promise,
      getRuntimeSnapshot: async () => {
        snapshots += 1;
        return {};
      },
      getMqttStatus: async () => {
        mqtt += 1;
        return null;
      },
    });
    const manager = new ConnectionManager();
    injectAdapter(manager, adapter);
    (manager as unknown as { connectionPublished: boolean }).connectionPublished = true;
    const updates: unknown[] = [];
    manager.onStatusUpdate((value) => updates.push(value));

    const poll = (
      manager as unknown as {
        poll: (generation: number, currentAdapter: typeof adapter) => Promise<void>;
      }
    ).poll(0, adapter);
    manager.enablePassthrough();
    status.resolve({ state: 'idle', uptime_ms: 0, stats: { cycles: 0 }, opi: [] });
    await poll;

    expect(updates).toEqual([]);
    expect(snapshots).toBe(0);
    expect(mqtt).toBe(0);
  });
});
