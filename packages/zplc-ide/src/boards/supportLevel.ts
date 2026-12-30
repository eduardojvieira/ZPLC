/**
 * The support level of a board, derived from the evidence records that the board manifest references (IO-015).
 * The level is never a field of the manifest; this is the same rule as support_level_from_records in
 * firmware/zephyr/scripts/zplc_boards.py, which the docs and CI use.
 */
export const SUPPORT_LEVELS = ['cross-build', 'serial-hil', 'human-hil'] as const;
export type SupportLevel = (typeof SUPPORT_LEVELS)[number];

export function isSupportLevel(value: unknown): value is SupportLevel {
  return typeof value === 'string' && (SUPPORT_LEVELS as readonly string[]).includes(value);
}

export interface SupportRecord {
  readonly ref: string;
  readonly firmwareVersion: string;
  readonly commit: string;
  readonly result: 'pass' | 'fail';
}

export interface SupportLevelResult {
  readonly level: SupportLevel;
  readonly records: readonly SupportRecord[];
}

export const HIL_RECORD_SCHEMA = 'zplc.hil-record/1';
/** The only evidence level that raises a board to human-hil; `emulated` and `community-reported` never do (HIL contract). */
export const HARDWARE_LEVEL = 'hardware';
const SERIAL_LEVEL = 'serial-hil';

/**
 * The record's `evidence_level`; a record written before the level existed says `evidence`. A record that says neither
 * names no level, and never counts as hardware evidence (HIL-009).
 */
function evidenceLevel(record: Record<string, unknown>): unknown {
  if ('evidence_level' in record) return record.evidence_level;
  return 'evidence' in record ? record.evidence : undefined;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** The level that a passing record gives, or undefined: the same rule as `_level_of_record` in zplc_boards.py. */
function levelOfRecord(record: Record<string, unknown>): 'human-hil' | 'serial-hil' | undefined {
  const level = evidenceLevel(record);
  const evidence = record.evidence;
  if (level === HARDWARE_LEVEL && (evidence === undefined || evidence === null || evidence === HARDWARE_LEVEL) && !('exception' in record))
    return 'human-hil';
  const exception = record.exception;
  if (
    level === SERIAL_LEVEL &&
    record.evidence_level === SERIAL_LEVEL &&
    evidence === SERIAL_LEVEL &&
    !('emulator' in record) &&
    typeof exception === 'object' &&
    exception !== null &&
    !Array.isArray(exception) &&
    ['by', 'order', 'date'].every((key) => isText((exception as Record<string, unknown>)[key]))
  )
    return SERIAL_LEVEL;
  return undefined;
}

function asApplicableRecord(
  boardId: string,
  value: unknown,
): { level: 'human-hil' | 'serial-hil'; firmwareVersion: string; commit: string; result: 'pass' | 'fail' } | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const { schema, board_id: board, firmware_version: version, commit, image_sha256: hash, result } = record;
  const level = levelOfRecord(record);
  if (level === undefined) return undefined; // an emulated or reported run never raises the level
  if (schema !== HIL_RECORD_SCHEMA || board !== boardId) return undefined;
  if (!isText(version)) return undefined;
  if (typeof commit !== 'string' || !/^[0-9a-f]{40}$/.test(commit)) return undefined;
  if (typeof hash !== 'string' || !/^[0-9a-f]{64}$/.test(hash)) return undefined;
  if (result !== 'pass' && result !== 'fail') return undefined;
  return { level, firmwareVersion: version, commit, result };
}

/** `records` pairs each manifest reference with the parsed JSON of the record file (null when it could not be read). */
export function supportLevelFromRecords(boardId: string, records: ReadonlyArray<readonly [string, unknown]>): SupportLevelResult {
  const applicable: SupportRecord[] = [];
  const passed = new Set<SupportLevel>();
  for (const [ref, value] of records) {
    const record = asApplicableRecord(boardId, value);
    if (!record) continue;
    applicable.push({ ref, firmwareVersion: record.firmwareVersion, commit: record.commit, result: record.result });
    if (record.result === 'pass') passed.add(record.level);
  }
  const level: SupportLevel = passed.has('human-hil') ? 'human-hil' : passed.has('serial-hil') ? 'serial-hil' : 'cross-build';
  return { level, records: applicable };
}

/**
 * The level of a board whose records are files: `readText` returns the text of the file a manifest reference names, or
 * undefined when it cannot be read. A file that is missing, unreadable or not JSON leaves the board at cross-build.
 */
export async function supportLevelFromFiles(
  boardId: string,
  refs: readonly string[],
  readText: (ref: string) => Promise<string | undefined>,
): Promise<SupportLevel> {
  const records: Array<readonly [string, unknown]> = [];
  for (const ref of refs) {
    let value: unknown = null;
    try {
      value = JSON.parse((await readText(ref)) ?? 'null');
    } catch {
      value = null;
    }
    records.push([ref, value]);
  }
  return supportLevelFromRecords(boardId, records).level;
}
