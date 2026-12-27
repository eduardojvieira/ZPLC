// The version of zplc.json is keyed with a key of the process (R4-26): a constant key would let a guess be tried outside the server.
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fileVersion, opaqueMark } from './fileVersion';

/** The marks of the same bytes in another process. */
function elsewhere(): { version: string; mark: string } {
  const file = fileURLToPath(new URL('./fileVersion.ts', import.meta.url));
  const code = `const { fileVersion, opaqueMark } = await import(${JSON.stringify(file)});
    console.log(JSON.stringify({ version: fileVersion('zplc.json', '{}'), mark: opaqueMark('{}') }));`;
  const run = Bun.spawnSync([process.execPath, '-e', code]);
  expect(run.exitCode, run.stderr.toString()).toBe(0);
  return JSON.parse(run.stdout.toString()) as { version: string; mark: string };
}

test('two processes give different marks for the same zplc.json, and one process the same', () => {
  const [first, second] = [elsewhere(), elsewhere()];
  const plain = createHash('sha256').update('{}').digest('hex');
  expect(new Set([first.version, second.version, fileVersion('zplc.json', '{}'), plain]).size).toBe(4);
  expect(new Set([first.mark, second.mark, opaqueMark('{}'), plain]).size).toBe(4);
  expect(fileVersion('zplc.json', '{}')).toBe(fileVersion('zplc.json', '{}'));
  // the agent sees the whole of any other file, so its digest is the ordinary one
  expect(fileVersion('src/Main.st', '{}')).toBe(plain);
});
