import type { IDebugAdapter } from '../runtime/debugAdapter';
import { useBoardProgram, type HeldProgram } from '../store/boardProgram';
import { useIDEStore } from '../store/useIDEStore';
import type { LastCompileResult } from './debugSessionState';
import { compareHeldProgram } from './heldProgram';
import { selectRuntimeArtifact } from './runtimeArtifactSelection';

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
