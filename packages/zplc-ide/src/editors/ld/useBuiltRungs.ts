/**
 * Whether a rung on screen is the one the loaded program was built from (LNG-006). A Ladder stays editable while its program runs, and
 * the states of the debug map belong to the cells of the build: on a rung that changed they would draw power the program does not have.
 */
import { useMemo } from 'react';
import type { LDRung } from '../../models/ld';
import { loadLDFile } from '../../models/visualFileLoad';
import { useIDEStore } from '../../store/useIDEStore';
import { powerShape } from './powerFlow';

export function useBuiltRungs(): (rung: LDRung) => boolean {
  const path = useIDEStore((state) => (state.activeFileId ? state.loadedFiles.get(state.activeFileId)?.path : undefined));
  const built = useIDEStore((state) => (path === undefined ? undefined : state.debug.builtLadder?.get(path)));
  // a file that was opened after the program was loaded: its text at the build is not known, so any later change of the sources counts
  const unchanged = useIDEStore((state) => state.debug.debugMapRunId === state.compilerRunId);
  return useMemo(() => {
    if (built === undefined) return () => unchanged;
    const loaded = loadLDFile(path!, built);
    const shapes = new Map(loaded.ok ? loaded.model.rungs.map((rung) => [rung.id, powerShape(rung)]) : []);
    // the editor asks again on every poll, with the same rungs
    const known = new WeakMap<LDRung, boolean>();
    return (rung) => {
      let same = known.get(rung);
      if (same === undefined) known.set(rung, (same = shapes.get(rung.id) === powerShape(rung)));
      return same;
    };
  }, [built, path, unchanged]);
}
