import { describe, expect, it } from 'bun:test';

import { FramedSerialAdapter } from './framedSerialAdapter';
import { LinkError } from './link/deviceLink';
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
      if (name === 'STATUS') return { state: 1, fault: 0, program_loaded: 0, forces: 1, cycles: 0 };
      if (name === 'FORCE_LIST') return { count: 0, entries: new Uint8Array() };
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
  it('sends STATUS after the idle time with no request', async () => {
    const { adapter, link, requests } = framed();
    adapter.sessionKeepaliveMs = 60;
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    await waitFor(() => requests.includes('STATUS'));
    expect(requests.indexOf('STATUS')).toBeGreaterThan(requests.indexOf('FORCE_SET'));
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
    expect(requests).not.toContain('STATUS');
    releaseRead();
    await read;
    await waitFor(() => requests.includes('STATUS'));
    link.session = null;
  });

  it('reads the forces again when the late answer says that the session ended', async () => {
    const { adapter, requests } = framed({
      request: async (name: string) => {
        requests.push(name);
        if (name === 'STATUS') {
          link.session = null;
          throw new LinkError('STATUS was refused: NO_SESSION', 4, 'NO_SESSION', null, 'STATUS');
        }
        return { forces: 1 };
      },
    });
    const link = (adapter as unknown as { link: FakeLink }).link;
    let count = 0;
    adapter.setEventHandlers({ onForcesMayHaveChanged: () => (count += 1) });
    adapter.sessionKeepaliveMs = 50;
    await adapter.forceValue(0x2020, new Uint8Array([1]));
    await waitFor(() => requests.includes('STATUS'));
    await waitFor(() => count > 0);
    link.session = null;
  });
});
