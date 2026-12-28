/**
 * Where the valves of a tank stand, for the 3D view (PL-23). The plant publishes the level and whether it spills, and not the valves: a
 * picture of what the program commands is wrong as soon as a valve sticks. So the level is watched: the equations of the tank (the ones
 * its data sheet lists) say what it would do with each valve following the program, or staying where it is, or with a leak, and what
 * agrees with the level that is published is kept. Where that leaves more than one answer (an outlet that moves with the tank empty, a
 * view opened in the middle of a run) nothing is claimed.
 *
 * A tank that measures its flows says with them how far its valves are open: of that one only the leak is worked out, and it is not
 * guessed.
 *
 * It adds to the state of a tank `inletOpen` and `outletOpen` (0 to 1, only when known), `inletRuns` and `outletRuns` (water certainly
 * runs there) and `leaking` (a leak is certain). For drawing only.
 */
import type { PartView, PlantSceneFile, PlantSnapshot, ScenePart } from '../contracts';
import { catalogue } from '../core/catalogue';
import { stepTank, type TankParams } from '../core/parts/process';

const STEP_MS = 5;
/** A gap longer than this is not worked out: the watch starts again, knowing nothing. */
const LONGEST_STEPS = 400;
/** How long the level must agree with a guess: for a moment another may agree by chance. Commands that change faster start it again. */
const PROOF_MS = 500;
/** How far a guess may be from the published level: this part of what the inlet, full open, would have added. */
const MATCH = 0.005;
/** Two guesses nearer than this are one, and more than so many leave nothing known. */
const [SAME, MOST] = [0.005, 450];
/**
 * The most steps of a tank that are worked out for one picture. The watch runs inside each exchange with a real board, whose outputs go
 * safe 500 ms after the last one: where the answer costs more, nothing is claimed. A program that turns a valve now and then needs half
 * of them at 20 ms a picture; outputs that blink while the link stalls asked for a hundred times as many, and took 0.4 s and more.
 */
export const MOST_STEPS = 20_000;
/** A valve is known when the guesses agree this closely; under `SHUT` no water runs through it. */
const [AGREED, SHUT] = [0.1, 0.02];

interface Guess {
  uIn: number;
  uOut: number;
  leak: boolean;
}
/** From how little to how much something may be. */
type Range = readonly [least: number, most: number];
interface Seen {
  timeMs: number;
  level: number;
  told: readonly [number, number];
  /** All that agrees with the levels so far; while it is not proven, only that the valves are where the program wants them. */
  guesses: Guess[];
  /** Since when the published level agrees with the guesses; the start of a run, where both valves are shut, needs no proof. */
  since: number;
  /** When a command changed last. */
  turned: number;
  /** Where each valve can be at all, by the last change of the level. */
  within: readonly [inlet: Range, outlet: Range];
}
const ANYWHERE: Seen['within'] = [
  [0, 1],
  [0, 1],
];

function paramsOf(part: ScenePart): TankParams {
  const field = (key: string): number => {
    const set = part.config[key];
    if (typeof set === 'number') return set;
    const standard = catalogue.get('tank')?.config[key]?.default;
    return typeof standard === 'number' ? standard : 0;
  };
  return {
    areaM2: field('widthM') * field('depthM'),
    heightM: field('heightM'),
    inletMaxLps: field('inletMaxLps'),
    outletCoef: field('outletCoef'),
    valveTauS: field('valveTauS'),
    leakLps: field('leakLps'),
  };
}

/** What a valve may have done in an interval of `steps`: the target it follows in each step, or null while it stays where it is. */
type Course = (step: number) => number | null;
function coursesOf(u: number, before: number, told: number, steps: number): Course[] {
  const courses: Course[] = [() => told];
  if (Math.abs(told - u) > 1e-3) courses.push(() => null);
  if (before === told) return courses;
  // The command changed at some moment of the interval, or after it.
  const parts = Math.min(10, steps);
  for (let k = 1; k <= parts; k++) courses.push((step) => (step < (k * steps) / parts ? before : told));
  return courses;
}

function follow(guess: Guess, level: number, courses: readonly [Course, Course], leak: boolean, steps: number, p: TankParams) {
  let s = { h: level, uIn: guess.uIn, uOut: guess.uOut, spilledL: 0 };
  let spilling = false;
  for (let k = 0; k < steps; k++) {
    const [targetIn, targetOut] = [courses[0](k), courses[1](k)];
    const inletStuck = targetIn === null;
    const outletStuck = targetOut === null;
    const step = stepTank(s, { targetIn: targetIn ?? 0, targetOut: targetOut ?? 0, inletStuck, outletStuck, leak }, p, STEP_MS / 1000);
    s = step.state;
    spilling = step.spillL > 0;
  }
  return { ...s, spilling };
}

function next(seen: Seen, view: PartView, timeMs: number, told: readonly [number, number], p: TankParams): Seen {
  const level = view.state.level as number;
  const spilling = view.state.spilling === true;
  const steps = Math.round((timeMs - seen.timeMs) / STEP_MS);
  const leaks = seen.guesses.every(({ leak }) => leak); // a leak does not mend itself
  const changed = told.some((command, i) => command !== seen.told[i]);
  const turned = changed ? timeMs : seen.turned;
  const guess = { uIn: told[0], uOut: told[1], leak: leaks };
  const lost: Seen = { timeMs, level, told, guesses: [guess], since: timeMs, turned, within: ANYWHERE };
  if (steps > LONGEST_STEPS) return lost;
  const within = spilling ? ANYWHERE : rangesOf(seen.level, level, steps, leaks, p);
  const [inside, outside] = within;
  // The change of the level leaves each valve one place.
  if (inside[1] - inside[0] < SAME && outside[1] - outside[0] < SAME)
    return { ...lost, guesses: [{ uIn: inside[0], uOut: outside[0], leak: leaks }], since: timeMs - PROOF_MS, within };
  const proven = seen.timeMs - seen.since >= PROOF_MS;
  const near = (MATCH * p.inletMaxLps * steps * STEP_MS) / 1000 / (1000 * p.areaM2) + 1e-9;
  const tries = seen.guesses.map((guess) => ({
    guess,
    leaking: guess.leak || !proven ? [guess.leak] : [false, true],
    inlets: coursesOf(guess.uIn, seen.told[0], told[0], steps),
    outlets: coursesOf(guess.uOut, seen.told[1], told[1], steps),
  }));
  const runs = tries.reduce((sum, { leaking, inlets, outlets }) => sum + leaking.length * inlets.length * outlets.length, 0);
  if (runs * steps > MOST_STEPS) return { ...lost, within };
  const kept = new Map<string, Guess>();
  for (const { guess, leaking, inlets, outlets } of tries)
    for (const leak of leaking)
      for (const inlet of inlets)
        for (const outlet of outlets) {
          const s = follow(guess, seen.level, [inlet, outlet], leak, steps, p);
          if (Math.abs(s.h - level) > near || s.spilling !== spilling) continue;
          const key = [Math.round(s.uIn / SAME), Math.round(s.uOut / SAME), leak].join();
          if (!kept.has(key)) kept.set(key, { uIn: s.uIn, uOut: s.uOut, leak });
        }
  if (kept.size === 0 || kept.size > MOST) return { ...lost, within };
  // Empty, or full to the rim, the level agrees with nearly anything: it proves nothing.
  const says = level > 0 && level < p.heightM;
  const since = !(changed && timeMs - seen.turned < PROOF_MS) && (proven || says) ? seen.since : timeMs;
  return { timeMs, level, told, guesses: [...kept.values()], since, turned, within };
}

/** Where each valve can be with the level going from `from` to `to`, whatever the other does and with a leak or without one. */
function rangesOf(from: number, to: number, steps: number, leaks: boolean, p: TankParams): Seen['within'] {
  const gain = ((to - from) * 1000 * p.areaM2) / ((steps * STEP_MS) / 1000); // litres a second
  const drains = p.outletCoef * Math.sqrt(Math.max(0, (from + to) / 2)); // through the outlet, full open
  const leak = [leaks ? p.leakLps : 0, p.leakLps] as const;
  const part = (least: number, most: number, whole: number): Range =>
    whole > 0 ? [Math.min(1, Math.max(0, least / whole)), Math.min(1, Math.max(0, most / whole))] : [0, 1];
  return [
    part(gain + leak[0], gain + drains + leak[1], p.inletMaxLps),
    drains > 0.1 ? part(-gain - leak[1], p.inletMaxLps - gain - leak[0], drains) : [0, 1],
  ];
}

/** A tank that measures its flows, as it was seen last: its valves where the flows say they are, or null where they say nothing. */
interface Measured {
  timeMs: number;
  level: number;
  told: readonly [number, number];
  open: readonly [inlet: number, outlet: number | null];
  leaking: boolean;
}
/** Under this level what runs out says nothing about the outlet. */
const NO_HEAD_M = 0.01;

/** The one target that takes a valve from `from` to `to` in so many steps, if it kept to one: what it was told, or where it was. */
function targetOf(from: number, to: number, told: readonly number[], steps: number, slack: number, { valveTauS }: TankParams) {
  const left = valveTauS <= STEP_MS / 1000 ? 0 : (1 - STEP_MS / 1000 / valveTauS) ** steps;
  return [...told, from].find((target) => Math.abs(target + (from - target) * left - to) <= slack);
}

/**
 * Whether the tank leaks, by its flows: with the valves known at both ends of the interval, and what took them from one to the other, the
 * level can only be where the tank would have it without a leak, or with one. Null where that is not certain: the program changed its mind
 * on the way, the tank is empty or runs over, or its valves are so quick that one may have moved and come back unseen.
 */
function leaksBy(from: Measured, to: Measured, p: TankParams): boolean | null {
  const steps = Math.round((to.timeMs - from.timeMs) / STEP_MS);
  const seconds = (steps * STEP_MS) / 1000;
  const [head, litres] = [Math.min(from.level, to.level), 1000 * p.areaM2];
  const [uIn, uOut] = from.open;
  if (uOut === null || to.open[1] === null || head < NO_HEAD_M) return null;
  if (steps < 1 || steps > LONGEST_STEPS || (steps > 1 && seconds > 4 * p.valveTauS)) return null;
  // The outlet is known but for what a leak takes from the level in the last step.
  const slack = 1e-9 + (p.leakLps * STEP_MS) / 1000 / (litres * head);
  const targetIn = targetOf(uIn, to.open[0], [to.told[0], from.told[0]], steps, 1e-9, p);
  const targetOut = targetOf(uOut, to.open[1], [to.told[1], from.told[1]], steps, slack, p);
  if (targetIn === undefined || targetOut === undefined) return null;
  const fits = (leak: boolean): boolean => {
    let s = { h: from.level, uIn, uOut, spilledL: 0 };
    const input = { targetIn, targetOut, inletStuck: false, outletStuck: false, leak };
    for (let k = 0; k < steps; k++) s = stepTank(s, input, p, STEP_MS / 1000).state;
    return Math.abs(s.h - to.level) <= (0.1 * p.leakLps * seconds) / litres;
  };
  const [dry, wet] = [fits(false), fits(true)];
  return dry === wet ? null : wet;
}

/** Where the valves are by the flows, which are those of the last step. */
function openBy(flowIn: number, flowOut: number, level: number, p: TankParams): Measured['open'] {
  const before = Math.min(p.heightM, level - ((flowIn - flowOut) * STEP_MS) / 1000 / (1000 * p.areaM2));
  return [flowIn / p.inletMaxLps, before > NO_HEAD_M ? flowOut / (p.outletCoef * Math.sqrt(before)) : null];
}

/** What is certain of one valve, from all the places it may be in: the first is the likeliest. */
function valveState(line: 'inlet' | 'outlet', open: readonly number[]): Record<string, number | boolean> {
  const [least, most] = [Math.min(...open), Math.max(...open)];
  return { [`${line}Runs`]: least > SHUT, ...(most - least < AGREED ? { [`${line}Open`]: open[0]! } : {}) };
}

/** Watches the tanks of a scene: give it each snapshot, with the commands of the program (`withCommands`), and draw what it returns. */
export function watchTanks(scene: PlantSceneFile): (snapshot: PlantSnapshot) => PlantSnapshot {
  const tanks = new Map(scene.parts.filter(({ part }) => part === 'tank').map((part) => [part.id, paramsOf(part)]));
  if (tanks.size === 0) return (snapshot) => snapshot;
  const watched = new Map<string, Seen>();
  const measured = new Map<string, Measured>();
  /** The same, of a tank that measures its flows. */
  const measure = (view: PartView, now: Omit<Measured, 'open' | 'leaking'>, flows: readonly [number, number], p: TankParams): PartView => {
    let last = measured.get(view.id);
    if (last?.timeMs !== now.timeMs) {
      // A run starts with both valves shut and nothing broken.
      const open = now.timeMs === 0 ? ([0, 0] as const) : openBy(...flows, now.level, p);
      const seen: Measured = { ...now, open, leaking: false };
      if (last && last.timeMs < now.timeMs) seen.leaking = leaksBy(last, seen, p) ?? last.leaking; // a leak does not mend itself
      measured.set(view.id, (last = seen));
    }
    return last.leaking ? { ...view, state: { ...view.state, leaking: true } } : view;
  };
  const watch = (view: PartView, timeMs: number): PartView => {
    const p = tanks.get(view.id);
    const { level } = view.state;
    if (!p || typeof level !== 'number') return view;
    const command = (name: string): number => {
      const value = view.signals[`${view.name}.${name}`];
      return typeof value === 'number' ? Math.min(1, Math.max(0, value / 100)) : value === true ? 1 : 0;
    };
    const told = [command('fill'), command('drain')] as const;
    const [flowIn, flowOut] = ['flowIn', 'flowOut'].map((key) => view.signals[`${view.name}.${key}`]);
    if (typeof flowIn === 'number' && typeof flowOut === 'number') return measure(view, { timeMs, level, told }, [flowIn, flowOut], p);
    let seen = watched.get(view.id);
    if (timeMs === 0) {
      // A run starts with both valves shut and nothing broken.
      seen = { timeMs, level, told, guesses: [{ uIn: 0, uOut: 0, leak: false }], since: -PROOF_MS, turned: -PROOF_MS, within: ANYWHERE };
    } else if (!seen || timeMs < seen.timeMs) {
      seen = {
        timeMs,
        level,
        told,
        guesses: [{ uIn: told[0], uOut: told[1], leak: false }],
        since: timeMs,
        turned: timeMs,
        within: ANYWHERE,
      };
    } else if (timeMs > seen.timeMs) seen = next(seen, view, timeMs, told, p);
    watched.set(view.id, seen);
    const { guesses, within } = seen;
    const proven = timeMs - seen.since >= PROOF_MS;
    const known = {
      ...valveState('inlet', proven ? guesses.map(({ uIn }) => uIn) : within[0]),
      ...valveState('outlet', proven ? guesses.map(({ uOut }) => uOut) : within[1]),
      leaking: guesses.every(({ leak }) => leak),
    };
    return { ...view, state: { ...view.state, ...known } };
  };
  return (snapshot) => ({ ...snapshot, parts: snapshot.parts.map((view) => (view.part === 'tank' ? watch(view, snapshot.timeMs) : view)) });
}
