/**
 * What a frame of the first measure of Automatic quality is made of (PL-01), for `capture.ts --fps`: the time of the calls (the
 * snapshot handed over and the frame drawn, on the processor) apart from the wait for the graphics card, the pause between the batches
 * of the measure, and the same frames without that pause and without waiting for each. Pure: the page (shots.ts) gives it a renderer
 * and a clock, the tests a fake one, and capture.ts the frequency of the card.
 */

export interface CostPort {
  now(): number;
  /** Hands the snapshot over and draws it, without waiting for the card. */
  submit(): void;
  /** Returns once the card has done everything asked of it. */
  wait(): void;
  /** Resolves once `now()` reaches `ms`, with the processor and the card idle. */
  until(ms: number): Promise<void>;
  nextFrame(): Promise<void>;
}

export interface Phase {
  name: string;
  /** Frames handed over one after another before the wait. */
  row: number;
  /** Nothing is asked of the card for this long after a batch: the same in every scene, whatever its batches take. */
  pauseMs: number;
}

/** A whole frame of a 60 Hz display: the longest that the product's measure may leave between two of its batches there. */
const DISPLAY_MS = 1000 / 60;
/** The product hands over three in a row; each of the others changes one thing of it, or both. */
export const PHASES: readonly Phase[] = [
  { name: 'one at a time', row: 1, pauseMs: DISPLAY_MS },
  { name: 'one at a time, back to back', row: 1, pauseMs: 0 },
  { name: 'three in a row', row: 3, pauseMs: DISPLAY_MS },
  { name: 'three in a row, back to back', row: 3, pauseMs: 0 },
  { name: 'ten in a row, back to back', row: 10, pauseMs: 0 },
];

/** Those of the product's measure (view/quality.ts): time drawing in a batch, frames judged, and what is drawn first and not judged. */
const BATCH_MS = 8;
const FRAMES = 60;
const WARMUP_MS = 250;
const WARMUP_ROWS = 2;
/** Nothing is drawn for this long before each phase, so it starts with the card as idle as a scene that opens finds it. */
const REST_MS = 500;

export interface Spread {
  median: number;
  /** At the slowest 5 %, as the product judges it. */
  slow: number;
}
export interface Cost {
  frames: number;
  calls: Spread;
  wait: Spread;
  frame: Spread;
  /** From the end of a batch to the start of the next. */
  pause: Spread;
  /** On the clock of the port. */
  from: number;
  to: number;
}

const sorted = (values: readonly number[]) => [...values].sort((a, b) => a - b);
export const slowest5 = (values: readonly number[]): number =>
  sorted(values)[values.length - 1 - Math.floor((values.length - 1) * 0.05)] ?? 0;
export const median = (values: readonly number[]): number => sorted(values)[Math.floor(values.length / 2)] ?? 0;
const spread = (values: readonly number[]): Spread => ({ median: median(values), slow: slowest5(values) });

/** Sixty frames of a phase, each in ms per frame: the calls and the wait of a row are divided among its frames. */
export async function sampleCost(port: CostPort, { row, pauseMs }: Phase): Promise<Cost> {
  await port.until(port.now() + REST_MS);
  const [calls, wait, pause]: [number[], number[], number[]] = [[], [], []];
  let warmed = 0;
  let warmedMs = 0;
  let from = port.now();
  let ended: number | undefined;
  while (calls.length * row < FRAMES) {
    await port.nextFrame();
    const batch = port.now();
    if (ended !== undefined && calls.length > 0) pause.push(batch - ended);
    for (let spent = 0, rows = 0; spent < BATCH_MS && calls.length * row < FRAMES; rows++) {
      if (rows === 200) throw new Error(`200 rows of frames took ${spent} ms: the clock stands still or gives no number`);
      const start = port.now();
      for (let k = 0; k < row; k++) port.submit();
      const handed = port.now();
      port.wait();
      const done = port.now();
      spent += done - start;
      if (warmed < WARMUP_ROWS || warmedMs < WARMUP_MS) {
        warmed += 1;
        warmedMs += done - start;
        from = done;
        continue;
      }
      calls.push((handed - start) / row);
      wait.push((done - handed) / row);
    }
    ended = port.now();
    if (pauseMs > 0) await port.until(ended + pauseMs);
  }
  const frame = calls.map((ms, i) => ms + wait[i]!);
  return {
    frames: calls.length * row,
    calls: spread(calls),
    wait: spread(wait),
    frame: spread(frame),
    pause: spread(pause),
    from,
    to: port.now(),
  };
}

/** What the card itself says while a phase runs: its frequency and how busy it is, read by capture.ts from the system. */
export interface ClockSample {
  /** Milliseconds since the epoch. */
  at: number;
  mhz: number;
  busy: number;
}
export interface Clock {
  min: number;
  median: number;
  max: number;
  busy: number;
}

export function clockDuring(samples: readonly ClockSample[], from: number, to: number): Clock | undefined {
  const inside = samples.filter((s) => s.at >= from && s.at <= to);
  if (inside.length === 0) return undefined;
  const mhz = inside.map((s) => s.mhz);
  return { min: Math.min(...mhz), median: median(mhz), max: Math.max(...mhz), busy: median(inside.map((s) => s.busy)) };
}

const ms = (value: number) => value.toFixed(1);
export const clockText = (clock: Clock | undefined): string =>
  clock ? `card at ${clock.median} MHz (${clock.min} to ${clock.max}), ${clock.busy} % busy` : 'card frequency not readable';

export const costLine = (name: string, cost: Cost, clock: Clock | undefined): string =>
  `${name.padEnd(30)} calls ${ms(cost.calls.median)} (${ms(cost.calls.slow)}), wait ${ms(cost.wait.median)} (${ms(cost.wait.slow)}), ` +
  `frame ${ms(cost.frame.median)} (${ms(cost.frame.slow)}), pause ${ms(cost.pause.median)}; ${clockText(clock)}`;

export interface Pace {
  /** The time between two frames of the display, in ms, from animation frames in which nothing was drawn. */
  displayMs: number;
  /** From one drawn frame to the next. */
  interval: Spread;
  /** Frames of the display that no new picture came for, and their share of all of them in percent. */
  lost: number;
  lostPercent: number;
  /** The same for a display of 60 Hz, when this one is faster. */
  lostAt60Percent: number;
}

/** What a run lost: `at` are the times of its animation frames, `idle` those of a page that drew nothing. */
export function paceOf(at: readonly number[], idle: readonly number[]): Pace {
  const gaps = (times: readonly number[]) => times.slice(1).map((t, i) => t - times[i]!);
  const displayMs = median(gaps(idle));
  const intervals = gaps(at);
  const share = (period: number): [number, number] => {
    const lost = intervals.reduce((sum, gap) => sum + Math.max(0, Math.round(gap / period) - 1), 0);
    return [lost, (100 * lost) / Math.max(1, lost + intervals.length)];
  };
  const [lost, lostPercent] = share(displayMs);
  // On a faster display a picture is late for one of 60 Hz only when it took longer than a frame of that one.
  const lostAt60Percent = displayMs < 15 ? share(DISPLAY_MS)[1] : lostPercent;
  return { displayMs, interval: spread(intervals), lost, lostPercent, lostAt60Percent };
}
