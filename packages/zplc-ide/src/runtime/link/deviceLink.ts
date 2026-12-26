/**
 * @file deviceLink.ts
 * @brief The Studio side of the device link protocol (COM-019): one owner of the link, with sessions, requests,
 *        authenticated frames and the events a device pushes.
 *
 * A DeviceLink sits on a byte transport (a serial port, a pipe to the native runtime, a TCP socket, the lines of
 * the device shell) and speaks the frames of protocol.generated.ts. It keeps one request in flight (the device
 * answers in order), opens the session that every state-changing request needs (COM-020), signs and checks the
 * frames of an authenticated session (COM-021), turns the events the device pushes into callbacks (COM-025) and
 * counts every frame it drops.
 */

import { FrameDecoder, beginFrame, finishFrame, type DecoderCounters, type Frame } from './frame';
import {
  PayloadError,
  decodeEvent,
  decodeResponse,
  encodeRequest,
  eventNameOf,
  type EventOf,
  type RangeDetail,
  type RequestOf,
  type ResponseOf,
} from './messages';
import type {
  PlantEnterGrant,
  PlantEnterRequest,
  PlantExitReasonName,
  PlantExitResult,
  PlantFrameResult,
  PlantSlotDescriptor,
} from '../../plant/board/portTypes';
import { CAPABILITY, ENUMS, ERROR, KIND, LIMITS, MESSAGES, PROTOCOL_VERSION, type EventName, type MessageName } from './protocol.generated';

/** A byte transport. A transport that frames its own lines hands over one whole frame per `onData` call. */
export interface LinkTransport {
  write(bytes: Uint8Array): void | Promise<void>;
  /** Subscribe to what arrives; returns the unsubscribe function. */
  onData(handler: (bytes: Uint8Array) => void): () => void;
  /** Subscribe to the end of the link; returns the unsubscribe function. */
  onClose?(handler: (reason: string) => void): () => void;
  close(): void | Promise<void>;
}

export class LinkError extends Error {
  readonly status: number;
  readonly errorName: string;
  /** For ERROR.RANGE: the address, the length and the region of the access the device refused (COM-024). */
  readonly range: RangeDetail | null;
  /** The request that was refused; '' when it is not told. */
  readonly request: string;
  constructor(message: string, status: number, errorName: string, range: RangeDetail | null = null, request = '') {
    super(message);
    this.name = 'LinkError';
    this.status = status;
    this.errorName = errorName;
    this.range = range;
    this.request = request;
  }
}

export class LinkTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkTimeoutError';
  }
}

/**
 * How long to wait for a board that works on its flash before it answers. It covers the typical times of the chips, and not every erase
 * at the maximum of its data sheet. The worst commits found, calculated and never measured on a board: Pico, 23 sector erases, 1.8 s
 * typical and 14.8 s at the maximum; GIGA, 30 erases, 13.7 s typical and 44 s at the maximum. A stop can take 31 erases on the GIGA.
 * A longer wait here alone gains nothing: the session in the firmware also ends 30 s after the request (idle_timeout_s).
 */
export const STORING_TIMEOUT_MS = 30_000;

/**
 * The requests that write flash, or stop the program and with that save its retained values. PROGRAM_BEGIN writes nothing, but it reads
 * the stored program back, and NVS walks its whole index for each record: with a full index that can pass the limit of a read.
 * PROGRAM_CHUNK only fills the memory.
 */
const STORING_REQUESTS: ReadonlySet<MessageName> = new Set<MessageName>([
  'STOP',
  'RESET',
  'PLANT_EXIT',
  'PROGRAM_BEGIN',
  'PROGRAM_COMMIT',
  'CONFIG_SAVE',
  'CONFIG_RESET',
  'CRED_COMMIT',
  'CRED_ERASE',
  'KEY_SET',
  'KEY_CLEAR',
  'SIGNING_KEY_SET',
  'SIGNING_KEY_CLEAR',
]);

export interface DeviceLinkOptions {
  /** Milliseconds to wait for the answer to a request (default 2000). */
  requestTimeoutMs?: number;
  /** The same for a request that makes the board work on its flash (default `STORING_TIMEOUT_MS`). */
  storingTimeoutMs?: number;
  /** The largest payload this side accepts (default the device default, 512). */
  maxPayload?: number;
  /** Cryptographic random bytes (default `crypto.getRandomValues`). */
  random?: (length: number) => Uint8Array;
}

export interface HelloInfo {
  version: number;
  transport: 'SERIAL' | 'NETWORK';
  maxPayload: number;
  capabilities: number;
  sessionState: 'NONE' | 'THIS_LINK' | 'OTHER_LINK';
  keyProvisioned: boolean;
  idleTimeoutS: number;
  /** The device holds a public key and accepts only signed programs (COM-026). */
  signatureRequired: boolean;
}

export interface SessionInfo {
  sessionId: number;
  idleTimeoutS: number;
  authenticated: boolean;
}

export interface LinkEvent<N extends EventName = EventName> {
  name: N;
  values: EventOf<N>;
}

export interface LinkCounters extends DecoderCounters {
  framesOut: number;
  /** Frames of an authenticated session with a wrong or missing code (dropped). */
  authDrops: number;
  /** Frames whose sequence number was not the next one (dropped). */
  sequenceDrops: number;
  /** Events the device said it lost (EVT_DROPPED), summed. */
  eventsLost: number;
  /** Events this side dropped because the queue to the callbacks was full. */
  eventsDropped: number;
}

const LABEL = new TextEncoder().encode('ZPLC-LINK-SK1');

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('HMAC-SHA-256 needs the Web Crypto API');
  const imported = await subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await subtle.sign('HMAC', imported, data as BufferSource));
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index]! ^ b[index]!;
  return difference === 0;
}

const PLANT_TYPE_CODE = { BOOL: 0, INT: 1, REAL: 2 } as const;
const PLANT_REASON_NAMES = Object.fromEntries(Object.entries(ENUMS.PLANT_EXIT_REASON).map(([name, code]) => [code, name])) as Record<
  number,
  PlantExitReasonName
>;

/** The name of a PLANT_EXIT_REASON code; a code this build does not know reads as FAULT. */
export function plantReasonName(code: number): PlantExitReasonName {
  return PLANT_REASON_NAMES[code] ?? 'FAULT';
}

function encodeDescriptor(slot: PlantSlotDescriptor): number[] {
  const bit = slot.type === 'BOOL' ? (slot.bit ?? 0) : 0;
  if (!Number.isInteger(slot.offset) || slot.offset < 0 || slot.offset > 0xffff) throw new RangeError('a plant slot offset is a u16');
  if (!Number.isInteger(bit) || bit < 0 || bit > 7) throw new RangeError('a plant slot bit is 0 to 7');
  if (slot.type !== 'BOOL' && slot.bit !== undefined && slot.bit !== 0) throw new RangeError('only a BOOL slot has a bit');
  return [slot.offset & 0xff, slot.offset >>> 8, PLANT_TYPE_CODE[slot.type] | (bit << 2)];
}

const SESSION_STATE_NAMES = ['NONE', 'THIS_LINK', 'OTHER_LINK'] as const;

interface Pending {
  message: number;
  sequence: number;
  resolve: (frame: Frame) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const EVENT_QUEUE_LIMIT = 256;

export class DeviceLink {
  readonly counters: LinkCounters = {
    frames: 0,
    crcErrors: 0,
    versionErrors: 0,
    malformed: 0,
    oversize: 0,
    resyncs: 0,
    framesOut: 0,
    authDrops: 0,
    sequenceDrops: 0,
    eventsLost: 0,
    eventsDropped: 0,
  };

  private readonly transport: LinkTransport;
  private readonly options: Required<Omit<DeviceLinkOptions, 'random'>> & Pick<DeviceLinkOptions, 'random'>;
  private decoder: FrameDecoder;
  private readonly unsubscribers: Array<() => void> = [];
  private readonly eventHandlers = new Set<(event: LinkEvent) => void>();
  private readonly closeHandlers = new Set<(reason: string) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private inbound: Promise<void> = Promise.resolve();
  private pending: Pending | null = null;
  private sequence = 1;
  private sessionKey: Uint8Array | null = null;
  private pendingSessionKey: Uint8Array | null = null;
  private lastEventSequence = 0;
  private _session: SessionInfo | null = null;
  private _hello: HelloInfo | null = null;
  private closed = false;
  private eventBacklog = 0;

  constructor(transport: LinkTransport, options: DeviceLinkOptions = {}) {
    this.transport = transport;
    this.options = {
      requestTimeoutMs: options.requestTimeoutMs ?? 2000,
      storingTimeoutMs: options.storingTimeoutMs ?? STORING_TIMEOUT_MS,
      maxPayload: options.maxPayload ?? LIMITS.payloadMaxDefault,
      random: options.random,
    };
    this.decoder = new FrameDecoder(this.options.maxPayload);
    this.unsubscribers.push(transport.onData((bytes) => this.receive(bytes)));
    if (transport.onClose) {
      this.unsubscribers.push(transport.onClose((reason) => this.handleClose(reason)));
    }
  }

  get session(): SessionInfo | null {
    return this._session;
  }

  get info(): HelloInfo | null {
    return this._hello;
  }

  onEvent(handler: (event: LinkEvent) => void): () => void {
    this.eventHandlers.add(handler);
    return () => this.eventHandlers.delete(handler);
  }

  onClose(handler: (reason: string) => void): () => void {
    this.closeHandlers.add(handler);
    return () => this.closeHandlers.delete(handler);
  }

  /** A copy of the counters with those of the frame decoder. */
  snapshot(): LinkCounters {
    return { ...this.counters, ...this.decoder.counters };
  }

  // -------------------------------------------------------------------------------------------------------------

  async hello(): Promise<HelloInfo> {
    const response = await this.request('HELLO', { client_version: PROTOCOL_VERSION, client_max_payload: this.options.maxPayload });
    const info: HelloInfo = {
      version: response.version,
      transport: response.transport === ENUMS.TRANSPORT.NETWORK ? 'NETWORK' : 'SERIAL',
      maxPayload: response.max_payload,
      capabilities: response.capabilities >>> 0,
      sessionState: SESSION_STATE_NAMES[response.session_state] ?? 'NONE',
      keyProvisioned: response.key_provisioned === 1,
      idleTimeoutS: response.idle_timeout_s,
      signatureRequired: response.signature_required === 1,
    };
    this._hello = info;
    this.decoder = new FrameDecoder(Math.min(info.maxPayload, this.options.maxPayload));
    return info;
  }

  has(capability: keyof typeof CAPABILITY): boolean {
    return this._hello !== null && (this._hello.capabilities & CAPABILITY[capability]) !== 0;
  }

  // -------------------------------------------------------------------------------------------------------------
  // Plant I/O mode (LNK-012). These are calls only: nothing here enters the mode by itself.

  async plantEnter(request: PlantEnterRequest): Promise<PlantEnterGrant> {
    const descriptors = new Uint8Array([...request.inputs, ...request.outputs].flatMap(encodeDescriptor));
    const response = await this.request('PLANT_ENTER', {
      timeout_ms: request.timeoutMs,
      n_in: request.inputs.length,
      n_out: request.outputs.length,
      descriptors,
    });
    return {
      plantId: response.plant_id,
      inBytes: response.in_bytes,
      outBytes: response.out_bytes,
      maxSlots: response.max_slots,
      timeoutMs: response.timeout_ms,
    };
  }

  async plantFrame(plantId: number, seq: number, values: Uint8Array): Promise<PlantFrameResult> {
    const response = await this.request('PLANT_FRAME', { plant_id: plantId, seq, values });
    return {
      appliedSeq: response.applied_seq,
      scans: response.scans,
      flags: response.flags,
      late: response.late,
      rejected: response.rejected,
      values: response.values,
    };
  }

  async plantExit(): Promise<PlantExitResult> {
    const response = await this.request('PLANT_EXIT', {});
    return { reason: plantReasonName(response.reason), frames: response.frames, late: response.late, rejected: response.rejected };
  }

  async plantMirror(enable: boolean): Promise<boolean> {
    return (await this.request('PLANT_MIRROR', { enable: enable ? 1 : 0 })).mirror === 1;
  }

  async plantStatus(): Promise<{
    active: boolean;
    plantId: number;
    mirror: boolean;
    frames: number;
    late: number;
    rejected: number;
    ageMs: number;
  }> {
    const r = await this.request('PLANT_STATUS', {});
    return {
      active: r.active === 1,
      plantId: r.plant_id,
      mirror: r.mirror === 1,
      frames: r.frames,
      late: r.late,
      rejected: r.rejected,
      ageMs: r.age_ms,
    };
  }

  /**
   * Open the session. With a `key`, the open is authenticated: a challenge, a code under the device key and a
   * session key that signs every later frame in both directions.
   */
  async openSession(options: { name?: string; takeover?: boolean; key?: Uint8Array } = {}): Promise<SessionInfo> {
    const random = this.options.random ?? ((length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length)));
    const clientNonce = random(LIMITS.nonceBytes);
    let deviceNonce: Uint8Array = new Uint8Array(LIMITS.nonceBytes);
    let signWith: Uint8Array | undefined;
    if (options.key !== undefined) {
      if (options.key.length !== LIMITS.keyBytes) throw new RangeError(`the key is ${LIMITS.keyBytes} bytes`);
      deviceNonce = (await this.request('CHALLENGE', {})).nonce;
      this.pendingSessionKey = await hmacSha256(options.key, concat(LABEL, deviceNonce, clientNonce));
      signWith = options.key;
    }
    try {
      const response = await this.request(
        'SESSION_OPEN',
        {
          flags: options.takeover === true ? 1 : 0,
          client_nonce: clientNonce,
          device_nonce: deviceNonce,
          name: (options.name ?? 'studio').slice(0, LIMITS.sessionNameBytes),
        },
        { signWith },
      );
      this.sessionKey = this.pendingSessionKey;
      this.lastEventSequence = 0;
      this._session = {
        sessionId: response.session_id,
        idleTimeoutS: response.idle_timeout_s,
        authenticated: response.authenticated === 1,
      };
      return this._session;
    } finally {
      this.pendingSessionKey = null;
    }
  }

  async closeSession(): Promise<number> {
    const response = await this.request('SESSION_CLOSE', {});
    this.forgetSession();
    return response.forces_released;
  }

  private forgetSession(): void {
    this._session = null;
    if (this.sessionKey) this.sessionKey.fill(0);
    this.sessionKey = null;
    this.sequence = 1;
  }

  async close(): Promise<void> {
    this.closed = true;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
    if (this.pending) this.failPending(new Error('The link was closed'));
    await this.transport.close();
  }

  // -------------------------------------------------------------------------------------------------------------
  // Requests

  /** Sends one request and returns the fields of its response; a status that is not OK is a LinkError. */
  request<N extends MessageName>(
    name: N,
    values: RequestOf<N>,
    options: { signWith?: Uint8Array; timeoutMs?: number } = {},
  ): Promise<ResponseOf<N>> {
    const run = async (): Promise<ResponseOf<N>> => {
      if (this.closed) throw new Error('The link is closed');
      const spec = MESSAGES[name];
      const payload = encodeRequest(name, values);
      const sequence = this.sequence;
      this.sequence = (this.sequence + 1) >>> 0;
      const key = options.signWith ?? this.sessionKey ?? undefined;
      const covered = beginFrame(KIND.REQUEST, spec.id, sequence, payload, key !== undefined);
      const mac = key !== undefined ? await hmacSha256(key, covered) : undefined;
      const wire = finishFrame(covered, mac);
      const { requestTimeoutMs, storingTimeoutMs } = this.options;
      const timeoutMs = options.timeoutMs ?? (STORING_REQUESTS.has(name) ? storingTimeoutMs : requestTimeoutMs);
      const answer = await this.exchange(spec.id, sequence, wire, timeoutMs);
      const decoded = decodeResponse(name, answer.payload);
      if (!decoded.ok) {
        if (decoded.status === ERROR.NO_SESSION || decoded.status === ERROR.AUTH_REQUIRED) {
          if (this._session !== null && name !== 'SESSION_OPEN') this.forgetSession();
        }
        throw new LinkError(
          `${name} was refused: ${decoded.error}${decoded.range ? ` (${describeRange(decoded.range)})` : ''}`,
          decoded.status,
          decoded.error,
          decoded.range,
          name,
        );
      }
      return decoded.values;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private exchange(message: number, sequence: number, wire: Uint8Array, timeoutMs: number): Promise<Frame> {
    return new Promise<Frame>((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.pending?.sequence === sequence) {
          this.pending = null;
          reject(new LinkTimeoutError(`No answer to message ${message} within ${timeoutMs} ms`));
        }
      }, timeoutMs);
      this.pending = { message, sequence, resolve, reject, timer };
      this.counters.framesOut++;
      Promise.resolve(this.transport.write(wire)).catch((error: unknown) => {
        if (this.pending?.sequence === sequence) this.failPending(error instanceof Error ? error : new Error(String(error)));
      });
    });
  }

  private failPending(error: Error): void {
    const pending = this.pending;
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending = null;
    pending.reject(error);
  }

  /** Rejects the request in flight, leaving the queue to continue with the next one. A later answer is not taken for one of them. */
  abortPending(error: Error = new Error('The request was interrupted')): void {
    this.failPending(error);
  }

  // -------------------------------------------------------------------------------------------------------------
  // What arrives

  private receive(bytes: Uint8Array): void {
    for (const frame of this.decoder.push(bytes)) {
      // one at a time, in order: checking a code is asynchronous and the events have an order
      this.inbound = this.inbound.then(() => this.accept(frame));
    }
  }

  private async accept(frame: Frame): Promise<void> {
    const key = this.sessionKey ?? this.pendingSessionKey;
    if (this.sessionKey !== null && !frame.authenticated) {
      // inside an authenticated session every frame of the device carries a code
      this.counters.authDrops++;
      return;
    }
    if (frame.authenticated) {
      if (key === null || frame.mac === null || !equalBytes(await hmacSha256(key, frame.covered), frame.mac)) {
        this.counters.authDrops++;
        return;
      }
    }
    if (frame.kind === KIND.RESPONSE) {
      const pending = this.pending;
      if (pending && pending.sequence === frame.sequence && pending.message === frame.message) {
        clearTimeout(pending.timer);
        this.pending = null;
        pending.resolve(frame);
      } else {
        this.counters.sequenceDrops++;
      }
      return;
    }
    if (frame.kind === KIND.EVENT) {
      if (frame.authenticated && frame.sequence <= this.lastEventSequence) {
        this.counters.sequenceDrops++;
        return;
      }
      if (frame.authenticated) this.lastEventSequence = frame.sequence;
      this.dispatchEvent(frame);
    }
  }

  private dispatchEvent(frame: Frame): void {
    const name = eventNameOf(frame.message);
    if (name === null) return;
    let values: EventOf<EventName>;
    try {
      values = decodeEvent(name, frame.payload);
    } catch (error) {
      if (error instanceof PayloadError) return;
      throw error;
    }
    if (name === 'EVT_DROPPED') this.counters.eventsLost += (values as EventOf<'EVT_DROPPED'>).count;
    if (name === 'EVT_SESSION_END') this.forgetSession();
    if (this.eventBacklog >= EVENT_QUEUE_LIMIT) {
      this.counters.eventsDropped++;
      return;
    }
    this.eventBacklog++;
    queueMicrotask(() => {
      this.eventBacklog--;
      for (const handler of this.eventHandlers) handler({ name, values } as LinkEvent);
    });
  }

  private handleClose(reason: string): void {
    this.closed = true;
    this.failPending(new Error(`The link ended: ${reason}`));
    this.forgetSession();
    for (const handler of this.closeHandlers) handler(reason);
  }
}

export function describeRange(range: RangeDetail): string {
  const hex = (value: number) => `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
  const region = range.regionStart === 0xffff ? 'outside PLC memory' : `region ${hex(range.regionStart)} to ${hex(range.regionEnd - 1)}`;
  return `address ${hex(range.address)}, ${range.length} byte${range.length === 1 ? '' : 's'}, ${region}`;
}
