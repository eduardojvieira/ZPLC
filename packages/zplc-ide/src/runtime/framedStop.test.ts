import { describe, expect, it } from 'bun:test';

import { FramedSerialAdapter } from './framedSerialAdapter';
import { LinkError } from './link/deviceLink';
import { ENUMS } from './link/protocol.generated';
import { StopCancelledError } from './stopErrors';
import type { SerialConnection } from '../uploader/webserial';

interface FakeLink {
  session: object | null;
  openSession: () => Promise<unknown>;
  request: (name: string, values: unknown, options: { timeoutMs?: number }) => Promise<unknown>;
  abortPending: () => void;
}

function framed(write: (text: string, connection: { _rxBuffer: string }) => void): {
  adapter: FramedSerialAdapter;
  connection: { _rxBuffer: string };
  link: FakeLink;
} {
  const connection = { _rxBuffer: '', isConnected: true, lineUnknown: false } as unknown as SerialConnection & { _rxBuffer: string };
  connection.writer = {
    write: async (data: Uint8Array) => write(new TextDecoder().decode(data), connection),
  } as unknown as SerialConnection['writer'];
  const link: FakeLink = {
    session: {},
    openSession: async () => ({}),
    request: async () => ({ state: ENUMS.RUN_STATE.STOPPED }),
    abortPending: () => undefined,
  };
  const adapter = new FramedSerialAdapter();
  const internals = adapter as unknown as { link: FakeLink; connection: SerialConnection; _connected: boolean };
  internals.link = link;
  internals.connection = connection;
  internals._connected = true;
  return { adapter, connection, link };
}

describe('Framed Stop confirms only what is not running from this Stop', () => {
  it('does not confirm a frame answer whose state is running, and sends the text Stop after 400 ms', async () => {
    const texts: string[] = [];
    const made = framed((text, connection) => {
      texts.push(text);
      if (text.includes('zplc stop')) {
        const mark = /zz\d+"/.exec(text)?.[0] ?? '';
        connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`;
      }
    });
    made.link.request = async () => ({ state: ENUMS.RUN_STATE.RUNNING });
    const started = Date.now();
    await made.adapter.stop();
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(350);
    expect(texts.some((text) => text.includes('zplc stop'))).toBe(true);
  });

  it('opens the session again after NO_SESSION and goes on until the frame confirms', async () => {
    let opened = 0;
    let stops = 0;
    const made = framed(() => undefined);
    made.link.openSession = async () => {
      opened += 1;
      made.link.session = {};
      return {};
    };
    made.link.request = async () => {
      stops += 1;
      if (stops === 1) {
        made.link.session = null;
        throw new LinkError('STOP was refused: NO_SESSION', 4, 'NO_SESSION', null, 'STOP');
      }
      return { state: ENUMS.RUN_STATE.STOPPED };
    };
    await made.adapter.stop();
    expect(stops).toBeGreaterThanOrEqual(2);
    expect(opened).toBeGreaterThanOrEqual(1);
  });

  it('lets the text Stop confirm a SESSION_BUSY session', async () => {
    const made = framed((text, connection) => {
      if (!text.includes('zplc stop')) return;
      const mark = /zz\d+"/.exec(text)?.[0] ?? '';
      connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`;
    });
    made.link.session = null;
    made.link.openSession = async () => {
      throw new LinkError('SESSION_OPEN was refused: SESSION_BUSY', 5, 'SESSION_BUSY', null, 'SESSION_OPEN');
    };
    await made.adapter.stop();
    expect(made.adapter.state).toBe('idle');
  });

  it('sends SESSION_OPEN at most once per interval and none after SESSION_BUSY', async () => {
    let opens = 0;
    const made = framed((text, connection) => {
      if (!text.includes('zplc stop')) return;
      const mark = /zz\d+"/.exec(text)?.[0] ?? '';
      setTimeout(() => (connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`), 250);
    });
    made.link.session = null;
    made.link.openSession = async () => {
      opens += 1;
      throw new LinkError('SESSION_OPEN was refused: SESSION_BUSY', 5, 'SESSION_BUSY', null, 'SESSION_OPEN');
    };
    await made.adapter.stop();
    expect(opens).toBe(1);
  });

  for (const [name, message] of [
    ['RUN', 'RUN'],
    ['RESUME', 'RESUME'],
    ['STEP', 'STEP'],
  ] as const)
    it(`cancels a framed ${name} that waits for another command when Stop is pressed`, async () => {
      const made = framed(() => undefined);
      const requests: string[] = [];
      let rejectRead: ((error: Error) => void) | null = null;
      let readStarted = () => {};
      const started = new Promise<void>((resolve) => (readStarted = resolve));
      made.link.request = (requestName: string) => {
        requests.push(requestName);
        if (requestName === 'MEM_READ')
          return new Promise((_resolve, reject) => {
            rejectRead = reject;
            readStarted();
          });
        return Promise.resolve({ state: ENUMS.RUN_STATE.STOPPED });
      };
      made.link.abortPending = () => rejectRead?.(new Error('interrupted'));
      const internals = made.adapter as unknown as { peek: (address: number, length: number) => Promise<Uint8Array> };
      const read = internals.peek(0x2000, 1).catch(() => undefined);
      await started;
      const queued = made.adapter[name === 'RUN' ? 'start' : name === 'RESUME' ? 'resume' : 'step']().then(
        () => 'done',
        (error: Error) => error,
      );
      await Promise.resolve();
      await made.adapter.stop();
      const outcome = await queued;
      expect(outcome).toBeInstanceOf(StopCancelledError);
      expect(requests).not.toContain(message);
      await read;
    });

  it('still reads error after a framed Stop of a faulted board', async () => {
    const made = framed(() => undefined);
    made.link.request = async () => ({ state: ENUMS.RUN_STATE.FAULT });
    const states: string[] = [];
    made.adapter.setEventHandlers({ onStateChange: (state) => states.push(state) });
    (made.adapter as unknown as { _state: string })._state = 'error';
    await made.adapter.stop();
    expect(made.adapter.state).toBe('error');
    expect(states).not.toContain('idle');
  });
});
