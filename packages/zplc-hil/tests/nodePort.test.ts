import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, test } from 'bun:test';

import { NodePort, portNeedsNode, SerialRuntimeError } from '../src/nodePort';

// A pseudo-terminal in the place of the board: it answers in capitals, GONE pulls the cable, and it says when the port was let go.
const BOARD = `
import os, pty, tty
master, slave = pty.openpty()
tty.setraw(slave)
print(os.ttyname(slave), flush=True)
while True:
    try:
        data = os.read(master, 256)
    except OSError:
        break
    if slave is not None:
        os.close(slave)
        slave = None
    if b'GONE' in data:
        raise SystemExit
    os.write(master, data.upper())
print('RELEASED', flush=True)
`;

const started: ChildProcessWithoutNullStreams[] = [];
afterEach(() => {
  for (const child of started.splice(0)) child.kill('SIGKILL');
});

/** Start a program and wait for what it prints. */
function program(
  command: string,
  args: string[],
  detached = false,
): { child: ChildProcessWithoutNullStreams; says(what: RegExp): Promise<string> } {
  const child = spawn(command, args, { stdio: 'pipe', detached });
  started.push(child);
  let text = '';
  child.stdout.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
  child.stderr.on('data', (chunk: Buffer) => (text += chunk.toString('utf8')));
  const says = async (what: RegExp): Promise<string> => {
    const deadline = Date.now() + 15_000;
    for (;;) {
      const found = what.exec(text);
      if (found) return found[0];
      if (Date.now() > deadline) throw new Error(`${command} never said ${what}: ${text}`);
      await Bun.sleep(10);
    }
  };
  return { child, says };
}

function answer(port: NodePort, sent: string, expected: string): Promise<void> {
  return new Promise((resolve, reject) => {
    let text = '';
    port.on('data', (chunk: Buffer) => {
      text += chunk.toString('utf8');
      if (text.includes(expected)) resolve();
    });
    port.on('error', reject);
    port.write(sent, (error) => error && reject(error));
  });
}

test('Bun needs Node to hold the port, except on Windows', () => {
  expect(portNeedsNode('linux', true)).toBe(true);
  expect(portNeedsNode('linux', false)).toBe(false);
  expect(portNeedsNode('darwin', true)).toBe(true);
  expect(portNeedsNode('win32', true)).toBe(false);
});

describe.skipIf(process.platform !== 'linux')('a serial port that Node holds', () => {
  test('passes the bytes both ways and lets go of the port when it closes', async () => {
    const board = program('python3', ['-c', BOARD]);
    const port = await NodePort.open(await board.says(/\/dev\/pts\/\d+/), 115200);
    await answer(port, 'zplc status\r', 'ZPLC STATUS');
    await new Promise<void>((resolve) => {
      port.close(() => resolve());
    });
    expect(port.isOpen).toBe(false);
    await board.says(/RELEASED/);
  }, 30_000);

  test('a cable that comes out is an error, not silence', async () => {
    const board = program('python3', ['-c', BOARD]);
    const port = await NodePort.open(await board.says(/\/dev\/pts\/\d+/), 115200);
    const lost = new Promise<Error>((resolve) => {
      port.on('error', resolve);
    });
    port.write('GONE', () => undefined);
    expect((await lost).message).toMatch(/closed|EIO|I\/O|input\/output/i);
    expect(port.isOpen).toBe(false);
  }, 30_000);

  test('Ctrl+C leaves the port to the program that has to stop the board, and the port goes when that program dies', async () => {
    const board = program('python3', ['-c', BOARD]);
    const path = await board.says(/\/dev\/pts\/\d+/);
    const user = `
      const { NodePort } = await import(${JSON.stringify(fileURLToPath(new URL('../src/nodePort.ts', import.meta.url)))});
      const port = await NodePort.open(${JSON.stringify(path)}, 115200);
      port.on('data', (chunk) => process.stdout.write(chunk));
      process.on('SIGINT', () => port.write('zplc stop\\r', () => undefined));
      port.write('ready', () => undefined);
      setInterval(() => undefined, 1000);
    `;
    const cli = program(process.execPath, ['-e', user], true);
    await cli.says(/READY/);
    process.kill(-cli.child.pid!, 'SIGINT'); // to the whole group, as a terminal does
    await cli.says(/ZPLC STOP/);
    cli.child.kill('SIGKILL');
    await board.says(/RELEASED/);
  }, 60_000);

  test('a bridge that hangs does not keep the program from ending', async () => {
    const board = program('python3', ['-c', BOARD]);
    const port = await NodePort.open(await board.says(/\/dev\/pts\/\d+/), 115200);
    await answer(port, 'ready', 'READY');
    port['bridge'].kill('SIGSTOP');
    const before = Date.now();
    await new Promise<void>((resolve) => {
      port.close(() => resolve());
    });
    expect(Date.now() - before).toBeLessThan(10_000);
    await board.says(/RELEASED/);
  }, 30_000);

  test('says what is missing: Node, or the port', async () => {
    await expect(NodePort.open('/dev/pts/0', 115200, '/nonexistent/node')).rejects.toThrow(/install Node/);
    await expect(NodePort.open('/dev/pts/0', 115200, process.execPath)).rejects.toThrow(/is Bun, and a serial port needs Node/);
    process.env.ZPLC_HIL_FORBID_SERIAL = '1';
    const forbidden = NodePort.open('/dev/pts/0', 115200);
    delete process.env.ZPLC_HIL_FORBID_SERIAL;
    await expect(forbidden).rejects.toThrow(/may not be opened here/);
    const missing = NodePort.open('/dev/zplc-no-such-port', 115200);
    await expect(missing).rejects.toBeInstanceOf(SerialRuntimeError);
    await expect(missing).rejects.toThrow(/No such file.*zplc-no-such-port/);
  }, 30_000);
});
