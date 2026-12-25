/**
 * The global variables a project declares, as names a diagram may read and write (LNG-032).
 *
 * Only Structured Text files declare them, in `VAR_GLOBAL`; a file that does not parse gives none, and its diagnostics
 * come from the build. The first declaration of a name wins, as it does for the blocks (`projectBlocks.ts`).
 */

import { parse } from '@zplc/compiler';
import { typeText, type ProjectSourceFile } from './projectBlocks';

export interface ProjectGlobal {
  name: string;
  type: string;
  /** `VAR_GLOBAL CONSTANT`: a diagram reads it and does not write it. */
  constant: boolean;
  /** The file that declares it. */
  source: string;
}

export function collectProjectGlobals(files: Iterable<ProjectSourceFile>): ProjectGlobal[] {
  const globals = new Map<string, ProjectGlobal>();
  for (const file of files) {
    if (file.language !== 'ST' || !/VAR_GLOBAL/i.test(file.content)) continue;
    try {
      for (const block of parse(file.content).globalVars)
        for (const variable of block.variables) {
          const key = variable.name.toUpperCase();
          if (!globals.has(key))
            globals.set(key, {
              name: variable.name,
              type: typeText(variable.dataType),
              constant: block.isConstant,
              source: file.path ?? file.name,
            });
        }
    } catch {
      continue;
    }
  }
  return [...globals.values()].sort((first, second) => (first.name.toUpperCase() < second.name.toUpperCase() ? -1 : 1));
}

export function findProjectGlobal(globals: readonly ProjectGlobal[] | undefined, name: string): ProjectGlobal | undefined {
  const key = name.toUpperCase();
  return globals?.find((global) => global.name.toUpperCase() === key);
}
