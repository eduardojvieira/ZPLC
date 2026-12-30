// WE-06, SU-30: what a refusal of the simulation says, through the real runtime, the real handler table of the main process and the prefix
// that Electron puts before the message of a rejected call; and the same over the runtime of the browser. No exception reaches the person.
import { describe, expect, it } from 'bun:test';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createIpcHandlers } from '../../electron/ipcHandlers';
import { NativeSimulationSupervisor } from '../../shared/nativeSimulationSupervisor';
import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { cleanUp } from '../test/cleanUp';
import { builtWasmModule, itWasm } from '../cli/wasmModuleGuard';
import { compileSingleFileWithTask } from '../compiler';
import { translatorFor } from '../i18n';
import { LinkError, LinkTimeoutError } from './link/deviceLink';
import { NativeAdapter, type NativeSimulationApi } from './nativeAdapter';
import { DEVICE_ADMISSION_CODE, DeviceAdmissionError } from './deviceHandshake';
import { draftMismatchMessage } from './draftCounter';
import { deployRefusalText, refusalText } from './refusalText';
import { createWasmSimulationApi } from './wasmRuntime';

const { t } = translatorFor('en');
const CHANNEL = 'native-simulation:request';
const build = (tasks: string) => compileSingleFileWithTask(tasks, 'ST', { sourceRef: 'src/main.st', programName: 'Main' }).zplcFile;
const PROGRAM = 'PROGRAM Main\nVAR X : INT; END_VAR\nX := X + 1;\nEND_PROGRAM';

/** The requests of an adapter as the window makes them: a rejection is what the main process says, after Electron's prefix. */
function throughMain(supervisor: NativeSimulationSupervisor): NativeSimulationApi {
  const request = (_owner: unknown, asked: never) => supervisor.request(asked);
  const table = createIpcHandlers({ nativeSimulation: { request } } as never);
  const handler = table[CHANNEL]!;
  return {
    startSession: () => supervisor.startSession(),
    stopSession: () => supervisor.stopSession(),
    request: async (request: never) => {
      try {
        return await handler.run({ ownerId: 1, epoch: 1 }, [request]);
      } catch (error) {
        const said = typeof handler.failure === 'function' ? handler.failure(error) : handler.failure;
        throw new Error(`Error invoking remote method '${CHANNEL}': Error: ${said ?? 'Request denied'}`);
      }
    },
    onEvent: (callback: never) => supervisor.onEvent(callback),
  } as never;
}

const refusalOf = (work: Promise<unknown>) =>
  work.then(
    () => {
      throw new Error('not refused');
    },
    (error: unknown) => error,
  );

async function cases(adapter: NativeAdapter) {
  await adapter.connect();
  expect(refusalText(await refusalOf(adapter.start()), t)).toBe(t('refusal.simulation.INVALID_STATE'));
  expect(refusalText(await refusalOf(adapter.loadProgram(new Uint8Array(64))), t)).toBe(t('refusal.simulation.PROGRAM_LOAD_FAILED'));
  await adapter.loadProgram(build(PROGRAM));
  await adapter.start();
  expect(refusalText(await refusalOf(adapter.resume()), t)).toBe(t('refusal.simulation.INVALID_STATE'));
}

describe('a refusal of the simulation is a sentence, not an exception (WE-06)', () => {
  const native = async (body: (adapter: NativeAdapter) => Promise<void>) => {
    const root = await mkdtemp(join(tmpdir(), 'zplc-refusal-'));
    const supervisor = new NativeSimulationSupervisor({
      clientName: 'zplc-refusal-test',
      clientVersion: '0',
      environment: { ...process.env, ZPLC_NATIVE_SIM_BIN: nativeRuntimeBinary, ZPLC_PERSIST_ROOT: root },
    });
    const adapter = new NativeAdapter(throughMain(supervisor));
    try {
      await body(adapter);
    } finally {
      await adapter.disconnect().catch(() => undefined);
      await cleanUp(() => supervisor.stopSession().catch(() => undefined), root);
    }
  };
  itNative('native runtime', () => native(cases), 30_000);
  const browser = () => createWasmSimulationApi({ loadModule: async () => builtWasmModule().bytes });
  itWasm('browser runtime', () => cases(new NativeAdapter(browser())), 60_000);

  itNative(
    'SU-30 a breakpoint in a program with two tasks says that it needs one task',
    () =>
      native(async (adapter) => {
        const { compileMultiTaskProject } = await import('../compiler');
        const task = (name: string) => ({ name, trigger: 'cyclic', interval_ms: 10, priority: 1, programs: [name] });
        const source = (name: string) => ({ name, sourceRef: `src/${name}.st`, language: 'ST', content: PROGRAM.replace('Main', name) });
        const { zplcFile } = compileMultiTaskProject(
          { schemaVersion: 2, name: 'Two', version: '1.0.0', tasks: [task('A'), task('B')] } as never,
          [source('A'), source('B')] as never,
        );
        await adapter.connect();
        await adapter.loadProgram(zplcFile);
        expect(refusalText(await refusalOf(adapter.setBreakpoint(0)), t)).toBe(t('refusal.simulation.BREAKPOINTS_ONE_TASK'));
      }),
    30_000,
  );
});

describe('why ZPLC sent no program (WE-20)', () => {
  it('has a sentence for each code, and none for a result that is unknown: that program was sent', () => {
    for (const code of Object.values(DEVICE_ADMISSION_CODE)) {
      const text = deployRefusalText(new DeviceAdmissionError(code), t);
      if (code === DEVICE_ADMISSION_CODE.RESULT_UNKNOWN) expect(text).toBeNull();
      else expect(text).toMatch(/^[A-Z][^{}]+\.$/);
    }
  });

  it('LF-05 gives the numbers of the detail in the language of the interface', () => {
    const { BYTECODE_ABI_MISMATCH, ARTIFACT_TOO_LARGE } = DEVICE_ADMISSION_CODE;
    const es = (code: (typeof DEVICE_ADMISSION_CODE)[keyof typeof DEVICE_ADMISSION_CODE], detail: string) =>
      deployRefusalText(new DeviceAdmissionError(code, detail), translatorFor('es').t);
    expect(es(BYTECODE_ABI_MISMATCH, draftMismatchMessage(5, 6))).toEndWith('de ZPLC. (borrador de contrato 5 frente a 6)');
    expect(es(BYTECODE_ABI_MISMATCH, draftMismatchMessage(5, null))).toEndWith('(borrador de contrato 5 frente a 0)');
    const large = 'The program is 512 bytes and this device accepts at most 256.';
    expect(es(ARTIFACT_TOO_LARGE, large)).toEndWith('(El programa pesa 512 bytes y la placa acepta como máximo 256)');
    expect(deployRefusalText(new DeviceAdmissionError(BYTECODE_ABI_MISMATCH, draftMismatchMessage(5, 6)), t)).toEndWith(
      '(contract draft 5 against 6)',
    );
  });
});

describe('a refusal of the board (WE-07)', () => {
  it('takes away what Electron puts before a message it does not know', () => {
    const wrapped = `Error invoking remote method '${CHANNEL}': Error: the program is 9 bytes`;
    expect(refusalText(new Error(wrapped), t)).toBe('the program is 9 bytes');
  });

  it('has words for what a person can act on, and names the rest', () => {
    const reset = t('toolbar.reset.label');
    expect(refusalText(new LinkError('STOP was refused: STATE', 11, 'STATE'), t)).toBe(t('refusal.board.state', { reset }));
    expect(refusalText(new LinkTimeoutError('No answer to message 9 within 2000 ms'), t)).toBe(t('refusal.board.timeout'));
    expect(refusalText(new Error('Command timeout'), t)).toBe(t('refusal.board.timeout'));
    expect(refusalText(new LinkError('RUN was refused: CRC', 15, 'CRC'), t)).toBe('The board refused it (CRC).');
    expect(refusalText(new Error('ERROR: scheduler busy'), t)).toBe('The board answered: scheduler busy');
    expect(refusalText(new Error('the program is 9 bytes'), t)).toBe('the program is 9 bytes');
  });
});
