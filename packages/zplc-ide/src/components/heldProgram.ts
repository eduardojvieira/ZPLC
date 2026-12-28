import { ZPLC_CONSTANTS, readArtifact } from '@zplc/compiler';
import type { IDebugAdapter } from '../runtime/debugAdapter';
import { crc32 } from '../runtime/link/frame';
import { useBoardProgram, type HeldProgram } from '../store/boardProgram';
import { useIDEStore } from '../store/useIDEStore';
import type { LastCompileResult } from './debugSessionState';
import { selectRuntimeArtifact } from './runtimeArtifactSelection';

export type { HeldProgram } from '../store/boardProgram';

/** What a board says of its program. */
export type ToldProgram = { loaded: boolean; size: number; crc32: number };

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
 */
export async function heldProgramOf(adapter: Pick<IDebugAdapter, 'heldProgram'> | null, artifact: Uint8Array): Promise<HeldProgram> {
  return compareHeldProgram((await adapter?.heldProgram?.()) ?? null, artifact);
}

/** The same for what the board answered, `null` when it does not say it. */
export function compareHeldProgram(held: ToldProgram | null, artifact: Uint8Array): HeldProgram {
  if (held === null) return 'untold';
  if (!held.loaded) return 'none';
  if (held.size !== artifact.length || held.crc32 !== crc32(artifact)) return 'other';
  return crcNamesTheProgram(artifact) ? 'current' : 'untold';
}

/** Asks the board which program it holds: one that is the current build is as good as deployed, whoever sent it (FLW-003). */
export async function askBoardHeldProgram(
  adapter: IDebugAdapter | null,
  connected: boolean,
  result: LastCompileResult | null,
  currentResult: () => LastCompileResult | null,
): Promise<HeldProgram> {
  if (!result || !connected || !adapter) return 'untold';
  const told = (await adapter.heldProgram?.()) ?? null;
  const held = compareHeldProgram(told, selectRuntimeArtifact(result));
  if (currentResult() !== result) return 'other'; // it was built again meanwhile
  useBoardProgram.getState().recordHeld(adapter, result.compilerRunId, result.debugMap, held, told === null);
  if (held === 'current') {
    const { debug, setDebugMap } = useIDEStore.getState();
    if (debug.debugMap !== result.debugMap) setDebugMap(result.debugMap);
  }
  return held;
}

/** Runs `pass` once now, and again every 150 ms until it says the answer is in; returns a stop function. */
export function repeatUntilAnswered(pass: () => Promise<boolean>): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting = false;
  const hidden = () => typeof document !== 'undefined' && document.hidden;
  const stopWaiting = () => {
    if (!waiting || typeof document === 'undefined') return;
    document.removeEventListener('visibilitychange', onVisible);
    waiting = false;
  };
  const onVisible = () => {
    if (cancelled || hidden()) return;
    stopWaiting();
    timer = setTimeout(() => void run(), 0);
  };
  const waitForVisible = () => {
    if (waiting || typeof document === 'undefined') return;
    waiting = true;
    document.addEventListener('visibilitychange', onVisible);
  };
  const run = async () => {
    if (cancelled) return;
    if (hidden()) {
      waitForVisible();
      return;
    }
    if (await pass()) return;
    if (cancelled) return;
    if (hidden()) {
      waitForVisible();
      return;
    }
    timer = setTimeout(() => void run(), 150);
  };
  if (hidden()) waitForVisible();
  else timer = setTimeout(() => void run(), 0);
  return () => {
    cancelled = true;
    if (timer !== undefined) clearTimeout(timer);
    stopWaiting();
  };
}
