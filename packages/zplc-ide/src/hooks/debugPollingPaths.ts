import { findVariable, type DebugMap } from '../compiler';
import { parseMonitorKey, readTypeOf, resolveVariable, type ReadType } from '../monitoring/debugVariables';

export interface PolledDebugVariableDescriptor {
  name: string;
  address: number;
  type: ReadType;
  forceable: boolean;
  bitOffset?: number;
  maxLength?: number;
}

/** A path that the map lists is a variable, which has its members beside it when it has any; any other path is a member. */
const isMember = (debugMap: DebugMap, path: string): boolean => !Object.values(debugMap.pou).some((pou) => Object.hasOwn(pou.vars, path));

/** What the poll reads for a path; null when the map does not have it, and when it has no value of its own (see readTypeOf). */
export function describePolledDebugVariable(debugMap: DebugMap | null, varPath: string): PolledDebugVariableDescriptor | null {
  if (!debugMap) {
    return null;
  }

  // a variable of an open diagram is named with its file: two programs have a `_rung1_result` (LNG-006)
  const monitored = parseMonitorKey(varPath);
  if (monitored) {
    const variable = resolveVariable(debugMap, monitored.sourceRef, monitored.variable);
    return !variable?.readAs
      ? null
      : {
          name: varPath,
          address: variable.address,
          type: variable.readAs,
          forceable: false,
          bitOffset: variable.bitOffset,
          maxLength: variable.type === 'STRING' && variable.size ? Math.max(0, variable.size - 3) : undefined,
        };
  }

  const found = findVariable(debugMap, varPath);
  const type = found && readTypeOf(found.varInfo, isMember(debugMap, varPath));
  if (!type) {
    return null;
  }

  return {
    name: varPath,
    address: found.absoluteAddr,
    type,
    forceable: found.varInfo.region === 'IPI',
    bitOffset: found.varInfo.bitOffset,
    maxLength: found.varInfo.type === 'STRING' && found.varInfo.size ? Math.max(0, found.varInfo.size - 3) : undefined,
  };
}

export function buildPolledDebugPaths(
  watchVariables: string[],
  debugMap: DebugMap | null,
  livePreviewEnabled: boolean,
  cap = 64,
  monitored: readonly string[] = [],
): string[] {
  const pathSet = new Set<string>(watchVariables);

  if (!livePreviewEnabled || !debugMap || pathSet.size >= cap) {
    // what the open diagrams show is read in addition: it is what their editors ask for, whatever the preview is
    return Array.from(new Set([...Array.from(pathSet).slice(0, cap), ...monitored]));
  }

  outer: for (const [, pouInfo] of Object.entries(debugMap.pou)) {
    for (const varName of Object.keys(pouInfo.vars)) {
      if (pathSet.size >= cap) {
        break outer;
      }
      pathSet.add(varName);
    }
  }

  return Array.from(new Set([...pathSet, ...monitored]));
}
