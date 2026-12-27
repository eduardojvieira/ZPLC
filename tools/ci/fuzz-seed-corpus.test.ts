// The checked-in seeds of the loader fuzzer have the layout the compiler writes today: the same contract draft and the same order
// of segments. An example that changed only makes a seed older; a layout that changed leaves the new one without a seed.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createMultiTaskZplcFile, readArtifact, TASK_TYPE, ZPLC_CONSTANTS } from '../../packages/zplc-compiler/src/assembler/index.ts';

const DRAFT_COUNTER_AT = 28;

test('every seed of the fuzz corpus has the segment order and the contract draft of the compiler', () => {
  const pack = JSON.parse(readFileSync(join(import.meta.dir, '../fuzz/seed-corpus.json'), 'utf8')) as { artifacts: Record<string, string> };
  const task = { id: 0, type: TASK_TYPE.CYCLIC, priority: 1, intervalUs: 10_000, entryPoint: 0, stackSize: 1, callDepth: 1 };
  const tag = { varAddr: 0x2000, varType: 4, tagId: 2, value: 1 };
  const everything = createMultiTaskZplcFile(new Uint8Array([1]), [task], [tag], [{ offset: 0, bit: 0, value: 1 }]);
  const order = readArtifact(everything).segments.map((segment) => segment.type);
  expect(order).toHaveLength(5);

  const seeds = Object.entries(pack.artifacts);
  expect(seeds.length).toBeGreaterThan(400);
  const stale = seeds.filter(([, hex]) => {
    const bytes = new Uint8Array(Buffer.from(hex, 'hex'));
    const types = readArtifact(bytes).segments.map((segment) => segment.type);
    const draft = new DataView(bytes.buffer).getUint32(DRAFT_COUNTER_AT, true);
    return draft !== ZPLC_CONSTANTS.DRAFT_COUNTER || types.join() !== order.filter((type) => types.includes(type)).join();
  });
  // stale seeds: run `bun run fuzz:seed`
  expect(stale.map(([name]) => name)).toEqual([]);
});
