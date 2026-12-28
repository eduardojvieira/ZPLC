import { describe, expect, it } from 'bun:test';

import { FramedSerialAdapter } from './framedSerialAdapter';
import { LinkError } from './link/deviceLink';
import { crc32 } from './link/frame';
import { refusalText } from './refusalText';
import { BoardStillForcesError } from './sharedByte';
import { translatorFor } from '../i18n';
import type { SerialConnection } from '../uploader/webserial';

interface FakeLink {
  session: object | null;
  info: null;
  has: () => boolean;
  openSession: () => Promise<unknown>;
  request: (name: string, values: unknown, options?: unknown) => Promise<unknown>;
  abortPending: () => void;
  close: () => Promise<void>;
  closeSession: () => Promise<number>;
}

const entriesOf = (count: number) =>
  new Uint8Array(Array.from({ length: count }, (_, index) => [index * 4, 0, 1, 0, 1]).flat());
const statusOf = (forces: number) => ({
  state: 1,
  fault: 0,
  program_loaded: 1,
  forces,
  cycles: 1,
  overruns: 0,
  program_size: 1,
  program_generation: 1,
  uptime_ms: 1,
});

function framed(overrides: Partial<FakeLink> = {}) {
  const requests: string[] = [];
  const link: FakeLink = {
    session: null,
    info: null,
    has: () => false,
    openSession: async () => {
      link.session = {};
      return {};
    },
    request: async (name: string) => {
      requests.push(name);
      if (name === 'STATUS') return statusOf(0);
      if (name === 'FORCE_LIST') return { count: 0, entries: new Uint8Array() };
      if (name === 'KEEPALIVE') return { remaining_s: 30 };
      return { state: 0, forces: 1 };
    },
    abortPending: () => undefined,
    close: async () => undefined,
    closeSession: async () => 0,
    ...overrides,
  };
  const adapter = new FramedSerialAdapter();
  const internals = adapter as unknown as {
    link: FakeLink;
    connection: SerialConnection;
    _connected: boolean;
    handleLinkEvent: (event: unknown) => void;
  };
  internals.link = link;
  internals.connection = {
    _rxBuffer: '',
    isConnected: true,
    lineUnknown: false,
    writer: { write: async () => undefined },
  } as unknown as SerialConnection;
  internals._connected = true;
  return { adapter, link, requests, internals };
}

const waitFor = async (holds: () => boolean, ms = 1000) => {
  const end = Date.now() + ms;
  while (!holds()) {
    if (Date.now() > end) throw new Error('the condition did not happen');
    await Bun.sleep(5);
  }
};

describe('F2 the page is told to read the forces again', () => {
  it('on EVT_FORCE and on EVT_SESSION_END of the framed link', () => {
    const { adapter, internals } = framed();
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    internals.handleLinkEvent({ name: 'EVT_FORCE', values: { change: 1, address: 0x1000, forces: 1 } });
    expect(count).toBe(1);
    internals.handleLinkEvent({ name: 'EVT_SESSION_END', values: { reason: 1, forces_released: 1 } });
    expect(count).toBe(2);
  });

  it('on a text link at a status pass when the force list changed', async () => {
    const { SerialAdapter } = await import('./serialAdapter');
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { _connected: boolean; sendJsonCommand: (command: string) => Promise<unknown> };
    internals._connected = true;
    let forces = { count: 1, items: [{ addr: 0x1000, size: 1, bytes: '01' }] };
    internals.sendJsonCommand = async (command: string) =>
      command === 'zplc status' ? { state: 'running', uptime_ms: 1, stats: { cycles: 1 } } : forces;
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(0);
    forces = { count: 0, items: [] };
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(1);
  });
});

describe('F2 the framed session is kept alive while it is open, but no keepalive delays Stop', () => {
  it('sends KEEPALIVE after the idle time with no request', async () => {
    const { adapter, link, requests } = framed();
    adapter.sessionKeepaliveMs = 60;
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    await waitFor(() => requests.includes('KEEPALIVE'));
    expect(requests.indexOf('KEEPALIVE')).toBeGreaterThan(requests.indexOf('FORCE_SET'));
    link.session = null;
  });

  it('does not send it while a command waits or runs', async () => {
    let releaseRead: () => void = () => undefined;
    const { adapter, requests } = framed({
      request: (name: string) => {
        requests.push(name);
        if (name === 'MEM_READ')
          return new Promise((resolve) => {
            releaseRead = () => resolve({ data: new Uint8Array([0]) });
          });
        return Promise.resolve({ state: 0, forces: 1, data: new Uint8Array([0]) });
      },
    });
    const link = (adapter as unknown as { link: FakeLink }).link;
    adapter.sessionKeepaliveMs = 80;
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    const read = adapter.peek(0x2000, 1).catch(() => undefined);
    await waitFor(() => requests.includes('MEM_READ'));
    await Bun.sleep(160);
    expect(requests).not.toContain('KEEPALIVE');
    releaseRead();
    await read;
    await waitFor(() => requests.includes('KEEPALIVE'));
    link.session = null;
  });

  it('reads the forces again and drops the session when the late answer says that it ended', async () => {
    const { adapter, link, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'KEEPALIVE') {
          link.session = null;
          throw new LinkError('KEEPALIVE was refused: NO_SESSION', 4, 'NO_SESSION', null, 'KEEPALIVE');
        }
        return { forces: 1 };
      },
    });
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    adapter.sessionKeepaliveMs = 50;
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    await waitFor(() => requests.includes('KEEPALIVE'));
    await waitFor(() => count > 0);
    expect(link.session).toBeNull();
  });

  it('on the framed link compares the force list at a pass and uses the count of STATUS', async () => {
    let forces = 1;
    let listed = 1;
    const { adapter, internals } = framed({
      request: async (name: string) => {
        if (name === 'STATUS') return statusOf(forces);
        if (name === 'FORCE_LIST') return { count: listed, entries: entriesOf(listed) };
        if (name === 'KEEPALIVE') return { remaining_s: 30 };
        return { state: 0, forces: forces };
      },
    });
    internals.connection.writer = {
      write: async (data: Uint8Array) => {
        if (new TextDecoder().decode(data).includes('zplc status')) {
          internals.connection._rxBuffer += '\r\n{"state":"running","uptime_ms":1,"stats":{"cycles":1}}\r\n';
        }
      },
    } as unknown as SerialConnection['writer'];
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(0);
    forces = 0;
    listed = 0;
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(1);
    forces = 1;
    await adapter.getRuntimeSnapshot();
    expect(count).toBe(2);
  });
});

describe('F3 the board still holds forces of the session before', () => {
  it('refuses a request that is not one that empties them, and names what to do in both languages', async () => {
    const { adapter, link, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'FORCE_LIST') return { count: 2, entries: entriesOf(2) };
        if (name === 'FORCE_SET') return { forces: 1 };
        return { state: 0, forces: 1 };
      },
    });
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    const error = await adapter.forceValue(0x2020, new Uint8Array([1])).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(BoardStillForcesError);
    expect(error?.message).toBe(
      'The board still holds 2 forces from before the link was lost. Release all forces, and try again.',
    );
    expect(refusalText(error, translatorFor('es').t)).toBe(
      'La placa aún mantiene 2 forzados de antes de que se perdiera el enlace. ' +
        'Libere todos los forzados e inténtelo de nuevo.',
    );
    expect(requests).toContain('FORCE_LIST');
    expect(requests).not.toContain('FORCE_SET');
    expect(link.session).toBeNull();
    expect(count).toBe(0);
  });

  it('asks for the forces again after it opens a session', async () => {
    const { adapter } = framed({
      request: async (name: string) => {
        if (name === 'FORCE_LIST') return { count: 0, entries: new Uint8Array() };
        return { forces: 1 };
      },
    });
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    expect(count).toBeGreaterThan(0);
  });

  it('releases all the forces of before without refusing, and Reset too, without reading the list', async () => {
    for (const releaseAll of [true, false]) {
      const { adapter, link, requests } = framed({
        request: async (name: string) => {
          requests.push(name);
          if (name === 'FORCE_LIST') throw new Error('FORCE_LIST must not be asked');
          return { state: 0 };
        },
      });
      if (releaseAll) await adapter.clearAllForcedValues();
      else await adapter.reset();
      expect(link.session).not.toBeNull();
      expect(requests).toContain(releaseAll ? 'FORCE_CLEAR_ALL' : 'RESET');
      expect(requests).not.toContain('FORCE_LIST');
    }
  });

  it('a deploy with old forces on the board does not read the list and passes', async () => {
    const program = new Uint8Array([1, 2, 3, 4]);
    const { adapter, link, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'FORCE_LIST') throw new Error('FORCE_LIST must not be asked');
        if (name === 'PROGRAM_BEGIN') return { chunk_max: 256 };
        if (name === 'PROGRAM_CHUNK') return { received: program.length };
        if (name === 'PROGRAM_COMMIT') return { size: program.length, crc32: crc32(program), generation: 1 };
        return { state: 0 };
      },
    });
    await adapter.loadProgram(program);
    expect(link.session).not.toBeNull();
    expect(requests).toContain('PROGRAM_COMMIT');
    expect(requests).not.toContain('FORCE_LIST');
  });

  it('refuses releasing one force of several held from before with the same text', async () => {
    const { adapter, link, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'FORCE_LIST') return { count: 3, entries: entriesOf(3) };
        return { forces: 2 };
      },
    });
    const error = await adapter.clearForcedValue(0x2020).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(BoardStillForcesError);
    expect(error?.message).toContain('still holds 3 forces');
    expect(requests).not.toContain('FORCE_CLEAR');
    expect(link.session).toBeNull();
  });

  it('never makes Stop wait for the list or refuse it', async () => {
    let listed = false;
    const { adapter, link, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'FORCE_LIST') {
          listed = true;
          return new Promise(() => undefined);
        }
        if (name === 'STOP') return { state: 0 };
        return { state: 0 };
      },
    });
    await adapter.stop();
    expect(listed).toBe(false);
    expect(requests).not.toContain('FORCE_LIST');
    expect(link.session).not.toBeNull();
    expect(requests).toContain('STOP');
  });
});
