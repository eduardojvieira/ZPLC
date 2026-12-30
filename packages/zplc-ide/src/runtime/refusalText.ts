/**
 * What a person reads when the simulation or the board does not do what was asked (WE-06, WE-07). A refusal of the simulation arrives as
 * the exception of an IPC call, one of the board as an error of its link or a line of its shell: neither is a sentence for a person.
 */
import type { Translator } from '../i18n';
import { DEVICE_ADMISSION_CODE, type DeviceAdmissionError } from './deviceHandshake';
import { LinkError, LinkTimeoutError } from './link/deviceLink';
import { BoardStillForcesError, WriteNotSentError } from './sharedByte';
import { StopCancelledError, StopInterruptedError } from './stopErrors';

const SIMULATION_CODES = [
  'PROGRAM_LOAD_FAILED',
  'INVALID_REQUEST',
  'INVALID_STATE',
  'STALE_PROGRAM',
  'FORCE_ACTIVE',
  'GENERATION_EXHAUSTED',
  'COMMIT_UNKNOWN',
  'RUNTIME_FAILURE',
  'BREAKPOINTS_ONE_TASK',
] as const;
type SimulationCode = (typeof SIMULATION_CODES)[number];

/** The code that the main process and the browser runtime put at the end of the message of a refusal. */
function simulationCode(message: string): SimulationCode | undefined {
  if (message.includes('requires an unambiguous task')) return 'BREAKPOINTS_ONE_TASK';
  const code = /\(([A-Z_]+)\)\.?$/.exec(message)?.[1];
  return SIMULATION_CODES.find((known) => known === code);
}

/**
 * Why ZPLC did not send a program to the board (WE-20): one sentence for each code, with what to do. What only the detail tells (which
 * addresses, which numbers) follows in brackets. `null` when the program was sent and only its result is unknown.
 */
export function deployRefusalText(error: DeviceAdmissionError, t: Translator['t']): string | null {
  if (error.code === DEVICE_ADMISSION_CODE.RESULT_UNKNOWN) return null;
  const reason = t(`refusal.deploy.${error.code}`);
  return error.detail ? `${reason} (${numbersOf(error.detail, t).replace(/\.$/, '')})` : reason;
}

/** The detail of a refusal is in English, as the firmware and the log say it. The two that give numbers have words of their own (LF-05). */
function numbersOf(detail: string, t: Translator['t']): string {
  const [, program, board] = /contract draft (\w+), this runtime is draft (\w+)$/.exec(detail) ?? [];
  if (program && board) return t('refusal.deploy.drafts', { program: program.replace('none', '0'), board: board.replace('none', '0') });
  const [, size, max] = /^The program is (\d+) bytes and this device accepts at most (\d+)\.$/.exec(detail) ?? [];
  return size && max ? t('deploy.mismatch.size', { size, max }) : detail;
}

/** The title of the same: a program that the board refused was sent, at least in part. */
export const deployRefusalTitle = ({ code }: DeviceAdmissionError) =>
  code === DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_KEPT || code === DEVICE_ADMISSION_CODE.STOP_INTERRUPTED_UNKNOWN
    ? ('refusal.title.deployInterrupted' as const)
    : code === DEVICE_ADMISSION_CODE.PROGRAM_KEPT || code === DEVICE_ADMISSION_CODE.PROGRAM_REFUSED
      ? ('refusal.title.deployRefused' as const)
      : ('refusal.title.deploy' as const);

export function refusalText(error: unknown, t: Translator['t']): string {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof BoardStillForcesError)
    return t(error.count === 1 ? 'refusal.board.forcesStillHeld.one' : 'refusal.board.forcesStillHeld.other', { count: error.count });
  if (error instanceof WriteNotSentError && error.reason === 'garbled') return t('forceByte.garbled');
  if (error instanceof WriteNotSentError)
    return error.reason === 'held' ? t('forceByte.inTheWay', { names: error.names.join(', ') }) : t('forceByte.unreadable');
  if (error instanceof StopCancelledError) return t('refusal.board.stopCancelled');
  if (error instanceof StopInterruptedError) return t('refusal.board.stopInterrupted');
  if (error instanceof LinkTimeoutError || message === 'Command timeout') return t('refusal.board.timeout');
  if (error instanceof LinkError) {
    if (error.errorName === 'STATE') return t('refusal.board.state', { reset: t('toolbar.reset.label') });
    if (error.errorName === 'BUSY') return t('refusal.board.busy');
    return t('refusal.board.other', { code: error.errorName });
  }
  if (/^ERROR:/.test(message)) return t('refusal.board.answered', { text: message.replace(/^ERROR:\s*/, '') });
  const code = simulationCode(message);
  if (code) return t(`refusal.simulation.${code}`);
  return message.replace(/^Error invoking remote method '[^']*': (Error: )*/, '');
}
