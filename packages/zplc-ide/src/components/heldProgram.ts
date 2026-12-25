import { ZPLC_CONSTANTS, readArtifact } from '@zplc/compiler';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { crc32 } from '../runtime/link/frame';

/** What a board holds against the current build. `untold`: it cannot be known which program it holds. */
export type HeldProgram = 'current' | 'other' | 'none' | 'untold';

/**
 * Whether the CRC-32 of the file depends on the program in it. It does when the identity of the program is at the start of the file. In
 * the files of 2.0.0 and 2.0.1 it is at the end, and every program of one size has the same CRC-32 (buildIdOf, codegen.ts).
 */
const crcNamesTheProgram = (artifact: Uint8Array): boolean =>
  readArtifact(artifact).segments[0]?.type === ZPLC_CONSTANTS.SEGMENT_TYPE_BUILD;

/**
 * Compares the program of the board with `artifact` by size and CRC-32. It is `current` only for a file whose CRC-32 names its program;
 * a file of 2.0.x on the board has another CRC-32 and is `other`, also when it is of the same project. The CRC-32 has 32 bits: another
 * program of the same size is taken for the current build in about 1 case in 4 billion.
 *
 * With `toRun` the answer is to start the program, and not only to show it: see `heldProgram` of the adapter.
 */
export async function heldProgramOf(
  adapter: Pick<IDebugAdapter, 'heldProgram'> | null,
  artifact: Uint8Array,
  toRun: boolean,
): Promise<HeldProgram> {
  const held = (await adapter?.heldProgram?.(toRun)) ?? null;
  if (held === null) return 'untold';
  if (!held.loaded) return 'none';
  if (held.size !== artifact.length || held.crc32 !== crc32(artifact)) return 'other';
  return crcNamesTheProgram(artifact) ? 'current' : 'untold';
}
