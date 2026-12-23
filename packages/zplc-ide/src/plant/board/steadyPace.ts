/**
 * The wait between two frames for a board (LNK-007). Chromium runs the timers of a page that is not shown once a second, and a window
 * that another application covers counts as not shown on some systems: the board would end the mode by its timeout, although nobody
 * minimised ZPLC (the owner, 2026-12-23). The timers of a worker are not slowed, so the wait is made in one.
 */
const WORKER = `onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms);`;

let worker: Worker | undefined;
let last = 0;
const waiting = new Map<number, () => void>();

/** The one worker of the window, made with the first wait and kept: it sleeps while no board is fed. */
function start(): Worker {
  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
  const made = new Worker(url);
  made.onmessage = ({ data }: MessageEvent<number>) => {
    waiting.get(data)?.();
    waiting.delete(data);
  };
  return made;
}

export function steadyPace(ms: number): Promise<void> {
  return new Promise((resolve) => {
    waiting.set(++last, resolve);
    (worker ??= start()).postMessage([last, ms]);
  });
}
