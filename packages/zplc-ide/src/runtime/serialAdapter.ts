/**
 * @file serialAdapter.ts
 * @brief WebSerial Debug Adapter for ZPLC Runtime
 *
 * This adapter communicates with a ZPLC-enabled Zephyr device via
 * WebSerial. It implements the IDebugAdapter interface and uses
 * the shell commands defined in shell_cmds.c for debugging.
 *
 * v1.3: Added JSON mode support for machine-readable responses,
 *       passthrough mode for terminal, and system info.
 */

import type {
  IDebugAdapter,
  VMInfo,
  RuntimeSnapshot,
  WatchVariable,
  WatchForceEntry,
  DebugAdapterEvents,
  LoadProgramOptions,
  ReadWatchOptions,
} from './debugAdapter';
import { bytesToHex, bytesToValue, getTypeSize } from './debugAdapter';
import { WriteNotSentError } from './sharedByte';
import { LinkError } from './link/deviceLink';
import { assertMemoryAccess, CONTRACT_REGION_SIZES, MemoryAccessError, outputAddress, type RegionSizes } from './memoryAccess';

import { giveUpOn, receivedFor, uploadBytecode } from '../uploader/webserial';
import { parsePeekBytes, groupVariablesForBatchPeek, extractVariableBytes, parseMpeekResponse, buildMpeekArgument } from './peekParser';
import type { MpeekRequest } from './peekParser';
import { debugLog } from '../utils/debugLog';
import { deriveHardwareDebugState } from './debugStatus';
import { parseForcedValues, requireForceCommandConfirmation } from './serialResponses';
import { normalizeSerialRuntimeSnapshot } from './runtimeSnapshot';
import { DeployInterruptedError, StopCancelledError, StopInterruptedError } from './stopErrors';
import { startOver } from './checkedCommand';
import { abortable } from './abortable';

import { SerialDeviceLink } from './serialDeviceLink';
export * from './serialAdapterTypes';

/** The most bytes `zplc dbg peek` gives at once (shell_cmds.c). */
const PEEK_MAX_BYTES = 256;

/** The device, or ZPLC's own check of the memory, said no; not an answer that never came. */
const isRefusal = (error: unknown): boolean =>
  error instanceof MemoryAccessError || error instanceof LinkError || (error instanceof Error && error.message.startsWith('ERROR:'));

/**
 * WebSerial Debug Adapter
 *
 * Implements IDebugAdapter for communicating with real ZPLC hardware.
 */
export class SerialAdapter extends SerialDeviceLink implements IDebugAdapter {
  readonly type = 'serial' as const;

  constructor(onUnexpectedDisconnect?: (adapter: SerialAdapter, message: string) => void) {
    super(onUnexpectedDisconnect as ((adapter: SerialDeviceLink, message: string) => void) | undefined);
  }

  async loadProgram(bytecode: Uint8Array, options?: LoadProgramOptions): Promise<void> {
    if (!this._connected || !this.connection) {
      throw new Error('Not connected');
    }

    try {
      await this.withCommandMutex(
        async (signal) => {
          if (!this.connection?.isConnected) throw new Error('Not connected');
          await uploadBytecode(this.connection, bytecode, undefined, {
            hasSchedulerSupport: this.systemInfoCache?.capabilities.scheduler ?? false,
            trace: options?.trace,
            onStoring: options?.onStoring,
            signal,
          });
        },
        { dangerous: true },
      );
      this.setState('idle');
    } catch (error) {
      if (error instanceof DeployInterruptedError) throw error;
      if (error instanceof StopCancelledError) throw new DeployInterruptedError(true);
      if (error instanceof StopInterruptedError) throw new DeployInterruptedError(true);
      throw error;
    } finally {
      this.events.onForcesMayHaveChanged?.();
    }
  }

  /** Whether the device says that it holds a program; the text shell does not say it. */
  async holdsProgram(): Promise<boolean> {
    return false;
  }

  /** The text shell does not say which program it is either. */
  async heldProgram(): Promise<{ loaded: boolean; size: number; crc32: number } | null> {
    return null;
  }

  // =========================================================================
  // Execution Control
  // =========================================================================

  async start(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendCommand('zplc start').finally(() => this.events.onForcesMayHaveChanged?.());
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    this.setState('running');
  }

  async stop(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendCommand('zplc stop').finally(() => this.events.onForcesMayHaveChanged?.());
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    if (this._state !== 'error') this.setState(/remains faulted/i.test(response) ? 'error' : 'idle');
  }

  async pause(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendDebugCommand('pause');
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    const status = await this.getStatus();
    this.setState(deriveHardwareDebugState(status).vmState);
  }

  async resume(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendDebugCommand('resume');
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    const status = await this.getStatus();
    this.setState(deriveHardwareDebugState(status).vmState);
  }

  async step(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendDebugCommand('step');
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    const status = await this.getStatus();
    const derivedState = deriveHardwareDebugState(status);
    this.setState(derivedState.vmState);

    if (status.vm) {
      this.events.onStepComplete?.(status.vm.pc);
    }
  }

  async reset(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const response = await this.sendCommand('zplc reset').finally(() => this.events.onForcesMayHaveChanged?.());
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }

    this.setState('idle');
  }

  // =========================================================================
  // Memory Access
  // =========================================================================

  /**
   * Send a command and capture ALL output lines before the OK/ERROR terminator.
   * Unlike sendCommand which only returns the terminator line, this returns
   * all intermediate output lines as well.
   */
  private readMemoryDump(command: string): Promise<string[]> {
    return this.withCommandMutex((signal) => this._readMemoryDumpRaw(command, signal));
  }

  private async _readMemoryDumpRaw(command: string, signal?: AbortSignal): Promise<string[]> {
    if (!this.connection?.isConnected) {
      throw new Error('Connection closed');
    }

    const encoder = new TextEncoder();
    const LINE_ENDING = '\r\n';
    const COMMAND_TIMEOUT_MS = 3000;
    const QUIET_PERIOD_MS = 120;
    // eslint-disable-next-line no-control-regex
    const ansiRegex = /\x1b\[[0-9;]*[mK]/g;

    if (this.connection.lineUnknown) {
      await startOver(this.connection, { signal });
      if (this.connection.lineUnknown) throw new Error('Command timeout');
    }
    this.connection._rxBuffer = '';
    if (signal?.aborted) throw new StopInterruptedError();

    await abortable(this.connection.writer.write(encoder.encode(command + LINE_ENDING)), signal);

    const startTime = Date.now();
    let lastActivityAt = startTime;
    let lastBufferSnapshot = '';
    let sawMemoryDump = false;

    while (Date.now() - startTime < COMMAND_TIMEOUT_MS) {
      if (signal?.aborted) throw new StopInterruptedError();
      if (!this.connection) throw new Error('Connection closed');
      const buffer = receivedFor(this.connection, command);
      if (buffer !== lastBufferSnapshot) {
        lastBufferSnapshot = buffer;
        lastActivityAt = Date.now();

        const cleanBuffer = buffer.replace(ansiRegex, '');
        if (cleanBuffer.includes('Memory at 0x')) {
          sawMemoryDump = true;
        }

        // Fast-path terminator for mpeek JSON output
        if (cleanBuffer.includes('{"t":"mpeek"') && cleanBuffer.includes(']}')) {
          this.connection._rxBuffer = '';
          const lines = buffer
            .split(/\r?\n/)
            .map((line) => line.replace(ansiRegex, '').trim())
            .filter((line) => line && !line.startsWith('uart:~$'));
          return lines.filter((line) => line !== command);
        }
      }

      const lines = buffer
        .split(/\r?\n/)
        .map((line) => line.replace(ansiRegex, '').trim())
        .filter((line) => line && !line.startsWith('uart:~$'));

      // DEBUG: Log the lines if it's an mpeek command
      if (command.includes('mpeek') && lines.length > 0 && buffer !== lastBufferSnapshot) {
        debugLog('[mpeek-raw] Current lines:', lines);
      }

      const terminator = lines.find((line) => line.startsWith('OK:') || line.startsWith('ERROR:') || line.startsWith('WARN:'));
      if (terminator) {
        this.connection._rxBuffer = '';
        if (terminator.startsWith('ERROR:')) throw new Error(terminator); // a refused read is not a memory of zeros
        return lines.filter((line) => line !== command && line !== terminator);
      }

      if (sawMemoryDump && Date.now() - lastActivityAt >= QUIET_PERIOD_MS) {
        this.connection._rxBuffer = '';
        return lines.filter((line) => line !== command);
      }

      await new Promise((r) => setTimeout(r, 25));
    }
    if (signal?.aborted) throw new StopInterruptedError();

    giveUpOn(this.connection);
    throw new Error('Command timeout');
  }

  /** The sizes of the regions this device reports (`sys info`), or the contract's until it has been asked. */
  protected regionSizes(): RegionSizes {
    const memory = this.systemInfoCache?.memory;
    return memory
      ? { ipi: memory.ipi_size, opi: memory.opi_size, work: memory.work_size, retain: memory.retain_size }
      : CONTRACT_REGION_SIZES;
  }

  async peek(address: number, length: number): Promise<Uint8Array> {
    if (!this._connected) {
      throw new Error('Not connected');
    }
    assertMemoryAccess(address, length, 'read', this.regionSizes());

    const out = new Uint8Array(length);
    for (let offset = 0; offset < length; offset += PEEK_MAX_BYTES) {
      const size = Math.min(PEEK_MAX_BYTES, length - offset);
      const lines = await this.readMemoryDump(`zplc dbg peek 0x${(address + offset).toString(16)} ${size}`);
      out.set(parsePeekBytes(lines, size, address + offset), offset);
    }
    return out;
  }

  /**
   * Read multiple non-contiguous memory addresses in a single serial round-trip.
   *
   * Sends `zplc dbg mpeek addr:len[,addr:len...]` and parses the firmware's
   * JSON response. This eliminates the per-group serial latency that still
   * exists with the batched `peek` approach when variables span multiple
   * disjoint memory regions.
   *
   * @param requests - Array of {address, size} pairs (max 16 entries, max 256
   *                   total bytes). Any order is fine; the firmware reads them
   *                   independently.
   * @returns Map from absolute address → raw bytes as Uint8Array.
   *          Entries that could not be read are absent from the map.
   */
  async mpeek(requests: MpeekRequest[]): Promise<Map<number, Uint8Array>> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    if (requests.length === 0) {
      return new Map();
    }

    const arg = buildMpeekArgument(requests);
    const lines = await this.readMemoryDump(`zplc dbg mpeek ${arg}`);
    return parseMpeekResponse(lines);
  }

  async poke(address: number, value: number): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }
    assertMemoryAccess(address, 1, 'write', this.regionSizes());

    const response = await this.sendDebugCommand(`poke 0x${address.toString(16)} ${value}`);
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }
  }

  async pokeN(address: number, bytes: Uint8Array): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    assertMemoryAccess(address, bytes.length, 'write', this.regionSizes());

    // Firmware without the framed protocol has no atomic write: one byte at a time, the scan may run between them
    for (let i = 0; i < bytes.length; i++) {
      try {
        await this.poke(address + i, bytes[i]);
      } catch (error) {
        // the byte did not change, and the ones before it did
        if (i > 0 && error instanceof WriteNotSentError) throw new Error(`Only ${i} of ${bytes.length} bytes were written.`);
        throw error;
      }
    }
  }

  async setValue(address: number, bytes: Uint8Array): Promise<void> {
    await this.pokeN(address, bytes);
  }

  async forceValue(address: number, bytes: Uint8Array): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }
    assertMemoryAccess(address, bytes.length, 'force', this.regionSizes());
    await this.changeForces(`force set 0x${address.toString(16)} ${bytesToHex(bytes)}`);
  }

  private async changeForces(subcommand: string): Promise<void> {
    try {
      requireForceCommandConfirmation(await this.sendDebugCommand(subcommand));
    } catch (error) {
      if (error instanceof WriteNotSentError || error instanceof StopCancelledError || error instanceof StopInterruptedError) throw error;
      throw new Error('Force command confirmation failed');
    }
  }

  async clearForcedValue(address: number): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }
    assertMemoryAccess(address, 1, 'force', this.regionSizes());
    await this.changeForces(`force clear 0x${address.toString(16)}`);
  }

  async clearAllForcedValues(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    await this.changeForces('force clear_all');
  }

  /** The signature and count of the list that the last status pass showed, or null before the first. */
  private lastForces: string | null = null;
  private lastForcesCount: number | null = null;

  protected async readForcedValues(): Promise<WatchForceEntry[]> {
    return parseForcedValues(await this.sendJsonCommand('zplc dbg force list'));
  }

  /** Returns whether the count of the answer differs from the last list this adapter knew. */
  protected noteForceCount(count: number): boolean {
    const changed = this.lastForcesCount !== null && count !== this.lastForcesCount;
    this.lastForcesCount = count;
    return changed;
  }

  protected noteForces(entries: WatchForceEntry[], notify: boolean): boolean {
    const signature = entries
      .map((entry) => `${entry.address.toString(16)}=${entry.bytesHex.toUpperCase()}`)
      .sort()
      .join(',');
    const changed = this.lastForces !== null && signature !== this.lastForces;
    this.lastForces = signature;
    this.lastForcesCount = entries.length;
    if (notify && changed) this.events.onForcesMayHaveChanged?.();
    return changed;
  }

  async listForcedValues(): Promise<WatchForceEntry[]> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const entries = await this.readForcedValues();
    this.noteForces(entries, false);
    return entries;
  }

  async getOPI(offset: number): Promise<number> {
    return (await this.peek(outputAddress(offset, this.regionSizes()), 1))[0] ?? 0;
  }

  async setIPI(offset: number, value: number): Promise<void> {
    await this.poke(offset, value);
  }

  // =========================================================================
  // State Inspection
  // =========================================================================

  async getInfo(): Promise<VMInfo> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const status = await this.getStatus();
    return {
      pc: status.vm?.pc ?? 0,
      sp: status.vm?.sp ?? 0,
      halted: deriveHardwareDebugState(status).halted,
      cycles: status.stats.cycles,
      error: status.vm?.error ?? 0,
    };
  }

  async getRuntimeSnapshot(): Promise<RuntimeSnapshot> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    const status = await this.getStatus();
    const forceEntries = await this.readForcedValues();
    this.noteForces(forceEntries, true);
    const snapshot = normalizeSerialRuntimeSnapshot(status, forceEntries);
    this.events.onRuntimeSnapshot?.(snapshot);
    return snapshot;
  }

  async readWatchVariables(variables: WatchVariable[], options?: ReadWatchOptions): Promise<WatchVariable[]> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    if (variables.length === 0) {
      return [];
    }

    // Fast path: use mpeek only when the caller explicitly opts in.
    // This requires firmware compiled with `zplc dbg mpeek` support.
    if (options?.useMpeek) {
      // Build one mpeek request per variable (deduplicated by address).
      // The firmware reads all addresses in a single serial round-trip, so
      // there is no cross-cycle skew regardless of memory region count.
      const seen = new Set<number>();
      const requests: MpeekRequest[] = [];

      for (const v of variables) {
        const size = getTypeSize(v.type, v.maxLength);
        // Deduplicate: two variables at the same address (e.g. bit-addressed
        // BOOLs) share one read; bytes extracted individually via bitOffset.
        if (!seen.has(v.address)) {
          seen.add(v.address);
          requests.push({ address: v.address, size });
        }
      }

      // Cap at 16 entries / 256 total bytes (firmware limits).
      // If the program has more unique addresses, fall back to the group-peek
      // strategy which handles arbitrary counts at the cost of multiple RTTs.
      const MPEEK_MAX_ENTRIES = 16;
      const MPEEK_MAX_BYTES = 256;
      const totalBytes = requests.reduce((sum, r) => sum + r.size, 0);

      if (requests.length <= MPEEK_MAX_ENTRIES && totalBytes <= MPEEK_MAX_BYTES) {
        debugLog(`[mpeek] Sending batch for ${requests.length} addresses, ${totalBytes} bytes`);
        const addrMap = await this.mpeek(requests).catch((error: unknown) => {
          if (isRefusal(error)) return null; // one of them cannot be read: the slow path finds which
          throw error;
        });

        if (addrMap)
          return variables.map((v) => {
            const bytes = addrMap.get(v.address);
            if (bytes === undefined) {
              console.warn(`[mpeek map] Missing bytes for ${v.name} at addr ${v.address}`);
              return v;
            }
            const value = bytesToValue(bytes, v.type, v.bitOffset);
            debugLog(`[mpeek map] var ${v.name} at ${v.address} -> bytes:`, bytes, `value:`, value);
            return { ...v, value };
          });
      } else
        console.warn(
          `[mpeek] Capacity exceeded (entries=${requests.length}/${
            MPEEK_MAX_ENTRIES
          }, bytes=${totalBytes}/${MPEEK_MAX_BYTES}). Falling back to standard peek.`,
        );
      // Falls through to the slow path if mpeek limits are exceeded.
    }

    // Slow-path (default): group variables into contiguous regions (multiple
    // peek round-trips, but handles >16 distinct addresses and works with
    // any firmware version that supports the basic peek command).
    const groups = groupVariablesForBatchPeek(variables);
    const updated = new Map<string, WatchVariable>();

    let failure: unknown;
    let anyRead = false;
    while (groups.length > 0) {
      const group = groups.shift()!;
      let buffer: Uint8Array | null = null;
      try {
        buffer = await this.peek(group.baseAddress, group.span);
        anyRead = true;
      } catch (error) {
        failure = error;
        if (group.variables.length > 1 && isRefusal(error)) {
          // one of them cannot be read: each is asked for by itself, and the others keep their value
          groups.unshift(...group.variables.flatMap((variable) => groupVariablesForBatchPeek([variable])));
          continue;
        }
      }

      for (const v of group.variables) {
        const value = buffer ? bytesToValue(extractVariableBytes(buffer, group.baseAddress, v), v.type, v.bitOffset) : undefined;
        updated.set(v.name, { ...v, value });
      }
    }
    if (!anyRead) throw failure;

    return variables.map((v) => updated.get(v.name) ?? v);
  }

  // =========================================================================
  // GPIO Simulation (not applicable for real hardware)
  // =========================================================================

  async setVirtualInput(channel: number, value: number): Promise<void> {
    // For real hardware, use poke to set IPI values
    await this.poke(channel, value);
  }

  async getVirtualOutput(channel: number): Promise<number> {
    // For real hardware, read OPI values
    return await this.getOPI(channel);
  }

  // =========================================================================
  // Event Handling
  // =========================================================================

  setEventHandlers(events: DebugAdapterEvents): void {
    this.events = events;
  }

  clearEventHandlers(): void {
    this.events = {};
  }

  // =========================================================================
  // Breakpoint Management
  // =========================================================================

  /**
   * Set a breakpoint at a specific program counter address.
   */
  async setBreakpoint(pc: number): Promise<boolean> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    if (this.breakpoints.has(pc)) {
      return false; // Already set
    }

    // Send to hardware
    try {
      const response = await this.sendDebugCommand(`bp add 0x${pc.toString(16)}`);
      if (response.startsWith('ERROR:')) {
        console.warn('Hardware breakpoint error:', response);
        return false;
      }
    } catch (e) {
      // the board does not have it: the editor must not show it as one that stops the program
      if (e instanceof WriteNotSentError || e instanceof StopCancelledError || e instanceof StopInterruptedError) throw e;
      console.warn('Command timeout or not supported:', e);
      return false;
    }

    this.breakpoints.add(pc);
    return true;
  }

  /**
   * Remove a breakpoint at a specific program counter address.
   */
  async removeBreakpoint(pc: number): Promise<boolean> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    if (!this.breakpoints.has(pc)) {
      return false;
    }

    // Send to hardware
    try {
      await this.sendDebugCommand(`bp remove 0x${pc.toString(16)}`);
    } catch (e) {
      // the board still has it
      if (e instanceof WriteNotSentError || e instanceof StopCancelledError || e instanceof StopInterruptedError) throw e;
      // Ignore if not supported
    }

    return this.breakpoints.delete(pc);
  }

  /**
   * Clear all breakpoints.
   */
  async clearBreakpoints(): Promise<void> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    // Send to hardware
    try {
      await this.sendDebugCommand('bp clear');
    } catch (e) {
      // the board still has them
      if (e instanceof WriteNotSentError || e instanceof StopCancelledError || e instanceof StopInterruptedError) throw e;
      // Ignore if not supported
    }

    this.breakpoints.clear();
  }

  /**
   * Get list of currently set breakpoint addresses.
   */
  async getBreakpoints(): Promise<number[]> {
    if (!this._connected) {
      throw new Error('Not connected');
    }

    try {
      const response = (await this.sendJsonCommand('zplc dbg bp list')) as {
        bps?: number[];
        ok?: boolean;
      };

      if (Array.isArray(response.bps)) {
        this.breakpoints = new Set(response.bps);
      }
    } catch {
      // Fall back to local cache only
    }

    return Array.from(this.breakpoints);
  }

  /**
   * Check if a breakpoint is set at a specific address.
   */
  async hasBreakpoint(pc: number): Promise<boolean> {
    return this.breakpoints.has(pc);
  }
}
