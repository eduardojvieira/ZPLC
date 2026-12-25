import type { IDebugAdapter } from '../runtime/debugAdapter';
import { crc32 } from '../runtime/link/frame';

/** What a board holds against the current build. `untold`: its firmware does not say which program it holds. */
export type HeldProgram = 'current' | 'other' | 'none' | 'untold';

/**
 * Compares the program of the board with `artifact` by size and CRC-32, as the read-back of a deploy does (COM-028). With `toRun` the
 * answer is to start the program, and not only to show it: see `heldProgram` of the adapter.
 */
export async function heldProgramOf(
  adapter: Pick<IDebugAdapter, 'heldProgram'> | null,
  artifact: Uint8Array,
  toRun: boolean,
): Promise<HeldProgram> {
  const held = (await adapter?.heldProgram?.(toRun)) ?? null;
  if (held === null) return 'untold';
  if (!held.loaded) return 'none';
  return held.size === artifact.length && held.crc32 === crc32(artifact) ? 'current' : 'other';
}
