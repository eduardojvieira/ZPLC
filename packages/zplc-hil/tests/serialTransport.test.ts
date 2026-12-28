import { describe, expect, test } from 'bun:test';

import { CLEAR_LINE, echoState, guarded, markState, stripMark, toldAnswer, waitEcho } from '../src/checkedLine';
import { SerialShellTransport } from '../src/serialTransport';
import { ShellLink } from '../src/shellLink';
import { allowed, COMMANDS, SimShell, tokensAndQuote } from './shellSim';
import type { Action } from './shellSim';

/** A port with the shell of the firmware behind it: it echoes what is typed before Enter, and Ctrl+U clears the line. */
class Port {
  readonly ran: string[] = [];
  readonly writes: string[] = [];
  answerExtra = '';
  reply?: (whole: string) => string | undefined;
  isOpen = true;
  echo = true;
  damage = (typed: string): string => typed;
  logEvery = 0;
  logText = '[SCHED] Scheduler stopped';
  private typedSinceLog = 0;
  private line = '';
  private listener: (chunk: Buffer) => void = () => undefined;
  private errorListener: (error: Error) => void = () => undefined;

  on(event: 'data' | 'error', listener: ((chunk: Buffer) => void) | ((error: Error) => void)): void {
    if (event === 'error') this.errorListener = listener as (error: Error) => void;
    else this.listener = listener as (chunk: Buffer) => void;
  }

  fail(error: Error): void {
    this.errorListener(error);
  }

  write(data: string, callback: (error?: Error | null) => void): void {
    this.writes.push(data);
    callback();
    let news = '';
    for (const character of this.damage(data)) {
      if (character === '\x15') {
        this.line = '';
        news = this.echo ? '\x1b[J' : '';
      } else if (character === '\n') continue;
      else if (character !== '\r') {
        this.line += character;
        news += character;
        this.typedSinceLog += 1;
        if (this.logEvery && this.typedSinceLog >= this.logEvery) {
          news += this.logBlock();
          this.typedSinceLog = 0;
        }
      } else {
        const whole = this.line;
        this.line = '';
        if (this.echo) this.say(news);
        news = '';
        this.say(`\r\n${this.answer(whole)}zplc:~$ `);
      }
    }
    if (news && this.echo) this.say(news);
  }

  close(callback: () => void): void {
    callback();
  }

  private answer(line: string): string {
    const { tokens, quote } = tokensAndQuote(line);
    if (quote) return 'not terminated: "\r\n';
    const whole = tokens.join(' ');
    if (whole === 'shell echo on') this.echo = true;
    if (whole === 'shell echo off') this.echo = false;
    if (whole === '' || whole === 'shell echo on' || whole === 'shell echo off') return '';
    this.ran.push(whole);
    const special = this.reply?.(whole);
    if (special !== undefined) return special;
    if (whole === 'zplc stop') return `${this.answerExtra}OK: Scheduler stopped\r\n`;
    return `${this.answerExtra}OK: ${whole}\r\n`;
  }

  private logBlock(): string {
    const total = 'zplc:~$ '.length + this.line.length;
    let out = '';
    const col = total % 80;
    if (col) out += `\x1b[${col}D`;
    const rows = Math.floor(total / 80);
    if (rows) out += `\x1b[${rows}A`;
    out += `\x1b[J${this.logText}\r\n\x1b[1;32mzplc:~$ \x1b[m`;
    if (this.echo) {
      for (let index = 0; index < this.line.length; index += 1) {
        out += this.line[index]!;
        if ((8 + index + 1) % 80 === 0) out += '\r\n';
      }
    }
    return out;
  }

  /** The answers come as a serial line at 115200 baud brings them: 32 bytes about every 3 ms. */
  slow = false;
  private onItsWay: Buffer[] = [];
  private say(text: string): void {
    if (!this.slow) {
      queueMicrotask(() => this.listener(Buffer.from(text)));
      return;
    }
    const bytes = Buffer.from(text);
    const idle = this.onItsWay.length === 0;
    for (let at = 0; at < bytes.length; at += 32) this.onItsWay.push(bytes.subarray(at, at + 32));
    if (idle && this.onItsWay.length > 0) this.bringNext();
  }

  private bringNext(): void {
    setTimeout(() => {
      this.listener(this.onItsWay.shift()!);
      if (this.onItsWay.length > 0) this.bringNext();
    }, 3);
  }
}

const FAST = { echoMs: 20, syncMs: 20 };
const open = (port: Port) => SerialShellTransport.on(port, FAST);
const damaged = (good: string, bad: string, times: number) => {
  let left = times;
  return (typed: string) => (typed.includes(good) && left-- > 0 ? typed.replace(good, bad) : typed);
};

describe('a pseudo-terminal cannot be opened as a board serial port', () => {
  test('opening /dev/pts fails before a port is opened, and says why', async () => {
    const previous = process.env.ZPLC_HIL_FORBID_SERIAL;
    delete process.env.ZPLC_HIL_FORBID_SERIAL;
    try {
      await expect(SerialShellTransport.open('/dev/pts/9')).rejects.toThrow(/pseudo-terminal/);
    } finally {
      if (previous !== undefined) process.env.ZPLC_HIL_FORBID_SERIAL = previous;
    }
  });
});

describe('the first command of a new connection', () => {
  const STATUS = `{"state":"idle","uptime_ms":1,"stats":{"cycles":1},"tasks":[${'{"id":0,"cycles":1},'.repeat(20)}{"id":1}]}\r\n`;

  test('is read to its end at the speed of a serial line, although a line that clears the shell goes before it', async () => {
    const port = new Port();
    port.slow = true;
    port.reply = () => STATUS;
    const answer = await SerialShellTransport.on(port).send('zplc status --json');
    expect(answer).toContain('{"id":1}]}');
  });
});

describe('a line that names an address or a value runs only when the board has it whole', () => {
  const FORCE = 'zplc dbg force set 0x1000 01';

  test('damaged once, it is typed again and runs once', async () => {
    for (const [good, bad] of [
      ['0x1000', '0x100'],
      ['0x1000', '0x1001'],
      ['01', '81'],
    ] as const) {
      const port = new Port();
      port.damage = damaged(good, bad, 1);
      expect(await open(port).send(FORCE, { waitFor: 'OK:' })).toContain(`OK: ${FORCE}`);
      expect(port.ran).toEqual([FORCE]);
    }
  });

  test('damaged always, it never runs, and nothing waits for the next Enter', async () => {
    const port = new Port();
    port.damage = damaged('0x1000', '0x100', Infinity);
    const link = new ShellLink(open(port));
    await expect(link.force(0x1000, Uint8Array.of(1))).rejects.toThrow(/nothing was run/);
    await link.stop();
    expect(port.ran).toEqual(['zplc stop']);
  });

  test('when a damaged character is an Enter, the open quote runs nothing and the whole line is typed again', async () => {
    const port = new Port();
    port.damage = damaged('0x1000', '0x10\r00', 1);
    expect(await open(port).send(FORCE, { waitFor: 'OK:' })).toContain(`OK: ${FORCE}`);
    expect(port.ran).toEqual([FORCE]);
  });

  test('a secret stays out of every error', async () => {
    for (const command of [
      'zplc config set wifi_pass hunter22',
      'zplc config set mqtt_username hunter22',
      'zplc cert chunk hunter22',
      'wifi connect -s "net" -k 1 -p "hunter22"',
      'wifi connect -s net --psk hunter22',
    ]) {
      const said = async (port: Port, options?: { waitFor?: string; timeoutMs?: number; ok?: string }) => {
        const link = new ShellLink(open(port)) as unknown as { run(command: string, options?: object): Promise<string> };
        const error = await link.run(command, options).then(
          () => new Error('no error'),
          (thrown: Error) => thrown,
        );
        expect(error.message).toContain(command.split(' ')[1]!);
        expect(error.message).not.toContain('hunter');
      };
      const noisy = new Port();
      noisy.damage = damaged('hunter', 'hunte', Infinity);
      await said(noisy);
      await said(new Port(), { waitFor: 'never', timeoutMs: 20 });
      await said(new Port(), { ok: 'OK: something else' });
    }
  });

  test('a secret stays out of the answer of the transport', async () => {
    for (const command of [
      'zplc config set wifi_pass hunter22',
      'zplc config set mqtt_username hunter22',
      'zplc cert chunk hunter22',
      'wifi connect -s "net" -k 1 -p "hunter22"',
      'wifi connect -s net --psk hunter22',
    ]) {
      const answer = await open(new Port()).send(command, { waitFor: 'OK:', timeoutMs: 200 });
      expect(answer).toContain('OK:');
      expect(answer).not.toContain('hunter');
    }
  });

  test('log lines with and without time during typing and start-over leave the line whole', async () => {
    for (const log of ['[SCHED] Scheduler stopped', '[00:00:01.100,000] <inf> zplc: a log']) {
      for (const every of [1, 4, 17]) {
        const port = new Port();
        port.logText = log;
        port.logEvery = every;
        const transport = open(port);
        expect(await transport.send(FORCE, { waitFor: 'OK:' })).toContain(`OK: ${FORCE}`);
        const long = `zplc config set wifi_ssid plant_${'x'.repeat(70)}`;
        expect(await transport.send(long, { waitFor: 'OK:' })).toContain('OK:');
        expect(port.ran).toEqual([FORCE, long]);
      }
    }
  });

  test('a prompt copy after a log is a whole echo, and an escape after it is damage', () => {
    const line = guarded(FORCE);
    const prompt = '\x1b[1;32mzplc:~$ \x1b[m';
    expect(echoState(`\x1b[J${line}`, line)).toBe('match');
    expect(echoState(`${prompt}${line}`, line)).toBe('match');
    expect(echoState(`\x1b[90D\x1b[J[SCHED] stop\r\n${prompt}${line}`, line)).toBe('match');
    expect(echoState(`${prompt}${line}\x1b[1D`, line)).toBe('mismatch');
    expect(echoState(`\x1b[J${line.slice(0, -1)}x`, line)).toBe('mismatch');
  });

  test('a mark settles after its last echo with a raw log before it, and damage needs 50 ms of quiet', async () => {
    const mark = 'zz12"';
    expect(markState('zz12"\r\nnot terminated: "\r\nzplc:~$ ', mark)).toBe('settled');
    expect(
      markState('zz12"\x1b[1D\x1b[J[SCHED] Scheduler stopped\r\n\x1b[1;32mzplc:~$ \x1b[mzz12"\r\nnot terminated: "\r\nzplc:~$ ', mark),
    ).toBe('settled');
    expect(markState('zz12"\r\nOK: done\r\nzplc:~$ ', mark)).toBe('damaged');
    let text = '\x1b[J' + guarded(FORCE).replace(/01" $/, '81" ');
    const line = { text: () => text, clear: () => (text = ''), write: async () => undefined };
    const started = Date.now();
    expect(await waitEcho(line, guarded(FORCE), 300)).toBe(false);
    expect(Date.now() - started).toBeGreaterThanOrEqual(45);
    let late = '\x1b[J' + guarded(FORCE).slice(0, -2);
    const line2 = { text: () => late, clear: () => (late = ''), write: async () => undefined };
    const waiting = waitEcho(line2, guarded(FORCE), 300);
    setTimeout(() => {
      late = `\x1b[1;32mzplc:~$ \x1b[m${guarded(FORCE)}`;
    }, 20);
    expect(await waiting).toBe(true);
  });

  test('every one byte damage of the typed line or its enter never acts on another address or value', () => {
    for (const command of COMMANDS) {
      const line = guarded(command);
      const clean = new SimShell();
      clean.history = ['zplc dbg force set 0x1000 01', 'zz9"'];
      clean.write(CLEAR_LINE + line);
      const cleanEcho = clean.rx;
      clean.rx = '';
      clean.write('\r');
      expect(clean.actions).toHaveLength(1);
      const expected = clean.actions[0]!;
      const parsed = new SimShell();
      parsed.write(line);
      parsed.write('\r');
      expect(parsed.executed[0]).toEqual(clean.executed[0]);
      const stream = CLEAR_LINE + line;
      const mutations: Array<[string, string]> = [];
      const set = (source: string, at: number, value?: number, insert = false): string => {
        if (insert) return source.slice(0, at) + String.fromCharCode(value!) + source.slice(at);
        if (value === undefined) return source.slice(0, at) + source.slice(at + 1);
        return source.slice(0, at) + String.fromCharCode(value) + source.slice(at + 1);
      };
      for (let at = 0; at < stream.length; at += 1) {
        mutations.push([`lost@${at}`, set(stream, at)]);
        for (let value = 0; value < 256; value += 1) mutations.push([`changed@${at}=${value}`, set(stream, at, value)]);
      }
      for (let at = 0; at <= stream.length; at += 1) {
        for (let value = 0; value < 256; value += 1) mutations.push([`added@${at}=${value}`, set(stream, at, value, true)]);
      }
      let seed = 20261226;
      const rand = (): number => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
      const logs = ['[SCHED] Scheduler stopped', '[00:00:01.100,000] <inf> zplc: a log'];
      for (const [what, damaged] of mutations) {
        const shell = new SimShell();
        shell.history = ['zplc dbg force set 0x1000 01', 'zz9"'];
        shell.write(damaged);
        const echo = shell.rx;
        const echoWithoutErase = echo.startsWith('\x1b[J') ? echo.slice(3) : echo;
        if (echo === cleanEcho || echoWithoutErase === cleanEcho.slice(3)) {
          expect(shell.line.map((c) => String.fromCharCode(c)).join('')).toBe(line);
          expect(shell.actions).toEqual([]);
        } else {
          for (const action of shell.actions) expect(allowed(action, expected)).toBe(true);
        }
        const chatty = new SimShell();
        chatty.history = ['zplc dbg force set 0x1000 01', 'zz9"'];
        const at = rand() % (damaged.length + 1);
        chatty.write(damaged.slice(0, at));
        chatty.logLine(logs[rand() % logs.length]!);
        chatty.write(damaged.slice(at));
        if (echoState(chatty.rx, line) === 'match') {
          expect(chatty.line.map((c) => String.fromCharCode(c)).join('')).toBe(line);
          expect(chatty.actions).toEqual([]);
        } else {
          for (const action of chatty.actions) expect(allowed(action, expected)).toBe(true);
        }
      }
      const enters: Array<[string, string]> = [['lost', '']];
      for (let value = 0; value < 256; value += 1) {
        const byte = String.fromCharCode(value);
        enters.push([`changed=${value}`, byte]);
        enters.push([`added-before=${value}`, byte + '\r']);
        enters.push([`added-after=${value}`, '\r' + byte]);
      }
      for (const [what, enter] of enters) {
        const shell = new SimShell();
        shell.history = ['zplc dbg force set 0x1000 01', 'zz9"'];
        shell.write(CLEAR_LINE + line);
        shell.rx = '';
        shell.write(enter);
        for (const action of shell.actions) expect(allowed(action as Action, expected)).toBe(true);
        const chatty = new SimShell();
        chatty.history = ['zplc dbg force set 0x1000 01', 'zz9"'];
        chatty.write(CLEAR_LINE + line);
        chatty.rx = '';
        const at = rand() % (enter.length + 1);
        chatty.write(enter.slice(0, at));
        chatty.logLine(logs[rand() % logs.length]!);
        chatty.write(enter.slice(at));
        for (const action of chatty.actions) expect(allowed(action as Action, expected)).toBe(true);
      }
    }
  });

  test('a secret verdict cut by a log line is hidden, and decoded quoted secrets too', () => {
    const split = toldAnswer('ERROR: bad hunter\r\n[00:00:01.100,000] <inf> x\r\n22\r\n', 'zplc config set wifi_pass hunter22');
    expect(split).toContain('ERROR:');
    expect(split).toContain('hidden');
    expect(split).not.toContain('hunter');
    expect(split).not.toContain('22');
    for (const [value, raw] of [
      ['a\\b', '"a\\b"'],
      ['"', '"\\""'],
      ['\\', '"\\x5c"'],
    ] as const) {
      const command = `zplc config set wifi_pass ${raw}`;
      const said = toldAnswer(`ERROR: bad ${value} here`, command);
      expect(said).toContain('ERROR:');
      expect(said).toContain('hidden');
      expect(said).not.toContain(value);
    }
  });

  test('a secret that arrives after a timeout stays out of the next answer', async () => {
    class DelayedPort extends Port {
      silent = false;
      override write(data: string, callback: (error?: Error | null) => void): void {
        if (data.includes('wifi_pass')) {
          this.silent = true;
          super.write(data, callback);
          return;
        }
        if (this.silent && !data.includes('zplc stop')) {
          callback();
          return;
        }
        super.write(data, callback);
      }
    }
    const port = new DelayedPort();
    const transport = open(port);
    await expect(transport.send('zplc config set wifi_pass hunter22', { waitFor: 'OK:', timeoutMs: 30 })).rejects.toThrow(/not known/);
    port.answerExtra = 'zplc:~$ zplc config set wifi_pass hun\r\n[00:00:01.100,000] <inf> x\r\nter22\r\n';
    const answer = await transport.send('zplc stop', { waitFor: 'OK:', timeoutMs: 200 });
    expect(answer).toContain('hidden');
    expect(answer).not.toContain('hunter');
    expect(answer).not.toContain('hun');
    expect(answer).not.toContain('ter22');
    expect(answer).not.toContain('22');
  });

  test('after a confirmed closing mark healthy reads are untouched', async () => {
    for (const secret of ['zplc config set wifi_pass 0123OK', 'zplc config set wifi_pass 0', 'zplc cert chunk 01']) {
      const port = new Port();
      port.reply = (whole) => {
        if (whole === 'zplc config set wifi_pass 0123OK' || whole === 'zplc config set wifi_pass 0') return 'OK: Config updated\r\n';
        if (whole === 'zplc cert chunk 01') return 'OK: Cert chunk accepted (1/2)\r\n';
        if (whole === 'zplc status --json') return '{"state":"running","stats":{"cycles":7}}\r\n';
        if (whole === 'zplc dbg peek 0x1000 2') return 'Memory at 0x1000 (2 bytes):\r\n1000: 01 14 \r\n';
        if (whole === 'zplc dbg force list --json') return '{"count":0,"items":[]}\r\n';
        return undefined;
      };
      const transport = open(port);
      await transport.send(secret, { waitFor: 'OK:' });
      const status = await transport.send('zplc status --json');
      expect(status).toContain('"cycles":7');
      expect(status).not.toContain('hidden');
      expect(await transport.send('zplc dbg peek 0x1000 2')).toContain('1000: 01 14');
      expect(await transport.send('zplc dbg force list --json')).toContain('"count":0');
    }
  });

  test('onLine gives nothing to its listeners while a secret window is open', async () => {
    const port = new Port();
    port.reply = (whole) =>
      whole === 'zplc config set wifi_pass hunter22' ? 'OK: Config updated\r\n{"t":"ack","secret":"hunter22"}\r\n' : undefined;
    const transport = open(port);
    const heard: string[] = [];
    transport.onLine((line) => heard.push(line));
    await transport.send('zplc config set wifi_pass hunter22', { waitFor: 'OK:' });
    expect(heard.join('\n')).not.toContain('hunter22');
    expect(heard.join('\n')).not.toContain('"secret"');
  });

  test('stripMark removes mark lines and refusal with a log line in each place', () => {
    const log = '[00:00:01.100,000] <inf> zplc: a log line';
    const pieces = ['OK: done', 'zplc:~$ zzz"', 'not terminated: "', 'zplc:~$ '];
    for (let at = 0; at <= pieces.length; at += 1) {
      const text = `${[...pieces.slice(0, at), log, ...pieces.slice(at)].join('\r\n')}\r\n`;
      const cleaned = stripMark(text);
      expect(cleaned).not.toContain('zzz"');
      expect(cleaned).not.toContain('not terminated');
      expect(cleaned).toContain('OK: done');
      expect(cleaned).toContain(log);
    }
  });

  test('a byte over 0x7F is refused before anything is written', async () => {
    const port = new Port();
    await expect(open(port).send('zplc config set hostname "caf\u00e9"', { waitFor: 'OK:', timeoutMs: 50 })).rejects.toThrow(/0x7F/);
    expect(port.writes).toEqual([]);
  });

  test('a checked command whose Enter is swallowed raises unknown outcome', async () => {
    class SwallowsEnter extends Port {
      override write(data: string, callback: (error?: Error | null) => void): void {
        if (data === '\r') {
          callback();
          return;
        }
        super.write(data, callback);
      }
    }
    const port = new SwallowsEnter();
    await expect(open(port).send(FORCE, { waitFor: 'OK:', timeoutMs: 50 })).rejects.toThrow(/not known/);
    expect(port.ran).toEqual([]);
  });

  test('an unchecked answer with a log line in each place carries no mark text', async () => {
    const log = '[00:00:01.100,000] <inf> zplc: a log line';
    const pieces = ['zplc stop', 'OK: Scheduler stopped', 'zplc:~$ zzz"', 'not terminated: "', 'zplc:~$ '];
    for (let at = 0; at <= pieces.length; at += 1) {
      const lines = [...pieces.slice(0, at), log, ...pieces.slice(at)];
      const text = `${lines.join('\r\n')}\r\n`;
      let listener: ((chunk: Buffer) => void) | undefined;
      const rawPort = {
        isOpen: true,
        on(event: 'data' | 'error', next: (value: never) => void) {
          if (event === 'data') listener = next as (chunk: Buffer) => void;
        },
        write(_data: string, callback: (error?: Error | null) => void) {
          callback();
          listener?.(Buffer.from(text, 'latin1'));
        },
        close(callback: (error?: Error | null) => void) {
          callback();
        },
      };
      const transport = SerialShellTransport.on(rawPort as unknown as Port, FAST);
      const answer = await transport.send('zplc stop', { waitFor: 'OK:', timeoutMs: 100 });
      expect(answer).toContain('OK: Scheduler stopped');
      expect(answer).not.toContain('zzz"');
      expect(answer).not.toContain('not terminated');
    }
  });

  test('the double keeps history without repeats and models tab, ctrl+T and ESC swallowing a byte', () => {
    const shell = new SimShell();
    shell.write('zplc dbg poke 0x28 12\r');
    shell.write('zplc dbg force clear 0x1000\r');
    shell.write('zplc dbg force clear 0x1000\r');
    shell.actions = [];
    shell.write('\x15\x10\x10\r');
    expect(shell.actions[0]).toEqual(['poke', 0x28, 12]);
    const tab = new SimShell();
    tab.write('zplc ver\t\r');
    expect(tab.executed[0]).toEqual(['zplc', 'version']);
    const ctrlT = new SimShell();
    ctrlT.write('\x15zplc dbg poke 0x28 12\x14\r');
    expect(ctrlT.actions[0]).toEqual(['poke', 0x28, 12]);
    expect(ctrlT.logs).toBe(false);
    const escaped = new SimShell();
    escaped.write(`${CLEAR_LINE}${guarded('zplc dbg poke 0x28 12')}\x1b\r`);
    expect(escaped.actions).toEqual([]);
  });

  test('after a checked command the closing mark is last and the next command does not start over before', async () => {
    const port = new Port();
    const transport = open(port);
    await transport.send(FORCE, { waitFor: 'OK:' });
    const afterFirst = port.writes.filter((text) => text.includes('zzz')).length;
    await transport.send('zplc dbg force clear 0x1000', { waitFor: 'OK:' });
    expect(afterFirst).toBe(2);
    expect(port.writes.filter((text) => text.includes('zzz')).length).toBe(3);
  });

  test('an echo that was off is turned on, and a stop does not wait for one', async () => {
    const port = new Port();
    port.echo = false;
    const transport = open(port);
    await transport.send('zplc stop', { waitFor: 'OK:' });
    await transport.send(FORCE, { waitFor: 'OK:' });
    expect(port.ran).toEqual(['zplc stop', FORCE]);
  });
});

describe('Stop and the release of the forces are repeated until confirmed', () => {
  test('a damaged Stop is sent again on a clean line, and only the answer after its own mark confirms it', async () => {
    const port = new Port();
    port.reply = (whole) => {
      if (whole === 'zplc stop') return 'OK: Scheduler stopped\r\n';
      if (whole.startsWith('zplc sto')) return 'ERROR: unknown command\r\n';
      return undefined;
    };
    let damaged = 0;
    port.damage = (typed) => {
      if (damaged === 0 && typed.includes('zplc stop')) {
        damaged += 1;
        return typed.replace('zplc stop', 'zplc sto');
      }
      return typed;
    };
    const link = new ShellLink(open(port));
    const started = Date.now();
    await link.stop();
    expect(damaged).toBe(1);
    expect(port.ran.filter((line) => line === 'zplc stop')).toHaveLength(1);
    expect(port.ran).toContain('zplc sto');
    expect(Date.now() - started).toBeLessThan(2500);
  });

  test('Stop gives up within the limit when the board never confirms it', async () => {
    const port = new Port();
    port.reply = () => 'ERROR: unknown command\r\n';
    const transport = open(port);
    const started = Date.now();
    await expect(transport.stop(120)).rejects.toThrow(/not confirmed/);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('a damaged clear_all is sent again until the board says that every force was cleared', async () => {
    const port = new Port();
    port.reply = (whole) => {
      if (whole === 'zplc dbg force clear_all') return 'OK: Cleared all force entries\r\n';
      if (whole.startsWith('zplc dbg force clear_al')) return 'ERROR: unknown command\r\n';
      return undefined;
    };
    let damaged = 0;
    port.damage = (typed) => {
      if (damaged === 0 && typed.includes('zplc dbg force clear_all')) {
        damaged += 1;
        return typed.replace('zplc dbg force clear_all', 'zplc dbg force clear_al');
      }
      return typed;
    };
    const link = new ShellLink(open(port));
    const started = Date.now();
    await link.clearForces();
    expect(damaged).toBe(1);
    expect(port.ran.filter((line) => line === 'zplc dbg force clear_all')).toHaveLength(1);
    expect(port.ran).toContain('zplc dbg force clear_al');
    expect(Date.now() - started).toBeLessThan(2500);
  });
});

describe('a line another program left typed', () => {
  test('is spoiled before the first command, even when echo is off and Ctrl+U is ignored', async () => {
    class LeftoverPort {
      readonly writes: string[] = [];
      readonly ran: string[] = [];
      isOpen = true;
      private line = 'zplc dbg force clear_all ';
      private listener: (chunk: Buffer) => void = () => undefined;
      on(event: 'data' | 'error', listener: ((chunk: Buffer) => void) | ((error: Error) => void)): void {
        if (event === 'data') this.listener = listener as (chunk: Buffer) => void;
      }
      close(callback: () => void): void {
        callback();
      }
      write(data: string, callback: (error?: Error | null) => void): void {
        this.writes.push(data);
        callback();
        let out = '';
        for (const character of data) {
          if (character === '\x15') continue; // echo is off: this shell does not take Ctrl+U
          if (character === '\n') continue;
          if (character !== '\r') {
            this.line += character;
            continue;
          }
          const whole = this.line;
          this.line = '';
          if (whole.includes('"')) out += '\r\nnot terminated: "\r\nzplc:~$ ';
          else if (whole === '' || whole === 'shell echo on') out += '\r\nzplc:~$ ';
          else {
            this.ran.push(whole);
            out += whole === 'zplc sys info --json' ? '\r\n{"board":"rpi_pico"}\r\nzplc:~$ ' : '\r\nERROR: unknown\r\nzplc:~$ ';
          }
        }
        if (out !== '') queueMicrotask(() => this.listener(Buffer.from(out, 'latin1')));
      }
    }
    const port = new LeftoverPort();
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    const answer = await transport.send('zplc sys info --json');
    expect(answer).toContain('"board":"rpi_pico"');
    expect(port.ran).toEqual(['zplc sys info --json']);
  });
});

describe('a port error ends every wait in progress', () => {
  class ErrorPort {
    isOpen = true;
    private onData: (chunk: Buffer) => void = () => undefined;
    private onError: (error: Error) => void = () => undefined;
    on(event: 'data' | 'error', listener: (value: never) => void): void {
      if (event === 'data') this.onData = listener as (chunk: Buffer) => void;
      else this.onError = listener as (error: Error) => void;
    }
    write(_data: string, callback: (error?: Error | null) => void): void {
      callback();
    }
    close(callback: () => void): void {
      callback();
    }
    fail(error: Error): void {
      this.isOpen = false;
      this.onError(error);
    }
    data(text: string): void {
      this.onData(Buffer.from(text));
    }
  }

  test('a read waiting for its answer rejects with the port error at once', async () => {
    const port = new ErrorPort();
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    const waiting = transport.send('zplc status --json', { timeoutMs: 2000 });
    setTimeout(() => port.fail(new Error('the cable is out')), 10);
    const started = Date.now();
    await expect(waiting).rejects.toThrow(/the cable is out/);
    expect(Date.now() - started).toBeLessThan(500);
  });

  test('a checked line waiting for its echo rejects with the port error at once', async () => {
    const port = new ErrorPort();
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    const waiting = transport.send('zplc dbg force set 0x1000 01', { waitFor: 'OK:', timeoutMs: 2000 });
    setTimeout(() => port.fail(new Error('the cable is out')), 10);
    const started = Date.now();
    await expect(waiting).rejects.toThrow(/the cable is out/);
    expect(Date.now() - started).toBeLessThan(500);
  });

  test('Stop waiting for its confirmation rejects with the port error', async () => {
    const port = new ErrorPort();
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    const waiting = transport.stop(2000);
    setTimeout(() => port.fail(new Error('the cable is out')), 10);
    const started = Date.now();
    await expect(waiting).rejects.toThrow(/the cable is out/);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('the tool refuses a serial port on the runtime that crashes in serialport', () => {
  test('on Linux under Bun it says why and ends before opening the port', async () => {
    const { openSerialLink } = await import('../src/index');
    await expect(openSerialLink({ port: '/dev/pts/9', board: 'rpi_pico' })).rejects.toThrow(
      /cannot open a serial port on Linux with Bun.*before it opens the port/,
    );
  });
});

describe('the marks that confirm a repeated command and an unchecked answer', () => {
  class ScriptedPort {
    isOpen = true;
    private dataListener: (chunk: Buffer) => void = () => undefined;
    private errorListener: (error: Error) => void = () => undefined;
    readonly writes: string[] = [];
    reply: (text: string) => void = () => undefined;
    on(event: 'data' | 'error', listener: ((chunk: Buffer) => void) | ((error: Error) => void)): void {
      if (event === 'data') this.dataListener = listener as (chunk: Buffer) => void;
      else this.errorListener = listener as (error: Error) => void;
    }
    write(data: string, callback: (error?: Error | null) => void): void {
      this.writes.push(data);
      callback();
      this.reply(data);
    }
    close(callback: () => void): void {
      callback();
    }
    emit(text: string): void {
      this.dataListener(Buffer.from(text, 'latin1'));
    }
  }

  test('clear_all does not take an answer before the echo of its own mark', async () => {
    const port = new ScriptedPort();
    port.reply = () => {
      queueMicrotask(() => port.emit('OK: Cleared all force entries\r\nzplc:~$ '));
    };
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    await expect(transport.clearForces(120)).rejects.toThrow(/not confirmed/i);
  });

  test('an unchecked answer does not settle before the refusal of its trailing mark', async () => {
    const port = new ScriptedPort();
    port.reply = () => {
      port.emit('zplc status --json\r\n{"state":"running","uptime_ms":1,"stats":{"cycles":1}}\r\nzplc:~$ ');
    };
    const transport = SerialShellTransport.on(port as unknown as Port, FAST);
    let settled = false;
    const waiting = transport.send('zplc status --json', { timeoutMs: 1000 }).then((answer) => {
      settled = true;
      return answer;
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(settled).toBe(false);
    port.emit('not terminated: "\r\nzplc:~$ ');
    expect(await waiting).toContain('"state":"running"');
  });
});
