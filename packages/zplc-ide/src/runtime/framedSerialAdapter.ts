/**
 * @file framedSerialAdapter.ts
 * @brief The serial adapter over the framed device link, with the text shell as the older protocol (COM-019 to
 *        COM-025, COM-028, COM-029).
 *
 * It is the SerialAdapter, and where the firmware answers the framed hello it carries the data plane over the
 * link: memory reads, writes that are whole with respect to the scan, forces that end with their session, run
 * control, breakpoints and a checked download; the device pushes its state changes and faults, so this side does
 * not poll for them. A firmware that does not answer the hello is the text shell it always was, and the adapter says
 * so (`firmware`) and what that costs.
 */

import { ZPLC_REPO_VERSION } from '../version';
import { WATCH_FORCE_STATE, type DebugAdapterEvents, type LoadProgramOptions, type VMState, type WatchForceEntry } from './debugAdapter';
import { assertMemoryAccess } from './memoryAccess';
import { SerialAdapter } from './serialAdapter';
import { addDataListener, removeDataListener, type SerialConnection } from '../uploader/webserial';
import { DeviceLink, LinkError, STORING_TIMEOUT_MS, plantReasonName, type LinkEvent } from './link/deviceLink';
import type { PlantBoardPort } from '../plant/board/portTypes';
import { EventRouter, type RouterStatus } from './link/eventRouter';
import { crc32 } from './link/frame';
import { describeFirmware, type FirmwareReport } from './link/firmwareProtocol';
import type { RequestOf, ResponseOf } from './link/messages';
import { ENUMS, EVENT_MASK, type MessageName } from './link/protocol.generated';
import { ShellLineTransport, type ShellConsole } from './link/shellTransport';
import { SPOIL_LINE } from './shellText';
import { t } from '../i18n';
import { DeployInterruptedError, StopCancelledError, StopInterruptedError } from './stopErrors';
import { abortable } from './abortable';
import { STOP_RETRY_MS, STOP_SLOW_AFTER_MS, STOP_SLOW_RETRY_MS, STOP_TIMEOUT_MS } from './serialAdapterTypes';
import { TextStopSender } from './stopText';
import { BoardStillForcesError } from './sharedByte';
import { createBackgroundTimer } from './backgroundTimer';
import type { StatusInfo } from './serialAdapterTypes';
import { normalizeSerialRuntimeSnapshot } from './runtimeSnapshot';
import type { RuntimeSnapshot } from './debugAdapter';

const SESSION_NAME = 'Studio';
/** `error` of a VM that a breakpoint holds: ZPLC_VM_PAUSED of zplc_isa.h. */
const VM_AT_BREAKPOINT = 10;
/** Longer than the 20 ms between two looks of the firmware at its own state (LINK_SERVICE_MS, shell_cmds.c). */
const SETTLE_MS = 60;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function vmStateOf(state: number): VMState {
  if (state === ENUMS.RUN_STATE.RUNNING) return 'running';
  if (state === ENUMS.RUN_STATE.PAUSED) return 'paused';
  if (state === ENUMS.RUN_STATE.FAULT) return 'error';
  return 'idle';
}

const decoder = new TextDecoder('utf-8', { fatal: false });
const hex4 = (value: number) => `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;

export class FramedSerialAdapter extends SerialAdapter {
  /** The device events, as they were pushed: one stream for everything that wants the state of the device. */
  readonly linkEvents = new EventRouter<LinkEvent>();

  private link: DeviceLink | null = null;
  private transport: ShellLineTransport | null = null;
  private stripFrames: ((chunk: string) => void) | null = null;
  private _firmware: FirmwareReport | null = null;
  private localBreakpoints = new Set<number>();
  private signer: ((artifact: Uint8Array) => Promise<Uint8Array>) | null = null;

  /** What the firmware speaks, once the adapter is connected. */
  get firmware(): FirmwareReport | null {
    return this._firmware;
  }

  /** True when the data plane is the framed link. */
  get framed(): boolean {
    return this.link !== null;
  }



  linkStatus(): RouterStatus {
    return this.linkEvents.status();
  }

  /** The signer for a device that accepts only signed programs (COM-026); see link/signing.ts. */
  setProgramSigner(signer: ((artifact: Uint8Array) => Promise<Uint8Array>) | null): void {
    this.signer = signer;
  }

  /** Give the device the public key programs have to be signed with, over the serial link. */
  async provisionSigningKey(publicKey: Uint8Array): Promise<void> {
    if (!this.link) throw new Error('This firmware does not speak the device link, which signed programs need.');
    await this.changing((link) => this.linkRequest(link, 'SIGNING_KEY_SET', { public_key: publicKey }));
    await this.ask((link) => link.hello());
  }

  async clearSigningKey(): Promise<void> {
    if (!this.link) throw new Error('This firmware does not speak the device link, which signed programs need.');
    await this.changing((link) => this.linkRequest(link, 'SIGNING_KEY_CLEAR', {}));
    await this.ask((link) => link.hello());
  }

  override setEventHandlers(events: DebugAdapterEvents): void {
    // the frames of the link are not console text: the terminal does not show hexadecimal
    const onSerialData = events.onSerialData;
    super.setEventHandlers(
      onSerialData === undefined
        ? events
        : {
            ...events,
            onSerialData: (line: string) => {
              if (!/ZF:(?:[0-9a-fA-F]{2})+/.test(line)) onSerialData(line);
            },
          },
    );
  }

  /**
   * How long one request to the device may wait for its answer. Tests on a loaded machine raise it. A request that makes the board work
   * on its flash waits for STORING_TIMEOUT_MS instead.
   */
  linkRequestTimeoutMs = 1200;

  override async connect(): Promise<void> {
    await super.connect();
    await this.negotiate();
  }

  override async disconnect(): Promise<void> {
    this.disposeKeepalive();
    const link = this.link;
    this.link = null;
    if (link) {
      try {
        if (link.session) await Promise.race([link.closeSession(), new Promise((resolve) => setTimeout(resolve, 500))]);
      } catch {
        // the session ends with the link anyway
      }
      await link.close().catch(() => undefined);
    }
    this.releaseTransport();
    this.linkEvents.stop();
    await super.disconnect();
  }

  protected override handleUnexpectedReaderTermination(connection: SerialConnection, attempt: number, message: string): void {
    if (this.isCurrentConnection(connection, attempt)) {
      // a request that waits for its answer fails now, and not when its time is over
      void this.link?.close().catch(() => undefined);
      this.link = null;
      this.releaseTransport();
      this.linkEvents.stop();
    }
    super.handleUnexpectedReaderTermination(connection, attempt, message);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Negotiation (COM-029)

  private releaseTransport(): void {
    this.disposeKeepalive();
    const connection = this.connection;
    if (this.stripFrames && connection) removeDataListener(connection, this.stripFrames);
    this.stripFrames = null;
    this.transport?.close();
    this.transport = null;
  }

  private async negotiate(): Promise<void> {
    const connection = this.connection;
    if (!connection) return;
    const textConsole: ShellConsole = {
      writeText: async (text) => {
        await connection.writer.write(new TextEncoder().encode(text));
      },
      onText: (handler) => {
        addDataListener(connection, handler);
        return () => removeDataListener(connection, handler);
      },
    };
    // a frame the device prints inside other text is taken out of the receive buffer the text commands read
    this.stripFrames = () => {
      connection._rxBuffer = ShellLineTransport.withoutFrames(connection._rxBuffer);
    };
    addDataListener(connection, this.stripFrames);
    const transport = new ShellLineTransport(textConsole);
    const link = new DeviceLink(transport, { requestTimeoutMs: this.linkRequestTimeoutMs });

    let hello = null;
    for (let attempt = 0; attempt < 3 && hello === null; attempt += 1) {
      if (attempt > 0) {
        // A damaged hello leaves its line on the shell: clear it before the next one.
        await connection.writer.write(new TextEncoder().encode(SPOIL_LINE)).catch(() => undefined);
        await sleep(20);
        if (!connection.isConnected) break;
      }
      try {
        hello = await this.withCommandMutex(() => link.hello());
      } catch {
        hello = null;
      }
    }
    let systemInfo = null;
    try {
      systemInfo = await this.getSystemInfo();
    } catch {
      systemInfo = null;
    }
    this._firmware = describeFirmware({ studioVersion: ZPLC_REPO_VERSION, hello, systemInfo });

    if (hello === null) {
      await link.close().catch(() => undefined);
      this.releaseTransport();
      this.linkEvents.usePollingLabel();
      return;
    }
    this.link = link;
    this.transport = transport;
    link.onEvent((event) => this.handleLinkEvent(event));
    try {
      await this.withCommandMutex(() =>
        this.linkRequest(link, 'EVENTS_SET', {
          mask:
            EVENT_MASK.STATUS |
            EVENT_MASK.FAULT |
            EVENT_MASK.BREAKPOINT |
            EVENT_MASK.FORCE |
            EVENT_MASK.LOG |
            // listening for the end of the plant I/O mode does not enter it (LNK-008)
            (link.has('PLANT') ? EVENT_MASK.PLANT : 0),
        }),
      );
      this.linkEvents.useEvents();
    } catch {
      this.linkEvents.usePollingLabel();
    }
    this.stopPolling(); // the device says when its state changes: this adapter does not ask
  }

  private toldBreakpoint: number | null = null;

  private tellBreakpoint(pc: number): void {
    if (this.toldBreakpoint === pc) return;
    this.toldBreakpoint = pc;
    this.events.onBreakpointHit?.(pc);
  }

  /** A breakpoint in a program of one task pauses the whole runtime, and the firmware then sends its state and no EVT_BREAKPOINT. */
  private async tellWhereItStopped(): Promise<void> {
    const info = await this.getInfo().catch(() => null);
    if (info?.error === VM_AT_BREAKPOINT && this._state === 'paused') this.tellBreakpoint(info.pc);
  }

  private handleLinkEvent(event: LinkEvent): void {
    this.linkEvents.push(event);
    switch (event.name) {
      case 'EVT_STATUS':
        this.statusEvents += 1;
        this.setState(vmStateOf((event.values as { state: number }).state));
        if (this._state === 'paused') void this.tellWhereItStopped();
        else this.toldBreakpoint = null;
        break;
      case 'EVT_BREAKPOINT':
        this.tellBreakpoint((event.values as { pc: number }).pc);
        break;
      case 'EVT_FAULT':
        this.events.onError?.('The runtime latched a fault.');
        break;
      case 'EVT_LOG': {
        const text = decoder.decode((event.values as { text: Uint8Array }).text);
        this.events.onSerialData?.(text);
        break;
      }
      case 'EVT_FORCE':
        this.noteForceCount((event.values as { forces: number }).forces);
        this.events.onForcesMayHaveChanged?.();
        break;
      case 'EVT_SESSION_END':
        this.events.onForcesMayHaveChanged?.();
        this.scheduleKeepalive();
        break;
      case 'EVT_DROPPED':
        this.linkEvents.noteLostByDevice((event.values as { count: number }).count);
        break;
      default:
        break;
    }
  }

  // -------------------------------------------------------------------------------------------------------------
  // Requests

  protected override abortTransportCommand(): void {
    this.link?.abortPending(new StopInterruptedError());
  }

  /** How long the session of the device may go without a request of this link: less than its 30 s idle end. */
  sessionKeepaliveMs = 10_000;
  private lastRequestAt = 0;
  private readonly keepaliveTimer = createBackgroundTimer();

  private stopKeepalive(): void {
    this.keepaliveTimer.cancel();
  }

  private disposeKeepalive(): void {
    this.keepaliveTimer.dispose();
  }

  private scheduleKeepalive(): void {
    this.stopKeepalive();
    if (!this.link || this.link.session === null) return;
    const wait = Math.max(0, this.sessionKeepaliveMs - (Date.now() - this.lastRequestAt));
    this.keepaliveTimer.schedule(wait, () => {
      void this.sendKeepalive();
    });
  }

  private async sendKeepalive(): Promise<void> {
    const link = this.link;
    if (!link || link.session === null) return;
    if (this.commandBusy()) {
      this.keepaliveTimer.schedule(200, () => {
        void this.sendKeepalive();
      });
      return;
    }
    if (Date.now() - this.lastRequestAt < this.sessionKeepaliveMs) {
      this.scheduleKeepalive();
      return;
    }
    try {
      await this.ask((current) => this.linkRequest(current, 'KEEPALIVE', {}));
    } catch (error) {
      // The answer that says the session is gone has already cleared the session (DeviceLink.request).
      if (error instanceof LinkError && (error.errorName === 'NO_SESSION' || error.errorName === 'AUTH_REQUIRED'))
        this.events.onForcesMayHaveChanged?.();
    } finally {
      this.scheduleKeepalive();
    }
  }

  private async linkRequest<N extends MessageName>(
    link: DeviceLink,
    name: N,
    values: RequestOf<N>,
    options?: { signWith?: Uint8Array; timeoutMs?: number },
  ): Promise<ResponseOf<N>> {
    this.lastRequestAt = Date.now();
    this.scheduleKeepalive();
    try {
      return await link.request(name, values, options);
    } finally {
      this.lastRequestAt = Date.now();
      this.scheduleKeepalive();
    }
  }

  private async ask<R>(run: (link: DeviceLink) => Promise<R>, options: { dangerous?: boolean; priority?: boolean } = {}): Promise<R> {
    const link = this.link;
    if (!link) throw new Error('Not connected');
    return this.withCommandMutex(() => run(link), options);
  }

  private async ensureSession(
    link: DeviceLink,
    options: { skipForceLook?: boolean; emptiesForces?: boolean } = {},
  ): Promise<void> {
    if (link.session !== null) return;
    if (!options.skipForceLook && !options.emptiesForces) {
      const listed = await this.linkRequest(link, 'FORCE_LIST', {});
      if (listed.count > 0) {
        const message = t(
          listed.count === 1 ? 'refusal.board.forcesStillHeld.one' : 'refusal.board.forcesStillHeld.other',
          { count: listed.count },
        );
        throw new BoardStillForcesError(listed.count, message);
      }
    }
    try {
      await link.openSession({ name: SESSION_NAME });
      this.lastRequestAt = Date.now();
      this.scheduleKeepalive();
      this.events.onForcesMayHaveChanged?.();
    } catch (error) {
      if (error instanceof LinkError && error.errorName === 'SESSION_BUSY') {
        throw new Error('The device is in use by another session. Close it, or wait until it times out, and try again.');
      }
      throw error;
    }
  }

  /** A request that changes the device needs a session; Studio opens it when it first needs one, and again after it ended. */
  private async changing<R>(
    run: (link: DeviceLink) => Promise<R>,
    options: { dangerous?: boolean; priority?: boolean; emptiesForces?: boolean } = {},
  ): Promise<R> {
    return this.ask(async (link) => {
      await this.ensureSession(link, { emptiesForces: options.emptiesForces === true });
      return run(link);
    }, options);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Plant I/O mode (LNK-012): the calls of the single link owner, through the same discipline as every request

  plantBoardPort(): PlantBoardPort {
    return {
      supported: () => this.link !== null && this.link.has('PLANT'),
      enter: (request) => this.changing((link) => link.plantEnter(request)),
      frame: (plantId, seq, values) => this.changing((link) => link.plantFrame(plantId, seq, values)),
      exit: () => this.changing((link) => link.plantExit()),
      mirror: (on) => this.changing((link) => link.plantMirror(on)),
      onExit: (listener) =>
        this.linkEvents.subscribe((event) => {
          if (event.name !== 'EVT_PLANT_EXIT') return;
          const values = event.values as { reason: number; frames: number };
          listener({ reason: plantReasonName(values.reason), frames: values.frames });
        }),
    };
  }

  // -------------------------------------------------------------------------------------------------------------
  // Memory (COM-023, COM-024)

  override async peek(address: number, length: number): Promise<Uint8Array> {
    if (!this.link) return super.peek(address, length);
    if (!this._connected) throw new Error('Not connected');
    assertMemoryAccess(address, length, 'read', this.regionSizes());
    const chunk = Math.max(1, (this.link.info?.maxPayload ?? 512) - 1);
    const out = new Uint8Array(length);
    for (let offset = 0; offset < length; offset += chunk) {
      const size = Math.min(chunk, length - offset);
      const answer = await this.ask((link) => this.linkRequest(link, 'MEM_READ', { address: address + offset, length: size }));
      out.set(answer.data, offset);
    }
    return out;
  }

  override async poke(address: number, value: number): Promise<void> {
    if (!this.link) return super.poke(address, value);
    await this.pokeN(address, new Uint8Array([value & 0xff]));
  }

  override async pokeN(address: number, bytes: Uint8Array): Promise<void> {
    if (!this.link) return super.pokeN(address, bytes);
    if (!this._connected) throw new Error('Not connected');
    assertMemoryAccess(address, bytes.length, 'write', this.regionSizes());
    const largest = (this.link.info?.maxPayload ?? 512) - 2;
    if (bytes.length > largest) {
      // Two writes are not one: a value that does not fit a frame is refused, not split.
      throw new Error(
        `A value of ${bytes.length} bytes at ${hex4(address)} does not fit one frame (${largest} bytes). ` +
          'ZPLC does not write it in parts: the scan could run between them.',
      );
    }
    await this.changing((link) => this.linkRequest(link, 'MEM_WRITE', { address, data: bytes }), { dangerous: true });
  }

  override async forceValue(address: number, bytes: Uint8Array): Promise<void> {
    if (!this.link) return super.forceValue(address, bytes);
    if (!this._connected) throw new Error('Not connected');
    assertMemoryAccess(address, bytes.length, 'force', this.regionSizes());
    await this.changing((link) => this.linkRequest(link, 'FORCE_SET', { address, data: bytes }), { dangerous: true });
  }

  override async clearForcedValue(address: number): Promise<void> {
    if (!this.link) return super.clearForcedValue(address);
    if (!this._connected) throw new Error('Not connected');
    assertMemoryAccess(address, 1, 'force', this.regionSizes());
    await this.changing((link) => this.linkRequest(link, 'FORCE_CLEAR', { address }), { dangerous: true });
  }

  override async clearAllForcedValues(): Promise<void> {
    if (!this.link) return super.clearAllForcedValues();
    await this.changing((link) => this.linkRequest(link, 'FORCE_CLEAR_ALL', {}), { dangerous: true, emptiesForces: true });
  }

  protected override async readForcedValues(): Promise<WatchForceEntry[]> {
    if (!this.link) return super.readForcedValues();
    const answer = await this.ask((current) => this.linkRequest(current, 'FORCE_LIST', {}));
    const entries: WatchForceEntry[] = [];
    const view = new DataView(answer.entries.buffer, answer.entries.byteOffset, answer.entries.byteLength);
    let offset = 0;
    while (offset + 4 <= answer.entries.length) {
      const address = view.getUint16(offset, true);
      const size = view.getUint16(offset + 2, true);
      if (offset + 4 + size > answer.entries.length) break;
      const data = answer.entries.subarray(offset + 4, offset + 4 + size);
      entries.push({
        path: hex4(address),
        address,
        size,
        type: size === 1 ? 'BYTE' : size === 2 ? 'WORD' : 'DWORD',
        bytesHex: Array.from(data, (byte) => byte.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase(),
        state: WATCH_FORCE_STATE.FORCED,
      });
      offset += 4 + size;
    }
    return entries;
  }

  override async getRuntimeSnapshot(): Promise<RuntimeSnapshot> {
    if (!this.link) return super.getRuntimeSnapshot();
    if (!this._connected) throw new Error('Not connected');
    const answer = await this.ask((link) => this.linkRequest(link, 'STATUS', {}));
    const countChanged = this.noteForceCount(answer.forces);
    const forceEntries = await this.readForcedValues();
    const listChanged = this.noteForces(forceEntries, false);
    if (countChanged || listChanged) this.events.onForcesMayHaveChanged?.();
    const status: StatusInfo = {
      state: vmStateOf(answer.state),
      uptime_ms: answer.uptime_ms,
      stats: { cycles: answer.cycles, overruns: answer.overruns, program_size: answer.program_size },
      ...(answer.fault !== 0 ? { fault: { reason: 'unknown', task_id: null } } : {}),
    };
    const snapshot = normalizeSerialRuntimeSnapshot(status, forceEntries);
    this.events.onRuntimeSnapshot?.(snapshot);
    return snapshot;
  }

  override async setIPI(offset: number, value: number): Promise<void> {
    if (!this.link) return super.setIPI(offset, value);
    await this.poke(offset, value);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Run control

  /** The state changes that the device pushed; `control` compares it across a request. */
  private statusEvents = 0;

  private async control(name: 'RUN' | 'STOP' | 'PAUSE' | 'RESUME' | 'STEP' | 'RESET'): Promise<void> {
    const eventsBefore = this.statusEvents;
    const goesOn = name === 'RUN' || name === 'RESUME';
    if (goesOn) this.toldBreakpoint = null;
    // an answer that is an error, or that does not come, does not say that the board did nothing
    const answer = await this.changing((link) => this.linkRequest(link, name, {}), {
      dangerous: name === 'RUN' || name === 'RESUME' || name === 'STEP',
      emptiesForces: name === 'RESET',
    }).finally(() => {
      if (name === 'RUN' || name === 'STOP' || name === 'RESET') this.events.onForcesMayHaveChanged?.();
    });
    // A program that faults or stops in its first scan says so before this reply is read: that event is newer than the `running` in it.
    if (goesOn && this.statusEvents !== eventsBefore) return;
    this.setState(vmStateOf(answer.state));
    if (!goesOn || answer.state !== ENUMS.RUN_STATE.RUNNING) return;
    // Paused, running and paused again between two looks of the firmware is no change to it, and no event comes: ask once, after a look.
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    if (this.statusEvents !== eventsBefore) return;
    const now = await this.ask((link) => this.linkRequest(link, 'STATUS', {})).catch(() => null);
    if (now === null || this.statusEvents !== eventsBefore) return;
    this.setState(vmStateOf(now.state));
    if (now.state === ENUMS.RUN_STATE.PAUSED) await this.tellWhereItStopped();
  }

  override async start(): Promise<void> {
    if (!this.link) return super.start();
    await this.control('RUN');
  }

  override async stop(): Promise<void> {
    if (!this.link) return super.stop();
    await this.withCommandMutex(
      async (signal) => {
        try {
          const link = this.link;
          const connection = this.connection;
          if (!link || !connection) throw new Error('Not connected');
          const started = Date.now();
          const deadline = started + STOP_TIMEOUT_MS;
          const text = new TextStopSender(connection, started, { signal, firstDelayMs: STOP_RETRY_MS });
          let lastFrameSent = 0;
          let framePending = false;
          let frameConfirmed: number | null = null;
          let busyError: Error | null = null;
          let opening: Promise<void> | null = null;
          let lastOpenAt = 0;
          const intervalAt = (now: number) => (now - started < STOP_SLOW_AFTER_MS ? STOP_RETRY_MS : STOP_SLOW_RETRY_MS);
          const openSession = (now: number) => {
            if (busyError !== null || link.session !== null || opening !== null) return;
            if (lastOpenAt !== 0 && now - lastOpenAt < intervalAt(now)) return;
            lastOpenAt = now;
            opening = this.ensureSession(link, { skipForceLook: true })
              .catch((error: unknown) => {
                if (error instanceof Error && error.message.includes('another session')) busyError = error;
              })
              .finally(() => {
                opening = null;
              });
          };
          const sendFrame = (timeoutMs: number) => {
            if (link.session === null || framePending) return;
            framePending = true;
            lastFrameSent = Date.now();
            void this.linkRequest(link, 'STOP', {}, { timeoutMs }).then(
              (answer) => {
                framePending = false;
                if (answer.state !== ENUMS.RUN_STATE.RUNNING) frameConfirmed = answer.state;
              },
              (error: unknown) => {
                framePending = false;
                if (error instanceof LinkError && error.errorName === 'NO_SESSION') return;
                if (error instanceof LinkError && error.errorName === 'SESSION_BUSY')
                  busyError = new Error('The device is in use by another session. Close it, or wait until it times out, and try again.');
              },
            );
          };
          const finish = () => {
            if (signal.aborted) return;
            link.abortPending(new Error('Stop confirmed'));
            connection._rxBuffer = '';
            connection.lineUnknown = false;
          };
          try {
            while (Date.now() < deadline) {
              if (signal.aborted) throw new StopInterruptedError();
              if (frameConfirmed !== null) {
                this.setState(vmStateOf(frameConfirmed));
                finish();
                return;
              }
              const now = Date.now();
              const interval = intervalAt(now);
              if (link.session === null) {
                text.permit(now);
                openSession(now);
              }
              const textAnswer = text.poll(now, true);
              if (textAnswer !== undefined) {
                if (/remains faulted/i.test(textAnswer)) this.setState('error');
                else if (this._state !== 'error') this.setState('idle');
                finish();
                return;
              }
              if (link.session !== null && !framePending && (lastFrameSent === 0 || now - lastFrameSent >= interval)) {
                sendFrame(interval);
              }
              await sleep(10);
            }
            if (signal.aborted) throw new StopInterruptedError();
            finish();
            if (busyError !== null) throw busyError;
            throw new Error('Command timeout');
          } catch (error) {
            finish();
            throw error;
          }
        } finally {
          if (!signal.aborted) this.events.onForcesMayHaveChanged?.();
        }
      },
      { priority: true },
    );
  }

  override async pause(): Promise<void> {
    if (!this.link) return super.pause();
    await this.control('PAUSE');
  }

  override async resume(): Promise<void> {
    if (!this.link) return super.resume();
    await this.control('RESUME');
  }

  override async step(): Promise<void> {
    if (!this.link) return super.step();
    await this.control('STEP');
    // The device tells a change of its state, and after a step it is paused as before: where it stopped is asked for.
    this.events.onStepComplete?.((await this.getInfo()).pc);
  }

  override async reset(): Promise<void> {
    if (!this.link) return super.reset();
    await this.control('RESET');
  }

  // -------------------------------------------------------------------------------------------------------------
  // Breakpoints

  override async setBreakpoint(pc: number): Promise<boolean> {
    if (!this.link) return super.setBreakpoint(pc);
    if (this.localBreakpoints.has(pc)) return false;
    try {
      await this.changing((link) => this.linkRequest(link, 'BP_ADD', { pc }));
    } catch {
      return false;
    }
    this.localBreakpoints.add(pc);
    return true;
  }

  override async removeBreakpoint(pc: number): Promise<boolean> {
    if (!this.link) return super.removeBreakpoint(pc);
    if (!this.localBreakpoints.has(pc)) return false;
    try {
      await this.changing((link) => this.linkRequest(link, 'BP_REMOVE', { pc }));
    } catch {
      return false;
    }
    return this.localBreakpoints.delete(pc);
  }

  override async clearBreakpoints(): Promise<void> {
    if (!this.link) return super.clearBreakpoints();
    await this.changing((link) => this.linkRequest(link, 'BP_CLEAR', {}));
    this.localBreakpoints.clear();
  }

  override async getBreakpoints(): Promise<number[]> {
    if (!this.link) return super.getBreakpoints();
    const answer = await this.ask((link) => this.linkRequest(link, 'BP_LIST', {}));
    const view = new DataView(answer.pcs.buffer, answer.pcs.byteOffset, answer.pcs.byteLength);
    const pcs: number[] = [];
    for (let offset = 0; offset + 2 <= answer.pcs.length; offset += 2) pcs.push(view.getUint16(offset, true));
    this.localBreakpoints = new Set(pcs);
    return pcs;
  }

  override async hasBreakpoint(pc: number): Promise<boolean> {
    if (!this.link) return super.hasBreakpoint(pc);
    return this.localBreakpoints.has(pc);
  }

  // -------------------------------------------------------------------------------------------------------------
  // Download (COM-028): checksum announced, chunks in order, a read-back that has to be the checksum

  override async holdsProgram(): Promise<boolean> {
    if (!this.link) return super.holdsProgram();
    return (await this.ask((link) => this.linkRequest(link, 'STATUS', {}))).program_loaded !== 0;
  }

  override async heldProgram(): Promise<{ loaded: boolean; size: number; crc32: number } | null> {
    // without the capability the checksum can be of a transfer that was cut or refused, while another program is loaded
    if (!this.link?.has('PROGRAM_IDENTITY')) return super.heldProgram();
    const { loaded, size, crc32: checksum } = await this.ask((link) => this.linkRequest(link, 'PROGRAM_INFO', {}));
    return { loaded: loaded !== 0, size, crc32: checksum };
  }

  override async loadProgram(bytecode: Uint8Array, options?: LoadProgramOptions): Promise<void> {
    if (!this.link) return super.loadProgram(bytecode, options);
    if (!this._connected) throw new Error('Not connected');
    const trace = options?.trace;
    const checksum = crc32(bytecode);
    let commitSent = false;
    trace?.({ kind: 'stage', message: t('link.transferring', { bytes: bytecode.length, crc: checksum.toString(16).padStart(8, '0') }) });
    try {
      await this.withCommandMutex(
        async (signal) => {
          const link = this.link;
          if (!link) throw new Error('Not connected');
          const interrupted = () => new DeployInterruptedError(!commitSent);
          try {
            if (signal.aborted) throw interrupted();
            await abortable(this.ensureSession(link, { emptiesForces: true }), signal);
            if (signal.aborted) throw interrupted();
            const begun = await abortable(this.linkRequest(link, 'PROGRAM_BEGIN', { size: bytecode.length, crc32: checksum }), signal);
            const chunk = Math.max(1, begun.chunk_max);
            const chunks = Math.ceil(bytecode.length / chunk);
            for (let index = 0; index < chunks; index++) {
              if (signal.aborted) throw interrupted();
              const offset = index * chunk;
              await abortable(this.linkRequest(link, 'PROGRAM_CHUNK', { offset, data: bytecode.subarray(offset, offset + chunk) }), signal);
              trace?.({
                kind: 'stage',
                message: t('link.sent', {
                  sent: Math.min(offset + chunk, bytecode.length),
                  bytes: bytecode.length,
                  index: index + 1,
                  chunks,
                }),
              });
            }
            if (signal.aborted) throw interrupted();
            if (link.info?.signatureRequired) {
              const signer = this.signer;
              if (signer === null) {
                throw new Error('This device accepts only signed programs and ZPLC has no signing key for it.');
              }
              const signature = await signer(bytecode);
              trace?.({ kind: 'stage', message: t('link.signature') });
              if (signal.aborted) throw interrupted();
              await abortable(this.linkRequest(link, 'PROGRAM_SIGN', { signature }), signal);
            }
            trace?.({ kind: 'stage', message: t('link.storing', { seconds: STORING_TIMEOUT_MS / 1000 }) });
            options?.onStoring?.();
            if (signal.aborted) throw interrupted();
            commitSent = true;
            const done = await abortable(this.linkRequest(link, 'PROGRAM_COMMIT', {}), signal);
            trace?.({ kind: 'response', message: t('link.holds', { bytes: done.size, crc: done.crc32.toString(16).padStart(8, '0') }) });
            if (done.size !== bytecode.length || done.crc32 !== checksum) {
              throw new Error('The device read back a program that is not the one that was sent.');
            }
          } catch (error) {
            if (signal.aborted || error instanceof StopInterruptedError || error instanceof StopCancelledError) {
              throw new DeployInterruptedError(!commitSent);
            }
            await this.linkRequest(link, 'PROGRAM_ABORT', {}).catch(() => undefined);
            throw error;
          }
        },
        { dangerous: true },
      );
      this.setState('idle');
    } catch (error) {
      if (error instanceof DeployInterruptedError) throw error;
      if (error instanceof StopCancelledError || error instanceof StopInterruptedError) throw new DeployInterruptedError(!commitSent);
      throw error;
    } finally {
      this.events.onForcesMayHaveChanged?.();
    }
  }
}
