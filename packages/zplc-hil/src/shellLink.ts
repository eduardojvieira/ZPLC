import { told, toldAnswer } from './checkedLine';
import { DeviceCommandError, extractJson, fromHex, parseBuildIdentity, parseDump, parseIdentityText, toHex } from './link';
import type { BuildIdentity, DeviceIdentity, DeviceLink, DeviceStatus, ForceEntry, LinkKind, TraceListener } from './link';

/** The lines of a serial shell: send one, get what the device printed until a marker. */
export interface ShellTransport {
  send(line: string, options?: { waitFor?: string; timeoutMs?: number }): Promise<string>;
  /** Repeat an idempotent command on a clean line until the board confirms it (the serial shell does this with its own mark). */
  stop?(budgetMs?: number): Promise<void>;
  clearForces?(budgetMs?: number): Promise<void>;
  onLine?(listener: (line: string) => void): () => void;
  close(): Promise<void>;
}

const CHUNK_HEX = 32; // 16 bytes a command: what the shell's line buffer takes
const READ_MAX = 128;
// eslint-disable-next-line no-control-regex
const ANSI = /\x1B\[[0-9;]*[A-Za-z]/g;

/**
 * The firmware shell grammar (firmware/app/src/shell_cmds.c) over a transport. This is the control path of the
 * boards today; when the framed protocol of COM-019 is on the device it is one more `DeviceLink`, and nothing above
 * this file changes.
 */
export class ShellLink implements DeviceLink {
  readonly kind: LinkKind;
  private readonly transport: ShellTransport;
  private cached: DeviceIdentity | undefined;

  constructor(transport: ShellTransport, kind: LinkKind = 'serial') {
    this.transport = transport;
    this.kind = kind;
  }

  /** A transport without its own repeated form: try again on a clean line until the board confirms it, or the limit passes. */
  private async retry(command: string): Promise<void> {
    const started = Date.now();
    const deadline = started + 30_000;
    let last: Error | undefined;
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      try {
        await this.run(command, { waitFor: 'OK:', ok: true, timeoutMs: Math.min(1_000, remaining) });
        return;
      } catch (error) {
        last = error as Error;
      }
      const wait = Date.now() - started < 2_000 ? 400 : 2_000;
      const left = deadline - Date.now();
      if (left <= 0) break;
      await new Promise((resolve) => setTimeout(resolve, Math.min(wait, left)));
    }
    throw last ?? new Error(`${told(command)} was not confirmed in 30000 ms`);
  }

  private async run(command: string, options: { waitFor?: string; timeoutMs?: number; ok?: true | string } = {}): Promise<string> {
    const reply = toldAnswer((await this.transport.send(command, options)).replace(ANSI, ''), command);
    const shown = () => toldAnswer(reply, command).trim().slice(0, 200);
    if (/^\s*ERROR:/m.test(reply)) throw new DeviceCommandError(`${told(command)}: ${shown()}`);
    const wanted = options.ok === true ? 'OK:' : options.ok;
    if (wanted && !reply.includes(wanted)) throw new DeviceCommandError(`${told(command)}: no "${wanted}" in ${shown()}`);
    return reply;
  }

  async identity(): Promise<DeviceIdentity> {
    const info = extractJson(await this.run('zplc sys info --json'));
    const text = (key: string): string | undefined => (typeof info[key] === 'string' ? (info[key] as string) : undefined);
    const number = (key: string): number | undefined => (typeof info[key] === 'number' ? (info[key] as number) : undefined);
    const capabilities = info.capabilities as { scheduler?: boolean } | undefined;
    const board = text('board');
    if (!board) throw new DeviceCommandError('the device did not report a board');
    const identity: DeviceIdentity = { board, raw: info, schedulerCommands: capabilities?.scheduler === true };
    const profile = text('board_profile');
    if (profile !== undefined) identity.boardProfile = profile;
    const version = text('zplc_version');
    if (version !== undefined) identity.zplcVersion = version;
    const zephyr = text('zephyr_version');
    if (zephyr !== undefined) identity.zephyrVersion = zephyr;
    const major = number('bytecode_abi_major');
    if (major !== undefined) identity.abiMajor = major;
    const minor = number('bytecode_abi_minor');
    if (minor !== undefined) identity.abiMinor = minor;
    identity.draftCounter = number('draft_counter') ?? null;
    const build = await this.buildIdentity();
    if (build !== undefined) identity.build = build;
    this.cached = identity;
    return identity;
  }

  /** `zplc sys build --json` (REL-023), else the text of `zplc version`; undefined for an image that reports neither. */
  private async buildIdentity(): Promise<BuildIdentity | undefined> {
    try {
      const parsed = parseBuildIdentity(extractJson(await this.run('zplc sys build --json')));
      if (parsed) return parsed;
    } catch {
      // an image without the command answers an error or nothing parseable; the text of `zplc version` is the next try
    }
    try {
      return parseIdentityText(await this.run('zplc version'));
    } catch {
      return undefined;
    }
  }

  async status(): Promise<DeviceStatus> {
    const status = extractJson(await this.run('zplc status --json'));
    const stats = (status.stats ?? {}) as { cycles?: unknown };
    const cycles = typeof stats.cycles === 'number' ? stats.cycles : status.cycles;
    if (typeof status.state !== 'string' || typeof status.uptime_ms !== 'number' || typeof cycles !== 'number') {
      throw new DeviceCommandError('the status reply has no state, uptime and cycle count');
    }
    return { state: status.state, uptimeMs: status.uptime_ms, cycles };
  }

  async load(zplc: Uint8Array): Promise<void> {
    const identity = this.cached ?? (await this.identity());
    const prefix = identity.schedulerCommands ? 'zplc sched' : 'zplc';
    await this.stop();
    const size = zplc.length;
    await this.run(`${prefix} load ${size}`, { waitFor: 'OK:', timeoutMs: 10_000, ok: `OK: Ready to receive ${size} bytes` });
    const hex = toHex(zplc);
    for (let at = 0; at < hex.length; at += CHUNK_HEX) {
      const piece = hex.slice(at, at + CHUNK_HEX);
      const received = (at + piece.length) / 2;
      // Any other count means that something was lost on the way: the board would still hold the program from before, and start that one.
      const ok = received === size ? `OK: Program loaded (${size} bytes)` : `OK: Received ${piece.length / 2} bytes (${received}/${size})`;
      let attempt = 0;
      for (;;) {
        try {
          await this.run(`${prefix} data ${piece}`, { waitFor: 'OK:', timeoutMs: 5_000, ok });
          break;
        } catch (error) {
          // The device answered with a refusal (e.g. the loader's -13): that text is the finding, so it is not retried.
          // Only silence (a transport timeout) is worth another try.
          attempt += 1;
          if (error instanceof DeviceCommandError || attempt >= 3) throw error;
        }
      }
    }
  }

  async start(): Promise<void> {
    await this.run('zplc start', { waitFor: 'OK:', ok: true });
  }

  async stop(): Promise<void> {
    if (this.transport.stop) return this.transport.stop();
    await this.retry('zplc stop');
  }

  async reset(): Promise<void> {
    await this.run('zplc reset', { waitFor: 'OK:', ok: true });
  }

  async peek(address: number, length: number): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    for (let at = 0; at < length; at += READ_MAX) {
      const size = Math.min(READ_MAX, length - at);
      parts.push(parseDump(await this.run(`zplc dbg peek 0x${(address + at).toString(16)} ${size}`), size));
    }
    return Uint8Array.from(parts.flatMap((part) => Array.from(part)));
  }

  async poke(address: number, bytes: Uint8Array): Promise<void> {
    for (const [offset, value] of bytes.entries()) {
      await this.run(`zplc dbg poke 0x${(address + offset).toString(16)} ${value}`, { waitFor: 'OK:', ok: true });
    }
  }

  async force(address: number, bytes: Uint8Array): Promise<void> {
    await this.run(`zplc dbg force set 0x${address.toString(16)} ${toHex(bytes)}`, { waitFor: 'OK:', ok: true });
  }

  async clearForces(): Promise<void> {
    if (this.transport.clearForces) return this.transport.clearForces();
    await this.retry('zplc dbg force clear_all');
  }

  async forces(): Promise<ForceEntry[]> {
    const list = extractJson(await this.run('zplc dbg force list --json'));
    if (!Array.isArray(list.items)) throw new DeviceCommandError('the force list reply has no items array');
    const entries: ForceEntry[] = [];
    for (const item of list.items as unknown[]) {
      if (typeof item !== 'object' || item === null || Array.isArray(item))
        throw new DeviceCommandError('the force list reply has an item that is not an object');
      const { addr, size, bytes } = item as { addr?: unknown; size?: unknown; bytes?: unknown };
      if (
        !Number.isInteger(addr) ||
        !Number.isInteger(size) ||
        typeof addr !== 'number' ||
        typeof size !== 'number' ||
        addr < 0 ||
        size < 1 ||
        typeof bytes !== 'string' ||
        !/^[0-9a-fA-F]*$/.test(bytes) ||
        bytes.length !== size * 2
      )
        throw new DeviceCommandError('the force list reply has an item that is not an address with its bytes');
      entries.push({ address: addr, size, bytesHex: bytes });
    }
    if (typeof list.count === 'number' && list.count !== entries.length)
      throw new DeviceCommandError('the force list reply count does not match its items');
    return entries;
  }

  async setTraceMode(mode: 'off' | 'summary' | 'verbose'): Promise<void> {
    await this.run(`zplc hil mode ${mode}`, { waitFor: 'OK:', ok: true });
  }

  onTrace(listener: TraceListener): () => void {
    return (
      this.transport.onLine?.((line) => {
        if (line.trimStart().startsWith('{')) listener(line);
      }) ?? (() => undefined)
    );
  }

  async close(): Promise<void> {
    await this.transport.close();
  }
}

export { fromHex };
