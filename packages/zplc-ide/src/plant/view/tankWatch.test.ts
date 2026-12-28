/**
 * What is claimed of the valves of a tank is what they do, also when one sticks and when the tank leaks (PL-23): the lessons about faults
 * teach with this picture. The truth is worked out beside the plant core with its own equations and the same faults.
 */
import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantCore, PlantSceneFile } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import * as tank from '../core/parts/process';
import { stepTank, type TankParams } from '../core/parts/process';
import { lastCommands } from '../ui/deviceCard';
import { withCommands } from './commands';
import { stream } from './hall';
import { contextOf, partModel } from './models';
import { MOST_STEPS, watchTanks } from './tankWatch';

const scene = JSON.parse(readFileSync(join(import.meta.dir, '../../../plant-scenes/timed-tank/scene.json'), 'utf8')) as PlantSceneFile;
const cores: PlantCore[] = [];
afterEach(() => cores.splice(0).forEach((core) => core.dispose()));

type Fault = 'inletStuck' | 'outletStuck' | 'leak';
/** From this moment, in milliseconds, the program tells the valves this, or the plant has this fault. */
type Plan = ReadonlyArray<{ at: number; fill?: boolean; drain?: boolean; fault?: Fault }>;
interface Moment {
  ms: number;
  level: number;
  uIn: number;
  uOut: number;
  leak: boolean;
  spilling: boolean;
  seen: Readonly<Record<string, unknown>>;
  /** What the model draws of it. */
  drawn: { bars: string[]; streams: string[] };
}

/** Runs a plan with a picture every `frame` ms and gives, for each picture, the truth and what is claimed. */
async function run(plan: Plan, until: number, frame = 20): Promise<Moment[]> {
  const core = await createPlantCore(scene);
  cores.push(core);
  const commands = lastCommands(core);
  const watch = watchTanks(scene);
  const size = core.snapshot().parts.find(({ part }) => part === 'tank')!.pose.size;
  const p: TankParams = { areaM2: size[0] * size[2], heightM: size[1], inletMaxLps: 20, outletCoef: 12, valveTauS: 0.5, leakLps: 1 };
  let s = { h: 0, uIn: 0, uOut: 0, spilledL: 0 };
  const input = { targetIn: 0, targetOut: 0, inletStuck: false, outletStuck: false, leak: false };
  const out: Moment[] = [];
  const look = (ms: number) => {
    const snapshot = watch(withCommands(core.snapshot(), core.signals, commands()));
    const view = snapshot.parts.find(({ part }) => part === 'tank')!;
    expect(view.state.level as number).toBeCloseTo(s.h, 9); // the truth beside the core is the core's own
    const scenePart = scene.parts.find(({ part }) => part === 'tank')!;
    const pieces = partModel(view, { ...contextOf(view, snapshot.parts), scenePart })!.filter((piece) => piece.visible);
    const slots = (of: RegExp) => pieces.map(({ slot }) => slot).filter((slot) => of.test(slot));
    out.push({
      ...{ ms, level: s.h, uIn: s.uIn, uOut: s.uOut, leak: input.leak, spilling: view.state.spilling === true, seen: view.state },
      drawn: { bars: slots(/^(inlet|outlet)-bar$/), streams: slots(/^(inlet|outlet)-stream$|^leak-/) },
    });
  };
  look(0);
  for (let ms = 0; ms < until; ms += 5) {
    for (const { at, fill, drain, fault } of plan)
      if (at === ms) {
        if (fill !== undefined) core.apply({ 'Tank1.fill': fill });
        if (drain !== undefined) core.apply({ 'Tank1.drain': drain });
        if (fault) core.act('Tank1', fault);
        input.targetIn = fill === undefined ? input.targetIn : Number(fill);
        input.targetOut = drain === undefined ? input.targetOut : Number(drain);
        if (fault) input[fault] = true;
      }
    core.advance(5);
    s = stepTank(s, input, p, 0.005).state;
    if ((ms + 5) % frame === 0) look(ms + 5);
  }
  return out;
}

const cycle: Plan = [
  { at: 1000, fill: true },
  { at: 5000, fill: false },
  { at: 8000, drain: true },
  { at: 14000, drain: false },
  { at: 16000, fill: true, drain: true },
  { at: 21000, fill: false },
  { at: 25000, drain: false },
];
const RUNS: Record<string, Plan> = {
  'the reference run': cycle,
  'the inlet stuck shut': [{ at: 500, fault: 'inletStuck' }, ...cycle],
  'the inlet stuck open': [{ at: 3500, fault: 'inletStuck' }, ...cycle],
  'the inlet stuck half way': [{ at: 1350, fault: 'inletStuck' }, ...cycle],
  'the outlet stuck shut': [{ at: 500, fault: 'outletStuck' }, ...cycle],
  'the outlet stuck open': [{ at: 11000, fault: 'outletStuck' }, ...cycle],
  'a leak': [{ at: 6000, fault: 'leak' }, ...cycle],
  'a leak and the inlet stuck open': [{ at: 3500, fault: 'inletStuck' }, { at: 9000, fault: 'leak' }, ...cycle],
};

describe('PL-23 the valves of an on/off tank', () => {
  for (const [name, plan] of Object.entries(RUNS))
    it(`nothing false is drawn of them in ${name}, at any moment`, async () => {
      for (const frame of [20, 50]) {
        const wrong: unknown[] = [];
        let told = 0;
        const moments = await run(plan, 28000, frame);
        for (const { ms, level, uIn, uOut, leak, seen, drawn } of moments) {
          const claim = (key: string, truth: number) => {
            const open = seen[key];
            if (typeof open === 'number' && Math.abs(open - truth) > 0.12) wrong.push([frame, ms, key, open, truth]);
          };
          claim('inletOpen', uIn);
          claim('outletOpen', uOut);
          if (drawn.streams.includes('inlet-stream') && !(uIn > 0)) wrong.push([frame, ms, 'water from a shut inlet']);
          if (drawn.streams.includes('outlet-stream') && !(uOut > 0 && level > 0)) wrong.push([frame, ms, 'water from a shut outlet']);
          if (drawn.streams.some((slot) => slot.startsWith('leak')) && !leak) wrong.push([frame, ms, 'a leak that is not there']);
          if (drawn.bars.length === 2) told++;
        }
        expect(wrong.slice(0, 5)).toEqual([]);
        // And it is not silent: with a fault it knows less, as a person who watches the level does.
        expect(told / moments.length).toBeGreaterThan(name === 'the reference run' ? 0.65 : 0.04);
      }
    }, 30_000);

  // Two guesses that follow quick commands may agree with the level for a while, and only one is right.
  it('no valve is drawn in a wrong place with outputs that blink, with a fault or without one', async () => {
    const random = stream(24);
    const any = <T>(of: readonly T[]): T => of[Math.floor(random() * of.length)]!;
    const wrong: unknown[] = [];
    let told = 0;
    for (let n = 0; n < 24; n++) {
      const blink = any([50, 100, 200, 300, 400]);
      const plan = Array.from({ length: Math.floor(12_000 / blink) }, (_, k) => ({
        at: k * blink,
        fill: random() < 0.6,
        drain: random() < 0.5,
      }));
      const fault = any(['inletStuck', 'outletStuck', 'leak', undefined] as const);
      const faults: Plan = fault ? [{ at: 5 * Math.floor(random() * 1600), fault }] : [];
      for (const { ms, uIn, uOut, seen } of await run([...faults, ...plan], 12_000))
        for (const [key, truth] of [
          ['inletOpen', uIn],
          ['outletOpen', uOut],
        ] as const) {
          const open = seen[key];
          if (typeof open !== 'number') continue;
          told++;
          if (Math.abs(open - truth) > 0.2) wrong.push([n, blink, fault, ms, key, open, truth]);
        }
    }
    expect(told).toBeGreaterThan(0);
    expect({ wrong: wrong.length, first: wrong.slice(0, 3) }).toEqual({ wrong: 0, first: [] });
  }, 60_000);

  it('a stuck inlet is seen to be stuck: the bar across the pipe and no water with the lamp lit, and the other way round', async () => {
    const at = async (plan: Plan, ms: number) => (await run(plan, ms)).at(-1)!;
    const shut = await at(RUNS['the inlet stuck shut']!, 4000);
    expect([shut.level, shut.seen.inletOpen, shut.drawn.streams]).toEqual([0, 0, []]);
    // Told to shut at 3 s, it goes on filling: open, and water under the lid with the lamp off.
    const early: Plan = [
      { at: 0, fill: true },
      { at: 2500, fault: 'inletStuck' },
      { at: 3000, fill: false },
    ];
    const open = await at(early, 4000);
    expect(open.seen.inletOpen as number).toBeGreaterThan(0.9);
    expect(open.drawn.streams).toEqual(['inlet-stream']);
    // Then it runs over. Of a valve that lets in a drop or a flood it can only say that the tank spills.
    const over = await at(early, 9000);
    expect([over.spilling, over.drawn.bars.includes('inlet-bar')]).toEqual([true, false]);
    const outlet = await at(RUNS['the outlet stuck shut']!, 10000);
    expect(outlet.seen.outletOpen as number).toBeLessThan(0.1);
    expect(outlet.drawn.streams).toEqual([]);
    const leak = await at(RUNS['a leak']!, 7500);
    expect(leak.seen).toMatchObject({ leaking: true });
    expect(leak.drawn.streams.filter((slot) => slot.startsWith('leak')).length).toBeGreaterThan(0);
  });

  it('claims nothing of a run it comes into, until the level says it', async () => {
    const core = await createPlantCore(scene);
    cores.push(core);
    const commands = lastCommands(core);
    core.apply({ 'Tank1.fill': true });
    core.advance(1500);
    const watch = watchTanks(scene);
    const state = () => watch(withCommands(core.snapshot(), core.signals, commands())).parts.find(({ part }) => part === 'tank')!.state;
    expect(state()).not.toHaveProperty('inletOpen');
    for (let t = 0; t < 1500; t += 20) {
      core.advance(20);
      state();
    }
    expect(state().inletOpen as number).toBeCloseTo(1, 2); // by the level: it is still settling
    expect(state().outletOpen).toBe(0);
  });
});

// It runs inside each exchange with a real board, whose outputs go safe 500 ms after the last one. Counted in steps of the tank: a time
// would say more of the computer than of the watch.
describe('LNK-008 the watch never holds up the exchange with a board', () => {
  it('works out a bounded number of steps for a picture, with outputs that blink and a link that stalls', async () => {
    const steps = spyOn(tank, 'stepTank');
    let most = 0;
    let claimed = 0;
    try {
      for (const blink of [50, 200, 350])
        for (const stall of [150, 1000]) {
          const core = await createPlantCore(scene);
          cores.push(core);
          const commands = lastCommands(core);
          const watch = watchTanks(scene);
          let ms = 0;
          for (let picture = 0; ms < 28_000; picture++) {
            const gap = picture % 25 === 24 ? stall : 20;
            for (let t = 0; t < gap; t += 5) {
              const on = Math.floor((ms + t) / blink) % 2 === 0;
              core.apply({ 'Tank1.fill': on, 'Tank1.drain': on });
              core.advance(5);
            }
            ms += gap;
            const snapshot = withCommands(core.snapshot(), core.signals, commands());
            const before = steps.mock.calls.length;
            const { state } = watch(snapshot).parts.find(({ part }) => part === 'tank')!;
            most = Math.max(most, steps.mock.calls.length - before);
            if ('inletOpen' in state) claimed++;
          }
        }
    } finally {
      steps.mockRestore();
    }
    expect(claimed).toBeGreaterThan(0); // else it was bounded by saying nothing
    expect(most).toBeGreaterThan(0);
    expect(most).toBeLessThanOrEqual(MOST_STEPS);
  }, 120_000);
});

describe('PL-23 the leak of a tank that measures its flows', () => {
  const numeric = JSON.parse(
    readFileSync(join(import.meta.dir, '../../../plant-scenes/tank-level-control/scene.json'), 'utf8'),
  ) as PlantSceneFile;
  /** Looks at the tank after each of `gaps`, with new commands before some of them, and with a leak from `leakAt`: what is claimed. */
  const looks = async (gaps: readonly number[], command: (k: number) => readonly [number, number] | null, leakAt: number) => {
    const core = await createPlantCore(numeric);
    cores.push(core);
    const { name } = numeric.parts.find(({ part }) => part === 'tank')!;
    const commands = lastCommands(core);
    const watch = watchTanks(numeric);
    const claims: Array<{ ms: number; leaks: boolean; claimed: boolean }> = [];
    let ms = 0;
    let leaks = false;
    const look = () => {
      const view = watch(withCommands(core.snapshot(), core.signals, commands())).parts.find(({ part }) => part === 'tank')!;
      claims.push({ ms, leaks, claimed: view.state.leaking === true });
    };
    look();
    for (const [k, gap] of gaps.entries()) {
      const next = command(k);
      if (next) core.apply({ [`${name}.fill`]: next[0], [`${name}.drain`]: next[1] });
      if (!leaks && ms >= leakAt) {
        core.act(name, 'leak');
        leaks = true;
      }
      // Now and then the program changes its mind between two looks.
      const half = next && k % 3 === 0 ? 5 * Math.floor(gap / 10) : 0;
      if (half > 0) {
        core.advance(half);
        core.apply({ [`${name}.fill`]: 100 - next![0] });
      }
      core.advance(gap - half);
      ms += gap;
      look();
    }
    return claims;
  };

  it('is never claimed where there is none, with any commands and looks at any gaps', async () => {
    const random = stream(23);
    const any = <T>(of: readonly T[]): T => of[Math.floor(random() * of.length)]!;
    for (let n = 0; n < 12; n++) {
      const gaps = Array.from({ length: 600 }, () => any([5, 10, 20, 20, 50, 100, 100, 350, 1200]));
      const command = () => (random() < 0.3 ? ([any([0, 0, 37, 60, 100]), any([0, 0, 25, 80, 100])] as const) : null);
      const claims = await looks(gaps, command, Infinity);
      expect(claims.filter(({ claimed }) => claimed).length).toBe(0);
    }
  }, 60_000);

  it('is seen in the first looks after it starts, at the usual gaps, also with both valves shut', async () => {
    for (const gap of [20, 50, 100])
      for (const after of [
        [0, 0],
        [40, 30],
      ] as const) {
        const command = (k: number) => (k === 0 ? ([100, 0] as const) : k * gap === 3000 ? after : null);
        const claims = await looks(Array(Math.round(9000 / gap)).fill(gap), command, 6000);
        expect(claims.filter(({ leaks, claimed }) => claimed && !leaks).length).toBe(0);
        const since = claims.filter(({ leaks }) => leaks).slice(2);
        expect([gap, after, since.length > 0 && since.every(({ claimed }) => claimed)]).toEqual([gap, after, true]);
      }
  }, 60_000);
});
