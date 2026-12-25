// The double of a board against what the firmware answered to the same questions (linkQuestions.ts). The CI asks the running firmware them
// again (firmwareSession.ts). Neither is evidence of a physical board.
import { expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { heldProgramOf } from '../components/heldProgram';
import { FramedSerialAdapter } from '../runtime/framedSerialAdapter';
import type { DeviceLink } from '../runtime/link/deviceLink';
import { crc32 } from '../runtime/link/frame';
import { CAPABILITY } from '../runtime/link/protocol.generated';
import { BoardDouble } from './boardDouble';
import { plugIn } from './firmwareBoard';
import { RECORDED_BOARD } from './firmwareShell';
import recorded from './fixtures/firmwareLinkAnswers.json';
import { askLinkQuestions } from './linkQuestions';
import { twinPrograms } from './twinPrograms';

/** The plant I/O mode is the one thing of the firmware that the double does not serve, and it says so. */
const withoutPlant = (answer: string) =>
  answer.replace(/"capabilities":(\d+)/, (_all, bits: string) => `"capabilities":${Number(bits) & ~CAPABILITY.PLANT}`);

/** A serial port to the double; `receive` is given the function that takes what the board writes. */
const portOf = (double: BoardDouble, receive: (push: (text: string) => void) => void) =>
  ({
    readable: new ReadableStream<Uint8Array>({
      start: (controller) => receive((text) => controller.enqueue(new TextEncoder().encode(text))),
    }),
    writable: new WritableStream<Uint8Array>({ write: (chunk) => double.type(new TextDecoder().decode(chunk)) }),
    open: async () => undefined,
    close: async () => undefined,
    setSignals: async () => undefined,
    getInfo: () => ({}),
  }) as unknown as SerialPort;

// The device link is served only on POSIX hosts (native_device_link.c), so on Windows there is no double and no test of it.
if (process.platform !== 'win32') {
  itNative(
    'COM-019 the double of a board answers on the device link what the firmware answered, and tells the same events',
    async () => {
      const flash = mkdtempSync(join(tmpdir(), 'zplc-board-double-'));
      let push: (text: string) => void = () => undefined;
      const double = new BoardDouble(nativeRuntimeBinary, RECORDED_BOARD, flash, (text) => push(text));
      const port = portOf(double, (to) => (push = to));
      try {
        const answers = await askLinkQuestions(port, recorded.programs);
        expect(double.transcript.filter((line) => line.startsWith('!'))).toEqual([]);
        expect(answers).toEqual({ ...recorded.answers, hello: withoutPlant(recorded.answers.hello) });
      } finally {
        await double.stop();
        rmSync(flash, { recursive: true, force: true });
      }
    },
    60_000,
  );

  for (const oldProgramInfo of [false, true]) {
    itNative(
      `FLW-003 after a cut deploy the double answers of its program as ${oldProgramInfo ? 'an older' : 'this'} firmware does`,
      async () => {
        const flash = mkdtempSync(join(tmpdir(), 'zplc-board-double-'));
        const { onBoard: before, current: next } = twinPrograms()[0]!;
        let push: (text: string) => void = () => undefined;
        const double = new BoardDouble(nativeRuntimeBinary, RECORDED_BOARD, flash, (text) => push(text), { oldProgramInfo });
        plugIn(portOf(double, (to) => (push = to)));
        const adapter = new FramedSerialAdapter();
        adapter.disableAutoPolling = true;
        try {
          await adapter.connect();
          const { link } = adapter as unknown as { link: DeviceLink };
          const says = async () => (await link.request('PROGRAM_INFO', {})).crc32;
          await adapter.loadProgram(before);
          expect(await says()).toBe(crc32(before));

          await link.request('PROGRAM_BEGIN', { size: next.length, crc32: crc32(next) });
          expect(await says()).toBe(crc32(oldProgramInfo ? new Uint8Array(before.length) : before));
          const { chunk_max } = await link.request('PROGRAM_BEGIN', { size: next.length, crc32: crc32(next) });
          for (let offset = 0; offset < next.length; offset += chunk_max) {
            await link.request('PROGRAM_CHUNK', { offset, data: next.subarray(offset, offset + chunk_max) });
          }
          expect(await says()).toBe(crc32(oldProgramInfo ? next : before)); // the older firmware names a program that it does not run
          expect(await heldProgramOf(adapter, next)).toBe(oldProgramInfo ? 'untold' : 'other');

          await link.request('PROGRAM_ABORT', {});
          expect(await says()).toBe(crc32(oldProgramInfo ? new Uint8Array(before.length) : before));
          await adapter.reset();
          expect(await says()).toBe(crc32(before));
        } finally {
          await adapter.disconnect();
          await double.stop();
          rmSync(flash, { recursive: true, force: true });
        }
      },
      60_000,
    );
  }
}
