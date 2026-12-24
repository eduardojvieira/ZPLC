/**
 * The wait between two frames for a board (LNK-007). Chromium runs the timers of a page that is not shown once a second, and a window
 * that another application covers counts as not shown on some systems: the board would end the mode by its timeout, although nobody
 * minimised ZPLC (the owner, 2026-12-23). The timers of a worker are not slowed, so the wait is made in one.
 *
 * A worker that fails, dies in silence or cannot be made is a failed wait, which ends the mode (LNK-011); the next wait makes a new one.
 */
const WORKER = `onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms);`;

const makeWorker = (): Worker => new Worker(URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' })));

/** `graceMs` is how much later than asked an answer may come: more than the second that a slowed page adds to its own timer. */
export function createSteadyPace(make: () => Worker = makeWorker, graceMs = 2000): (ms: number) => Promise<void> {
  /** The one worker, made with the first wait and kept: it sleeps while no board is fed. */
  let worker: Worker | undefined;
  let last = 0;
  const waiting = new Map<number, { done: () => void; fail: (error: Error) => void }>();
  const drop = (reason: string) => {
    worker?.terminate();
    worker = undefined;
    const failed = [...waiting.values()];
    waiting.clear();
    failed.forEach(({ fail }) => fail(new Error(reason)));
  };
  const start = (): Worker => {
    const made = make();
    made.onmessage = ({ data }: MessageEvent<number>) => {
      waiting.get(data)?.done();
      waiting.delete(data);
    };
    made.onerror = () => {
      if (worker === made) drop('the timer of the frames failed');
    };
    return made;
  };
  return async (ms) => {
    const running = (worker ??= start());
    const id = ++last;
    let guard: ReturnType<typeof setTimeout> | undefined;
    try {
      await new Promise<void>((done, fail) => {
        waiting.set(id, { done, fail });
        guard = setTimeout(() => drop('the timer of the frames stopped answering'), ms + graceMs);
        running.postMessage([id, ms]);
      });
    } finally {
      clearTimeout(guard);
    }
  };
}

export const steadyPace = createSteadyPace();
