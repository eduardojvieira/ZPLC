// The run of the first screen of the site (SR-17 of specs/014-zplc-2-1-release-quality/site-redesign.md): which project it opens,
// the copies of its program that the pictures show, and what run.json says of it. Pure: capture-landing-run.ts drives the
// application, capture-screenshots.ts writes the files.
import comments from './landing-run.comments.json';

export const LANDING_COMMAND = 'bun run docs:screenshots -- --landing';
export const LOCALES = ['en', 'es'] as const;
export const THEMES = ['light', 'dark'] as const;
export type Locale = (typeof LOCALES)[number];
export type Theme = (typeof THEMES)[number];

const PROJECT = 'packages/zplc-ide/projects/plant_belt_to_sensor_ladder';
export const SOURCE = { project: PROJECT, program: `${PROJECT}/src/BeltToSensor.ld.json` } as const;

/**
 * The plant is a video of the simulated time at real speed. The view draws the state after a scan of 10 ms and nothing between two
 * scans (`setSnapshot` of the plant renderer does not interpolate), so 60 frames a second would come at uneven times of the simulation:
 * a frame every 2 scans is the smoothest there is.
 */
export const FPS = 50;
export const FRAME_MS = 1000 / FPS;
/** 3.8 s: the box reaches the sensor about 3 s after the press, and the stopped belt stays a moment in view. */
export const LANDING_FRAMES = 190;
/** Start pressed; Start released and running; EyeFar reached and stopped. */
export const PROGRAM_STATES = 3;
const DIR = 'landing/run';
export const RUN_JSON = `${DIR}/run.json`;
/** The first frame of the plant: what the page shows before the video, and in its place when it does not play. */
export const plantStill = (theme: Theme): string => `${DIR}/plant-${theme}.webp`;
export const VIDEOS = ['webm', 'mp4'] as const;
export type Video = (typeof VIDEOS)[number];
export const plantVideo = (theme: Theme, video: Video): string => `${DIR}/plant-${theme}.${video}`;
export const programFile = (theme: Theme, locale: Locale, state: number): string => `${DIR}/program-${theme}-${locale}-${state}.webp`;
const upTo = (count: number) => Array.from({ length: count }, (_, index) => index);
/** Everything the command writes, below docs/static/img. */
export const LANDING_RUN_FILES: readonly string[] = [
  ...THEMES.flatMap((theme) => [plantStill(theme), ...VIDEOS.map((video) => plantVideo(theme, video))]),
  ...THEMES.flatMap((theme) => LOCALES.flatMap((locale) => upTo(PROGRAM_STATES).map((state) => programFile(theme, locale, state)))),
  RUN_JSON,
];

export interface LadderProgram {
  variables: unknown;
  rungs: {
    id: string;
    comment: string;
    gridConfig: { cols: number };
    grid: { element: Record<string, unknown> | null }[][];
  }[];
}

/**
 * The columns of a rung in the copies: a contact, three empty cells and a coil. The editor draws every column 80 px wide and never
 * scales its text, so the 8 columns of the shipped rungs make a card of 700 px, whose text cannot be read on a phone; 5 make 462.
 */
export const COLUMNS = 5;

/**
 * The program of the lesson as the pictures show it: the comments of landing-run.comments.json in that language, and rungs without
 * some of their empty columns. The contact stays in the first column and the coil in the last; nothing else changes.
 */
export function landingProgram(shipped: LadderProgram, locale: Locale): LadderProgram {
  const rungs = shipped.rungs.map((rung) => {
    const comment = (comments as Record<string, Record<Locale, string>>)[rung.id]?.[locale];
    if (!comment) throw new Error(`landing-run.comments.json has no ${locale} comment for ${rung.id} of ${SOURCE.program}`);
    const grid = rung.grid.map((row) => {
      const middle = row.slice(1, -1);
      const extra = row.length - COLUMNS;
      if (extra < 0 || middle.some(({ element }) => element))
        throw new Error(`${rung.id} of ${SOURCE.program} is more than a contact and a coil: its empty columns cannot leave`);
      return [row[0]!, ...middle.slice(extra), row.at(-1)!].map((cell, col) =>
        cell.element ? { ...cell, element: { ...cell.element, col } } : cell,
      );
    });
    return { ...rung, comment, gridConfig: { ...rung.gridConfig, cols: COLUMNS }, grid };
  });
  return { ...shipped, rungs };
}

/** The values the pictures of the program show and the chart draws. */
export const SIGNALS = ['Start', 'EyeFar', 'Run'] as const;
export const VARIABLES = [...SIGNALS, 'Running', 'Emit'] as const;
type Values<Name extends string> = Record<Name, boolean>;
export type Size = [width: number, height: number];

/** What one run gives: the values of the program after every scan, read from the runtime at its own simulated time. */
export interface RunRecord {
  scans: { atMs: number; values: Values<(typeof VARIABLES)[number]> }[];
  /** The simulated time of the scan after which each frame of the video was taken. */
  frames: number[];
  size: { plant: Size; program: Size };
}

export interface RunJson {
  /** The frames of the video and how many a second shows: frame `n` is the plant at n * 1000 / fps ms. */
  frames: number;
  fps: number;
  /** For each picture of the program, the time of the frame it was taken with, in ms from the first frame. */
  program: number[];
  /** The intervals in which each signal is TRUE, in ms from the first frame. */
  signals: Record<(typeof SIGNALS)[number], [from: number, to: number][]>;
  size: { plant: Size; program: Size };
  /** The time of the last frame. */
  end: number;
}

/** Which of the three pictures of the program shows these values. */
export function stateOf({ Start, EyeFar, Run }: Values<(typeof SIGNALS)[number]>): 0 | 1 | 2 | undefined {
  if (Start) return Run && !EyeFar ? 0 : undefined;
  if (Run) return EyeFar ? undefined : 1;
  return EyeFar ? 2 : undefined;
}

export function runJson({ scans, frames, size }: RunRecord): RunJson {
  if (frames.length !== LANDING_FRAMES) throw new Error(`the run has ${frames.length} pictures of the plant, not ${LANDING_FRAMES} frames`);
  const zero = frames[0]!;
  const end = frames.at(-1)! - zero;
  if (frames.some((at, index) => at - zero !== index * FRAME_MS))
    throw new Error(`the video is not at real speed, its frames are not ${FRAME_MS} ms of simulation apart: ${frames.join(', ')} ms`);
  const at = (ms: number) => {
    const scan = scans.find(({ atMs }) => atMs === ms);
    if (!scan) throw new Error(`no scan of the run is at ${ms} ms, where a picture was taken`);
    return scan;
  };
  const states = frames.map((ms) => stateOf(at(ms).values));
  const program = upTo(PROGRAM_STATES).map((state) => states.indexOf(state as 0 | 1 | 2));
  // each frame is in one of the three states, and the states follow each other: no picture of the program is missing or comes back
  if (program[0] !== 0 || states.some((state, index) => state === undefined || state < (states[index - 1] ?? 0)) || program.includes(-1))
    throw new Error(
      `the pictures must show Start pressed, then the belt running, then EyeFar with the belt stopped; they show the states ` +
        `${states.map((state) => state ?? '?').join(' ')}: change the times of capture-landing-run.ts`,
    );
  const signals = Object.fromEntries(
    SIGNALS.map((name) => {
      const spans: [number, number][] = [];
      let from: number | undefined;
      for (const { atMs, values } of scans.filter((scan) => scan.atMs >= zero)) {
        if (values[name] && from === undefined) from = atMs - zero;
        if (!values[name] && from !== undefined) {
          spans.push([from, atMs - zero]);
          from = undefined;
        }
      }
      if (from !== undefined) spans.push([from, end]);
      return [name, spans];
    }),
  ) as RunJson['signals'];
  return { frames: frames.length, fps: FPS, program: program.map((frame) => frame * FRAME_MS), signals, size, end };
}

/**
 * The page reads one run.json for every theme and language, so the runs must be the same, scan by scan: the virtual clock and the
 * stepped scans make them so, and this proves it on every capture. Returns the one run.
 */
export function sameRun(runs: Record<string, RunRecord>): RunRecord {
  const [[first, run], ...others] = Object.entries(runs) as [[string, RunRecord], ...[string, RunRecord][]];
  for (const [name, other] of others) {
    if (JSON.stringify(other) === JSON.stringify(run)) continue;
    const scan = other.scans.findIndex((entry, index) => JSON.stringify(entry) !== JSON.stringify(run.scans[index]));
    const where = scan < 0 ? 'in its frames, its sizes or its length' : `at ${other.scans[scan]!.atMs} ms`;
    throw new Error(`the run of ${name} differs from the run of ${first} ${where}: one run.json cannot describe both`);
  }
  return run;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the window with the four rungs: a phone cuts the picture in four equal parts, so the pitch of the cards must be equal. */
export function rungCrop(cards: Box[]): Box {
  const count = Object.keys(comments).length;
  if (cards.length !== count) throw new Error(`the editor shows ${cards.length} rungs, not ${count} rungs`);
  const first = cards[0]!;
  if (cards.some(({ x, width, height }) => x !== first.x || width !== first.width || height !== first.height))
    throw new Error(`the cards of the rungs differ in size or in their left edge: ${JSON.stringify(cards)}`);
  const pitch = cards[1]!.y - first.y;
  if (cards.some(({ y }, index) => Math.abs(y - first.y - index * pitch) > 0.01))
    throw new Error(`the pitch of the rungs is not equal: they start at ${cards.map(({ y }) => y).join(', ')}`);
  return { x: first.x, y: first.y - (pitch - first.height) / 2, width: first.width, height: count * pitch };
}
