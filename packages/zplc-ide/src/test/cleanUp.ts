import { removeTemporary } from '../../shared/temporaryRemoval';

/**
 * Stops what used a temporary folder, then removes the folder through the product helper that retries while Windows keeps it
 * locked for a moment. A folder that still stays is told and fails nothing; a process that does not stop is a failure.
 */
export async function cleanUp(
  stopProcess: () => Promise<void>,
  folder: string,
  { remove, delayMs }: { remove?: (path: string) => void; delayMs?: number } = {},
): Promise<void> {
  await stopProcess();
  const result = await removeTemporary(folder, {
    ...(remove ? { remove: (path: string) => remove(path) } : {}),
    ...(delayMs === undefined ? {} : { delayMs }),
  });
  if (!result.removed) {
    const detail = result.error instanceof Error ? result.error.message : String(result.error);
    console.warn(`cleanup: ${folder} was not removed: ${detail}`);
  }
}
