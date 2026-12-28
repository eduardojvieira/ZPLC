import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';

/** The bridge gives itself 2 s to close a port that is gone (serialBridge.mjs); one that takes longer is hung. */
const CLOSE_LIMIT_MS = 3000;
const BRIDGE = fileURLToPath(new URL('./serialBridge.mjs', import.meta.url));

export class SerialRuntimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SerialRuntimeError';
  }
}

/** `serialport` opens a port with the libuv of Node. Bun has it only on Windows: elsewhere Node holds the port. */
export function portNeedsNode(platform: NodeJS.Platform = process.platform, inBun = process.versions.bun !== undefined): boolean {
  return platform !== 'win32' && inBun;
}

/** A serial port that a Node process holds (serialBridge.mjs), with the part of a `serialport` port that a transport uses. */
export class NodePort extends EventEmitter {
  isOpen = true;
  private readonly bridge: ChildProcessWithoutNullStreams;

  private constructor(bridge: ChildProcessWithoutNullStreams) {
    super();
    this.bridge = bridge;
    bridge.stdout.on('data', (chunk: Buffer) => this.emit('data', chunk));
  }

  /**
   * Open the port. The bridge runs in a session of its own: Ctrl+C reaches only this process, which still needs the port to
   * stop the board. If this process dies, its end of the pipe goes with it, and the bridge closes the port.
   */
  static open(path: string, baudRate: number, node = 'node'): Promise<NodePort> {
    return new Promise((resolve, reject) => {
      const bridge = spawn(node, [BRIDGE, path, String(baudRate)], { detached: true, stdio: 'pipe' });
      let port: NodePort | undefined;
      let said = '';
      const lost = (error: Error): void => {
        if (!port) reject(error);
        else if (port.isOpen) {
          port.isOpen = false;
          port.emit('error', error);
        }
      };
      bridge.stderr.on('data', (chunk: Buffer) => {
        said += chunk.toString('utf8');
        if (!port && /^OPEN$/m.test(said)) {
          port = new NodePort(bridge);
          resolve(port);
        }
      });
      bridge.stdin.on('error', lost);
      bridge.on('error', () =>
        lost(new SerialRuntimeError(`a serial port is opened with Node here, and "${node}" did not start: install Node and try again`)),
      );
      bridge.on('close', (code, signal) => {
        const reason = /^ERROR (.*)$/m.exec(said)?.[1] ?? `the process that holds the serial port ended (${signal ?? code})`;
        lost(port ? new Error(reason) : new SerialRuntimeError(reason));
      });
    });
  }

  write(data: string, callback: (error?: Error | null) => void): void {
    this.bridge.stdin.write(data, callback);
  }

  close(callback: (error?: Error | null) => void): void {
    this.isOpen = false;
    const hung = setTimeout(() => this.bridge.kill('SIGKILL'), CLOSE_LIMIT_MS);
    this.bridge.once('close', () => {
      clearTimeout(hung);
      callback();
    });
    this.bridge.stdin.end();
  }
}
