// The double of a board against what the firmware answered to the same questions (linkQuestions.ts). The CI asks the running firmware them
// again (firmwareSession.ts). Neither is evidence of a physical board.
import { expect } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { CAPABILITY } from '../runtime/link/protocol.generated';
import { BoardDouble } from './boardDouble';
import { RECORDED_BOARD } from './firmwareShell';
import recorded from './fixtures/firmwareLinkAnswers.json';
import { askLinkQuestions } from './linkQuestions';

/** The plant I/O mode is the one thing of the firmware that the double does not serve, and it says so. */
const withoutPlant = (answer: string) =>
  answer.replace(/"capabilities":(\d+)/, (_all, bits: string) => `"capabilities":${Number(bits) & ~CAPABILITY.PLANT}`);

// The device link is served only on POSIX hosts (native_device_link.c), so on Windows there is no double and no test of it.
if (process.platform !== 'win32') {
  itNative(
    'COM-019 the double of a board answers on the device link what the firmware answered, and tells the same events',
    async () => {
      const flash = mkdtempSync(join(tmpdir(), 'zplc-board-double-'));
      let push: (text: string) => void = () => undefined;
      const double = new BoardDouble(nativeRuntimeBinary, RECORDED_BOARD, flash, (text) => push(text));
      const port = {
        readable: new ReadableStream<Uint8Array>({
          start: (controller) => void (push = (text) => controller.enqueue(new TextEncoder().encode(text))),
        }),
        writable: new WritableStream<Uint8Array>({ write: (chunk) => double.type(new TextDecoder().decode(chunk)) }),
        open: async () => undefined,
        close: async () => undefined,
        setSignals: async () => undefined,
        getInfo: () => ({}),
      };
      try {
        const answers = await askLinkQuestions(port as unknown as SerialPort, recorded.programs);
        expect(double.transcript.filter((line) => line.startsWith('!'))).toEqual([]);
        expect(answers).toEqual({ ...recorded.answers, hello: withoutPlant(recorded.answers.hello) });
      } finally {
        await double.stop();
        rmSync(flash, { recursive: true, force: true });
      }
    },
    60_000,
  );
}
