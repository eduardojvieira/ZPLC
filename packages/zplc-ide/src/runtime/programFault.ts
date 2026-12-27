/**
 * The fault that stopped a program (R4-08, R4-09): what the runtime reports of it, and the same fault as a person can act on it,
 * with its cause and its place in the source. The rail, the notices, the tests and the lesson check word it with `faultText`.
 */
import { ZPLC_CONTRACT } from '@zplc/compiler';
import { isFaultUnit, type FaultCause, type LocatedFault } from '../../shared/programFault';
import type { DebugMap } from '../compiler';
import { resolveExecutionLocation } from '../hooks/debugExecutionLocation';
import type { Translator } from '../i18n';
import type { VMInfo } from './debugAdapter';
import type { NativeRuntimeSnapshot } from './nativeProtocol';

const codeOf = (name: string): number => ZPLC_CONTRACT.VM_ERRORS.find((entry) => entry.name === name)?.code ?? -1;
const CAUSE_OF_CODE: ReadonlyMap<number, FaultCause> = new Map([
  [codeOf('ZPLC_VM_DIV_BY_ZERO'), 'divisionByZero'],
  [codeOf('ZPLC_VM_OUT_OF_BOUNDS'), 'outOfRange'],
  [codeOf('ZPLC_VM_WATCHDOG'), 'endless'],
]);
/** The codes of a program that runs or ended its scan. */
const HEALTHY = new Set([codeOf('ZPLC_VM_OK'), codeOf('ZPLC_VM_HALTED'), codeOf('ZPLC_VM_PAUSED')]);

/** The information of a snapshot; of a faulted one, that of the task that faulted, with the reason of the runtime. */
export function vmInfoOf(snapshot: NativeRuntimeSnapshot): VMInfo {
  const cycles = snapshot.stats.cycles;
  const { pc, sp, halted, error } = snapshot.focused_vm;
  if (snapshot.state !== 'error') return { pc, sp, halted, cycles, error };
  const failed =
    snapshot.tasks.find((task) => !HEALTHY.has(task.error)) ??
    snapshot.tasks.find((task) => task.task_id === snapshot.fault?.task_id) ??
    snapshot.focused_vm;
  return { pc: failed.pc, sp: failed.sp, halted: failed.halted, cycles, error: failed.error, fault: snapshot.fault?.reason ?? 'unknown' };
}

/** A scan that ended in a fault. The message is the one of the runtime; `info` says which fault. */
export class ProgramFaultError extends Error {
  readonly info: VMInfo;

  constructor(message: string, info: VMInfo) {
    super(message);
    this.name = 'ProgramFaultError';
    this.info = info;
  }
}

/** The fault of a run that threw, when it threw for one; as a part of the diagnostic of that run (R4-09). */
export const faultOfRun = (error: unknown, debugMap: DebugMap): { fault?: LocatedFault } =>
  error instanceof ProgramFaultError ? { fault: locateFault(error.info, debugMap) } : {};

export function locateFault(info: Pick<VMInfo, 'pc' | 'error' | 'fault'>, debugMap: DebugMap | null): LocatedFault {
  // a missed deadline is of a whole scan: it has no place
  if (info.fault === 'deadline_miss') return { cause: 'deadline', code: 0 };
  if (HEALTHY.has(info.error)) return { cause: 'other', code: 0 };
  const { pouName, line } = resolveExecutionLocation(debugMap, info.pc);
  const source = pouName === null ? undefined : debugMap?.pou[pouName]?.sourceRef;
  const fault: LocatedFault = { cause: CAUSE_OF_CODE.get(info.error) ?? 'other', code: info.error };
  // a name that the rail or another process would refuse is left out here, for every reader the same
  if (pouName !== null && !isFaultUnit(pouName)) return fault;
  return {
    ...fault,
    ...(pouName === null ? {} : { unit: pouName }),
    ...(line !== null && (source === undefined || /\.st$/i.test(source)) ? { line } : {}),
  };
}

/** The fault in words: "division by zero (Motor, line 4)". */
export function faultText(fault: LocatedFault, t: Translator['t']): string {
  const cause =
    fault.cause !== 'other'
      ? t(`fault.cause.${fault.cause}`)
      : fault.code > 0
        ? t('fault.cause.other', { code: fault.code })
        : t('fault.cause.unknown');
  if (fault.unit === undefined) return cause;
  return `${cause} (${fault.line === undefined ? fault.unit : t('studio.status.place', { unit: fault.unit, line: fault.line })})`;
}
