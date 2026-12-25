/**
 * What the last build says of the sources, beside what the loaded program says of itself. `debug.debugMap` is the map of the program in
 * the runtime: Trace, Watch, the breakpoints and the diagrams read it, and a build does not change it. An editor that asks what the
 * sources declare now (the plant map) reads this one.
 */
import type { DebugMap } from '../compiler';
import type { IDEState } from './ideStoreTypes';
import { sourcesRunId } from './sourceRuns';

/** The debug map of the build of the current sources, loaded or not; null when they changed after the last build. */
export function debugMapOfSources(state: IDEState): DebugMap | null {
  const { builtProgram, debug } = state;
  const from = sourcesRunId(state);
  if (builtProgram && builtProgram.compilerRunId >= from) return builtProgram.debugMap;
  return (debug.debugMapRunId ?? -1) >= from ? debug.debugMap : null;
}
