import { describe, expect, test } from 'bun:test';

import { CLEAR_LINE, guarded, stripMark, toldAnswer } from '../src/checkedLine';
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
  private line = '';
  private listener: (chunk: Buffer) => void = () => undefined;

  on(_event: 'data', listener: (chunk: Buffer) => void): void {
    this.listener = listener;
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
      else if (character !== '\r') [this.line, news] = [this.line + character, news + character];
      else {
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
    return `${this.answerExtra}OK: ${whole}\r\n`;
  }

  private say(text: string): void {
    queueMicrotask(() => this.listener(Buffer.from(text)));
  }
}

const FAST = { echoMs: 20, syncMs: 20 };
const open = (port: Port) => SerialShellTransport.on(port, FAST);
const damaged = (good: string, bad: string, times: number) => {
  let left = times;
  return (typed: string) => (typed.includes(good) && left-- > 0 ? typed.replace(good, bad) : typed);
};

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
        on(_event: 'data', next: (chunk: Buffer) => void) {
          listener = next;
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
