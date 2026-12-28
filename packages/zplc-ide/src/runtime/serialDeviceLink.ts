/**
 * The serial link to a ZPLC device: connection, polling, the command queue, the device information and the
 * provisioning commands. The debug commands of IDebugAdapter are in serialAdapter.ts (IDE-014: split out of it).
 */

import type { VMState, VMInfo, DebugAdapterEvents } from './debugAdapter';
import { t } from '../i18n';

import type { SerialConnection } from '../uploader/webserial';
import {
  isWebSerialSupported,
  requestPort,
  connect as serialConnect,
  disconnect as serialDisconnect,
  addDataListener,
  removeDataListener,
  giveUpOn,
  receivedFor,
} from '../uploader/webserial';
import type { ZPLCProjectConfig } from '../types';
import { sanitizeUploadTraceCommand, sanitizeUploadTraceText, type UploadTraceCallback } from './uploadTrace';
import { LINE_QUIET_MS, lineMarkState, runChecked, runStop, startOver } from './checkedCommand';
import { abortable } from './abortable';
import { StopCancelledError, StopInterruptedError } from './stopErrors';
import { consumeSerialConsoleChunk, flushSerialConsoleRemainder } from './serialConsole';
import { buildProvisioningCommands } from './provisioningCommands';
import { deriveHardwareDebugState } from './debugStatus';
import { InvalidStatusError, noteUnsupportedIo, parseStatusInfo } from './serialResponses';
import { joinDeviceIo, parseDeviceSystemInfo } from './deviceHandshake';
import { takeJsonReply } from './serialJson';
import { SPOIL_LINE } from './shellText';

const HIDDEN_STATUS_COMMAND = 'zplc status --json';
// eslint-disable-next-line no-control-regex
const ANSI_ESCAPES = /\x1B\[[0-9;]*[A-Za-z]/g;

/** What arrived before the echo of the hidden status command, without the echo of the spoil line before it. */
function beforeStatusEcho(raw: string): string {
  const echoAt = raw.lastIndexOf(HIDDEN_STATUS_COMMAND);
  let kept: string;
  if (echoAt >= 0) kept = raw.slice(0, echoAt);
  else {
    const refusalAt = raw.lastIndexOf('not terminated: "');
    const jsonAt = raw.indexOf('{"state"');
    kept = raw.slice(0, refusalAt >= 0 ? refusalAt : jsonAt >= 0 ? jsonAt : raw.length);
  }
  const spoilAt = kept.lastIndexOf('zzz"');
  // eslint-disable-next-line no-control-regex
  if (spoilAt >= 0) return kept.slice(0, spoilAt).replace(/(?:\x1B\[[0-9;]*[A-Za-z])+$/, '');
  const refusalAt = kept.lastIndexOf('not terminated: "');
  return refusalAt >= 0 ? kept.slice(0, refusalAt) : kept;
}

import {
  COMMAND_TIMEOUT_MS,
  LINE_ENDING,
  commandTimeoutMs,
  type CommunicationMapEntry,
  type CommunicationMapResponse,
  type MqttRuntimeStatus,
  type StatusInfo,
  type SystemInfo,
} from './serialAdapterTypes';

interface CommandJob {
  run: (signal: AbortSignal) => Promise<unknown>;
  dangerous: boolean;
  priority: boolean;
  controller: AbortController;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
  done: boolean;
  holdsSlot: boolean;
}

const STOP_JOB_WAIT_MS = 200;
const CLOSING_MARK_WAIT_MS = 300;

const isMotionCommand = (command: string): boolean => {
  const words = command.trim().toLowerCase().split(/\s+/);
  if (words[0] !== 'zplc') return false;
  if (words[1] === 'start') return true;
  if (words[1] !== 'dbg') return false;
  if (words[2] === 'poke' || words[2] === 'resume' || words[2] === 'step') return true;
  return words[2] === 'force' && ['set', 'clear', 'clear_all'].includes(words[3] ?? '');
};

/**
 * WebSerial Debug Adapter
 *
 * Implements IDebugAdapter for communicating with real ZPLC hardware.
 */
export abstract class SerialDeviceLink {
  readonly type = 'serial' as const;

  /** A command that Stop interrupts on the transport: the framed link rejects its pending request. */
  protected abortTransportCommand(): void {}

  protected connection: SerialConnection | null = null;
  protected port: SerialPort | null = null;
  protected _connected = false;
  protected _state: VMState = 'disconnected';
  protected events: DebugAdapterEvents = {};
  protected pollingInterval: ReturnType<typeof setInterval> | null = null;
  protected _passthroughMode = false;
  protected connectionAttempt = 0;
  protected readonly onUnexpectedDisconnect?: (adapter: SerialDeviceLink, message: string) => void;
  protected systemInfoCache: SystemInfo | null = null;
  protected serialConsoleRemainder = '';
  protected readonly handleLiveSerialChunk = (chunk: string): void => {
    const result = consumeSerialConsoleChunk(this.serialConsoleRemainder, chunk);
    this.serialConsoleRemainder = result.remainder;
    result.lines.forEach((line) => this.events.onSerialData?.(sanitizeUploadTraceText(line)));
  };

  /**
   * Commands run one at a time, in their order. A Stop comes first: it cancels the commands that would start or move
   * something and abort the one in flight, then runs before everything that was waiting.
   */
  private readonly commandQueue: CommandJob[] = [];
  private commandRunning: CommandJob | null = null;
  private abandonTimer: ReturnType<typeof setTimeout> | null = null;
  protected activeCommandCount = 0;

  /** When true, SerialAdapter does NOT start its own polling on connect.
   *  This is used when connectionManager handles polling externally. */
  public disableAutoPolling = false;

  /** How long a connection waits for the first status of the device. */
  handshakeTimeoutMs = COMMAND_TIMEOUT_MS;

  constructor(onUnexpectedDisconnect?: (adapter: SerialDeviceLink, message: string) => void) {
    this.onUnexpectedDisconnect = onUnexpectedDisconnect;
  }

  // Breakpoint state (managed locally, synced to hardware when commands available)
  protected breakpoints: Set<number> = new Set();

  get connected(): boolean {
    return this._connected;
  }

  get state(): VMState {
    return this._state;
  }

  get passthroughMode(): boolean {
    return this._passthroughMode;
  }

  protected setState(newState: VMState): void {
    if (this._state !== newState) {
      this._state = newState;
      this.events.onStateChange?.(newState);
    }
  }

  // =========================================================================
  // Passthrough Mode (for Terminal)
  // =========================================================================

  /**
   * Enable or disable passthrough mode.
   * When enabled, polling is paused and all received data is forwarded
   * to the callback instead of being parsed.
   */
  setPassthroughMode(enabled: boolean): void {
    this._passthroughMode = enabled;

    if (enabled) {
      this.stopPolling();
    } else {
      this.startPolling();
    }
  }

  /**
   * Send raw data in passthrough mode
   */
  async sendRaw(data: string): Promise<void> {
    const connection = this.connection;
    if (!connection || !connection.isConnected) {
      throw new Error('Not connected');
    }
    const encoder = new TextEncoder();
    await this.withCommandMutex(
      async (signal) => {
        if (this.connection !== connection || !connection.isConnected) {
          throw new Error('Not connected');
        }
        await abortable(connection.writer.write(encoder.encode(data)), signal);
      },
      { dangerous: isMotionCommand(data.startsWith(String.fromCharCode(0x15)) ? data.slice(1) : data) },
    );
  }

  /**
   * Get complete, sanitized receive text for passthrough mode.
   * Incomplete chunks remain internal until a line boundary prevents a
   * credential split across serial reads from reaching the terminal.
   */
  getRxBuffer(): string {
    if (this.activeCommandCount > 0) return '';
    const buffer = this.connection?._rxBuffer || '';
    if (!/[\r\n]$/.test(buffer)) return '';
    return sanitizeUploadTraceText(buffer);
  }

  /**
   * Clear the raw receive buffer
   */
  clearRxBuffer(): void {
    if (this.activeCommandCount === 0 && this.connection) {
      this.connection._rxBuffer = '';
    }
  }

  // =========================================================================
  // Connection Management
  // =========================================================================

  protected isCurrentConnection(connection: SerialConnection, attempt: number): boolean {
    return this.connection === connection && this.port === connection.port && this.connectionAttempt === attempt;
  }

  protected async closeLocalConnection(connection: SerialConnection): Promise<void> {
    connection.onReaderTerminated = undefined;
    removeDataListener(connection, this.handleLiveSerialChunk);
    try {
      await serialDisconnect(connection);
    } catch (disconnectError) {
      console.warn('[SerialAdapter] failed to close connection:', disconnectError);
    }
  }

  /** What was wrong with the first status: its field, an answer that is not of ZPLC, or none at all. */
  private handshakeFailure(connection: SerialConnection, cause: unknown): string {
    if (cause instanceof InvalidStatusError) return t('link.status.invalid', { field: cause.field });
    if (connection._rxBuffer !== '') return t('link.status.notZplc');
    return t('link.status.silent', { seconds: Math.ceil(this.handshakeTimeoutMs / 1000) });
  }

  protected async failInitialStatusHandshake(connection: SerialConnection, attempt: number, cause?: unknown): Promise<never> {
    if (!this.isCurrentConnection(connection, attempt)) {
      throw new Error(attempt === this.connectionAttempt ? t('link.status.lost') : 'Connection attempt cancelled');
    }
    const message = this.handshakeFailure(connection, cause);
    await this.closeLocalConnection(connection);
    this.connection = null;
    this.port = null;
    this._connected = false;
    this.setState('disconnected');
    throw new Error(message);
  }

  protected handleUnexpectedReaderTermination(connection: SerialConnection, attempt: number, message: string): void {
    if (!this.isCurrentConnection(connection, attempt)) {
      return;
    }

    this.stopPolling();
    removeDataListener(connection, this.handleLiveSerialChunk);
    this.connection = null;
    this.port = null;
    this._connected = false;
    this.setState('disconnected');
    this.onUnexpectedDisconnect?.(this, message);
    const close = () => {
      void this.closeLocalConnection(connection);
    };
    if (connection._readerTask) {
      void connection._readerTask.then(close, close);
    } else {
      queueMicrotask(close);
    }
  }

  async connect(): Promise<void> {
    if (this._connected) {
      return;
    }

    if (!isWebSerialSupported()) {
      throw new Error('WebSerial is not supported in this browser');
    }

    const attempt = ++this.connectionAttempt;
    const port = await requestPort();
    if (!port) {
      throw new Error('No serial port selected');
    }
    if (attempt !== this.connectionAttempt) {
      throw new Error('Connection attempt cancelled');
    }

    const connection = await serialConnect(port);
    if (attempt !== this.connectionAttempt) {
      await this.closeLocalConnection(connection);
      throw new Error('Connection attempt cancelled');
    }

    this.port = port;
    this.connection = connection;
    this._connected = true;
    this.serialConsoleRemainder = '';
    addDataListener(connection, this.handleLiveSerialChunk);
    connection.onReaderTerminated = (message) => this.handleUnexpectedReaderTermination(connection, attempt, message);

    // A physical port is not a ZPLC session until status validates the runtime.
    try {
      const status = await this.getStatus(this.handshakeTimeoutMs);
      const derivedState = deriveHardwareDebugState(status);
      this.setState(derivedState.vmState);

      if (status.vm) {
        this.events.onInfoUpdate?.({
          pc: status.vm.pc,
          sp: status.vm.sp,
          halted: derivedState.halted,
          cycles: status.stats.cycles,
          error: status.vm.error,
        });
      }
    } catch (error) {
      await this.failInitialStatusHandshake(connection, attempt, error);
    }

    if (!this.isCurrentConnection(connection, attempt)) {
      throw new Error('Connection attempt cancelled');
    }

    // Start polling for state updates (unless externally managed)
    if (!this._passthroughMode && !this.disableAutoPolling) {
      this.startPolling();
    }
  }

  async disconnect(): Promise<void> {
    this.connectionAttempt += 1;
    const connection = this.connection;
    if (!connection) {
      this.port = null;
      this._connected = false;
      this.setState('disconnected');
      return;
    }

    this.stopPolling();
    this._passthroughMode = false;
    flushSerialConsoleRemainder(this.serialConsoleRemainder).forEach((line) => this.events.onSerialData?.(sanitizeUploadTraceText(line)));
    this.serialConsoleRemainder = '';

    connection.onReaderTerminated = undefined;
    removeDataListener(connection, this.handleLiveSerialChunk);

    try {
      await serialDisconnect(connection);
    } finally {
      this.connection = null;
      this.port = null;
      this._connected = false;
      this.setState('disconnected');
    }
  }

  protected startPolling(): void {
    if (this.pollingInterval !== null || this._passthroughMode || this.disableAutoPolling) {
      return;
    }

    // Poll every 200ms for state updates. The poll swallows its own errors, so the timer only starts it.
    const poll = async (): Promise<void> => {
      if (!this._connected || this._passthroughMode) {
        this.stopPolling();
        return;
      }

      try {
        const status = await this.getStatus();
        const derivedState = deriveHardwareDebugState(status);
        const previousState = this._state;
        const info: VMInfo = {
          pc: status.vm?.pc ?? 0,
          sp: status.vm?.sp ?? 0,
          halted: derivedState.halted,
          cycles: status.stats.cycles,
          error: status.vm?.error ?? 0,
        };

        this.setState(derivedState.vmState);

        if (derivedState.vmState === 'paused' && previousState !== 'paused') {
          this.events.onBreakpointHit?.(info.pc);
        }

        this.events.onInfoUpdate?.(info);
      } catch {
        // Ignore polling errors
      }
    };
    this.pollingInterval = setInterval(() => {
      void poll();
    }, 200);
  }

  protected stopPolling(): void {
    if (this.pollingInterval !== null) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  // =========================================================================
  // Command Communication
  // =========================================================================

  /**
   * Send a command that expects a JSON response.
   * Serialized through the command mutex.
   */
  protected sendJsonCommand(command: string, timeoutMs = COMMAND_TIMEOUT_MS): Promise<unknown> {
    return this.withCommandMutex((signal) => this._sendJsonCommandRaw(command, timeoutMs, signal));
  }

  protected async _sendJsonCommandRaw(command: string, timeoutMs = COMMAND_TIMEOUT_MS, signal?: AbortSignal): Promise<unknown> {
    if (!this.connection || !this.connection.isConnected) {
      throw new Error('Not connected');
    }

    const encoder = new TextEncoder();
    // eslint-disable-next-line no-control-regex
    const ansiRegex = /\x1B\[[0-9;]*[a-zA-Z]/g;

    if (this.connection.lineUnknown) {
      await startOver(this.connection, { signal });
      if (this.connection.lineUnknown) throw new Error('Command timeout');
    }

    // Clear buffer before sending
    this.connection._rxBuffer = '';

    // Check connection before write
    if (!this.connection.isConnected) {
      throw new Error('Connection closed');
    }
    if (signal?.aborted) throw new StopInterruptedError();

    // Send command with --json flag
    const fullCommand = `${command} --json`;
    const data = encoder.encode(fullCommand + LINE_ENDING);
    await abortable(this.connection.writer.write(data), signal);

    // Read response with timeout by polling _rxBuffer
    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      if (signal?.aborted) throw new StopInterruptedError();
      if (!this.connection) throw new Error('Connection closed');
      const parsed = takeJsonReply(receivedFor(this.connection, fullCommand).replace(ansiRegex, ''));
      if (parsed !== undefined) {
        this.connection._rxBuffer = ''; // the reply was read whole: what came before it is the echo
        return parsed;
      }

      // Wait a bit before checking again
      await new Promise((r) => setTimeout(r, 50));
    }
    if (signal?.aborted) throw new StopInterruptedError();

    giveUpOn(this.connection);
    throw new Error('Command timeout');
  }

  /** One `zplc dbg trace` command of the board's I/O trace (LRN-024), read-only for the program; see deviceTrace.ts. */
  deviceTraceCommand(command: string): Promise<unknown> {
    return this.sendJsonCommand(command, 3000);
  }

  protected sendCommand(command: string): Promise<string> {
    if (command.trim() === 'zplc stop') {
      return this.withCommandMutex(
        async (signal) => {
          if (!this.connection?.isConnected) throw new Error('Not connected');
          return runStop(this.connection, { signal });
        },
        { priority: true },
      );
    }
    return this.withCommandMutex((signal) => this._sendCommandRaw(command, signal), { dangerous: isMotionCommand(command) });
  }

  protected async _sendCommandRaw(command: string, signal?: AbortSignal): Promise<string> {
    if (!this.connection || !this.connection.isConnected) {
      throw new Error('Not connected');
    }

    const encoder = new TextEncoder();
    // eslint-disable-next-line no-control-regex
    const ansiRegex = /\x1B\[[0-9;]*[a-zA-Z]/g;

    if (this.connection.lineUnknown) {
      await startOver(this.connection, { signal });
      if (this.connection.lineUnknown) throw new Error('Command timeout');
    }

    // Clear buffer before sending
    this.connection._rxBuffer = '';

    // Send command - check again before write in case disconnect happened
    if (!this.connection.isConnected) {
      throw new Error('Connection closed');
    }
    if (signal?.aborted) throw new StopInterruptedError();

    const data = encoder.encode(command + LINE_ENDING);
    await abortable(this.connection.writer.write(data), signal);

    // Read response with timeout by polling _rxBuffer
    const startTime = Date.now();
    const timeoutMs = commandTimeoutMs(command);

    while (Date.now() - startTime < timeoutMs) {
      if (signal?.aborted) throw new StopInterruptedError();
      if (!this.connection) throw new Error('Connection closed'); // the port was lost while the board worked
      // Check buffer for response lines
      const lines = receivedFor(this.connection, command).split(/\r?\n/);

      for (let i = 0; i < lines.length; i++) {
        const cleanLine = lines[i].replace(ansiRegex, '').trim();
        if (cleanLine.startsWith('OK:') || cleanLine.startsWith('ERROR:') || cleanLine.startsWith('WARN:')) {
          // Found a response! Remove processed lines from buffer
          this.connection._rxBuffer = lines.slice(i + 1).join('\n');
          return cleanLine;
        }
      }

      // Wait a bit before checking again
      await new Promise((r) => setTimeout(r, 50));
    }
    if (signal?.aborted) throw new StopInterruptedError();

    giveUpOn(this.connection);
    throw new Error('Command timeout');
  }

  /** `sendCommand` for a command that changes the board and names what it changes: an address, a value, a number (checkedCommand.ts). */
  protected sendCheckedCommand(command: string): Promise<string> {
    return this.withCommandMutex(
      async (signal) => {
        if (!this.connection?.isConnected) throw new Error('Not connected');
        return runChecked(this.connection, command, commandTimeoutMs(command), { signal });
      },
      { dangerous: isMotionCommand(command) },
    );
  }

  /**
   * Best-effort variant of sendCommand: never throws on timeout or connection
   * errors. Returns null on failure. Use only for background/optional commands
   * that must not block or fail an upload (e.g. wifi connect).
   */
  protected async sendCommandBestEffort(command: string): Promise<string | null> {
    try {
      return await this.sendCommand(command);
    } catch (e) {
      console.warn('[serialAdapter] best-effort command failed:', e);
      return null;
    }
  }

  /**
   * Runs `fn` exclusively on the serial port. A job marked priority is a Stop: it goes to the front, cancels the waiting
   * commands that would start or move something, and aborts the command in flight. A command that starts or moves something
   * given while a Stop is unfinished is refused at once.
   */
  protected withCommandMutex<T>(
    fn: (signal: AbortSignal) => Promise<T>,
    options: { dangerous?: boolean; priority?: boolean } = {},
  ): Promise<T> {
    if (options.dangerous === true && this.stopNotFinished()) return Promise.reject(new StopCancelledError());
    return new Promise<T>((resolve, reject) => {
      const job: CommandJob = {
        run: fn,
        dangerous: options.dangerous === true,
        priority: options.priority === true,
        controller: new AbortController(),
        resolve: (value) => resolve(value as T),
        reject,
        done: false,
        holdsSlot: false,
      };
      if (job.priority) {
        this.commandQueue.unshift(job);
        this.interruptForStop();
      } else this.commandQueue.push(job);
      this.pumpCommands();
    });
  }

  private stopNotFinished(): boolean {
    return this.commandRunning?.priority === true || this.commandQueue.some((job) => job.priority);
  }

  /** A command is in flight or waits in the queue: nothing else may be written beside it. */
  protected commandBusy(): boolean {
    return this.commandRunning !== null || this.commandQueue.length > 0;
  }

  private interruptForStop(): void {
    const keep: CommandJob[] = [];
    for (const job of this.commandQueue) {
      if (job.dangerous) {
        job.controller.abort();
        if (!job.done) {
          job.done = true;
          job.reject(new StopCancelledError());
        }
      } else keep.push(job);
    }
    this.commandQueue.splice(0, this.commandQueue.length, ...keep);
    if (this.connection) delete this.connection.lineMark;
    const running = this.commandRunning;
    if (running && !running.priority) {
      running.controller.abort();
      this.abortTransportCommand();
      if (this.abandonTimer === null) {
        this.abandonTimer = setTimeout(() => {
          this.abandonTimer = null;
          const current = this.commandRunning;
          if (current && !current.priority) this.abandonJob(current, new StopInterruptedError());
        }, STOP_JOB_WAIT_MS);
      }
    } else if (running && running.priority) {
      if (this.abandonTimer !== null) {
        clearTimeout(this.abandonTimer);
        this.abandonTimer = null;
      }
      this.abandonJob(running, new StopInterruptedError());
    }
  }

  private abandonJob(job: CommandJob, error: Error): void {
    job.controller.abort();
    if (!job.done) {
      job.done = true;
      job.reject(error);
    }
    this.releaseSlot(job);
  }

  private releaseSlot(job: CommandJob): void {
    if (!job.holdsSlot) return;
    job.holdsSlot = false;
    this.activeCommandCount = Math.max(0, this.activeCommandCount - 1);
    if (this.abandonTimer !== null) {
      clearTimeout(this.abandonTimer);
      this.abandonTimer = null;
    }
    if (this.commandRunning === job) {
      this.commandRunning = null;
      this.pumpCommands();
    }
  }

  private async settleLineMark(signal: AbortSignal): Promise<void> {
    const connection = this.connection;
    if (!connection || connection.lineMark === undefined) return;
    const mark = connection.lineMark;
    const end = Date.now() + CLOSING_MARK_WAIT_MS;
    let last = connection._rxBuffer;
    let changedAt = Date.now();
    let state = lineMarkState(connection, mark);
    while (state !== 'settled') {
      if (signal.aborted) throw new StopInterruptedError();
      const raw = connection._rxBuffer;
      if (raw !== last) {
        last = raw;
        changedAt = Date.now();
      }
      state = lineMarkState(connection, mark);
      if (state === 'settled') break;
      if (connection.isConnected === false) break;
      const now = Date.now();
      if (now >= end || (raw !== '' && now - changedAt >= LINE_QUIET_MS)) break;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    connection._rxBuffer = '';
    delete connection.lineMark;
    connection.lineUnknown = state !== 'settled';
  }

  private pumpCommands(): void {
    if (this.commandRunning) return;
    const job = this.commandQueue.shift();
    if (!job) return;
    this.commandRunning = job;
    job.holdsSlot = true;
    this.activeCommandCount += 1;
    void (async () => {
      try {
        if (!job.priority) await this.settleLineMark(job.controller.signal);
        if (job.controller.signal.aborted) throw new StopInterruptedError();
        const result = await job.run(job.controller.signal);
        if (job.controller.signal.aborted && !job.priority) throw new StopInterruptedError();
        if (!job.done) {
          job.done = true;
          job.resolve(result);
        }
      } catch (error) {
        if (!job.done) {
          job.done = true;
          job.reject(error);
        }
      } finally {
        this.releaseSlot(job);
      }
    })();
  }

  protected async sendDebugCommand(subcommand: string): Promise<string> {
    return this.sendCheckedCommand(`zplc dbg ${subcommand}`);
  }

  // =========================================================================
  // System Information
  // =========================================================================

  /**
   * Get system information from the device (board, version, capabilities)
   */
  async getSystemInfo(): Promise<SystemInfo> {
    try {
      const result = await joinDeviceIo(parseDeviceSystemInfo(await this.sendJsonCommand('zplc sys info')), () =>
        this.sendJsonCommand('zplc sys io', 2000),
      );
      this.systemInfoCache = result;
      return result;
    } catch {
      this.systemInfoCache = null;
      throw new Error('ZPLC_DEVICE_HANDSHAKE_INVALID');
    }
  }

  /**
   * Get detailed status information in JSON format
   */
  async getStatus(timeoutMs = COMMAND_TIMEOUT_MS): Promise<StatusInfo> {
    return noteUnsupportedIo(this, parseStatusInfo(await this.sendJsonCommand('zplc status', timeoutMs)), this.events.onSerialData);
  }

  /** Lets the person's last line settle: its answer (the prompt) came, or a short quiet time passed. */
  private async waitForTerminalAnswer(connection: SerialConnection): Promise<void> {
    const started = Date.now();
    const before = connection._rxBuffer;
    let last = before;
    let changedAt = started;
    while (Date.now() - started < 600 && connection.isConnected) {
      const raw = connection._rxBuffer;
      if (raw !== last) {
        last = raw;
        changedAt = Date.now();
      }
      // eslint-disable-next-line no-control-regex
      const clean = raw.replace(/\x1B\[[0-9;]*[a-zA-Z]/g, '');
      if (raw !== before && /(?:zplc|uart):~\$\s*$/.test(clean)) return;
      if (raw !== before && Date.now() - changedAt >= 150) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  /**
   * Reads the status once after a line of the Terminal, without showing its own command or answer there. It waits for that line to be
   * answered (or a short wait), holds the command slot so nothing is typed beside it, and puts back what the Terminal had received.
   */
  async readStatusAfterTerminalLine(timeoutMs = COMMAND_TIMEOUT_MS): Promise<StatusInfo | null> {
    const connection = this.connection;
    if (!connection || !connection.isConnected) return null;
    await this.waitForTerminalAnswer(connection);
    if (this.connection !== connection || !connection.isConnected) return null;
    try {
      return await this.withCommandMutex(async (signal) => {
        if (this.connection !== connection || !connection.isConnected || connection.lineUnknown) return null;
        const saved = connection._rxBuffer;
        connection._rxBuffer = '';
        let status: StatusInfo | null = null;
        let restored = saved;
        try {
          const encoder = new TextEncoder();
          await abortable(connection.writer.write(new TextEncoder().encode(SPOIL_LINE)), signal);
          await abortable(connection.writer.write(encoder.encode(`${HIDDEN_STATUS_COMMAND}\r\n`)), signal);
          const started = Date.now();
          let raw = '';
          while (Date.now() - started < timeoutMs) {
            if (signal?.aborted) throw new StopInterruptedError();
            if (!connection.isConnected) throw new Error('Connection closed');
            raw = connection._rxBuffer;
            const echoAt = raw.lastIndexOf(HIDDEN_STATUS_COMMAND);
            const reply = echoAt >= 0 ? raw.slice(echoAt + HIDDEN_STATUS_COMMAND.length) : raw;
            const parsed = takeJsonReply(reply.replace(ANSI_ESCAPES, ''));
            if (parsed !== undefined) {
              const info = parseStatusInfo(parsed);
              this.setState(deriveHardwareDebugState(info).vmState);
              status = noteUnsupportedIo(this, info, this.events.onSerialData);
              restored = saved + beforeStatusEcho(raw);
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 25));
          }
          if (status === null) {
            giveUpOn(connection);
            restored = saved + beforeStatusEcho(raw);
          }
        } catch {
          status = null;
          restored = saved + beforeStatusEcho(connection._rxBuffer);
        } finally {
          connection._rxBuffer = restored;
        }
        return status;
      });
    } catch {
      return null;
    }
  }

  async getCommunicationMap(): Promise<CommunicationMapEntry[]> {
    const result = (await this.sendJsonCommand('zplc comm map')) as CommunicationMapResponse;
    return result.entries ?? [];
  }

  async getMqttStatus(): Promise<MqttRuntimeStatus> {
    const result = (await this.sendJsonCommand('zplc mqtt status')) as MqttRuntimeStatus;
    return result;
  }

  async setModbusAddress(index: number, address: number): Promise<void> {
    const response = await this.sendCheckedCommand(`zplc comm set modbus ${index} ${address}`);
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }
    await this.saveRuntimeConfig();
  }

  async clearModbusAddress(index: number): Promise<void> {
    const response = await this.sendCheckedCommand(`zplc comm clear modbus ${index}`);
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }
    await this.saveRuntimeConfig();
  }

  async saveRuntimeConfig(): Promise<void> {
    const response = await this.sendCommand('zplc config save');
    if (response.startsWith('ERROR:')) {
      throw new Error(response);
    }
  }

  // =========================================================================
  // Program Loading
  // =========================================================================

  async provisionProjectConfig(projectConfig: ZPLCProjectConfig, trace?: UploadTraceCallback): Promise<void> {
    if (!this._connected || !this.connection) {
      throw new Error('Not connected');
    }

    const sendConfigCommand = async (command: string): Promise<string> => {
      trace?.({ kind: 'command', message: sanitizeUploadTraceCommand(command) });
      const response = await this.sendCommand(command);
      trace?.({ kind: 'response', message: response });
      return response;
    };

    trace?.({ kind: 'stage', message: t('link.applyingConfig') });
    const commands = buildProvisioningCommands(projectConfig);

    for (const command of commands) {
      await sendConfigCommand(command);
    }
  }

  /**
   * Triggers background network bring-up AFTER the program is loaded.
   * Uses best-effort: never throws, never blocks upload.
   * The board will attempt to connect; result is only logged, not fatal.
   */
  async triggerNetworkBringUp(projectConfig: ZPLCProjectConfig): Promise<void> {
    if (!this._connected || !this.connection) {
      return; // silently skip if disconnected
    }

    const wifiEnabled = projectConfig.network?.wifi?.enabled;
    if (wifiEnabled && projectConfig.network?.wifi?.ssid) {
      const resp = await this.sendCommandBestEffort('zplc wifi connect');
      if (resp === null) {
        console.warn('[serialAdapter] WiFi bring-up timed out (non-fatal)');
      } else if (resp.startsWith('WARN:') || resp.startsWith('ERROR:')) {
        console.warn('[serialAdapter] WiFi bring-up:', resp);
      }
    }
  }
}
