import { rmSync } from 'node:fs';

/**
 * Stops what used a temporary folder, then removes the folder. Windows keeps the files of a process that has just ended locked for a
 * moment (EBUSY), so the removal is tried again for 3 s; a folder that still stays is told and fails nothing. A process that does not
 * stop is a failure. The tries are made here because Bun 1.3 reads `maxRetries` and `retryDelay` of rmSync and does not use them.
 */
export async function cleanUp(
  stopProcess: () => Promise<void>,
  folder: string,
  { remove = (path: string) => rmSync(path, { recursive: true, force: true }), delayMs = 300 } = {},
): Promise<void> {
  await stopProcess();
  for (let tries = 1; ; tries++) {
    try {
      return remove(folder);
    } catch (error) {
      if (tries > 10) return console.warn(`cleanup: ${folder} was not removed: ${error instanceof Error ? error.message : String(error)}`);
      await Bun.sleep(delayMs);
    }
  }
}
