import { describe, expect, it } from 'bun:test';

import { SerialAdapter } from './serialAdapter';
import { runStop } from './checkedCommand';
import { STOP_TIMEOUT_MS } from './serialAdapterTypes';
import { STORING_TIMEOUT_MS } from './link/deviceLink';
import { StopCancelledError, StopInterruptedError } from './stopErrors';
import { shellLine } from '../test/shellLine';
import type { SerialConnection } from '../uploader/webserial';
import { translatorFor } from '../i18n';
import { refusalText } from './refusalText';

interface FakeBoard {
  adapter: SerialAdapter;
  connection: SerialConnection;
  executed: string[];
  sent: string[];
}

function fakeBoard(answer: (line: string, send: (text: string) => void) => void, beforeWrite?: (text: string) => string): FakeBoard {
  const executed: string[] = [];
  const sent: string[] = [];
  let push: (text: string) => void = () => undefined;
  const send = (text: string) => push(text);
  const type = shellLine(send, (line) => {
    executed.push(line);
    answer(line, send);
  });
  const connection = {
    _rxBuffer: '',
    isConnected: true,
    lineUnknown: false,
    writer: {
      write: async (data: Uint8Array) => {
        const text = new TextDecoder().decode(data);
        sent.push(text);
        type(beforeWrite ? beforeWrite(text) : text);
      },
    },
  } as unknown as SerialConnection;
  push = (text) => {
    connection._rxBuffer += text;
  };
  const adapter = new SerialAdapter();
  const internals = adapter as unknown as { _connected: boolean; connection: SerialConnection };
  internals._connected = true;
  internals.connection = connection;
  return { adapter, connection, executed, sent };
}

const settle = async (holds: () => boolean) => {
  const deadline = Date.now() + 1000;
  while (!holds()) {
    if (Date.now() > deadline) throw new Error('the condition did not happen');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

describe('Stop goes first on the text link', () => {
  it('names the cancellation and the interruption in both languages', () => {
    const en = translatorFor('en');
    const es = translatorFor('es');
    expect(refusalText(new StopCancelledError(), en.t)).toBe(en.t('refusal.board.stopCancelled'));
    expect(refusalText(new StopInterruptedError(), en.t)).toBe(en.t('refusal.board.stopInterrupted'));
    expect(refusalText(new StopCancelledError(), es.t)).toBe(es.t('refusal.board.stopCancelled'));
    expect(refusalText(new StopInterruptedError(), es.t)).toBe(es.t('refusal.board.stopInterrupted'));
    expect(refusalText(new StopCancelledError(), es.t)).not.toContain('nada cambió');
  });
  it('aborts the command in flight, cancels the commands that would move something, and runs before the rest', async () => {
    let releaseForce = () => {};
    const made = fakeBoard((line, send) => {
      if (line === 'zplc dbg force set 0x1000 01') {
        releaseForce = () => send('OK: Forced 1 byte(s) at 0x1000\r\n');
        return;
      }
      if (line === 'zplc stop') send('OK: Scheduler stopped\r\n');
      if (line === 'zplc start') send('OK: Scheduler started\r\n');
    });
    const active = made.adapter.forceValue(0x1000, new Uint8Array([1]));
    const activeOutcome = active.then(
      () => 'done',
      (error: Error) => error,
    );
    await settle(() => made.executed.includes('zplc dbg force set 0x1000 01'));
    const start = made.adapter.start().then(
      () => 'done',
      (error: Error) => error,
    );
    const poke = made.adapter.poke(0x28, 12).then(
      () => 'done',
      (error: Error) => error,
    );
    const stop = made.adapter.stop();
    expect(await activeOutcome).toBeInstanceOf(StopInterruptedError);
    expect(((await activeOutcome) as Error).message).not.toContain('Nothing was changed');
    expect(await start).toBeInstanceOf(StopCancelledError);
    expect(await poke).toBeInstanceOf(StopCancelledError);
    await stop;
    expect(made.executed.filter((line) => line === 'zplc stop')).toHaveLength(1);
    expect(made.executed).not.toContain('zplc start');
    expect(made.executed.filter((line) => line === 'zplc dbg poke 0x28 12')).toHaveLength(0);
    releaseForce();
  });

  it('sends Stop again when the first try is damaged, and confirms it in less than 2 s', async () => {
    let damaged = false;
    const made = fakeBoard(
      (line, send) => {
        if (line === 'zplc stop') send('OK: Scheduler stopped\r\n');
      },
      (text) => {
        if (!damaged && text.includes('zplc stop')) {
          damaged = true;
          return text.replace('zplc stop', 'zplc stxp');
        }
        return text;
      },
    );
    const started = Date.now();
    await made.adapter.stop();
    const elapsed = Date.now() - started;
    expect(damaged).toBe(true);
    expect(made.executed.filter((line) => line === 'zplc stop')).toHaveLength(1);
    expect(elapsed).toBeLessThan(2000);
  });

  it('says that the machine may still be running when Stop is never confirmed, in both languages', async () => {
    expect(STOP_TIMEOUT_MS).toBe(30_000);
    const made = fakeBoard(() => undefined);
    const started = Date.now();
    const error = await runStop(made.connection, { budgetMs: 1200 }).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toBe('Command timeout');
    expect(Date.now() - started).toBeGreaterThan(1000);
    const en = translatorFor('en');
    const es = translatorFor('es');
    expect(en.t('refusal.title.stop')).toBe('Stop was not confirmed');
    expect(refusalText(error, en.t)).toContain('may be running');
    expect(refusalText(error, es.t)).toContain('puede estar en ejecución');
  });

  it('sends Stop blind in one write, does not wait for the echo, and clears a half-typed force, with echo on and off', async () => {
    for (const echoOn of [true, false]) {
      const executed: string[] = [];
      const writes: string[] = [];
      const at: Record<string, number> = {};
      let shellType: (text: string) => void = () => undefined;
      const shell = shellLine(
        () => undefined, // nothing the board sends arrives
        (line) => {
          executed.push(line);
          at[line] = performance.now();
        },
      );
      shellType = shell;
      const connection = {
        _rxBuffer: '',
        isConnected: true,
        lineUnknown: false,
        writer: {
          write: async (data: Uint8Array) => {
            const text = new TextDecoder().decode(data);
            writes.push(text);
            shellType(text);
          },
        },
      } as unknown as SerialConnection;
      if (!echoOn) shell('shell echo off\r\n');
      shell('zplc dbg force set 0x1000 ');
      executed.length = 0;
      const started = performance.now();
      await runStop(connection, { budgetMs: 400 }).catch(() => undefined);
      expect(at['zplc stop'], String(echoOn)).toBeDefined();
      expect(at['zplc stop']! - started, String(echoOn)).toBeLessThan(300);
      expect(
        executed.filter((line) => line.includes('force')),
        String(echoOn),
      ).toEqual([]);
      expect(writes.filter((text) => text.includes('zplc stop')).length, String(echoOn)).toBeGreaterThan(0);
    }
  });

  it('keeps trying past 1.8 s and stops at the first confirmation', async () => {
    let scheduled = false;
    const made = fakeBoard((line, send) => {
      if (line !== 'zplc stop' || scheduled) return;
      scheduled = true;
      setTimeout(() => send('OK: Scheduler stopped\r\n'), 2200);
    });
    const started = Date.now();
    await made.adapter.stop();
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThan(2000);
    expect(elapsed).toBeLessThan(10_000);
  });

  it('does not take an old confirmation for a new Stop, and always writes the first attempt', async () => {
    const made = fakeBoard((line, send) => {
      if (line === 'zplc stop') send('OK: Scheduler stopped\r\n');
      if (line === 'zplc start') send('OK: Scheduler started\r\n');
    });
    await made.adapter.stop();
    await made.adapter.sendRaw('zplc start\r\n');
    const stops = made.executed.filter((line) => line === 'zplc stop').length;
    await made.adapter.stop();
    expect(made.executed.filter((line) => line === 'zplc stop').length).toBe(stops + 1);
  });

  it('confirms Stop when a log line and a prompt printed again are beside its mark or its answer', async () => {
    for (const log of ['[SCHED] Scheduler stopped\r\n', '\x1b[1;32m[00:00:01.100,000] <inf> zplc: scan\x1b[0m\r\n']) {
      const mark = 'zz1"';
      const connection = {
        _rxBuffer: '',
        isConnected: true,
        lineUnknown: false,
        writer: {
          write: async (data: Uint8Array) => {
            if (!new TextDecoder().decode(data).includes('zplc stop')) return;
            connection._rxBuffer +=
              `${mark}\r\n\x1b[1;31mnot terminated: "\r\n\x1b[m` + `\x1b[3D\x1b[J${log}\x1b[1;32mzplc:~$ \x1b[mOK: Scheduler stopped\r\n`;
          },
        },
      } as unknown as SerialConnection;
      await expect(runStop(connection, { budgetMs: 200 }), log).resolves.toBe('OK: Scheduler stopped');
    }
  });

  it('does not take an answer without the echo of the mark of this Stop', async () => {
    const writes: string[] = [];
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          writes.push(text);
          if (text.includes('zplc stop')) connection._rxBuffer += 'OK: Scheduler stopped\r\n';
        },
      },
    } as unknown as SerialConnection;
    const error = await runStop(connection, { budgetMs: 250 }).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error?.message).toBe('Command timeout');
    expect(writes.length).toBeGreaterThan(0);
  });

  it('insists for STORING_TIMEOUT_MS and repeats more slowly after the first 2 s', async () => {
    expect(STOP_TIMEOUT_MS).toBe(STORING_TIMEOUT_MS);
    const times: number[] = [];
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          if (new TextDecoder().decode(data).includes('zplc stop')) times.push(performance.now());
        },
      },
    } as unknown as SerialConnection;
    await runStop(connection, { budgetMs: 4500 }).catch(() => undefined);
    expect(times.length).toBeGreaterThan(2);
    const gaps = times.slice(1).map((at, index) => at - times[index]!);
    expect(gaps[0]).toBeLessThan(500);
    expect(gaps.at(-1)).toBeGreaterThan(700);
  });

  it('limits its own hanging write and ends at 2 s with the timeout that says the program may still run', async () => {
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: { write: () => new Promise<void>(() => undefined) },
    } as unknown as SerialConnection;
    const started = Date.now();
    const outcome = await Promise.race([
      runStop(connection).then(
        () => null,
        (cause: Error) => cause,
      ),
      new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 2500)),
    ]);
    expect(outcome).not.toBe('waiting');
    expect(outcome).toBeInstanceOf(Error);
    expect((outcome as Error).message).toBe('Command timeout');
    expect(Date.now() - started).toBeLessThan(2300);
  });

  it('counts the 2 s write limit from the start of the write in progress, not from the start of Stop', async () => {
    const began = Date.now();
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          await Bun.sleep(20);
          const mark = /zz\d+"/.exec(text)?.[0];
          if (!text.includes('zplc stop') || !mark) return;
          setTimeout(() => (connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`), Math.max(0, began + 5000 - Date.now()));
        },
      },
    } as unknown as SerialConnection;
    await expect(runStop(connection)).resolves.toBe('OK: Scheduler stopped');
  }, 40_000);

  it('ends with the timeout that says the program may still run when the port is closed while it writes', async () => {
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async () => {
          throw new Error('port gone');
        },
      },
    } as unknown as SerialConnection;
    const error = await runStop(connection, { budgetMs: 500 }).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error?.message).toBe('Command timeout');
  });

  it('tries a rejected write again at the next interval while the port is open', async () => {
    let writes = 0;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          writes += 1;
          if (writes === 1) throw new Error('write refused');
          const text = new TextDecoder().decode(data);
          const mark = /zz\d+"/.exec(text)?.[0] ?? '';
          connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`;
        },
      },
    } as unknown as SerialConnection;
    await expect(runStop(connection, { budgetMs: 1500 })).resolves.toBe('OK: Scheduler stopped');
    expect(writes).toBeGreaterThanOrEqual(2);
  });

  it('goes on without a stuck job in flight, and a second Stop does not stay behind a stuck one', async () => {
    let firstStarted = () => {};
    const started = new Promise<void>((resolve) => (firstStarted = resolve));
    let writes = 0;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          writes += 1;
          if (writes === 1) {
            firstStarted();
            return new Promise<void>(() => undefined);
          }
          const text = new TextDecoder().decode(data);
          const mark = /zz\d+"/.exec(text)?.[0] ?? '';
          connection._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`;
        },
      },
    } as unknown as SerialConnection;
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { _connected: boolean; connection: SerialConnection };
    internals._connected = true;
    internals.connection = connection;
    const raw = adapter.sendRaw('zplc start\r\n').catch((error: Error) => error);
    await started;
    const stopped = await Promise.race([
      adapter.stop().then(
        () => 'stopped',
        (error: Error) => error.message,
      ),
      new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 800)),
    ]);
    expect(stopped).toBe('stopped');
    expect(await raw).toBeInstanceOf(Error);

    let firstWriteDone = () => {};
    const firstWrite = new Promise<void>((resolve) => (firstWriteDone = resolve));
    let stopWrites = 0;
    const connection2 = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          stopWrites += 1;
          if (stopWrites === 1) {
            firstWriteDone();
            return new Promise<void>(() => undefined);
          }
          const text = new TextDecoder().decode(data);
          const mark = /zz\d+"/.exec(text)?.[0] ?? '';
          connection2._rxBuffer += `${mark}\r\nOK: Scheduler stopped\r\n`;
        },
      },
    } as unknown as SerialConnection;
    const adapter2 = new SerialAdapter();
    const internals2 = adapter2 as unknown as { _connected: boolean; connection: SerialConnection };
    internals2._connected = true;
    internals2.connection = connection2;
    const stuckStop = adapter2.stop().catch((error: Error) => error);
    await firstWrite;
    const second = await Promise.race([
      adapter2.stop().then(
        () => 'stopped',
        (error: Error) => error.message,
      ),
      new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 800)),
    ]);
    expect(second).toBe('stopped');
    expect(await stuckStop).toBeInstanceOf(Error);
  });

  it('refuses a command that starts or moves something while a Stop is not finished', async () => {
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: { write: async () => undefined },
    } as unknown as SerialConnection;
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { _connected: boolean; connection: SerialConnection };
    internals._connected = true;
    internals.connection = connection;
    const stop = adapter.stop().catch((error: Error) => error);
    await new Promise((resolve) => setTimeout(resolve, 30));
    const start = await Promise.race([
      adapter.start().then(
        () => 'done',
        (error: Error) => error,
      ),
      new Promise<'waiting'>((resolve) => setTimeout(() => resolve('waiting'), 150)),
    ]);
    expect(start).toBeInstanceOf(StopCancelledError);
    connection.isConnected = false;
    await stop;
    await Promise.resolve();
  });

  it('writes shell echo on before its mark, so echo off still confirms', async () => {
    const writes: string[] = [];
    let shellType: (text: string) => void = () => undefined;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          writes.push(text);
          shellType(text);
        },
      },
    } as unknown as SerialConnection;
    const type = shellLine(
      (text) => (connection._rxBuffer += text),
      (line) => {
        if (line === 'zplc stop') connection._rxBuffer += 'OK: Scheduler stopped\r\n';
      },
    );
    shellType = type;
    type('shell echo off\r\n');
    await expect(runStop(connection, { budgetMs: 1200 })).resolves.toBe('OK: Scheduler stopped');
    expect(writes[0]).toContain('shell echo on');
  });
});
