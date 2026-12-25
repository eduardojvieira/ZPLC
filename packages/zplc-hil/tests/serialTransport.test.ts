import { describe, expect, test } from 'bun:test';

import { SerialShellTransport } from '../src/serialTransport';
import { ShellLink } from '../src/shellLink';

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
    if ((line.split('"').length - 1) % 2 === 1) return 'not terminated: "\r\n';
    if (line === 'shell echo on') this.echo = true;
    if (line === '' || line === 'shell echo on') return '';
    this.ran.push(line);
    return `OK: ${line}\r\n`;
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
      [' 01', ' 81'],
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

  test('when a damaged character is an Enter, it says that a part of the line ran', async () => {
    const port = new Port();
    port.damage = damaged('0x1000', '0x10\r00', 1);
    await expect(open(port).send(FORCE)).rejects.toThrow(/a part of it ran/);
    expect(port.ran).toEqual(['zplc dbg force set 0x10']);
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

  test('an echo that was off is turned on, and a stop does not wait for one', async () => {
    const port = new Port();
    port.echo = false;
    const transport = open(port);
    await transport.send('zplc stop', { waitFor: 'OK:' });
    await transport.send(FORCE, { waitFor: 'OK:' });
    expect(port.ran).toEqual(['zplc stop', FORCE]);
  });
});
