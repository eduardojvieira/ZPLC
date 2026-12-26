/**
 * AIX-U8 guard: the element-to-PC map is read from the debug map, never from a change to code generation. Every
 * example project and every conformance source builds to the bytes it built to before (sha256 of the .zplc file,
 * recorded in `bytecode-identity.json` at 8d0f0517). A build that fails is recorded by its error code.
 *
 * Regenerate the record only when a change to code generation is intended, or for a project whose program changed on purpose:
 * ZPLC_WRITE_BYTECODE_IDENTITY=1. ci.yml checks the second case (owner, 2026-12-25) from the merge base of the branch, and the first
 * needs a written permission: `bun tools/ci/reference-records.ts <base>`.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { bytecodeEntry } from './bytecodeRecord';

const ROOT = resolve(import.meta.dir, '../../../..');
const RECORD = join(import.meta.dir, 'bytecode-identity.json');

async function current(): Promise<Record<string, string>> {
  const hashes: Record<string, string> = {};
  const names = (folder: string) => readdirSync(join(ROOT, folder)).sort();
  for (const key of [
    ...names('packages/zplc-ide/projects').map((name) => `projects/${name}`),
    ...names('conformance/lng').map((name) => `conformance/lng/${name}`),
  ]) {
    const entry = await bytecodeEntry(key, ROOT);
    if (entry !== undefined) hashes[key] = entry;
  }
  return hashes;
}

describe('AIX-U8 the emitted bytecode is byte-identical', () => {
  it('builds every example project and conformance source to the sha256 recorded before the map existed', async () => {
    const hashes = await current();
    if (process.env.ZPLC_WRITE_BYTECODE_IDENTITY === '1') writeFileSync(RECORD, `${JSON.stringify(hashes, null, 2)}\n`);
    const recorded = JSON.parse(readFileSync(RECORD, 'utf8')) as Record<string, string>;
    expect(Object.values(hashes).filter((hash) => !hash.startsWith('error:')).length).toBeGreaterThan(50);
    expect(hashes).toEqual(recorded);
  }, 300_000);
});
