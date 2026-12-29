// The run of the first screen, as it was recorded in the simulator of ZPLC: static/img/landing/run/run.json, written with its video and
// its pictures by tools/docs/landing-run.ts. Every time is in milliseconds of the simulation, which are those of the video:
//   frames    how many the video has, `fps` of them each second; `end` is the time of the last one
//   signals   for Start, EyeFar and Run, the stretches [from, to] in which the signal is TRUE
//   size      [width, height] of the video of the plant and of a picture of the program
// The chart, the texts and the pictures are all drawn from it: nothing of the run is written by hand.
// capture-pending: landing/run/run.json (SR-17)

/** The signals of the chart, from top to bottom. */
export const SIGNALS = ['Start', 'EyeFar', 'Run'];
/** The picture of the program for each moment: program-<look>-<language>-<state>.webp. */
export const PROGRAM_OF = { start: 0, moving: 1, stopped: 2 };
/** The rung that acts at each moment, which a phone shows alone. */
export const RUNG_OF = { start: 1, moving: 3, stopped: 2 };
/** While the video plays, at its real speed, a text stays at least this long, so that a person can read it. */
export const READ_MS = 1500;

/** The record of a run that the page can show, or undefined. */
export function readRun(record) {
  return record?.frames > 1 && record.fps > 0 && SIGNALS.every((name) => record.signals[name]?.length) ? record : undefined;
}

export const isHigh = (run, name, at) => run.signals[name].some(([from, to]) => at >= from && (at < to || (at === to && to === run.end)));

/** The last time, up to `at`, at which a signal changed: from one change to the next the page says the same. */
export const changeAt = (run, at) => Math.max(0, ...SIGNALS.flatMap((name) => run.signals[name].flat()).filter((edge) => edge <= at));

/** What the program does at a time: `start` while the button is pressed, `moving` while the belt runs, `stopped` after it. */
export function momentAt(run, at) {
  if (isHigh(run, 'Start', at)) return 'start';
  return isHigh(run, 'Run', at) ? 'moving' : 'stopped';
}
