import { describe, expect, test } from 'bun:test';

import { DeviceCommandError, extractJson, parseDump } from '../src/link';
import { ShellLink } from '../src/shellLink';
import type { ShellTransport } from '../src/shellLink';

const SYS_INFO =
  '{"board":"rpi_pico","board_profile":"rpi_pico_rp2040","zplc_version":"2.0.0","zephyr_version":"4.0.0","uptime_ms":1,"cpu_freq_mhz":125' +
  ',"device_protocol_version":1,"bytecode_abi_major":1,"bytecode_abi_minor":0,"draft_counter":4,"capabilities":{"fpu":true,"mpu":false,' +
  '"scheduler":true,"max_tasks":4},"memory":{"work_size":8192,"retain_size":4096,"ipi_size":4096,"opi_size":4096}}';

const BUILD =
  '{"version":"2.0.0-rc.3","commit":"5ebf45775faaccf2730e543b27b1eee391742abc","dirty":false,"board":"rpi_pico/rp2040","abi_major":1,"abi' +
  '_minor":0,"draft_counter":4,"options_hash":"0123abcd","options":"SCHEDULER=y,WORK_MEMORY_SIZE=8192"}';
const VERSION_TEXT =
  'ZPLC Runtime v2.0.0-rc.3\r\nCommit:         5ebf45775faaccf2730e543b27b1eee391742abc\r\nDirty:          no\r\nBoard: ' +
  '         rpi_pico/rp2040\r\nBytecode ABI:   1.0\r\nContract draft: 4\r\nOptions hash:   0123abcd\r\nOptions: ' +
  '       SCHEDULER=y,WORK_MEMORY_SIZE=8192';

/** The firmware shell as a script: a reply for a command, in the shapes of shell_cmds.c. */
class Shell implements ShellTransport {
  readonly sent: string[] = [];
  readonly memory = new Map<number, number>();
  failDataChunks = 0;
  /** The piece that loses a byte on its way. */
  loseAt = 0;
  private size = 0;
  private received = 0;
  private pieces = 0;
  scheduler = true;
  build = true;
  forceEntries: Array<{ addr: number; size: number; bytes: string }> = [];
  private readonly lines = new Set<(line: string) => void>();

  send(line: string): Promise<string> {
    this.sent.push(line);
    const echo = `${line}\r\n`;
    const reply = (text: string): Promise<string> => Promise.resolve(`${echo}${text}\r\nzplc:~$ `);
    if (line === 'zplc sys info --json') return reply(SYS_INFO.replace('"scheduler":true', `"scheduler":${this.scheduler}`));
    if (line === 'zplc sys build --json') return reply(this.build ? BUILD : 'ERROR: unknown command');
    if (line === 'zplc version') return reply(this.build ? VERSION_TEXT : 'ZPLC Runtime v1.5.0\r\nBuilt: Oct 10 2026 12:00:00');
    if (line === 'zplc status --json')
      return reply('{"state":"running","uptime_ms":4200,"stats":{"cycles":42,"program_size":10},"opi":[0,0,0,0,0,0,0,0]}');
    if (/^zplc (sched )?load \d+$/.test(line)) {
      [this.size, this.received, this.pieces] = [Number(line.split(' ').at(-1)), 0, 0];
      return reply(`OK: Ready to receive ${this.size} bytes`);
    }
    if (/^zplc (sched )?data [0-9a-f]+$/.test(line)) {
      if (this.failDataChunks > 0) {
        this.failDataChunks -= 1;
        return reply('ERROR: chunk refused');
      }
      this.pieces += 1;
      const count = line.split(' ').at(-1)!.length / 2 - (this.pieces === this.loseAt ? 1 : 0);
      this.received += count;
      return reply(
        this.received >= this.size
          ? `OK: Program loaded (${this.size} bytes); use 'zplc start' to execute`
          : `OK: Received ${count} bytes (${this.received}/${this.size})`,
      );
    }
    if (line.startsWith('zplc dbg peek')) {
      const [, , , address, length] = line.split(' ');
      const start = Number(address);
      const bytes = Array.from({ length: Number(length) }, (_, i) => this.memory.get(start + i) ?? 0);
      const rows = [] as string[];
      for (let at = 0; at < bytes.length; at += 16)
        rows.push(
          `${(start + at).toString(16).toUpperCase().padStart(4, '0')}: ${bytes
            .slice(at, at + 16)
            .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
            .join(' ')} `,
        );
      return reply(`Memory at ${address} (${length} bytes):\r\n${rows.join('\r\n')}`);
    }
    if (line.startsWith('zplc dbg poke')) {
      const [, , , address, value] = line.split(' ');
      this.memory.set(Number(address), Number(value));
      return reply('OK: Wrote');
    }
    if (line.startsWith('zplc dbg force set')) {
      const [, , , , address, hex] = line.split(' ');
      this.forceEntries = [{ addr: Number(address), size: hex!.length / 2, bytes: hex! }];
      return reply('OK: Forced');
    }
    if (line === 'zplc dbg force clear_all') {
      this.forceEntries = [];
      return reply('OK: Cleared all force entries');
    }
    if (line === 'zplc dbg force list --json') return reply(JSON.stringify({ count: this.forceEntries.length, items: this.forceEntries }));
    if (/^zplc (stop|start|reset)$/.test(line)) return reply('OK: done');
    if (line.startsWith('zplc hil mode')) return reply('OK: HIL mode set');
    return reply('ERROR: unknown command');
  }

  onLine(listener: (line: string) => void): () => void {
    this.lines.add(listener);
    return () => {
      this.lines.delete(listener);
    };
  }

  emit(line: string): void {
    for (const listener of this.lines) listener(line);
  }
  close(): Promise<void> {
    return Promise.resolve();
  }
}

describe('the shell link speaks the firmware grammar (HIL-001)', () => {
  test('the identity is what the device reports in zplc sys info', async () => {
    const link = new ShellLink(new Shell());
    const identity = await link.identity();
    expect(identity).toMatchObject({
      board: 'rpi_pico',
      boardProfile: 'rpi_pico_rp2040',
      zplcVersion: '2.0.0',
      abiMajor: 1,
      draftCounter: 4,
      schedulerCommands: true,
    });
  });

  test('the identity carries the build the image reports, from zplc sys build --json', async () => {
    const identity = await new ShellLink(new Shell()).identity();
    expect(identity.build).toEqual({
      version: '2.0.0-rc.3',
      commit: '5ebf45775faaccf2730e543b27b1eee391742abc',
      dirty: false,
      board: 'rpi_pico/rp2040',
      abiMajor: 1,
      abiMinor: 0,
      draftCounter: 4,
      optionsHash: '0123abcd',
      options: 'SCHEDULER=y,WORK_MEMORY_SIZE=8192',
    });
    expect(identity.board).toBe('rpi_pico');
  });

  test('an image without zplc sys build reports no build identity, and a version text with a date is none either', async () => {
    const shell = new Shell();
    shell.build = false;
    expect((await new ShellLink(shell).identity()).build).toBeUndefined();
  });

  test('a deploy stops, announces the size, and sends the bytes sixteen at a time through the scheduler commands', async () => {
    const shell = new Shell();
    const link = new ShellLink(shell);
    await link.load(Uint8Array.from({ length: 40 }, (_, i) => i));
    expect(shell.sent.filter((line) => line.startsWith('zplc sys') || line === 'zplc stop' || line.startsWith('zplc sched load'))).toEqual([
      'zplc sys info --json',
      'zplc sys build --json',
      'zplc stop',
      'zplc sched load 40',
    ]);
    expect(shell.sent.filter((line) => line.startsWith('zplc sched data'))).toHaveLength(3);
    expect(shell.sent.filter((line) => line.startsWith('zplc sched data'))[0]).toBe('zplc sched data 000102030405060708090a0b0c0d0e0f');
  });

  test('a board without the scheduler is deployed through the legacy commands', async () => {
    const shell = new Shell();
    shell.scheduler = false;
    await new ShellLink(shell).load(Uint8Array.of(1, 2));
    expect(shell.sent).toContain('zplc load 2');
    expect(shell.sent.some((line) => line.includes('sched'))).toBe(false);
  });

  test('a chunk the device refuses fails the deploy at once, with the text of the device (HIL-001.05)', async () => {
    const shell = new Shell();
    shell.failDataChunks = 1;
    await expect(new ShellLink(shell).load(Uint8Array.of(1, 2))).rejects.toThrow(/chunk refused/);
    expect(shell.sent.filter((line) => line.startsWith('zplc sched data'))).toHaveLength(1);
  });

  test('a chunk that arrives short fails the deploy, although the device answers OK (HIL-001.05)', async () => {
    for (const loseAt of [1, 3]) {
      const shell = new Shell();
      shell.loseAt = loseAt;
      await expect(new ShellLink(shell).load(new Uint8Array(40))).rejects.toThrow(/OK: Received/);
      expect(shell.sent.filter((line) => line.startsWith('zplc sched data'))).toHaveLength(loseAt);
    }
  });

  test('a chunk that gets no answer is sent again, and a third silence fails the deploy', async () => {
    const silent = (misses: number): Shell => {
      const shell = new Shell();
      let left = misses;
      const answer = shell.send.bind(shell);
      shell.send = (line: string) => {
        if (/^zplc sched data/.test(line) && left > 0) {
          left -= 1;
          shell.sent.push(line);
          return Promise.reject(new Error('no "OK:" after data'));
        }
        return answer(line);
      };
      return shell;
    };
    await new ShellLink(silent(2)).load(Uint8Array.of(1, 2));
    await expect(new ShellLink(silent(3)).load(Uint8Array.of(1, 2))).rejects.toThrow(/no "OK:"/);
  });

  test('memory is read from the dump and written a byte at a time', async () => {
    const shell = new Shell();
    const link = new ShellLink(shell);
    await link.poke(0x1000, Uint8Array.of(7, 0, 42));
    expect(shell.sent.filter((line) => line.startsWith('zplc dbg poke'))).toEqual([
      'zplc dbg poke 0x1000 7',
      'zplc dbg poke 0x1001 0',
      'zplc dbg poke 0x1002 42',
    ]);
    expect(Array.from(await link.peek(0x1000, 3))).toEqual([7, 0, 42]);
    expect(Array.from(await link.peek(0x2000, 200))).toHaveLength(200);
  });

  test('forces are set, listed and cleared, and the clock and scan count come from the status', async () => {
    const shell = new Shell();
    const link = new ShellLink(shell);
    await link.force(0, Uint8Array.of(1));
    expect(await link.forces()).toEqual([{ address: 0, size: 1, bytesHex: '01' }]);
    await link.clearForces();
    expect(await link.forces()).toEqual([]);
    expect(await link.status()).toEqual({ state: 'running', uptimeMs: 4200, cycles: 42 });
  });

  test('trace lines reach a listener, and only the ones that are JSON', () => {
    const shell = new Shell();
    const link = new ShellLink(shell);
    const seen: string[] = [];
    const stop = link.onTrace((line) => seen.push(line));
    shell.emit('{"t":"opcode","op":"ADD"}');
    shell.emit('[HAL] something');
    stop();
    shell.emit('{"t":"opcode","op":"SUB"}');
    expect(seen).toEqual(['{"t":"opcode","op":"ADD"}']);
  });

  test('a reply that is an error is an error, with the command that caused it', async () => {
    const shell = new Shell();
    shell.send = (line: string) => Promise.resolve(`${line}\r\nERROR: not allowed\r\nzplc:~$ `);
    await expect(new ShellLink(shell).start()).rejects.toThrow(/zplc start: [\s\S]*not allowed/);
  });
});

describe('reading what a device prints', () => {
  test('the JSON object is found after the echo of the command', () => {
    expect(extractJson('zplc status --json\r\n{"a":{"b":1}}\r\nzplc:~$ ')).toEqual({ a: { b: 1 } });
    expect(() => extractJson('no json here')).toThrow(DeviceCommandError);
  });

  test('a dump that is shorter than asked is an error, not a shorter read', () => {
    expect(Array.from(parseDump('Memory at 0x1000 (2 bytes):\r\n1000: 01 02 \r\n', 2))).toEqual([1, 2]);
    expect(() => parseDump('1000: 01 \r\n', 4)).toThrow(DeviceCommandError);
  });
});

describe('no command takes an error or no answer as done (HIL-001)', () => {
  test('every operation rejects when the transport gives no answer or an error', async () => {
    const operations: Array<[string, (link: ShellLink) => Promise<unknown>]> = [
      ['identity', (link) => link.identity()],
      ['status', (link) => link.status()],
      ['load', (link) => link.load(Uint8Array.of(1, 2))],
      ['start', (link) => link.start()],
      ['reset', (link) => link.reset()],
      ['peek', (link) => link.peek(0, 1)],
      ['poke', (link) => link.poke(0, Uint8Array.of(1))],
      ['force', (link) => link.force(0, Uint8Array.of(1))],
      ['forces', (link) => link.forces()],
      ['setTraceMode', (link) => link.setTraceMode('off')],
    ];
    for (const mode of ['no answer', 'error'] as const) {
      for (const [name, operation] of operations) {
        const transport: ShellTransport = {
          send: () =>
            mode === 'no answer' ? Promise.reject(new Error('no answer')) : Promise.resolve('command\r\nERROR: refused\r\nzplc:~$ '),
          stop: () => Promise.resolve(),
          clearForces: () => Promise.resolve(),
          close: () => Promise.resolve(),
        };
        await expect(operation(new ShellLink(transport)), `${name} ${mode}`).rejects.toThrow();
      }
    }
    for (const name of ['stop', 'clearForces']) {
      const transport: ShellTransport = {
        send: () => Promise.reject(new Error('no answer')),
        stop: () => Promise.reject(new Error('stop was not confirmed')),
        clearForces: () => Promise.reject(new Error('clear_all was not confirmed')),
        close: () => Promise.resolve(),
      };
      const link = new ShellLink(transport);
      await expect(name === 'stop' ? link.stop() : link.clearForces(), name).rejects.toThrow(/not confirmed/);
    }
  });

  test('a force list reply without its items array is an error, not no forces', async () => {
    const shell = new Shell();
    shell.send = (line: string) => Promise.resolve(`${line}\r\n{"count":1}\r\nzplc:~$ `);
    await expect(new ShellLink(shell).forces()).rejects.toThrow(/items/);
  });
});


describe('the force list count is checked with its items', () => {
  test('a count that does not match the number of items is an error', async () => {
    const shell = new Shell();
    shell.send = (line: string) =>
      Promise.resolve(`${line}\r\n{"count":2,"items":[{"addr":0,"size":1,"bytes":"01"}]}\r\nzplc:~$ `);
    await expect(new ShellLink(shell).forces()).rejects.toThrow(/count does not match/);
  });
});
