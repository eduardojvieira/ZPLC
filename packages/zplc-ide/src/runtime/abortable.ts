/** Runs a promise with an optional abort signal and timeout of its own. */
import { StopInterruptedError } from './stopErrors';

export function abortable<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
  timeoutMs?: number,
  timeoutError: () => Error = () => new Error('Command timeout'),
): Promise<T> {
  if (signal?.aborted) return Promise.reject(new StopInterruptedError());
  return new Promise<T>((resolve, reject) => {
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (action: () => void): void => {
      if (done) return;
      done = true;
      if (timer !== undefined) clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      action();
    };
    const onAbort = (): void => finish(() => reject(new StopInterruptedError()));
    signal?.addEventListener('abort', onAbort, { once: true });
    if (timeoutMs !== undefined) timer = setTimeout(() => finish(() => reject(timeoutError())), Math.max(0, timeoutMs));
    promise.then(
      (value) => finish(() => resolve(value)),
      (error) => finish(() => reject(error)),
    );
  });
}

export function sleepFor(ms: number, signal?: AbortSignal, error: () => Error = () => new Error('Command timeout')): Promise<void> {
  if (signal?.aborted) return Promise.reject(error());
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(error());
    };
    const timer = setTimeout(
      () => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      },
      Math.max(0, ms),
    );
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
