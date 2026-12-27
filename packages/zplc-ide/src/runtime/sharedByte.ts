/**
 * A BOOL that shares its byte with others (`%I0.1`). The runtime writes and forces whole bytes, so changing one bit means writing the
 * byte as it is with that bit changed, and a force of one bit holds the other seven as well. This is the only place that turns "this BOOL,
 * this value" into a byte, and that says which variables a force holds without having been forced.
 *
 * Pure TypeScript with no Electron, store or component import.
 */
import { findVariable, type DebugMap } from '@zplc/compiler';
import { MEMORY_MAP, getMemoryRegion, type WatchForceEntry } from './debugAdapter';

/** Where a variable is: its bytes and, when it shares its byte, its bit. */
export interface MemoryPoint {
  address: number;
  size?: number | undefined;
  bitOffset?: number | undefined;
}

type NotSentReason = 'unreadable' | 'held' | 'garbled' | 'board-forced';

/**
 * Nothing changed in the runtime. `unreadable`: the byte could not be read. `held`: the forces of `names` hold these bytes. `garbled`: the
 * command did not reach the board whole, and was not run.
 */
export class WriteNotSentError extends Error {
  readonly reason: NotSentReason;
  readonly names: readonly string[];

  constructor(reason: NotSentReason, names: readonly string[] = []) {
    super(
      {
        held: `Nothing was sent: the force on ${names.join(', ')} holds this byte.`,
        unreadable: 'Nothing was sent: the byte that holds this variable could not be read.',
        garbled: 'Nothing was changed: the command did not reach the board whole, and it was not run.',
        'board-forced': 'Nothing was sent: the board still holds forces from before the link was lost.',
      }[reason],
    );
    this.name = 'WriteNotSentError';
    this.reason = reason;
    this.names = names;
  }
}

/** Nothing was sent: opening a session now would end the one that holds these forces. */
export class BoardStillForcesError extends WriteNotSentError {
  readonly count: number;

  constructor(count: number, message: string) {
    super('board-forced');
    this.name = 'BoardStillForcesError';
    this.message = message;
    this.count = count;
  }
}

export const withBit = (byte: number, bit: number, on: boolean): number => (on ? byte | (1 << bit) : byte & ~(1 << bit)) & 0xff;

interface ReadableMemory {
  peek: (address: number, length: number) => Promise<Uint8Array>;
  /** The scans that the program has run, and whether it runs: without them no write is taken for one that waits. */
  getInfo?: () => Promise<{ cycles: number }>;
  state?: string;
}

async function peekByte(memory: ReadableMemory, address: number): Promise<number> {
  let byte: number | undefined;
  try {
    byte = (await memory.peek(address, 1))[0];
  } catch {
    // said below: whatever the reason, there is no byte to change
  }
  if (byte === undefined) throw new WriteNotSentError('unreadable');
  return byte;
}

/**
 * What was written last to each byte of a runtime, and the scan it was written in. A running program takes a write to an input at the
 * start of its next scan, one to each byte: a bit that is written before that would read the byte without the others, and take them back.
 */
interface WaitingWrite {
  sent: number;
  /**
   * What the byte can read as until a scan takes `sent`: as before the first write that waits, or as one of those in between. Undefined
   * stands for a value that was not read. Anything else is a force, or another hand, and then the byte is what it reads.
   */
  until: readonly (number | undefined)[];
  scan: number;
  /** The scan count at which `sent` has been taken for certain. */
  due: number;
}
interface ByteWrites {
  last: Map<number, WaitingWrite>;
  /** One change of a byte at a time: it reads, then writes. */
  turn: Promise<unknown>;
  /** The writes that were sent, remembered in the order they were sent. */
  noted: Promise<unknown>;
}
const writesOf = new WeakMap<object, ByteWrites>();

function writesTo(memory: object): ByteWrites {
  const writes = writesOf.get(memory) ?? { last: new Map(), turn: Promise.resolve(), noted: Promise.resolve() };
  writesOf.set(memory, writes);
  return writes;
}

/**
 * To be called by the adapter when its program starts, stops, resets or is loaded: the writes that waited are done or gone, and the
 * memory is not the one they were made for.
 */
export function forgetWrites(memory: object): void {
  const writes = writesOf.get(memory);
  if (writes) writes.last = new Map();
}

/** The scan that a program is at, or null when nothing waits for one: it neither runs nor is paused, or the runtime does not say. */
async function scanOf(memory: ReadableMemory): Promise<number | null> {
  const cycles = await memory.getInfo?.().then(
    (info) => info.cycles,
    () => null,
  );
  return (memory.state === 'running' || memory.state === 'paused') && typeof cycles === 'number' ? cycles : null;
}

/** Whether `last` still waits at this scan, with the byte as it reads. A count that went back is of another run. */
const stillWaits = (last: WaitingWrite | undefined, scan: number | null, byte: number | undefined): last is WaitingWrite =>
  last !== undefined &&
  scan !== null &&
  scan >= last.scan &&
  scan < last.due &&
  (last.until.includes(byte) || last.until.includes(undefined));

/** The byte that the next change is made from: what a write that still waits for its scan is about to give, or what there is. */
async function readByte(memory: ReadableMemory, address: number): Promise<number> {
  const writes = writesOf.get(memory);
  await writes?.noted; // a write under way is seen
  const last = writes?.last.get(address);
  // The scan is asked before the byte: a scan that runs between the two shows in the byte.
  const scan = last ? await scanOf(memory) : null;
  const byte = await peekByte(memory, address);
  return stillWaits(last, scan, byte) ? last.sent : byte;
}

/**
 * Sends a write of the adapter and remembers it while it may wait for its scan. To be used by the adapter for every write of memory: a
 * bit is made from the last value of its byte, whoever wrote it.
 *
 * A write to an input waits when the program runs. The adapter hears of a pause or a resume after the runtime does, so a write that meets
 * one may wait whatever the state says: only between two moments without a run was it taken at once, and then nothing is remembered.
 */
export function notingWrite(memory: ReadableMemory, address: number, bytes: Uint8Array, send: () => Promise<unknown>): Promise<unknown> {
  if (getMemoryRegion(address) !== 'ipi') return send();
  const writes = writesTo(memory);
  const { last } = writes; // a Reset that comes meanwhile makes a new one, and this write is not remembered
  const ran = memory.state === 'running';
  // Asked before the write and not waited for: the write is not held back, and the runtime answers in the order it is asked.
  const scanBefore = last.size > 0 ? scanOf(memory) : null;
  const before = ran || last.size > 0 ? memory.peek(address, bytes.length).catch(() => null) : null;
  const sent = send();
  sent.catch(() => undefined); // said to the caller below, when its turn to be remembered comes
  const mine = writes.noted.then(async () => {
    const scanThen = await scanBefore;
    const read = await before;
    await sent; // a write that was refused changes nothing
    const scan = ran || memory.state === 'running' ? await scanOf(memory) : null;
    // The scan under way does not take it, the one after it does, unless an earlier write to its bytes is taken there: then the next one.
    let due = (scan ?? 0) + 2;
    const cells = Array.from(bytes, (value, index) => {
      const old = last.get(address + index);
      const waiting = stillWaits(old, scanThen, read?.[index]) ? old : null;
      if (waiting) due = Math.max(due, waiting.due + 1);
      return { value, until: waiting ? [...waiting.until, waiting.sent] : [read?.[index]] };
    });
    cells.forEach(({ value, until }, index) => {
      if (scan === null) last.delete(address + index);
      else last.set(address + index, { sent: value, until, scan, due });
    });
  });
  writes.noted = mine.catch(() => undefined);
  return mine;
}

/** Writes a byte made from the byte that the runtime has, one write at a time. Without that byte nothing is sent. */
export function changeByte(
  memory: ReadableMemory,
  address: number,
  change: (byte: number) => Uint8Array,
  send: (bytes: Uint8Array) => Promise<void>,
): Promise<void> {
  const writes = writesTo(memory);
  const mine = writes.turn.then(async () => send(change(await readByte(memory, address))));
  writes.turn = mine.catch(() => undefined);
  return mine;
}

/** The byte that sets one bit and keeps the other seven as the runtime has them now. */
export async function byteWithBit(memory: ReadableMemory, point: { address: number; bitOffset: number }, on: boolean): Promise<Uint8Array> {
  await writesOf.get(memory)?.turn; // a change under way is seen
  return Uint8Array.of(withBit(await readByte(memory, point.address), point.bitOffset, on));
}

/** Two spellings of one variable (`Start`, `Motor.Start`), or two names for one address, are the same point. */
export const samePoint = (left: MemoryPoint, right: MemoryPoint): boolean =>
  left.address === right.address && left.bitOffset === right.bitOffset;

const overlaps = (left: MemoryPoint, right: MemoryPoint): boolean =>
  left.address < right.address + (right.size ?? 1) && right.address < left.address + (left.size ?? 1);

/** The force that a person gave to this point, and the forces on others that hold it without its being forced. */
export function forcesOn(
  point: MemoryPoint,
  forces: Iterable<WatchForceEntry>,
): { own: WatchForceEntry | null; holders: WatchForceEntry[] } {
  const all = [...forces];
  const own = all.find((entry) => samePoint(entry, point)) ?? null;
  return { own, holders: own ? [] : all.filter((entry) => overlaps(entry, point)) };
}

interface NamedPoint extends MemoryPoint {
  path: string;
}

/** The declared variables on the bytes of a point. A name that two programs declare is given with its program. */
function declaredOn(point: MemoryPoint, debugMap: DebugMap | null): NamedPoint[] {
  if (!debugMap) return [];
  const region = getMemoryRegion(point.address);
  const found: NamedPoint[] = [];
  for (const [pou, info] of Object.entries(debugMap.pou)) {
    for (const [name, variable] of Object.entries(info.vars)) {
      if (typeof variable.type !== 'string' || variable.children !== undefined) continue;
      if (variable.region.toLowerCase() !== region) continue;
      const at = { address: variable.addr, size: variable.size, bitOffset: variable.bitOffset };
      if (!overlaps(at, point)) continue;
      const bare = findVariable(debugMap, name)?.varInfo === variable;
      found.push({ ...at, path: bare ? name : `${pou}.${name}` });
    }
  }
  return found;
}

/** The variables that a new force on `point` holds too: on its bytes, and not held by a force that is there already. */
export function alsoHeldBy(point: MemoryPoint, debugMap: DebugMap | null, forces: Iterable<WatchForceEntry>): string[] {
  const all = [...forces];
  if (forcesOn(point, all).own) return [];
  return declaredOn(point, debugMap)
    .filter((other) => !samePoint(other, point) && !all.some((entry) => overlaps(entry, other)))
    .map((other) => other.path);
}

/** Every variable that the forces hold without having been forced, by name, once each. */
export function heldVariables(debugMap: DebugMap | null, forces: Iterable<WatchForceEntry>): string[] {
  const all = [...forces];
  const held = all.flatMap((entry) => declaredOn(entry, debugMap)).filter((point) => forcesOn(point, all).own === null);
  return [...new Set(held.map((point) => point.path))];
}

/** Refuses a write to a variable that the force on another holds: it would do nothing now, and come back when that force is released. */
export function refuseHeld(point: MemoryPoint, forces: Iterable<WatchForceEntry>): void {
  const names = forcesOn(point, forces).holders.map((entry) => entry.path);
  if (names.length > 0) throw new WriteNotSentError('held', names);
}

/** Refuses a force that the table of the runtime cannot hold beside the ones it has: bytes that another force holds as a whole. */
export function refuseOverlap(point: MemoryPoint, forces: Iterable<WatchForceEntry>): void {
  const { holders } = forcesOn(point, forces);
  const inTheWay = holders.filter(
    (entry) => point.bitOffset === undefined || entry.address !== point.address || (entry.bitOffset === undefined && !entry.listed),
  );
  if (inTheWay.length > 0)
    throw new WriteNotSentError(
      'held',
      inTheWay.map((entry) => entry.path),
    );
}

/** Whether a force has the name of a place and not of a variable: it has no row to release it from, only "Release all forces". */
export const isPlaceName = (path: string): boolean => /^(%|0x)/.test(path);

/** `%IB0` or `%QB3`; an address in the memory of the program has no such name. */
function byteLabel(address: number): string {
  const region = getMemoryRegion(address);
  if (region === 'ipi') return `%IB${address}`;
  if (region === 'opi') return `%QB${address - MEMORY_MAP.opi.baseAddress}`;
  return `0x${address.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * The forces of the table for one that the runtime lists. The runtime lists bytes, not bits: the bits that this session forced are kept
 * while the byte is the one it sent. A byte with several variables that this session did not force stands for itself (`listed`), because
 * nobody can say which of them the person forced; with one variable it is that variable.
 */
export function forcesOfListed(
  listed: WatchForceEntry,
  known: readonly WatchForceEntry[],
  debugMap: DebugMap | null,
  watched: readonly string[],
): WatchForceEntry[] {
  const here = known.filter((entry) => entry.address === listed.address);
  const asSent = here.every((entry) => entry.bytesHex.toUpperCase() === listed.bytesHex.toUpperCase());
  if (asSent && here.some((entry) => entry.bitOffset !== undefined)) return here;

  /** The name under which the person watches a point. */
  const watchedAs = (point: MemoryPoint): string | undefined =>
    watched.find((path) => {
      const found = debugMap && findVariable(debugMap, path);
      return found && samePoint({ address: found.absoluteAddr, bitOffset: found.varInfo.bitOffset }, point);
    });
  const whole = watchedAs(listed);
  if (whole !== undefined) return [{ ...listed, path: whole }];
  const bits = declaredOn(listed, debugMap).filter((other) => other.bitOffset !== undefined);
  const only = bits[0];
  if (listed.size !== 1 || only?.bitOffset === undefined) return [listed];
  if (bits.some((other) => other.bitOffset !== only.bitOffset)) return [{ ...listed, path: byteLabel(listed.address), listed: true }];
  return [{ ...listed, path: watchedAs(only) ?? only.path, type: 'BOOL', bitOffset: only.bitOffset }];
}
