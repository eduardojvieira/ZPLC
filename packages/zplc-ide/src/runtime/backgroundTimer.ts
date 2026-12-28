/**
 * Timer for keeping a board session alive while the window is hidden (LNK-007): Chromium slows the timers of a page nobody sees,
 * but the timers of a worker are not slowed. The plant board feed waits in the same way (plant/board/steadyPace.ts).
 */
const WORKER = `onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms);`;

export interface BackgroundTimer {
  schedule(ms: number, run: () => void): void;
  cancel(): void;
  dispose(): void;
}

type WorkerLike = Pick<Worker, 'onmessage' | 'onerror' | 'postMessage' | 'terminate'>;

function defaultWorker(): WorkerLike | null {
  if (typeof document === 'undefined' || typeof Worker === 'undefined' || typeof Blob === 'undefined') return null;
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;
  try {
    return new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));
  } catch {
    return null;
  }
}

export function createBackgroundTimer(make: () => WorkerLike | null = defaultWorker): BackgroundTimer {
  let worker: WorkerLike | null | undefined;
  let current = 0;
  let next = 0;
  let fallback: ReturnType<typeof setTimeout> | null = null;
  let callback: (() => void) | null = null;
  let dueAt = 0;

  const clearFallback = () => {
    if (fallback !== null) {
      clearTimeout(fallback);
      fallback = null;
    }
  };
  const drop = () => {
    worker?.terminate();
    worker = undefined;
  };
  const armFallback = () => {
    if (callback === null) return;
    const wait = Math.max(0, dueAt - Date.now());
    fallback = setTimeout(() => {
      fallback = null;
      const run = callback;
      callback = null;
      current = 0;
      run?.();
    }, wait);
  };
  const start = (): WorkerLike | null => {
    if (worker !== undefined) return worker;
    try {
      const made = make();
      if (made === null) {
        worker = null;
        return null;
      }
      worker = made;
      made.onmessage = ({ data }: MessageEvent<number>) => {
        if (data !== current || callback === null) return;
        const run = callback;
        callback = null;
        current = 0;
        run();
      };
      made.onerror = () => {
        if (worker !== made) return;
        drop();
        if (callback !== null) {
          const waiting = start();
          if (waiting !== null) waiting.postMessage([current, Math.max(0, dueAt - Date.now())]);
          else armFallback();
        }
      };
      return made;
    } catch {
      worker = null;
      return null;
    }
  };
  const cancel = () => {
    current = 0;
    callback = null;
    clearFallback();
  };
  return {
    schedule(ms, run) {
      cancel();
      const id = ++next;
      current = id;
      callback = run;
      dueAt = Date.now() + ms;
      const running = start();
      if (running !== null) running.postMessage([id, ms]);
      else armFallback();
    },
    cancel,
    dispose() {
      cancel();
      drop();
      worker = undefined;
    },
  };
}
