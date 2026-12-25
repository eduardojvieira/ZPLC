import { afterEach, describe, expect, it } from 'bun:test';
import { ZPLC_CONSTANTS } from '@zplc/compiler';
import { answerConfirmation, currentConfirmation, mountConfirmHost } from '../store/actionConfirm';
import { useDeployedProgram } from '../store/deployedProgram';
import { useNotifications } from '../store/notifications';
import { PROGRAM_LOAD_STATE, type LastCompileResult } from './debugSessionState';
import { performHardwareDeploy, type DeployDeps } from './deployFlow';
import { t } from '../i18n';
import { DEVICE_ADMISSION_CODE, DeviceAdmissionError } from '../runtime/deviceHandshake';

function artifact(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(ZPLC_CONSTANTS.HEADER_SIZE);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, ZPLC_CONSTANTS.MAGIC, true);
  view.setUint16(4, ZPLC_CONSTANTS.VERSION_MAJOR, true);
  view.setUint16(6, ZPLC_CONSTANTS.VERSION_MINOR, true);
  view.setUint32(ZPLC_CONSTANTS.DRAFT_COUNTER_OFFSET, ZPLC_CONSTANTS.DRAFT_COUNTER, true);
  return bytes;
}

const systemInfo = {
  board: 'stm32f746g_disco',
  board_profile: 'stm32f746g_disco/stm32f746xx',
  zplc_version: '1.0.0',
  zephyr_version: '4.0.0',
  uptime_ms: 0,
  cpu_freq_mhz: 216,
  device_protocol_version: 1,
  bytecode_abi_major: 1,
  bytecode_abi_minor: 0,
  draft_counter: ZPLC_CONSTANTS.DRAFT_COUNTER,
  capabilities: { fpu: true, mpu: true, scheduler: true, max_tasks: 4 },
  memory: { work_size: 1, retain_size: 1, ipi_size: 1, opi_size: 1 },
};

const result = {
  bytecode: artifact(),
  zplcFile: artifact(),
  assembly: '',
  fileName: 'main.zplc',
  codeSize: 0,
  hasTaskSegment: true,
  taskCount: 1,
  debugMap: {},
  revision: 3,
  compilerRunId: 9,
} as unknown as LastCompileResult;

function harness(overrides: Partial<DeployDeps> = {}) {
  const calls: string[] = [];
  const logs: string[] = [];
  const states: string[] = [];
  let session: unknown = 'session-1';
  const deps: DeployDeps = {
    result,
    running: false,
    project: () => ({ session, board: 'stm32f746g_disco', name: 'Pump station' }),
    currentResult: () => result,
    compilerRunId: () => 9,
    compileRevision: () => 3,
    systemInfo: () => systemInfo,
    loadProgram: async () => {
      calls.push('load');
    },
    setProgramLoadState: (state) => {
      states.push(state);
    },
    log: (entry) => {
      logs.push(`${entry.type}: ${entry.message}`);
    },
    ...overrides,
  };
  return {
    deps,
    calls,
    logs,
    states,
    changeSession: () => {
      session = 'session-2';
    },
  };
}

/** Waits for the dialog to open, lets the test look at it, and answers. */
async function answerWhenAsked(answer: boolean, inspect?: (request: NonNullable<ReturnType<typeof currentConfirmation>>) => void) {
  for (let turns = 0; turns < 200 && currentConfirmation() === null; turns += 1) await new Promise((resolve) => setTimeout(resolve, 1));
  const request = currentConfirmation();
  if (!request) throw new Error('the deploy dialog never opened');
  inspect?.(request);
  answerConfirmation(answer);
}

let unmount: (() => void) | null = null;
// The notification store is shared by every test file of the run, so what these tests report must not stay in it.
const close = () => {
  unmount?.();
  unmount = null;
};
afterEach(() => {
  close();
  useNotifications.setState(useNotifications.getInitialState(), true);
});
const open = () => {
  unmount = mountConfirmHost();
};

describe('COM-028 and UX-019 the deploy goes through the dialog and nowhere else', () => {
  it('UX-019 sends nothing when the person cancels, and says so', async () => {
    open();
    const { deps, calls, logs } = harness();
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(false, (request) =>
      expect(request).toMatchObject({ title: 'Deploy to the device?', actionLabel: 'Deploy', cancelLabel: 'Cancel' }),
    );
    await flow;
    expect(calls).toEqual([]);
    expect(logs).toEqual(['info: Hardware deploy cancelled; no program was sent.']);
    expect(useNotifications.getState().items.some((item) => item.title === 'Deploy cancelled')).toBe(true);
  });

  it('COM-028 writes the confirmed program only after the person chose the action, and leaves it deployed and stopped', async () => {
    open();
    const calls: string[] = [];
    const { deps, logs, states } = harness({
      loadProgram: async (data) => {
        calls.push(`load:${data.byteLength}:${currentConfirmation() === null ? 'after-dialog' : 'during-dialog'}`);
      },
    });
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(true);
    await flow;
    expect(calls).toEqual([`load:${ZPLC_CONSTANTS.HEADER_SIZE}:after-dialog`]);
    expect(states).toEqual([PROGRAM_LOAD_STATE.LOADED]);
    expect(logs.at(-1)).toBe('success: Program deployed and stopped.');
    // LRN-023: the hardware grade's program hash is the SHA-256 of the artifact that was sent
    const sent = new Uint8Array(await crypto.subtle.digest('SHA-256', artifact()));
    for (let turns = 0; turns < 50 && useDeployedProgram.getState().sha256 === null; turns += 1)
      await new Promise((resolve) => setTimeout(resolve, 1));
    expect(useDeployedProgram.getState().sha256).toBe([...sent].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
  });

  it('UX-019 names the action "Stop PLC and deploy" when the PLC is running', async () => {
    open();
    const { deps, calls } = harness({ running: true });
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(false, (request) => expect(request).toMatchObject({ actionLabel: 'Stop PLC and deploy', destructive: true }));
    await flow;
    expect(calls).toEqual([]);
  });

  it('COM-028 refuses to write when the project changed while the dialog was open', async () => {
    open();
    const { deps, calls, logs, changeSession } = harness();
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(true, () => changeSession());
    await flow;
    expect(calls).toEqual([]);
    expect(logs).toEqual(['warning: Project changed before deploy confirmation. Build the current source before deploying.']);
  });

  it('UX-019 shows the rows that do not match when the device refuses the program, and writes nothing', async () => {
    open();
    const { deps, calls, logs, states } = harness({ systemInfo: () => ({ ...systemInfo, board_profile: 'rpi_pico/rp2040' }) });
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(true, (request) => {
      expect(request).toMatchObject({ title: 'Deploy blocked', actionLabel: null, cancelLabel: 'Close' });
    });
    await flow;
    expect(calls).toEqual([]);
    expect(states).toEqual([PROGRAM_LOAD_STATE.EMPTY]);
    expect(logs).toEqual(['error: Hardware deploy preflight failed. No program was sent.']);
  });

  it('COM-028 reports an unconfirmed device state when the transfer fails after it started', async () => {
    open();
    const { deps, logs } = harness({
      loadProgram: async () => {
        throw new Error('link lost');
      },
    });
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(true);
    await flow;
    expect(logs.at(-1)).toBe(`error: ${t('deploy.unconfirmed')}`);
    expect(useDeployedProgram.getState().sha256).toBeNull(); // LRN-023: no hash of a program the board may not hold
  });

  it('COM-028 passes on whether the dialog said that the PLC stops, and says what the board holds when it knows', async () => {
    for (const running of [false, true]) {
      open();
      const accepted: unknown[] = [];
      const { deps } = harness({ running, loadProgram: async (_data, _map, _board, options) => void accepted.push(options) });
      const flow = performHardwareDeploy(deps);
      await answerWhenAsked(true);
      await flow;
      expect(accepted).toMatchObject([{ stopAccepted: running }]);
      close();
    }
    for (const [code, message] of [
      [DEVICE_ADMISSION_CODE.RUNNING, t('deploy.startedMeanwhile')],
      [DEVICE_ADMISSION_CODE.STOP_FAILED, t('deploy.stopFailed')],
      [DEVICE_ADMISSION_CODE.PROGRAM_KEPT, t('deploy.kept', { detail: 'the reason' })],
      [DEVICE_ADMISSION_CODE.PROGRAM_REFUSED, t('deploy.notTaken', { detail: 'the reason' })],
      [DEVICE_ADMISSION_CODE.RESULT_UNKNOWN, t('deploy.unconfirmed')],
    ] as const) {
      open();
      const { deps, logs } = harness({
        running: true,
        loadProgram: async () => {
          throw new DeviceAdmissionError(code, 'the reason');
        },
      });
      const flow = performHardwareDeploy(deps);
      await answerWhenAsked(true);
      await flow;
      expect(logs.at(-1)).toBe(`error: ${message}`);
      close();
    }
  });

  it('UX-026 says that the board is storing the program while it does, and then that it is deployed', async () => {
    open();
    const titles: string[] = [];
    const title = () => titles.push(useNotifications.getState().items.at(-1)?.title ?? '');
    const { deps } = harness({
      loadProgram: async (_data, _map, _board, options) => {
        title();
        options.onStoring();
        title();
      },
    });
    const flow = performHardwareDeploy(deps);
    await answerWhenAsked(true);
    await flow;
    title();
    expect(titles).toEqual(['Deploying program', 'The board is storing the program', 'Program deployed and stopped']);
  });

  it('UX-019 never writes when no dialog can be shown, because nobody was asked', async () => {
    const { deps, calls, logs } = harness();
    await performHardwareDeploy(deps);
    expect(calls).toEqual([]);
    expect(logs).toEqual(['info: Hardware deploy cancelled; no program was sent.']);
  });
});
