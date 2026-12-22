import { findVariable } from '../compiler';
import type { DebugMap } from '../compiler';
import { describePolledDebugVariable } from '../hooks/debugPollingPaths';
import type { WatchForceEntry } from '../runtime/debugAdapter';
import type { LiveValue } from '../store/useIDEStore';

/** Why a row has no value; the Watch panel says it in the language of the interface. */
export type WatchRowError = 'noPath' | 'noDebugMap' | 'notFound';

export interface DebugWatchRowResult {
  value: LiveValue | null;
  type: string | null;
  address: number | null;
  region: string | null;
  size: number | null;
  maxLength?: number;
  loading: boolean;
  exists: boolean;
  error: WatchRowError | null;
  forced: boolean;
  forceEntry: WatchForceEntry | null;
  /** A block instance, a structure or an array: it has no value to show, write or force. */
  aggregate?: boolean;
  /** For an aggregate, a member that has a value, as a path to watch. */
  member?: string;
}

export interface DebugWatchRow {
  path: string;
  result: DebugWatchRowResult;
}

export function buildDebugWatchRows(
  watchVariables: string[],
  debugMap: DebugMap | null,
  liveValues: Map<string, LiveValue>,
  forcedValues: Map<string, WatchForceEntry>,
  isPolling: boolean,
): DebugWatchRow[] {
  return watchVariables.map((path) => {
    if (!path) {
      return {
        path,
        result: {
          value: null,
          type: null,
          address: null,
          region: null,
          size: null,
          loading: false,
          exists: false,
          error: 'noPath',
          forced: false,
          forceEntry: null,
        },
      };
    }

    if (!debugMap) {
      return {
        path,
        result: {
          value: null,
          type: null,
          address: null,
          region: null,
          size: null,
          loading: false,
          exists: false,
          error: 'noDebugMap',
          forced: false,
          forceEntry: null,
        },
      };
    }

    const variable = findVariable(debugMap, path);
    if (!variable) {
      return {
        path,
        result: {
          value: null,
          type: null,
          address: null,
          region: null,
          size: null,
          loading: false,
          exists: false,
          error: 'notFound',
          forced: false,
          forceEntry: null,
        },
      };
    }

    const liveValue = liveValues.get(path) ?? null;
    if (describePolledDebugVariable(debugMap, path) === null) {
      const members = Object.keys(variable.varInfo.children ?? {}).filter(
        (name) => !name.startsWith('_') && describePolledDebugVariable(debugMap, `${path}.${name}`) !== null,
      );
      const member = members.includes('Q') ? 'Q' : members[0];
      const { type, region, size } = variable.varInfo;
      return {
        path,
        result: {
          value: null,
          // the map describes an array by an object
          type: typeof type === 'string' ? type : 'ARRAY',
          address: variable.absoluteAddr,
          region,
          size,
          loading: false,
          exists: true,
          error: null,
          forced: false,
          forceEntry: null,
          aggregate: true,
          ...(member ? { member: `${path}.${member}` } : {}),
        },
      };
    }
    const forceEntry =
      forcedValues.get(path) ?? Array.from(forcedValues.values()).find((entry) => entry.address === variable.absoluteAddr) ?? null;

    return {
      path,
      result: {
        value: liveValue,
        type: variable.varInfo.type,
        address: variable.absoluteAddr,
        region: variable.varInfo.region,
        size: variable.varInfo.size,
        maxLength: variable.varInfo.type === 'STRING' && variable.varInfo.size ? Math.max(0, variable.varInfo.size - 3) : undefined,
        loading: isPolling && liveValue === null,
        exists: true,
        error: null,
        forced: forceEntry !== null,
        forceEntry,
      },
    };
  });
}
