import { describe, expect, it } from 'bun:test';

import { SerialAdapter } from './serialAdapter';
import { checkedLine } from './shellText';
import { StopCancelledError, StopInterruptedError } from './stopErrors';
import { shellLine } from '../test/shellLine';
import type { SerialConnection } from '../uploader/webserial';
import { translatorFor } from '../i18n';
import { refusalText } from './refusalText';

interface FakeBoard {
  adapter: SerialAdapter;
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
  return { adapter, executed, sent };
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
    const stopLine = String.fromCharCode(0x15) + checkedLine('zplc stop');
    let damaged = false;
    const made = fakeBoard(
      (line, send) => {
        if (line === 'zplc stop') send('OK: Scheduler stopped\r\n');
      },
      (text) => {
        if (!damaged && text === stopLine) {
          damaged = true;
          return text.replace('stop', 'stxp');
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
    const made = fakeBoard(() => undefined);
    const started = Date.now();
    const error = await made.adapter.stop().then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toBe('Command timeout');
    expect(Date.now() - started).toBeGreaterThan(1200);
    const en = translatorFor('en');
    const es = translatorFor('es');
    expect(en.t('refusal.title.stop')).toBe('Stop was not confirmed');
    expect(refusalText(error, en.t)).toContain('may be running');
    expect(refusalText(error, es.t)).toContain('puede estar en ejecución');
  });
});
