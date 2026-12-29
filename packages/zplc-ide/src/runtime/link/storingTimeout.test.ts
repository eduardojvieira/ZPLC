// How long ZPLC waits while a board writes its flash (COM-019, COM-028). The board is scripted: this is no proof on a board.
import { afterEach, describe, expect, it, jest } from 'bun:test';

import { uploadAnswers } from '../../test/uploadAnswers';
import { uploadBytecode, type SerialConnection } from '../../uploader/webserial';
import { FramedSerialAdapter } from '../framedSerialAdapter';
import { COMMAND_TIMEOUT_MS, commandTimeoutMs } from '../serialAdapterTypes';
import { DeviceLink, LinkTimeoutError, STORING_TIMEOUT_MS } from './deviceLink';
import { KIND, beginFrame, crc32, finishFrame, parseFrame } from './frame';
import { encodeResponse } from './messages';
import { CAPABILITY, MESSAGES } from './protocol.generated';
import { bytesToLowerHex, hexToBytes } from './shellTransport';

const byId = new Map<number, string>(Object.entries(MESSAGES).map(([name, spec]) => [spec.id, name]));
const settle = async () => {
  for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
};

afterEach(() => {
  jest.useRealTimers();
});

/** A link whose device answers a request `afterMs` later, or never. */
function slowDevice(afterMs: number | null, payload: Uint8Array) {
  let receive: (bytes: Uint8Array) => void = () => undefined;
  let end: (reason: string) => void = () => undefined;
  const link = new DeviceLink(
    {
      write(bytes) {
        const parsed = parseFrame(bytes);
        if (!('frame' in parsed)) throw new Error('the link wrote a bad frame');
        const { message, sequence } = parsed.frame;
        if (afterMs !== null) setTimeout(() => receive(finishFrame(beginFrame(KIND.RESPONSE, message, sequence, payload))), afterMs);
      },
      onData(handler) {
        receive = handler;
        return () => undefined;
      },
      onClose(handler) {
        end = handler;
        return () => undefined;
      },
      close: () => undefined,
    },
    { requestTimeoutMs: 1200 },
  );
  return { link, end: (reason: string) => end(reason) };
}

/** What became of a promise, without waiting for it. */
function watch(promise: Promise<unknown>) {
  const seen: { outcome: 'waiting' | 'answered' | Error } = { outcome: 'waiting' };
  promise.then(
    () => (seen.outcome = 'answered'),
    (error: Error) => (seen.outcome = error),
  );
  return seen;
}

const committed = () => encodeResponse('PROGRAM_COMMIT', { size: 4, crc32: 1, generation: 1 });

describe('COM-028 the wait for a board that stores a program', () => {
  it.each([1500, STORING_TIMEOUT_MS - 1])('takes an answer to the commit that comes after %d ms', async (afterMs) => {
    jest.useFakeTimers();
    const seen = watch(slowDevice(afterMs, committed()).link.request('PROGRAM_COMMIT', {}));
    await settle();
    jest.advanceTimersByTime(afterMs - 1);
    await settle();
    expect(seen.outcome).toBe('waiting');
    jest.advanceTimersByTime(1);
    await settle();
    expect(seen.outcome).toBe('answered');
  });

  it('gives up at the limit when the answer never comes, and says how long it waited', async () => {
    jest.useFakeTimers();
    const seen = watch(slowDevice(null, committed()).link.request('PROGRAM_COMMIT', {}));
    await settle();
    jest.advanceTimersByTime(STORING_TIMEOUT_MS - 1);
    await settle();
    expect(seen.outcome).toBe('waiting');
    jest.advanceTimersByTime(1);
    await settle();
    expect(seen.outcome).toBeInstanceOf(LinkTimeoutError);
    expect((seen.outcome as Error).message).toContain(`${STORING_TIMEOUT_MS} ms`);
  });

  it('ends the wait at once when the link is lost', async () => {
    jest.useFakeTimers();
    const { link, end } = slowDevice(null, committed());
    const seen = watch(link.request('PROGRAM_COMMIT', {}));
    await settle();
    end('the port is gone');
    await settle();
    expect((seen.outcome as Error).message).toContain('the port is gone');
  });

  it('gives a stop, a reset and the start of a transfer the long limit, and keeps the short one for a read and for a part', async () => {
    jest.useFakeTimers();
    const outcomeAfterShortLimit = async (ask: (link: DeviceLink) => Promise<unknown>) => {
      const seen = watch(ask(slowDevice(null, committed()).link));
      await settle();
      jest.advanceTimersByTime(1200);
      await settle();
      return seen.outcome;
    };
    expect(await outcomeAfterShortLimit((link) => link.request('STOP', {}))).toBe('waiting');
    expect(await outcomeAfterShortLimit((link) => link.request('RESET', {}))).toBe('waiting');
    expect(await outcomeAfterShortLimit((link) => link.request('CONFIG_SAVE', {}))).toBe('waiting');
    // it reads the stored program back through the whole index of the flash
    expect(await outcomeAfterShortLimit((link) => link.request('PROGRAM_BEGIN', { size: 4, crc32: 1 }))).toBe('waiting');
    expect(await outcomeAfterShortLimit((link) => link.request('STATUS', {}))).toBeInstanceOf(LinkTimeoutError);
    const part = { offset: 0, data: new Uint8Array(4) };
    expect(await outcomeAfterShortLimit((link) => link.request('PROGRAM_CHUNK', part))).toBeInstanceOf(LinkTimeoutError);
  });

  it('gives the text commands that write flash the long limit too', () => {
    for (const command of ['zplc stop', 'zplc reset', 'zplc config save', 'zplc cert commit'])
      expect(commandTimeoutMs(command)).toBe(STORING_TIMEOUT_MS);
    for (const command of ['zplc status', 'zplc config set modbus_id 1', 'zplc start', 'zplc load 32'])
      expect(commandTimeoutMs(command)).toBe(COMMAND_TIMEOUT_MS);
  });
});

/** An adapter on a scripted board that answers the commit after `commitMs`, or never. */
async function board(program: Uint8Array, commitMs: number | null) {
  const listeners = new Set<(chunk: string) => void>();
  const deliver = (text: string) => {
    connection._rxBuffer += text;
    listeners.forEach((listener) => listener(text));
  };
  const answers: Record<string, () => Uint8Array> = {
    HELLO: () =>
      encodeResponse('HELLO', {
        version: 1,
        transport: 0,
        max_payload: 512,
        capabilities: CAPABILITY.EVENTS,
        session_state: 0,
        key_provisioned: 0,
        idle_timeout_s: 30,
        signature_required: 0,
      }),
    SESSION_OPEN: () => encodeResponse('SESSION_OPEN', { session_id: 1, idle_timeout_s: 30, authenticated: 0 }),
    FORCE_LIST: () => encodeResponse('FORCE_LIST', { count: 0, entries: new Uint8Array() }),
    PROGRAM_BEGIN: () => encodeResponse('PROGRAM_BEGIN', { chunk_max: 256 }),
    PROGRAM_CHUNK: () => encodeResponse('PROGRAM_CHUNK', { received: program.length }),
    PROGRAM_COMMIT: () => encodeResponse('PROGRAM_COMMIT', { size: program.length, crc32: crc32(program), generation: 1 }),
  };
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
        const line = new TextDecoder().decode(data).trim();
        if (!line.startsWith('zplc link ')) return deliver('{}\r\n');
        const parsed = parseFrame(hexToBytes(line.slice('zplc link '.length)));
        if (!('frame' in parsed)) throw new Error('bad frame from the adapter');
        const { message, sequence } = parsed.frame;
        const name = byId.get(message) ?? '';
        const payload = answers[name]?.() ?? new Uint8Array([0]);
        const reply = () => deliver(`\nZF:${bytesToLowerHex(finishFrame(beginFrame(KIND.RESPONSE, message, sequence, payload)))}\n`);
        if (name !== 'PROGRAM_COMMIT') queueMicrotask(reply);
        else if (commitMs !== null) setTimeout(reply, commitMs);
      },
    },
  } as unknown as SerialConnection;
  const adapter = new FramedSerialAdapter();
  adapter.linkRequestTimeoutMs = 200;
  const internals = adapter as unknown as {
    connection: SerialConnection | null;
    port: SerialPort;
    _connected: boolean;
    connectionAttempt: number;
    negotiate: () => Promise<void>;
    handleUnexpectedReaderTermination: (connection: SerialConnection, attempt: number, message: string) => void;
  };
  internals.connection = connection;
  internals.port = connection.port;
  internals._connected = true;
  await internals.negotiate();
  return { adapter, lose: () => internals.handleUnexpectedReaderTermination(connection, internals.connectionAttempt, 'the port is gone') };
}

describe('COM-028 a deploy to a board that takes its time to store', () => {
  const program = new Uint8Array([1, 2, 3, 4]);

  it('waits past the limit of a read, and tells the caller once that the board is storing', async () => {
    const { adapter } = await board(program, 500);
    const told: string[] = [];
    await adapter.loadProgram(program, {
      onStoring: () => told.push('storing'),
      trace: (entry) => told.push(entry.message),
    });
    expect(told.filter((entry) => entry === 'storing')).toHaveLength(1);
    expect(told.some((entry) => entry.includes(`${STORING_TIMEOUT_MS / 1000} s`))).toBe(true);
  });

  it('ends at once when the port is lost while the board stores', async () => {
    const { adapter, lose } = await board(program, null);
    let lostAt = 0;
    const load = adapter.loadProgram(program, {
      onStoring: () =>
        setTimeout(() => {
          lostAt = performance.now();
          lose();
        }, 50),
    });
    await expect(load).rejects.toThrow('closed');
    expect(performance.now() - lostAt).toBeLessThan(1000);
    expect(adapter.connected).toBe(false);
    expect(adapter.framed).toBe(false);
  });
});

describe('COM-028 the text shell, for a firmware without the framed link', () => {
  function shell(answerTo: (command: string) => boolean) {
    const sent: string[] = [];
    const answer = uploadAnswers();
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      writer: {
        write: async (data: Uint8Array) => {
          const command = new TextDecoder().decode(data).trim();
          if (command === '') return;
          sent.push(command);
          if (!answerTo(command)) return;
          if (command.includes('zplc stop')) {
            const mark = /zz\d+"/.exec(command)?.[0] ?? '';
            connection._rxBuffer = `${command}\r\n${mark}\r\n${answer(command)}`;
          } else connection._rxBuffer = answer(command);
        },
      },
    } as unknown as SerialConnection;
    return { connection, sent };
  }

  it('says that the board stores the program before the last part, the one that makes it store', async () => {
    const { connection, sent } = shell(() => true);
    const sentWhenTold: number[] = [];
    await uploadBytecode(connection, new Uint8Array(20), undefined, { onStoring: () => sentWhenTold.push(sent.length) });
    expect(sent.filter((command) => command.startsWith('zplc data'))).toHaveLength(2);
    expect(sentWhenTold).toEqual([sent.length - 1]);
  });

  it('ends at once when the port is lost while the board stores', async () => {
    const { connection } = shell((command) => !command.startsWith('zplc data'));
    let lostAt = 0;
    const upload = uploadBytecode(connection, new Uint8Array(4), undefined, {
      onStoring: () =>
        setTimeout(() => {
          lostAt = performance.now();
          connection.isConnected = false;
        }, 200),
    });
    await expect(upload).rejects.toThrow('closed');
    expect(performance.now() - lostAt).toBeLessThan(1000);
  });
});
