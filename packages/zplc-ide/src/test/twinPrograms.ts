/**
 * Pairs of different programs from the real compiler, for a comparison that has to tell them apart (FLW-003). The compiled files of a
 * twin pair have the same size. 2.0.0 and 2.0.1 wrote the identity of a program at the end of its file, right after the program, and the
 * CRC-32 of such a file says nothing of its content: `asOldCompiler` gives that file.
 */
import { ZPLC_CONSTANTS, readArtifact } from '@zplc/compiler';
import { compileMultiTaskProject } from '../compiler';
import { crc32 } from '../runtime/link/frame';

const VARIABLES = 'N : INT; Start : BOOL; Guard : BOOL; Lamp AT %Q0.0 : BOOL;';

interface Source {
  intervalMs?: number;
  /** The declarations, blocks included. */
  declared?: string;
  /** More of zplc.json. */
  config?: object;
}

export const compiled = (body: string, { intervalMs = 10, declared = `VAR ${VARIABLES} END_VAR`, config = {} }: Source = {}): Uint8Array =>
  compileMultiTaskProject(
    {
      schemaVersion: 2,
      name: 'Twins',
      version: '1.0.0',
      target: { board: 'rpi_pico' },
      tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: intervalMs, priority: 1, programs: ['Main.st'] }],
      ...config,
    } as never,
    [{ name: 'Main.st', content: `PROGRAM Main\n${declared}\n${body}\nEND_PROGRAM\n`, language: 'ST' }],
  ).zplcFile;

export interface Pair {
  name: string;
  onBoard: Uint8Array;
  current: Uint8Array;
}

export const twinPrograms = (): Pair[] => [
  { name: 'AND and OR', onBoard: compiled('Lamp := Start AND Guard;'), current: compiled('Lamp := Start OR Guard;') },
  { name: 'N + 1 and N + 2', onBoard: compiled('N := N + 1;'), current: compiled('N := N + 2;') },
  {
    name: 'a task of 10 ms and one of 500 ms',
    onBoard: compiled('N := N + 1;'),
    current: compiled('N := N + 1;', { intervalMs: 500 }),
  },
];

/** The same statements, and something else that changes what the board does. */
export const pairsBesideTheCode = (): Pair[] => {
  const body = 'N := N + 1;';
  const pair = (name: string, onBoard: Source, current: Source): Pair => ({
    name,
    onBoard: compiled(body, onBoard),
    current: compiled(body, current),
  });
  const relay = (safe: boolean) => ({ config: { io: { outputs: [{ name: 'Relay', type: 'BOOL', address: '%Q0.1', safe }] } } });
  return [
    pair('the Modbus address of a tag', { declared: 'VAR N : INT {modbus:1}; END_VAR' }, { declared: 'VAR N : INT {modbus:2}; END_VAR' }),
    pair('a tag', { declared: 'VAR N : INT {publish}; END_VAR' }, { declared: 'VAR N : INT; END_VAR' }),
    pair('the safe value of an output', relay(true), relay(false)),
    pair('an initial value', { declared: 'VAR N : INT := 1; END_VAR' }, { declared: 'VAR N : INT := 2; END_VAR' }),
    pair('a retained variable and one that is not', { declared: 'VAR RETAIN N : INT; END_VAR' }, { declared: 'VAR N : INT; END_VAR' }),
    pair(
      'the place of a retained variable',
      { declared: 'VAR RETAIN N : INT; M : INT; END_VAR' },
      { declared: 'VAR RETAIN M : INT; N : INT; END_VAR' },
    ),
  ];
};

/** `file` as 2.0.x wrote it: the identity last, in the table and in the data, and the checksum of the header made again. */
export function asOldCompiler(file: Uint8Array): Uint8Array {
  const { segments } = readArtifact(file);
  const { HEADER_SIZE, SEGMENT_ENTRY_SIZE, SEGMENT_TYPE_BUILD } = ZPLC_CONSTANTS;
  const entries = segments.map((segment, index) => ({
    ...segment,
    entry: file.subarray(HEADER_SIZE + index * SEGMENT_ENTRY_SIZE, HEADER_SIZE + (index + 1) * SEGMENT_ENTRY_SIZE),
  }));
  const isBuild = (entry: { type: number }) => entry.type === SEGMENT_TYPE_BUILD;
  const order = [...entries.filter((entry) => !isBuild(entry)), ...entries.filter(isBuild)];
  const out = Uint8Array.from([
    ...file.subarray(0, HEADER_SIZE),
    ...order.flatMap(({ entry }) => [...entry]),
    ...order.flatMap(({ offset, size }) => [...file.subarray(offset, offset + size)]),
  ]);
  new DataView(out.buffer).setUint32(12, crc32(Uint8Array.from([...out.subarray(0, 12), ...out.subarray(16)])), true);
  return out;
}
