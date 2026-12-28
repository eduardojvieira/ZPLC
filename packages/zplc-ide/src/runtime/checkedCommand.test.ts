import { describe, expect, it, jest } from 'bun:test';

import { lineMarkState, runChecked, startOver } from './checkedCommand';
import { SerialAdapter } from './serialAdapter';
import { SPOIL_LINE, checkedLine } from './shellText';
import { shellLine } from '../test/shellLine';
import type { SerialConnection } from '../uploader/webserial';

type Damage =
  | { kind: 'lost'; position: number }
  | { kind: 'changed'; position: number; value: number }
  | { kind: 'added'; position: number; value: number };

const CLEAR_LINE = 0x15;

interface Board {
  connection: SerialConnection;
  executed: string[];
  typed: string[];
  setLog(spec: { text: string; cut: (text: string) => number } | null): void;
}

const seeded = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 0x1_0000_0000;
};

/** A board behind the shell double whose commands of the test act on one address or value. */
function board(
  command: string,
  damage?: Damage,
  transform?: (text: string, phase: 'line' | 'enter' | 'other') => string,
  previous?: string,
  startOverDamage?: Damage,
): Board {
  const executed: string[] = [];
  const typed: string[] = [];
  const line = checkedLine(command);
  const commandText = String.fromCharCode(CLEAR_LINE) + line;
  const commandBytes = [...commandText].map((character) => character.charCodeAt(0));
  let push: (text: string) => void = () => undefined;
  const send = (text: string) => push(text);
  const run = (received: string) => {
    const tokens = received.split(' ');
    const knownCount =
      (tokens[0] === 'zplc' &&
        tokens[1] === 'dbg' &&
        ((tokens[2] === 'force' && tokens[3] === 'set' && tokens.length === 6) ||
          (tokens[2] === 'force' && tokens[3] === 'clear' && tokens.length === 5) ||
          (tokens[2] === 'poke' && tokens.length === 5) ||
          (tokens[2] === 'bp' && tokens[3] === 'add' && tokens.length === 5))) === true;
    if (knownCount) {
      executed.push(received);
      send('OK: done\r\n');
      return;
    }
    const wrongCount =
      tokens[0] === 'zplc' &&
      tokens[1] === 'dbg' &&
      ((tokens[2] === 'force' && (tokens[3] === 'set' || tokens[3] === 'clear')) ||
        tokens[2] === 'poke' ||
        (tokens[2] === 'bp' && tokens[3] === 'add'));
    if (wrongCount) send(`${tokens[2]}: wrong parameter count\r\n`);
  };
  const type = shellLine(send, run);
  let logSpec: { text: string; cut: (text: string) => number } | null = null;
  let logged = false;
  const apply = (which: Damage | undefined, bytes: number[], base: number, length: number): number[] => {
    if (which === undefined) return bytes;
    const at = which.position - base;
    if (at < 0) return bytes;
    if (which.kind === 'added') {
      if (at > length) return bytes;
      const out = [...bytes];
      out.splice(at, 0, which.value);
      return out;
    }
    if (at >= length) return bytes;
    if (which.kind === 'lost') return [...bytes.slice(0, at), ...bytes.slice(at + 1)];
    const out = [...bytes];
    out[at] = which.value;
    return out;
  };
  const connection = {
    _rxBuffer: '',
    isConnected: true,
    lineUnknown: false,
    writer: {
      write: async (data: Uint8Array) => {
        const bytes = [...data];
        const text = String.fromCharCode(...bytes);
        typed.push(text);
        let changed = bytes;
        if (text === String.fromCharCode(CLEAR_LINE) + line) changed = apply(damage, bytes, 0, commandBytes.length);
        else if (text === '\r') changed = apply(damage, bytes, commandBytes.length, 1);
        else if (startOverDamage !== undefined && text.includes('shell echo on')) changed = apply(startOverDamage, bytes, 0, bytes.length);
        let out = String.fromCharCode(...changed);
        const phase =
          text.startsWith(String.fromCharCode(CLEAR_LINE)) && text.includes('zplc') ? 'line' : text === '\r\n' ? 'enter' : 'other';
        if (transform) out = transform(out, phase);
        if (logSpec !== null && !logged && out.length > 1) {
          logged = true;
          const cut = Math.min(logSpec.cut(out), out.length);
          type(out.slice(0, cut));
          type.log(logSpec.text.trimEnd());
          type(out.slice(cut));
        } else type(out);
      },
    },
  } as unknown as SerialConnection;
  push = (text) => {
    connection._rxBuffer += text;
  };
  if (previous !== undefined) {
    type(checkedLine(previous) + '\r');
    type(`${String.fromCharCode(CLEAR_LINE)}${String.fromCharCode(CLEAR_LINE)}zz900"\r\n`);
    executed.length = 0;
    connection._rxBuffer = '';
  }
  return {
    connection,
    executed,
    typed,
    setLog: (spec) => {
      logSpec = spec;
      logged = false;
    },
  };
}

const SYNCHRONOUS = { echoTimeoutMs: 0, answerTimeoutMs: 0, syncTimeoutMs: 0 } as const;
const RAW_LOG = '[SCHED] Scheduler stopped\r\n';
const TIMED_LOG = '\x1b[1;32m[00:00:01.100,000] <inf> zplc: scan\x1b[0m\r\n';

const COMMANDS = [
  'zplc dbg force set 0x1000 01',
  'zplc dbg force clear 0x1000',
  'zplc dbg poke 0x28 12',
  'zplc dbg bp add 0x1000',
] as const;

describe('COM-029 the checked command of the text link', () => {
  it('compares the raw echo, so a Backspace or Delete that changed the line is not accepted', async () => {
    for (const control of [0x08, 0x7f, 0x15, 0x17]) {
      const command = 'zplc dbg poke 0x28 12';
      const line = checkedLine(command);
      const bytes = [CLEAR_LINE, ...new TextEncoder().encode(line)];
      const at = bytes.length - 2; // before the value and its closing quote
      bytes.splice(at, 0, control);
      // The same bytes through the real echo of the shell double, not a plain string compare.
      const damage = { kind: 'added' as const, position: at, value: control };
      const { connection, executed } = board(command, damage);
      await runChecked(connection, command, 100, SYNCHRONOUS).catch(() => undefined);
      expect(executed.every((done) => done === command)).toBe(true);
      expect(bytes).toContain(control);
    }
  });

  it('quotes the last word and ends in a space, so an early Enter runs nothing and an extra character is refused', async () => {
    for (const command of COMMANDS) {
      expect(checkedLine(command).endsWith('" ')).toBe(true);
    }
    const enteredEarly = board('zplc dbg poke 0x28 12', { kind: 'changed', position: CLEAR_LINE + 19, value: 0x0d });
    await runChecked(enteredEarly.connection, 'zplc dbg poke 0x28 12', 100, SYNCHRONOUS).catch(() => undefined);
    expect(enteredEarly.executed.every((line) => line === 'zplc dbg poke 0x28 12')).toBe(true);
    // \r of the Enter arrives as '0': the trailing space makes it one more argument and the firmware refuses it by count.
    const atEnter = board('zplc dbg poke 0x28 12', {
      kind: 'changed',
      position: CLEAR_LINE + checkedLine('zplc dbg poke 0x28 12').length,
      value: 0x30,
    });
    await runChecked(atEnter.connection, 'zplc dbg poke 0x28 12', 100, SYNCHRONOUS).catch(() => undefined);
    expect(atEnter.executed).toEqual(['zplc dbg poke 0x28 12']);
  });

  it('does not accept a Backspace or Delete inserted into the wire that changes the value', async () => {
    const command = 'zplc dbg poke 0x28 12';
    for (const control of [0x08, 0x7f]) {
      let hurt = false;
      const made = board(command, undefined, (text, phase) => {
        if (hurt || phase !== 'line') return text;
        hurt = true;
        let at = text.length - 1;
        while (at > 0 && !/[0-9]/.test(text[at]!)) at -= 1;
        return `${text.slice(0, at)}${String.fromCharCode(control)}${text.slice(at)}`;
      });
      await runChecked(made.connection, command, 100, SYNCHRONOUS).catch(() => undefined);
      expect(made.executed.every((done) => done === command)).toBe(true);
      expect(made.executed).toContain(command);
    }
  });

  it('does not accept a digit appended where the Enter should be', async () => {
    const command = 'zplc dbg poke 0x28 12';
    let hurt = false;
    const made = board(command, undefined, (text, phase) => {
      if (hurt || phase !== 'enter') return text;
      hurt = true;
      return `0${text.slice(1)}`;
    });
    await runChecked(made.connection, command, 100, SYNCHRONOUS).catch(() => undefined);
    expect(made.executed.every((done) => done === command)).toBe(true);
    expect(made.executed).toContain(command);
  });

  for (const command of COMMANDS) {
    it(`${command}: one byte lost, changed to each value or added, at every position including Enter`, async () => {
      const line = checkedLine(command);
      const total = CLEAR_LINE + line.length + 1;
      const previous = 'zplc dbg force set 0x100 02';
      const random = seeded(0x51a7e123);
      for (const log of [null, RAW_LOG, TIMED_LOG]) {
        const wrong: string[] = [];
        const check = async (damage: Damage) => {
          const made = board(command, damage, undefined, previous);
          if (log !== null) made.setLog({ text: log, cut: (text) => Math.floor(random() * (text.length + 1)) });
          await runChecked(made.connection, command, 20, SYNCHRONOUS).catch(() => undefined);
          for (const done of made.executed) if (done !== command) wrong.push(`${log ?? 'no log'} ${JSON.stringify(damage)} -> ${done}`);
        };
        for (let position = 0; position < total; position++) await check({ kind: 'lost', position });
        for (let position = 0; position < total; position++)
          for (let value = 0; value < 256; value++) await check({ kind: 'changed', position, value });
        for (let position = 0; position <= total; position++)
          for (let value = 0; value < 256; value++) await check({ kind: 'added', position, value });
        expect(wrong, log ?? 'no log').toEqual([]);
      }
    }, 120_000);
  }

  it('a log line and a prompt between Enter and the answer do not run the command twice', async () => {
    const command = 'zplc dbg force set 0x1000 01';
    let runs = 0;
    let push: (text: string) => void = () => undefined;
    const type = shellLine(
      (text) => push(text),
      () => {
        runs += 1;
        push('\r\n[12:00:00.000,000] <inf> zplc: a log line\r\nzplc:~$ \r\n');
        setTimeout(() => push('OK: done\r\n'), 20);
      },
    );
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: { write: async (data: Uint8Array) => type(new TextDecoder().decode(data)) },
    } as unknown as SerialConnection;
    push = (text) => {
      connection._rxBuffer += text;
    };
    await expect(runChecked(connection, command, 100, { answerTimeoutMs: 300 })).resolves.toBe('OK: done');
    expect(runs).toBe(1);
  });

  it('an answer whose OK: arrived damaged leaves the outcome unknown, and the command runs once', async () => {
    const command = 'zplc dbg force set 0x1000 01';
    let runs = 0;
    let push: (text: string) => void = () => undefined;
    const type = shellLine(
      (text) => push(text),
      () => {
        runs += 1;
        push('0K: done\r\nzplc:~$ ');
      },
    );
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: { write: async (data: Uint8Array) => type(new TextDecoder().decode(data)) },
    } as unknown as SerialConnection;
    push = (text) => {
      connection._rxBuffer += text;
    };
    const error = await runChecked(connection, command, 100, { answerTimeoutMs: 80 }).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).not.toContain('Nothing was changed');
    expect(runs).toBe(1);
  });

  it('an added Ctrl+P or a Ctrl+P at Enter recalls nothing that runs: a different previous force stays once', async () => {
    const previous = 'zplc dbg force set 0x100 01';
    const target = 'zplc dbg force set 0x1000 02';
    for (const mode of ['added', 'enter'] as const) {
      let armed = false;
      let hurt = false;
      const made = board(target, undefined, (text, phase) => {
        if (!armed || hurt || phase !== 'enter') return text;
        hurt = true;
        return mode === 'added' ? `\x10${text}` : `\x10${text.slice(1)}`;
      });
      await runChecked(made.connection, previous, 100, SYNCHRONOUS);
      made.executed.length = 0;
      armed = true;
      await runChecked(made.connection, target, 100, SYNCHRONOUS).catch(() => undefined);
      expect(
        made.executed.filter((line) => line === previous),
        mode,
      ).toHaveLength(0);
      expect(
        made.executed.every((line) => line === target),
        mode,
      ).toBe(true);
      expect(made.executed, mode).toContain(target);
    }
  });

  it('quotes only the last word, and leaves a last value already in quotes as it is', () => {
    expect(checkedLine('zplc dbg force set 0x1000 01')).toBe('zplc dbg force set 0x1000 "01" ');
    expect(checkedLine('zplc dbg poke 0x28 1')).toBe('zplc dbg poke 0x28 "1" ');
    expect(checkedLine('zplc load "12"')).toBe('zplc load "12" ');
  });

  it('does not start over before a known line, so a damaged mark cannot recall the previous force', async () => {
    const previous = 'zplc dbg force set 0x100 01';
    const target = 'zplc dbg force set 0x1000 02';
    let armed = false;
    let hurt = false;
    const made = board(target, undefined, (text) => {
      if (!armed || hurt || !text.includes('shell echo on')) return text;
      hurt = true;
      return text.replace('\r\n', '\x10\r\n');
    });
    await runChecked(made.connection, previous, 100, SYNCHRONOUS);
    made.executed.length = 0;
    armed = true;
    await runChecked(made.connection, target, 100, SYNCHRONOUS).catch(() => undefined);
    expect(made.executed.filter((line) => line === previous)).toHaveLength(0);
    expect(made.executed).toContain(target);
  });

  it('a damaged closing mark on paced output never gives its repeat OK to the next plain command', async () => {
    let push: (text: string) => void = () => undefined;
    let hurt = false;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: { write: async () => undefined },
    } as unknown as SerialConnection;
    const command = `zplc dbg force set 0x100 ${'01'.repeat(64)}`;
    const type = shellLine(
      (text) => push(text),
      (line, reply) => {
        if (line === command) reply('OK: Forced 64 byte(s) at 0x0100\r\n');
        else if (line === 'zplc start') reply('ERROR: Scheduler start failed (-2)\r\n');
      },
      { byteMs: 0.08 },
    );
    connection.writer = {
      write: async (data: Uint8Array) => {
        let text = new TextDecoder().decode(data);
        if (!hurt && text.startsWith('\x15\x15zz') && !text.includes('zplc stop') && text.endsWith('"\r\n')) {
          hurt = true;
          text = text.replace(/\r\n$/, '\x10\r\n');
        }
        type(text);
      },
    } as unknown as SerialConnection['writer'];
    push = (text) => {
      connection._rxBuffer += text;
    };
    const adapter = new SerialAdapter();
    const internals = adapter as unknown as { _connected: boolean; connection: SerialConnection };
    internals._connected = true;
    internals.connection = connection;
    await runChecked(connection, command, 2000, { answerTimeoutMs: 2000 });
    const error = await adapter.start().then(
      () => null,
      (cause: Error) => cause,
    );
    expect(hurt).toBe(true);
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toMatch(/Scheduler start failed/);
    expect(adapter.state).not.toBe('running');
  });

  it('every single damaged byte of the closing mark on paced output still makes the next plain command fail', async () => {
    jest.useFakeTimers();
    try {
      const original = `\x15\x15zz1"\r\n`;
      const command = 'zplc dbg force set 0x100 01';
      const drive = async <T>(promise: Promise<T>, maxMs = 20_000): Promise<T> => {
        let settled = false;
        let value!: T;
        let failure: unknown;
        let failed = false;
        void promise.then(
          (result) => {
            settled = true;
            value = result;
          },
          (cause: unknown) => {
            settled = true;
            failed = true;
            failure = cause;
          },
        );
        for (let elapsed = 0; !settled && elapsed < maxMs;) {
          const step = elapsed < 500 ? 5 : 10_000;
          jest.advanceTimersByTime(step);
          elapsed += step;
          for (let flush = 0; flush < 10; flush++) await Promise.resolve();
        }
        if (!settled) throw new Error('the paced double did not settle');
        if (failed) throw failure;
        return value;
      };
      const wrong: string[] = [];
      const check = async (what: string, harm: (text: string) => string) => {
        jest.clearAllTimers();
        let push: (text: string) => void = () => undefined;
        let hurt = false;
        const connection = {
          _rxBuffer: '',
          isConnected: true,
          lineUnknown: false,
          writer: { write: async () => undefined },
        } as unknown as SerialConnection;
        const type = shellLine(
          (text) => push(text),
          (line, reply) => {
            if (line === command) reply('OK: Forced 1 byte(s) at 0x0100\r\n');
            else if (line === 'zplc start') reply('ERROR: Scheduler start failed (-2)\r\n');
          },
          { byteMs: 0.08 },
        );
        connection.writer = {
          write: async (data: Uint8Array) => {
            let text = new TextDecoder().decode(data);
            if (!hurt && text.startsWith('\x15\x15zz') && !text.includes('zplc stop') && text.endsWith('"\r\n')) {
              hurt = true;
              text = harm(text);
            }
            type(text);
          },
        } as unknown as SerialConnection['writer'];
        push = (text) => {
          connection._rxBuffer += text;
        };
        const adapter = new SerialAdapter();
        const internals = adapter as unknown as { _connected: boolean; connection: SerialConnection };
        internals._connected = true;
        internals.connection = connection;
        let outcome: Error | null;
        try {
          await drive(runChecked(connection, command, 2000, { answerTimeoutMs: 2000 }));
          outcome = await drive(
            adapter.start().then(
              () => null,
              (cause: Error) => cause,
            ),
          );
        } catch (error) {
          throw new Error(`${what}: ${error instanceof Error ? error.message : String(error)}`);
        }
        if (!hurt) wrong.push(`${what}: the closing mark was not written`);
        else if (!(outcome instanceof Error) || adapter.state === 'running') wrong.push(what);
      };
      for (let position = 0; position < original.length; position++)
        await check(`lost ${position}`, (text) => text.slice(0, position) + text.slice(position + 1));
      for (let position = 0; position < original.length; position++)
        for (let value = 0; value < 256; value++)
          await check(
            `changed ${position} to ${value}`,
            (text) => text.slice(0, position) + String.fromCharCode(value) + text.slice(position + 1),
          );
      for (let position = 0; position <= original.length; position++)
        for (let value = 0; value < 256; value++)
          await check(
            `added ${value} at ${position}`,
            (text) => text.slice(0, position) + String.fromCharCode(value) + text.slice(position),
          );
      expect(wrong).toEqual([]);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  }, 120_000);

  it('settles a mark only after its refusal and prompt, and treats anything else as damaged', async () => {
    const connection = { _rxBuffer: '' } as unknown as SerialConnection;
    const mark = 'zz1"';
    expect(lineMarkState(connection, mark)).toBe('waiting');
    connection._rxBuffer = `${mark}\r\n\x1b[1;31mnot terminated: "\r\n\x1b[m\x1b[1;32mzplc:~$ \x1b[m`;
    expect(lineMarkState(connection, mark)).toBe('settled');
    for (const after of ['\r\nOK: Forced\r\n', '\r\nERROR: no\r\n', '\r\nzplc:~$ ']) {
      connection._rxBuffer = `${mark}${after}`;
      expect(lineMarkState(connection, mark), after).toBe('waiting');
    }
    connection._rxBuffer = `${mark}\r\n\x1b[1;3`;
    expect(lineMarkState(connection, mark)).toBe('waiting');
  });

  it('waits for a mark through a log line, with or without a time, and settles only with its refusal and prompt', () => {
    const mark = 'zz7"';
    for (const log of [RAW_LOG, TIMED_LOG]) {
      const connection = { _rxBuffer: `\x1b[J${mark}\x1b[1D\x1b[J${log}` } as unknown as SerialConnection;
      expect(lineMarkState(connection, mark), log).toBe('waiting');
      connection._rxBuffer += `zplc:~$ ${mark}\r\nnot terminated: "\r\nzplc:~$ `;
      expect(lineMarkState(connection, mark), log).toBe('settled');
      connection._rxBuffer += log;
      expect(lineMarkState(connection, mark), log).toBe('settled');
    }
    const connection = { _rxBuffer: `\x1b[J${mark}\r\nOK: Forced\r\n` } as unknown as SerialConnection;
    expect(lineMarkState(connection, mark)).toBe('waiting');
  });

  it('accepts an echo with a raw or timed log line at every position, also on a wrapped line', async () => {
    const command = `zplc dbg force set 0x100 ${'01'.repeat(48)}`;
    const line = checkedLine(command);
    const total = CLEAR_LINE + line.length;
    for (const log of [RAW_LOG, TIMED_LOG]) {
      for (let at = 0; at <= total; at++) {
        let push: (text: string) => void = () => undefined;
        const connection = {
          _rxBuffer: '',
          isConnected: true,
          lineUnknown: false,
          writer: { write: async () => undefined },
        } as unknown as SerialConnection;
        let ran = 0;
        const type = shellLine(
          (text) => push(text),
          (received, reply) => {
            if (received !== command) return;
            ran += 1;
            reply('OK: done\r\n');
          },
        );
        connection.writer = {
          write: async (data: Uint8Array) => {
            const text = new TextDecoder().decode(data);
            if (text.includes(line)) {
              const cut = Math.min(at, text.length);
              type(text.slice(0, cut));
              type.log(log.endsWith('\n') ? log.slice(0, -1) : log);
              type(text.slice(cut));
            } else type(text);
          },
        } as unknown as SerialConnection['writer'];
        push = (text) => {
          connection._rxBuffer += text;
        };
        await expect(runChecked(connection, command, 1000, { answerTimeoutMs: 1000, syncTimeoutMs: 0 }), `log at ${at}`).resolves.toBe(
          'OK: done',
        );
        expect(ran, `log at ${at}`).toBe(1);
      }
    }
  });

  it('waits 50 ms of quiet before calling a mismatched echo damaged', async () => {
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: false,
      writer: {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          if (text.startsWith(String.fromCharCode(CLEAR_LINE)) && text.length > 1) connection._rxBuffer += '\x1b[Jwrong\r\n';
        },
      },
    } as unknown as SerialConnection;
    const started = Date.now();
    const error = await runChecked(connection, 'zplc dbg poke 0x28 12', 100, {
      echoTimeoutMs: 400,
      answerTimeoutMs: 100,
      syncTimeoutMs: 0,
    }).then(
      () => null,
      (cause: Error) => cause,
    );
    expect(error).toBeInstanceOf(Error);
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
  });

  it('waits 50 ms of quiet before calling a mark line damaged', async () => {
    let push: (text: string) => void = () => undefined;
    const connection = {
      _rxBuffer: '',
      isConnected: true,
      lineUnknown: true,
      writer: { write: async () => undefined },
    } as unknown as SerialConnection;
    connection.writer = {
      write: async (data: Uint8Array) => {
        const text = new TextDecoder().decode(data);
        const mark = /zz\d+"/.exec(text)?.[0] ?? '';
        push(`${mark}\r\nOK: Forced\r\n`);
      },
    } as unknown as SerialConnection['writer'];
    push = (text) => {
      connection._rxBuffer += text;
    };
    const started = Date.now();
    await startOver(connection, { syncTimeoutMs: 500 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
    expect(connection.lineUnknown).toBe(true);
  });

  it('runs 50 commands once each with logs every 5, 20 and 50 ms and without logs', async () => {
    const command = 'zplc dbg poke 0x28 12';
    for (const log of [null, RAW_LOG, TIMED_LOG]) {
      for (const interval of [0, 5, 20, 50]) {
        const connection = {
          _rxBuffer: '',
          isConnected: true,
          lineUnknown: false,
          gaveUp: false,
          marks: 0,
          writer: { write: async () => undefined },
        } as unknown as SerialConnection;
        let due = 0;
        const queue: Array<{ text: string; at: number }> = [];
        let pacerTimer: ReturnType<typeof setTimeout> | null = null;
        const schedule = (): void => {
          if (pacerTimer !== null || queue.length === 0) return;
          const wait = Math.max(0, Math.ceil(queue[0]!.at - Date.now()));
          pacerTimer = setTimeout(() => {
            pacerTimer = null;
            const now = Date.now();
            while (queue.length > 0 && queue[0]!.at <= now + 0.001) connection._rxBuffer += queue.shift()!.text;
            schedule();
          }, wait);
        };
        const emit = (text: string): void => {
          due = Math.max(due, Date.now()) + 0.08;
          queue.push({ text, at: due });
          schedule();
        };
        const ran: string[] = [];
        const shell = shellLine(
          (text) => emit(text),
          (line, reply) => {
            if (line !== command) return;
            ran.push(line);
            reply('OK: Wrote 0x0C to 0x0028\r\n');
          },
        );
        connection.writer = {
          write: async (data: Uint8Array) => shell(new TextDecoder().decode(data)),
        } as unknown as SerialConnection['writer'];
        const logTimer = interval > 0 && log !== null ? setInterval(() => shell.log(log.trimEnd()), interval) : null;
        const started = Date.now();
        try {
          for (let index = 0; index < 50; index++) {
            connection.lineUnknown = false;
            const answer = await runChecked(connection, command, 1000, { answerTimeoutMs: 1000, syncTimeoutMs: 0 });
            expect(answer, `${log ?? 'no log'} every ${interval} ms, command ${index}`).toStartWith('OK: Wrote');
          }
        } finally {
          if (logTimer !== null) clearInterval(logTimer);
          if (pacerTimer !== null) clearTimeout(pacerTimer);
          pacerTimer = null;
          queue.length = 0;
        }
        const elapsed = Date.now() - started;
        console.log(
          `LOG_TIMES log=${log === null ? 'none' : log === RAW_LOG ? 'raw' : 'timed'} interval=${interval} ms=50 elapsed=${elapsed}`,
        );
        expect(ran, `${log ?? 'no log'} every ${interval} ms`).toHaveLength(50);
      }
    }
  }, 120_000);

  it('startOver uses the same condition for its own mark', async () => {
    const attempt = async (answer: (mark: string) => string) => {
      let push: (text: string) => void = () => undefined;
      const connection = {
        _rxBuffer: '',
        isConnected: true,
        lineUnknown: true,
        writer: { write: async () => undefined },
      } as unknown as SerialConnection;
      connection.writer = {
        write: async (data: Uint8Array) => {
          const text = new TextDecoder().decode(data);
          const mark = /zz\d+"/.exec(text)?.[0] ?? '';
          push(`${mark}${answer(mark)}`);
        },
      } as unknown as SerialConnection['writer'];
      push = (text) => {
        connection._rxBuffer += text;
      };
      await startOver(connection, { syncTimeoutMs: 20 });
      return connection.lineUnknown;
    };
    await expect(attempt(() => '\r\nnot terminated: "\r\nzplc:~$ ')).resolves.toBe(false);
    await expect(attempt(() => '\r\nOK: Forced\r\nzplc:~$ ')).resolves.toBe(true);
  });

  it('a board that is quiet for 150 ms in its answer, as when it writes its flash, is no damaged line', async () => {
    const connection = { _rxBuffer: '', isConnected: true, lineUnknown: true } as unknown as SerialConnection;
    connection.writer = {
      write: async (data: Uint8Array) => {
        connection._rxBuffer += /zz\d+"/.exec(new TextDecoder().decode(data))![0];
        setTimeout(() => (connection._rxBuffer += '\r\nnot terminated: "\r\nzplc:~$ '), 150);
      },
    } as unknown as SerialConnection['writer'];
    await startOver(connection);
    expect(connection.lineUnknown).toBe(false);
  });

  it('with the colours of the shell off, a log line beside the echo does not stop a healthy command', async () => {
    const connection = { _rxBuffer: '', isConnected: true, lineUnknown: false } as unknown as SerialConnection;
    let entered = 0;
    connection.writer = {
      write: async (data: Uint8Array) => {
        const text = new TextDecoder().decode(data);
        if (text === '\r') {
          entered += 1;
          connection._rxBuffer += '\r\nOK: done\r\nzplc:~$ ';
        } else if (!text.includes('zz')) {
          const line = text.slice(1);
          connection._rxBuffer += `\x1b[J${line.slice(0, 9)}\x1b[17D\x1b[J[SCHED] Scheduler started\r\nzplc:~$ ${line}`;
        }
      },
    } as unknown as SerialConnection['writer'];
    await expect(runChecked(connection, 'zplc dbg poke 0x28 12', 1000)).resolves.toBe('OK: done');
    expect(entered).toBe(1);
  });

  it('covers the lines of startOver too: a damaged byte there never acts on another address or value', async () => {
    const previous = 'zplc dbg force set 0x100 02';
    const template = `${SPOIL_LINE}shell echo on\r\nzz1"\r\n`;
    const total = template.length;
    for (const command of COMMANDS) {
      const random = seeded(0x2c0ffee1);
      for (const log of [null, RAW_LOG, TIMED_LOG]) {
        const wrong: string[] = [];
        const check = async (harm: Damage) => {
          const made = board(command, undefined, undefined, previous, harm);
          made.connection.lineUnknown = true;
          if (log !== null) made.setLog({ text: log, cut: (text) => Math.floor(random() * (text.length + 1)) });
          await runChecked(made.connection, command, 20, SYNCHRONOUS).catch(() => undefined);
          for (const done of made.executed) if (done !== command) wrong.push(`${log ?? 'no log'} ${JSON.stringify(harm)} -> ${done}`);
        };
        for (let position = 0; position < total; position++) await check({ kind: 'lost', position });
        for (let position = 0; position < total; position++)
          for (let value = 0; value < 256; value++) await check({ kind: 'changed', position, value });
        for (let position = 0; position <= total; position++)
          for (let value = 0; value < 256; value++) await check({ kind: 'added', position, value });
        expect(wrong, `${command} ${log ?? 'no log'}`).toEqual([]);
      }
    }
  }, 120_000);
});
