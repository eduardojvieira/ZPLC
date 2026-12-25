import type { IDebugAdapter } from '../runtime/debugAdapter';
import { crc32 } from '../runtime/link/frame';

/** What a board holds against the current build. `untold`: its firmware does not say which program it holds. */
export type HeldProgram = 'current' | 'other' | 'none' | 'untold';

/**
 * Compares the program of the board with `artifact`. Another size or another CRC-32 is another program. The same size and CRC-32 is no
 * proof that it is the same one: a file ends with the CRC of its own content, and the CRC-32 of such a file does not depend on that
 * content (zplc_retain_identity_from_artifact, zplc_retain.c). So this never says `current`, until the files carry something that tells
 * them apart; heldProgram.test.ts has the pairs that must prove it. With `toRun` the answer is to start the program, and not only to
 * show it: see `heldProgram` of the adapter.
 */
export async function heldProgramOf(
  adapter: Pick<IDebugAdapter, 'heldProgram'> | null,
  artifact: Uint8Array,
  toRun: boolean,
): Promise<HeldProgram> {
  const held = (await adapter?.heldProgram?.(toRun)) ?? null;
  if (held === null) return 'untold';
  if (!held.loaded) return 'none';
  return held.size === artifact.length && held.crc32 === crc32(artifact) ? 'untold' : 'other';
}
