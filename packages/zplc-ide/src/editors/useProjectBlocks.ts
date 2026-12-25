/**
 * The function blocks and functions the project declares, for the palettes of the visual editors (LNG-008), and its global
 * variables, for the elements that read or write one (LNG-032)
 *
 * SPDX-License-Identifier: MIT
 */

import { useMemo } from 'react';
import { useIDEStore } from '../store/useIDEStore';
import { useProjectSources } from '../store/projectSources';
import { collectProjectBlocks, collectProjectTypes, type ProjectBlock, type ProjectSourceFile } from '../models/projectBlocks';
import { collectProjectGlobals, type ProjectGlobal } from '../models/projectGlobals';
import { isGlobalListFile } from '../project/unlistedSources';

type Files = ReturnType<typeof useIDEStore.getState>['loadedFiles'];
type Sources = ReturnType<typeof useProjectSources.getState>['sources'];

/**
 * The files of the open project: the ones the editor has loaded, which change as they are typed, and the ones it has not
 * (the files the build reads, and every file of a library folder, IDE-023). Not a `.gvl`: no build reads it, so it declares nothing.
 */
function filesOf(files: Files, sources: Sources): ProjectSourceFile[] {
  const loaded = [...files.values()].filter((file) => !isGlobalListFile(file.name));
  const paths = new Set(loaded.map((file) => file.path ?? file.name));
  return [...loaded, ...sources.filter((source) => !paths.has(source.path))];
}

/** The files of the open project as they are now, for what is asked once and not drawn. */
export const openProjectFiles = (): ProjectSourceFile[] =>
  filesOf(useIDEStore.getState().loadedFiles, useProjectSources.getState().sources);

function useProjectFiles<T>(collect: (files: ProjectSourceFile[]) => T): T {
  const files = useIDEStore((state) => state.loadedFiles);
  const sources = useProjectSources((state) => state.sources);
  return useMemo(() => collect(filesOf(files, sources)), [collect, files, sources]);
}

export const useProjectBlocks = (): ProjectBlock[] => useProjectFiles(collectProjectBlocks);
export const useProjectTypes = (): string[] => useProjectFiles(collectProjectTypes);
export const useProjectGlobals = (): ProjectGlobal[] => useProjectFiles(collectProjectGlobals);
