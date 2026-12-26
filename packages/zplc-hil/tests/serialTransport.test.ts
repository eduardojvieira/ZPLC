import { describe, expect, test } from 'bun:test';

import { CLEAR_LINE, guarded } from '../src/checkedLine';
import { SerialShellTransport } from '../src/serialTransport';
import { ShellLink } from '../src/shellLink';
import { allowed, COMMANDS, SimShell, tokensAndQuote } from './shellSim';
import type { Action } from './shellSim';

/** A port with the shell of the firmware behind it: it echoes what is typed before Enter, and Ctrl+U clears the line. */
class Port {
  readonly ran: string[] = [];
  isOpen = true;
  echo = true;
  damage = (typed: string): string => typed;
  private line = '';
  private listener: (chunk: Buffer) => void = () => undefined;

  on(_event: 'data', listener: (chunk: Buffer) => void): void {
    this.listener = listener;
  }

  write(data: string, callback: (error?: Error | null) => void): void {
    callback();
    let news = '';
    for (const character of this.damage(data)) {
      if (character === '\x15') [this.line, news] = ['', ''];
      else if (character === '\n') continue;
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
    return `OK: ${whole}\r\n`;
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

  test('an echo that was off is turned on, and a stop does not wait for one', async () => {
    const port = new Port();
    port.echo = false;
    const transport = open(port);
    await transport.send('zplc stop', { waitFor: 'OK:' });
    await transport.send(FORCE, { waitFor: 'OK:' });
    expect(port.ran).toEqual(['zplc stop', FORCE]);
  });
});
