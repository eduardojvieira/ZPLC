import { rm } from 'node:fs/promises';

const RETRYABLE = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY']);
const ATTEMPTS = 6;
const DELAY_MS = 400;

export interface RemoveTemporaryOptions {
  /** Test seams: the removal attempted, how long it pauses between attempts, and how many attempts it makes. */
  remove?: (path: string) => Promise<void> | void;
  sleep?: (ms: number) => Promise<void>;
  delayMs?: number;
  attempts?: number;
}

/** @internal Test-only seams: a removal that fails on purpose and a pause that does not wait. */
export const __temporaryRemovalTestHooks: Partial<RemoveTemporaryOptions> = {};

export type TemporaryRemoval = { removed: true } | { removed: false; error: unknown };

/**
 * Removes a temporary file or folder. Windows can still hold it for a moment after the process that used it ends, so EBUSY, EPERM
 * and ENOTEMPTY are tried again for about two seconds. A path that stays behind is reported to the caller, never thrown: a temporary
 * path must not replace the result of the operation that used it.
 */
export async function removeTemporary(path: string, options: RemoveTemporaryOptions = {}): Promise<TemporaryRemoval> {
  const settings = { ...__temporaryRemovalTestHooks, ...options };
  const remove = settings.remove ?? ((target: string) => rm(target, { recursive: true, force: true }));
  const sleep = settings.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const attempts = Math.max(1, settings.attempts ?? ATTEMPTS);
  const delayMs = settings.delayMs ?? DELAY_MS;
  let error: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await remove(path);
      return { removed: true };
    } catch (caught) {
      error = caught;
      const code = typeof caught === 'object' && caught !== null && 'code' in caught ? String(caught.code) : '';
      if (attempt === attempts || !RETRYABLE.has(code)) break;
      await sleep(delayMs);
    }
  }
  return { removed: false, error };
}
