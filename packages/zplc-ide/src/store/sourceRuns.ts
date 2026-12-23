/** Which runs of the compiler were about the same sources (TST-005): no store and no component, so both can ask. */
/** The first compiler run that found the sources as they are now: what a run from here on made is about these sources. */
export function sourcesRunId(state: { compilerRunId: number; sameSourceRuns?: { from: number; to: number } }): number {
  return state.sameSourceRuns?.to === state.compilerRunId ? state.sameSourceRuns.from : state.compilerRunId;
}
