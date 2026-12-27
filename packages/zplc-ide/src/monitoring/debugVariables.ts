/**
 * Variables of one program of a debug map (LNG-006).
 *
 * The map has a program of each source file, and a name such as `_rung1_result` or `X_s1` is in more than one of them.
 * A display of a diagram reads the variables of its own file's program, so a name is looked for there; a variable that
 * is not there is looked for among the globals of the project, which the map lists once, in the file that declares them,
 * and nowhere else. What is in neither is not read: it is unavailable, and no other name stands in for it.
 */

import type { DebugMap, DebugPOUInfo, DebugVarInfo } from '@zplc/compiler';
import { debugPouOf } from '../compiler/debugElements';
import type { WatchVariable } from '../runtime/debugAdapter';

export interface ResolvedVariable {
  /** The key the runtime read is made for: `address` and `bitOffset` say where. */
  path: string;
  address: number;
  type: string;
  region: string;
  size: number;
  bitOffset?: number;
  /** How the runtime reads it; null for what has no value of its own (see readTypeOf). */
  readAs: ReadType | null;
}

export type ReadType = WatchVariable['type'];

const READ_AS: Readonly<Record<string, ReadType>> = {
  BOOL: 'BOOL',
  // each integer is read by its own size and sign: two bytes for a one-byte type took in the byte of its neighbour
  SINT: 'SINT',
  USINT: 'BYTE',
  INT: 'INT',
  UINT: 'WORD',
  DINT: 'DINT',
  UDINT: 'DWORD',
  // the 64-bit types are read as their 8 bytes (CMP-015): reading the low 4 bytes showed half of the value
  LINT: 'LINT',
  ULINT: 'ULINT',
  LWORD: 'LWORD',
  LREAL: 'LREAL',
  REAL: 'REAL',
  BYTE: 'BYTE',
  WORD: 'WORD',
  DWORD: 'DWORD',
  TIME: 'TIME',
  STRING: 'STRING',
  DATE: 'DWORD',
  TOD: 'DWORD',
  TIME_OF_DAY: 'DWORD',
  DT: 'DWORD',
  DATE_AND_TIME: 'DWORD',
};
const BY_SIZE: Readonly<Record<number, ReadType>> = { 1: 'BYTE', 2: 'INT', 4: 'DWORD' };

/**
 * How the runtime reads a variable of the map, or null when it is a block instance, a structure, an array or a WSTRING: those have bytes
 * and no value of their own, and their first bytes are never shown as a number. A type of the project with no members is an enumeration
 * and is read by its size. The map does not give the members of a member, so a member of a type of the project is not read: it may be a
 * block or a structure.
 */
export function readTypeOf(variable: { type: unknown; size: number; children?: object }, member = false): ReadType | null {
  const { type, size, children } = variable;
  if (typeof type !== 'string' || children !== undefined) return null;
  const name = type.toUpperCase();
  if (Object.hasOwn(READ_AS, name)) return READ_AS[name]!;
  if (name === 'WSTRING' || (member && !name.startsWith('REF_TO '))) return null;
  return BY_SIZE[size] ?? null;
}

function inside(pou: DebugPOUInfo, path: string): ResolvedVariable | undefined {
  const direct = pou.vars[path];
  if (direct)
    return {
      path,
      address: direct.addr,
      type: direct.type,
      region: direct.region,
      size: direct.size,
      ...(direct.bitOffset === undefined ? {} : { bitOffset: direct.bitOffset }),
      readAs: readTypeOf(direct),
    };
  const [root, ...rest] = path.split('.');
  const variable: DebugVarInfo | undefined = root === undefined ? undefined : pou.vars[root];
  if (!variable || rest.length === 0) return undefined;
  let address = variable.addr;
  let children = variable.children;
  for (const [index, name] of rest.entries()) {
    const member = children?.[name];
    if (!member) return undefined;
    address += member.offset;
    if (index === rest.length - 1) {
      return {
        path,
        address,
        type: member.type,
        region: variable.region,
        size: member.size,
        ...(variable.bitOffset === undefined ? {} : { bitOffset: variable.bitOffset }),
        readAs: readTypeOf(member, true),
      };
    }
    children = undefined;
  }
  return undefined;
}

/** The variable `path` of the program of `sourceRef`, or of the globals of the project; undefined when the map has none. */
export function resolveVariable(debugMap: DebugMap | null | undefined, sourceRef: string, path: string): ResolvedVariable | undefined {
  if (!debugMap) return undefined;
  const own = debugPouOf(debugMap, sourceRef);
  const found = own ? inside(own, path) : undefined;
  if (found) return found;
  // a global is declared once, in one POU of the map
  const root = path.split('.')[0]!;
  for (const pou of Object.values(debugMap.pou)) {
    if (pou === own) continue;
    if (pou.vars[root]?.scope === 'global') return inside(pou, path);
  }
  return undefined;
}

/**
 * The key a variable of a file is polled and cached by: the name alone would be the same for two programs. A name of
 * the language has no `@`, so the last `@` ends the file.
 */
export function monitorKey(sourceRef: string, variable: string): string {
  return `${sourceRef}@${variable}`;
}

export function parseMonitorKey(key: string): { sourceRef: string; variable: string } | null {
  const at = key.lastIndexOf('@');
  return at <= 0 ? null : { sourceRef: key.slice(0, at), variable: key.slice(at + 1) };
}
