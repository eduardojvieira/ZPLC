// The run of the first screen, as it was recorded in the simulator of ZPLC: static/img/landing/run/run.json, written with its pictures by
// tools/docs/landing-run.ts. Every time is in milliseconds of the simulation, from the first picture:
//   frames    one for each picture of the plant; `end` is the last one
//   signals   for Start, EyeFar and Run, the stretches [from, to] in which the signal is TRUE
//   size      [width, height] of a picture of the plant and of one of the program
// The chart, the texts and the pictures are all drawn from it: nothing of the run is written by hand.

/** The signals of the chart, from top to bottom. */
export const SIGNALS = ['Start', 'EyeFar', 'Run'];
/** The picture of the program for each moment: program-<look>-<language>-<state>.webp. */
export const PROGRAM_OF = { start: 0, moving: 1, stopped: 2 };
/** The rung that acts at each moment, which a phone shows alone. */
export const RUNG_OF = { start: 1, moving: 3, stopped: 2 };
/** The run is played at double speed, and the page says so (`note` of the texts). */
const SPEED = 2;
/** The pictures with Start pressed stay this long together, so that a person can read what the press does. */
const PRESS_MS = 1500;

/** The record of a run that the page can show, or undefined. */
export function readRun(record) {
  return record?.frames.length > 1 && SIGNALS.every((name) => record.signals[name]?.length) ? record : undefined;
}

export const isHigh = (run, name, at) => run.signals[name].some(([from, to]) => at >= from && (at < to || (at === to && to === run.end)));

/** What the program does at a time: `start` while the button is pressed, `moving` while the belt runs, `stopped` after it. */
export function momentAt(run, at) {
  if (isHigh(run, 'Start', at)) return 'start';
  return isHigh(run, 'Run', at) ? 'moving' : 'stopped';
}

/** How long a picture stays on the page, in milliseconds. */
export function holdOf(run, frame) {
  if (frame + 1 >= run.frames.length) return 0;
  const pace = (run.frames[frame + 1] - run.frames[frame]) / SPEED;
  if (momentAt(run, run.frames[frame]) !== 'start') return pace;
  return Math.max(pace, PRESS_MS / run.frames.filter((at) => momentAt(run, at) === 'start').length);
}
