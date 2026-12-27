/**
 * A board for the tests and the journeys that have none: the native runtime in its `--device-link` mode behind the text shell of the
 * firmware (firmwareShell.ts). The engine, the program store and the frames are the real ones. What the runtime cannot know of a board
 * (who it is, how large its frames are) is what the firmware said. boardDouble.native.test.ts compares it with the recorded answers of the
 * firmware to the questions of linkQuestions.ts, and the CI compares those with the running application (firmwareSession.ts).
 *
 * Outside those questions it can differ from a board. Known differences, the firmware first:
 *   - a breakpoint in the second task: accepted and hit / STATE;
 *   - the start of a program one byte too large for the board: TOO_LARGE / accepted;
 *   - the same breakpoint twice: STATE / FAILED; a 17th, or the removal of one that is not there: FULL / FAILED;
 *   - `zplc dbg bp list` and `zplc dbg force list` when there are some: they are listed / the lists are empty;
 *   - `zplc dbg info` at a breakpoint: its address / always 2;
 *   - a challenge with no key: UNSUPPORTED on native_sim / a nonce; the generation of the program counts otherwise.
 *
 * With `oldProgramInfo` it is a board whose firmware has no PROGRAM_IDENTITY: it does not announce it, and PROGRAM_INFO gives the size of
 * the loaded program with the CRC-32 of the transfer buffer, which a cut or refused deploy leaves with other bytes.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { crc32, encodeFrame, FrameDecoder, KIND, parseFrame, type Frame } from '../runtime/link/frame';
import { decodeEvent, decodeFields, decodeResponse, encodeRequest, encodeResponse } from '../runtime/link/messages';
import { eventNameOf, messageNameOf, type ResponseOf } from '../runtime/link/messages';
import { CAPABILITY, ENUMS, MESSAGES, type MessageName } from '../runtime/link/protocol.generated';
import { bytesToLowerHex, hexToBytes } from '../runtime/link/shellTransport';
import { shellLine } from './shellLine';
import { firmwareAnswer, frameLine, shellAnswer, shellJson, SHELL_PROMPT, type ShellState } from './firmwareShell';

const HELLO_LINE = /ZF:([0-9a-f]+)/.exec(firmwareAnswer('link hello'))![1]!;

function recordedHello(): ResponseOf<'HELLO'> {
  const parsed = parseFrame(hexToBytes(HELLO_LINE));
  const hello = 'frame' in parsed ? decodeResponse('HELLO', parsed.frame.payload) : null;
  if (!hello?.ok) throw new Error('the recorded hello of the firmware cannot be read');
  return hello.values;
}
const HELLO = recordedHello();

/** Larger than any program that a board takes: only the bytes up to the size of the loaded one are read. */
const BUFFER_BYTES = 1 << 20;

/** The one buffer of an old firmware: a transfer writes it, and it is the loaded program only until the next transfer. */
class TransferBuffer {
  private bytes = new Uint8Array(BUFFER_BYTES);
  private loaded = this.bytes;
  private open = false;
  private asked: Frame | null = null;

  request(frame: Frame): void {
    this.asked = frame;
  }

  private forget(): void {
    if (this.open) this.bytes = new Uint8Array(BUFFER_BYTES);
    this.open = false;
  }

  /** What a request that was answered did to the buffer. */
  answered(name: MessageName, ok: boolean): void {
    if (name === 'PROGRAM_BEGIN' && ok) {
      this.bytes = new Uint8Array(BUFFER_BYTES);
      this.open = true;
    } else if (name === 'PROGRAM_CHUNK' && ok) {
      const { offset, data } = decodeFields(MESSAGES.PROGRAM_CHUNK.request, this.asked!.payload) as { offset: number; data: Uint8Array };
      this.bytes.set(data, offset);
    } else if (name === 'PROGRAM_COMMIT' && ok) {
      this.loaded = this.bytes.slice();
      this.open = false;
    } else if (name === 'PROGRAM_COMMIT' || name === 'PROGRAM_ABORT' || name === 'SESSION_CLOSE') this.forget();
    else if (name === 'RESET' && ok) {
      this.bytes = this.loaded.slice();
      this.open = false;
    }
  }

  sessionEnded(): void {
    this.forget();
  }

  checksum(size: number): number {
    return crc32(this.bytes.subarray(0, size));
  }
}

export class BoardDouble {
  /** The lines ZPLC typed; one that starts with `!` says that a line has no recorded answer. */
  readonly transcript: string[] = [];
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly board: string;
  private readonly toPage: (text: string) => void;
  private readonly frames = new FrameDecoder();
  private now: ShellState = { state: 'blank', cycles: 0 };
  private pauseAsked = false;
  private breakpoints = 0;
  private lastBreakpoint = 0;
  /** Only of an old firmware. */
  private readonly buffer: TransferBuffer | null;
  /** The upload of the text shell, whose size is the program that is sent; the recorded answers only hold one size. */
  private upload: { size: number; received: number } | null = null;

  /** `runtime` is zplc_runtime, `persist` the empty folder that stands for the flash, and `toPage` takes what the board writes. */
  constructor(runtime: string, board: string, persist: string, toPage: (text: string) => void, { oldProgramInfo = false } = {}) {
    this.buffer = oldProgramInfo ? new TransferBuffer() : null;
    this.board = board;
    this.toPage = toPage;
    this.child = spawn(runtime, ['--device-link'], {
      env: { ...process.env, ZPLC_PERSIST_ROOT: persist },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child.stderr.on('data', () => undefined);
    this.child.stdin.on('error', () => undefined); // the runtime may have refused --device-link and left its stdin closed
    this.child.stdout.on('data', (chunk: Buffer) => {
      for (const frame of this.frames.push(new Uint8Array(chunk))) this.toPage(frameLine(bytesToLowerHex(this.answered(frame))));
    });
  }

  /** What ZPLC writes on the port. */
  readonly type = shellLine(
    (text) => this.toPage(text),
    (line) => this.run(line),
  );

  private run(line: string): void {
    this.transcript.push(line);
    if (line.startsWith('zplc link ')) {
      this.toPage(`${line}\r\n`); // the shell echoes what it is typed
      if (this.child.exitCode === null && this.child.stdin.writable) {
        this.child.stdin.write(this.asked(hexToBytes(line.slice('zplc link '.length))));
      }
      return;
    }
    const upload = this.uploadAnswer(line);
    if (upload !== undefined) {
      this.toPage(upload);
      return;
    }
    // the firmware's own words; a line that nobody recorded gets no answer, and the transcript says why
    try {
      const answer = shellAnswer(line, this.board, this.now);
      this.toPage(answer);
      if (line === 'zplc start' && answer.includes('OK: Scheduler started')) this.now.state = 'running';
      else if (line === 'zplc stop' && !/remains faulted/i.test(answer)) this.now.state = 'idle';
    } catch (error) {
      this.transcript.push(`! ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The upload commands of the text shell, for every program size and not only the one a recorded answer names. */
  private uploadAnswer(line: string): string | undefined {
    const parsed = /^zplc (sched )?(load|data) (\w+)$/.exec(line);
    if (!parsed) return undefined;
    const [, scheduler, verb, value] = parsed;
    let body: string;
    if (verb === 'load') {
      this.upload = { size: Number(value), received: 0 };
      body = `${scheduler ? '[SCHED] Scheduler stopped\r\n' : ''}OK: Ready to receive ${this.upload.size} bytes`;
    } else if (this.upload === null) {
      body = `ERROR: Not in loading state (use 'zplc ${scheduler ? 'sched ' : ''}load' first)`;
    } else {
      const bytes = value!.length / 2;
      this.upload.received += bytes;
      if (this.upload.received < this.upload.size) {
        body = `OK: Received ${bytes} bytes (${this.upload.received}/${this.upload.size})`;
      } else {
        const { size } = this.upload;
        this.upload = null;
        this.now.state = 'idle';
        body = `OK: Program loaded (${size} bytes)${scheduler ? "; use 'zplc start' to execute" : ''}`;
      }
    }
    return `${line}\r\n${body}\r\n${SHELL_PROMPT}`;
  }

  async stop(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    const ended = new Promise<void>((done) => this.child.once('close', () => done()));
    this.child.stdin.end();
    setTimeout(() => this.child.kill('SIGTERM'), 500).unref();
    await ended;
  }

  /** A request on its way to the runtime: the frames of a board are no larger than the firmware said. */
  private asked(bytes: Uint8Array): Uint8Array {
    const parsed = parseFrame(bytes);
    if (!('frame' in parsed)) return bytes;
    const { frame } = parsed;
    const name = messageNameOf(frame.message);
    this.buffer?.request(frame);
    if (name === 'PAUSE') this.pauseAsked = true;
    if (name === 'BP_ADD') this.lastBreakpoint = decodeFields(MESSAGES.BP_ADD.request, frame.payload).pc as number;
    if (name !== 'HELLO') return bytes;
    const asked = decodeFields(MESSAGES.HELLO.request, frame.payload);
    const largest = Math.min(asked.client_max_payload as number, HELLO.max_payload);
    const payload = encodeRequest('HELLO', { client_version: asked.client_version as number, client_max_payload: largest });
    return encodeFrame(KIND.REQUEST, frame.message, frame.sequence, payload);
  }

  /** A frame of the runtime on its way to ZPLC, and what it says of the program, which the text shell must tell too. */
  private answered(frame: Frame): Uint8Array {
    if (frame.kind === KIND.EVENT && eventNameOf(frame.message) === 'EVT_STATUS') {
      const { state, cycles } = decodeEvent('EVT_STATUS', frame.payload);
      this.now.cycles = cycles;
      this.stands(state, null);
    }
    if (frame.kind === KIND.EVENT && eventNameOf(frame.message) === 'EVT_SESSION_END') this.buffer?.sessionEnded();
    const name = frame.kind === KIND.RESPONSE ? messageNameOf(frame.message) : null;
    const answer = name === null ? null : decodeResponse(name, frame.payload);
    if (name !== null && answer) this.buffer?.answered(name, answer.ok);
    if (name !== null && answer?.ok) {
      const values = answer.values as { state?: number; cycles?: number; count?: number; program_loaded?: number };
      if (name === 'PROGRAM_COMMIT') this.now.state = 'idle';
      if (name === 'STATUS' && values.program_loaded === 1 && this.now.state === 'blank') this.now.state = 'idle';
      if (typeof values.cycles === 'number') this.now.cycles = values.cycles;
      if (typeof values.state === 'number') this.stands(values.state, name);
      if (name === 'BP_ADD' || name === 'BP_REMOVE') this.breakpoints = values.count ?? 0;
      if (name === 'BP_CLEAR') this.breakpoints = 0;
      if (name === 'HELLO') return this.reply(frame, 'HELLO', this.hello(answer.values as ResponseOf<'HELLO'>));
      if (name === 'IDENTITY') return this.reply(frame, 'IDENTITY', this.identity());
      if (name === 'PROGRAM_INFO' && this.buffer) {
        const info = answer.values as ResponseOf<'PROGRAM_INFO'>;
        return this.reply(frame, name, { ...info, crc32: info.loaded === 0 ? 0 : this.buffer.checksum(info.size) });
      }
    }
    return encodeSame(frame);
  }

  private reply<N extends MessageName>(frame: Frame, name: N, values: ResponseOf<N>): Uint8Array {
    return encodeFrame(KIND.RESPONSE, frame.message, frame.sequence, encodeResponse(name, values));
  }

  /** As the firmware said it, except the plant I/O mode, which this runtime does not serve and so does not announce. */
  private hello(own: ResponseOf<'HELLO'>): ResponseOf<'HELLO'> {
    const { transport, idle_timeout_s, signature_required } = HELLO;
    const absent = CAPABILITY.PLANT | (this.buffer ? CAPABILITY.PROGRAM_IDENTITY : 0);
    return { ...own, transport, idle_timeout_s, signature_required, capabilities: HELLO.capabilities & ~absent };
  }

  private identity(): ResponseOf<'IDENTITY'> {
    const info = shellJson('zplc sys info --json', this.board, this.now) as Record<string, string | number> & {
      memory: Record<string, number>;
    };
    const io = shellJson('zplc sys io --json', this.board, this.now) as Record<string, string | number>;
    return {
      abi_major: Number(info.bytecode_abi_major),
      abi_minor: Number(info.bytecode_abi_minor),
      draft_counter: Number(info.draft_counter),
      io_hash: Number.parseInt(String(io.hash), 16),
      io_input_bytes: Number(io.input_bytes),
      io_output_bytes: Number(io.output_bytes),
      io_channels: Number(io.channels),
      code_size_max: info.memory.max_artifact_size!,
      work_size: info.memory.work_size!,
      retain_size: info.memory.retain_size!,
      ipi_size: info.memory.ipi_size!,
      opi_size: info.memory.opi_size!,
      product_version: String(info.zplc_version),
      board: String(info.board),
      board_profile: String(info.board_profile),
      io_board_id: String(io.board_id),
    };
  }

  /** The state of the program for the text shell. The frames say "paused" for a pause and for a breakpoint: who asked tells them apart. */
  private stands(state: number, answerTo: MessageName | null): void {
    const { now } = this;
    if (state === ENUMS.RUN_STATE.RUNNING) now.state = 'running';
    else if (state === ENUMS.RUN_STATE.FAULT) now.state = 'error';
    else if (state === ENUMS.RUN_STATE.STOPPED) now.state = now.state === 'blank' ? 'blank' : 'idle';
    else if (answerTo === 'STEP') now.state = now.state === 'breakpoint' || this.breakpoints === 0 ? 'paused' : 'breakpoint';
    else if (now.state !== 'paused' && now.state !== 'breakpoint') now.state = this.pauseAsked ? 'paused' : 'breakpoint';
    if (state !== ENUMS.RUN_STATE.PAUSED && answerTo !== null) this.pauseAsked = false;
    if (now.state === 'breakpoint') now.pc = this.lastBreakpoint;
    else delete now.pc;
  }
}

/** The bytes of a frame that is passed on as it came. */
function encodeSame(frame: Frame): Uint8Array {
  return encodeFrame(frame.kind, frame.message, frame.sequence, frame.payload);
}
