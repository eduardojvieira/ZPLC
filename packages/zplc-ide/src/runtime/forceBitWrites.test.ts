import { describe, expect, it } from 'bun:test';

import { builtWasmModule, itWasm } from '../cli/wasmModuleGuard';
import { compileSingleFileWithTask, type PLCLanguage } from '../compiler';
import { MemoryRecordStore, WasmRuntime } from './wasmRuntime';
import fixture from './fixtures/forceBitWrites.v201.json';

// COM-020: to write one bit, a program loads the byte, changes the bit and stores the byte. The core recognises the instructions
// that the compiler emits for it (load_starts_bit_write() in firmware/lib/zplc_core/src/core/zplc_core.c), so that the bits of a
// force do not become the program's own. This test ties the two together: a change of the compiler that emits a bit write the core
// does not know fails here, for each way to write a bit in the five languages. The fixture has the programs and the bytes that
// ZPLC 2.0.1 compiled them to, because a board keeps the programs it has when its firmware is updated.

const SCAN_MS = 100;
const BYTES = 8; // the widest type; the bytes after a narrower one are watched too
const INPUTS = [0, 1, 1, 0, 1];

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

const filled = (value: number) => hex(new Uint8Array(BYTES).fill(value));

/** The bytes of the output at the end of each scan, `before` at the start. A force of `forced` on them lasts from scan `from` to `to`. */
async function run(program: string, address: number, before: number, force?: { forced: number; from: number; to: number }) {
  const clock = { now: 0 };
  const runtime = await WasmRuntime.instantiate(builtWasmModule().bytes, { clock: () => clock.now, records: new MemoryRecordStore() });
  const send = (method: string, params: object = {}) => {
    const answer = JSON.parse(runtime.request(JSON.stringify({ id: 'r', type: 'request', method, params })).response);
    if (answer.error) throw new Error(`${method}: ${answer.error.message}`);
    return answer.result as Record<string, unknown>;
  };
  send('program.load', { bytecode_hex: program });
  send('execution.start');
  send('memory.write', { address, bytes_hex: filled(before) });
  const scans: string[] = [];
  INPUTS.forEach((input, scan) => {
    if (scan === force?.from) send('force.set', { address, bytes_hex: filled(force.forced) });
    if (scan === force?.to) send('force.clear', { address });
    send('memory.write', { address: 0, bytes_hex: hex(new Uint8Array([input])) });
    clock.now += SCAN_MS;
    runtime.tick(clock.now);
    scans.push((send('memory.read', { address, length: BYTES }).bytes_hex as string).toLowerCase());
  });
  runtime.shutdown();
  return scans;
}

describe('a bit write of the compiler takes nothing from a force (COM-020)', () => {
  it('has a program for each language', () => {
    expect([...new Set(fixture.programs.map((program) => program.language))].sort()).toEqual(['FBD', 'IL', 'LD', 'SFC', 'ST']);
  });

  for (const { name, language, content, address, v201 } of fixture.programs) {
    itWasm(`COM-020 ${name}`, async () => {
      const today = compileSingleFileWithTask(content, language as PLCLanguage);
      const now = Object.values(today.debugMap!.pou)[0]!.vars.Q!.addr;
      for (const [program, place] of [
        [hex(today.zplcFile), now],
        [v201, address],
      ] as const) {
        let writes = false;
        for (const before of [0x00, 0xff]) {
          const alone = await run(program, place, before);
          writes ||= alone.some((bytes) => bytes !== filled(before));
          for (const forced of [0x00, 0xff, 0x55]) {
            for (const [from, to] of [
              [0, 3],
              [1, 2],
              [2, 4],
            ] as const) {
              const held = await run(program, place, before, { forced, from, to });
              expect(held.slice(from, to).every((bytes) => bytes === filled(forced))).toBe(true);
              expect(held.slice(to)).toEqual(alone.slice(to));
            }
          }
        }
        expect(writes).toBe(true); // the program does write its bit
      }
    });
  }
});
