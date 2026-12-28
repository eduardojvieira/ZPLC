import { describe, expect, it } from 'bun:test';
import type { PlantSnapshot } from '../contracts';
import { FRAME_BUDGET_MS, keptQualities, machineKey, type GpuProbe, type QualityLevel } from '../view/quality';
import { ZPLC_REPO_VERSION } from '../../version';
import { createAutoQuality, newSession } from './autoQuality';

const GPU: GpuProbe = { webgl2: true, rendererString: 'AMD Radeon Graphics', maxTextureSize: 16384 };
const SOFTWARE: GpuProbe = { ...GPU, rendererString: 'Google SwiftShader' };
const FAST = 5;
const SLOW = FRAME_BUDGET_MS * 2;
const snapshot = { timeMs: 0, scans: 0, parts: [], items: [], facts: {} } as PlantSnapshot;

function memory() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next), written: () => value !== null };
}

/** Storages that keep nothing: absent, full, and one the browser denies. */
const refuse = () => {
  throw new Error('refused');
};
const REFUSING = {
  absent: undefined,
  full: { getItem: () => null, setItem: refuse },
  denied: { getItem: refuse, setItem: refuse },
} as const;

/** A view on a machine whose levels cost `cost` ms a frame; `open` is what opening the scene does. */
function rig(cost: Partial<Record<QualityLevel, number>> = {}, gpu = GPU, given?: keyof typeof REFUSING) {
  const storage = memory();
  let session = newSession();
  const view = { chosen: undefined as QualityLevel | undefined, flat: false, pixels: 1_000_000, parts: 4, frames: 0 };
  const open = (scene = 'A') => {
    const levels: QualityLevel[] = [];
    /** What happened to the picture, each drawing repeated once. */
    const log: string[] = [];
    const note = (entry: string) => void (log.at(-1) !== entry && log.push(entry));
    let measured = 0;
    let level: QualityLevel;
    const auto = createAutoQuality({
      scene,
      parts: view.parts,
      chosen: () => view.chosen,
      flat: () => view.flat,
      pixels: () => view.pixels,
      snapshot: () => snapshot,
      storage: given ? REFUSING[given] : storage,
      session,
      settle: () => note('settle'),
      reopen: () => note('reopen'),
      nextFrame: async () => void (view.frames += 1),
    });
    const first = view.chosen ?? auto.initialQuality(gpu);
    level = first;
    auto.attach({
      gpu: () => gpu,
      setQuality: (next) => {
        level = next;
        levels.push(next);
        note(`set ${next}`);
      },
      measureFrame: (_, frames = 1) => (note(`draw ${level}`), (measured += frames), (cost[level] ?? FAST) * frames),
    });
    return { auto, first, levels, log, level: () => level, measured: () => measured };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const all = () => keptQualities(storage, machineKey(gpu.rendererString, ZPLC_REPO_VERSION));
  /** The newest result kept for a scene. */
  const kept = (scene = 'A') => all().findLast((entry) => entry.scene === scene)?.level;
  /** `n` seconds with the scene open. */
  const seconds = async (auto: { tick(): void }, n: number) => {
    for (let i = 0; i < n; i++) {
      auto.tick();
      await settle();
    }
  };
  return { view, cost, storage, open, settle, seconds, kept, all, restart: () => void (session = newSession()) };
}

describe('PL-01 automatic quality of a scene', () => {
  it(
    'a level nobody asked for settles in: the old picture, drawn a moment before, is handed over for the fade; a choice is ' + 'not',
    async () => {
      const r = rig({ high: SLOW });
      const v = r.open();
      await r.settle();
      v.auto.slow();
      expect(v.log).toEqual(['draw high', 'settle', 'set medium', 'draw medium', 'settle', 'set low']);
      r.view.chosen = 'high';
      v.auto.chosenChanged();
      expect(v.log.at(-1)).toBe('set high');
      expect(v.log.filter((entry) => entry === 'settle')).toHaveLength(2);
    },
  );

  it('the first open measures from high and keeps the result; the next open uses it and draws nothing extra', async () => {
    const r = rig({ high: SLOW });
    const first = r.open();
    expect(first.first).toBe('high');
    await r.settle();
    expect([first.level(), r.kept()]).toEqual(['medium', 'medium']);
    const second = r.open();
    expect(second.first).toBe('medium');
    await r.settle();
    expect([second.levels, second.measured()]).toEqual([[], 0]);
  });

  it('a machine that draws high fast sees no change of look at all', async () => {
    const r = rig();
    const v = r.open();
    await r.settle();
    expect([v.levels, r.kept()]).toEqual([[], 'high']);
    expect(v.measured()).toBeGreaterThan(60);
  });

  it('a storage that keeps nothing does not make it measure again: the result holds for the session', async () => {
    for (const given of ['absent', 'full', 'denied'] as const)
      for (const cost of [{}, { high: SLOW }]) {
        const r = rig(cost, GPU, given);
        const v = r.open();
        await r.settle();
        const once = [v.measured(), [...v.levels]];
        await r.seconds(v.auto, 10);
        expect([given, v.measured(), v.levels]).toEqual([given, ...once]);
        const again = r.open();
        await r.seconds(again.auto, 3);
        expect([given, again.first, again.measured()]).toEqual([given, v.level(), 0]);
      }
  });

  it('one busy moment does not decide for good: a result below high is measured once more at the next start', async () => {
    const cost: Partial<Record<QualityLevel, number>> = { high: 14, medium: 14 };
    const r = rig(cost);
    r.open();
    await r.settle();
    expect(r.kept()).toBe('low');
    cost.high = cost.medium = 3;
    r.restart();
    const second = r.open();
    await r.settle();
    expect([second.first, second.levels, r.kept()]).toEqual(['high', [], 'high']);
    r.restart();
    const third = r.open();
    await r.settle();
    expect([third.first, third.measured()]).toEqual(['high', 0]);
  });

  it('a result below high that the second start confirms is final, whatever the second start says, and high needs no second', async () => {
    const cost: Partial<Record<QualityLevel, number>> = { high: SLOW, medium: SLOW };
    const r = rig(cost);
    r.open();
    await r.settle();
    cost.medium = FAST;
    const drawn: number[] = [];
    const seen: string[] = [];
    for (let start = 2; start < 8; start++) {
      r.restart();
      const v = r.open();
      await r.seconds(v.auto, 3);
      drawn.push(v.measured());
      seen.push(v.level());
    }
    expect(drawn[0]).toBeGreaterThan(0);
    expect(drawn.slice(1)).toEqual([0, 0, 0, 0, 0]);
    expect(new Set(seen)).toEqual(new Set(['medium']));
    const fast = rig();
    fast.open();
    await fast.settle();
    fast.restart();
    const next = fast.open();
    await fast.settle();
    expect(next.measured()).toBe(0);
  });

  it('going between two sizes measures each once; a level that differs between them changes with no measure', async () => {
    const r = rig({ high: SLOW });
    const v = r.open();
    await r.settle();
    const goTo = async (pixels: number) => {
      r.view.pixels = pixels;
      await r.seconds(v.auto, 2);
    };
    await goTo(2_200_000);
    const both = v.measured();
    for (let i = 0; i < 3; i++) {
      await goTo(1_000_000);
      await goTo(2_200_000);
    }
    expect([v.measured(), v.levels]).toEqual([both, ['medium']]);

    const cost: Partial<Record<QualityLevel, number>> = {};
    const s = rig(cost);
    const w = s.open();
    await s.settle();
    cost.high = SLOW;
    s.view.pixels = 2_200_000;
    await s.seconds(w.auto, 2);
    const kept = w.levels.length;
    s.view.pixels = 1_000_000;
    await s.seconds(w.auto, 2);
    s.view.pixels = 2_200_000;
    await s.seconds(w.auto, 2);
    expect([kept, w.levels]).toEqual([1, ['medium', 'high', 'medium']]);
    expect(s.all().map((entry) => [entry.pixels, entry.level])).toEqual([
      [1_000_000, 'high'],
      [2_200_000, 'medium'],
    ]);
  });

  it('each scene has its own result', async () => {
    const r = rig();
    r.open('A');
    await r.settle();
    const b = r.open('B');
    await r.settle();
    expect(b.measured()).toBeGreaterThan(0);
    expect([r.kept('A'), r.kept('B')]).toEqual(['high', 'high']);
  });

  it('a software renderer is low, is not measured and writes nothing', async () => {
    const r = rig({}, SOFTWARE);
    const v = r.open();
    v.auto.tick();
    v.auto.tick();
    await r.settle();
    expect([v.first, v.levels, v.measured(), r.storage.written()]).toEqual(['low', [], 0, false]);
    expect(v.auto.slow()).toBe(false); // nothing lower: the panel says so
  });

  it('a level chosen in Preferences is never measured, never stepped down and never written', async () => {
    const r = rig({ high: SLOW });
    r.view.chosen = 'high';
    const v = r.open();
    v.auto.tick();
    v.auto.tick();
    await r.settle();
    expect(v.auto.slow()).toBe(false);
    expect([v.levels, v.measured(), r.storage.written()]).toEqual([[], 0, false]);
  });

  it('choosing a level while the measure runs ends it, and the choice stays', async () => {
    const r = rig({ high: SLOW });
    const v = r.open();
    r.view.chosen = 'high';
    v.auto.chosenChanged();
    await r.settle();
    expect([v.levels, r.storage.written()]).toEqual([['high'], false]);
  });

  it('a level chosen while the renderer was still loading is applied when it arrives', async () => {
    const r = rig();
    const levels: QualityLevel[] = [];
    const auto = createAutoQuality({
      scene: 'A',
      parts: 4,
      chosen: () => r.view.chosen,
      flat: () => false,
      pixels: () => 1000,
      snapshot: () => snapshot,
      storage: r.storage,
      session: newSession(),
      nextFrame: async () => undefined,
    });
    auto.initialQuality(GPU);
    r.view.chosen = 'low';
    auto.attach({ gpu: () => GPU, setQuality: (level) => void levels.push(level), measureFrame: (_, frames = 1) => FAST * frames });
    await r.settle();
    expect([levels, r.storage.written()]).toEqual([['low'], false]);
  });

  it('going back to Automatic takes effect at once and measures again', async () => {
    const r = rig();
    r.view.chosen = 'medium';
    const v = r.open();
    r.view.chosen = undefined;
    v.auto.chosenChanged();
    expect(v.level()).toBe('high');
    await r.settle();
    expect(r.kept()).toBe('high');
    expect(v.measured()).toBeGreaterThan(60);
  });

  // A canvas opened at low has no antialiasing and can never get it: high would be measured, and drawn, without it.
  it('going back to Automatic from Low opens the view again, and nothing is measured on the old canvas', async () => {
    const r = rig();
    r.view.chosen = 'low';
    const v = r.open();
    r.view.chosen = undefined;
    v.auto.chosenChanged();
    await r.seconds(v.auto, 3);
    expect(v.log.filter((entry) => entry !== 'draw low')).toEqual(['settle', 'reopen']);
    expect([v.levels, r.all()]).toEqual([[], []]);
    expect(r.open().first).toBe('high');
  });

  it('a view kept at low that becomes much smaller is not raised on a canvas without antialiasing, only when it opens again', async () => {
    const cost = { high: SLOW, medium: SLOW };
    const r = rig(cost);
    r.open();
    await r.settle();
    r.restart();
    r.open();
    await r.settle();
    const v = r.open();
    expect([v.first, r.kept()]).toEqual(['low', 'low']);
    cost.high = cost.medium = FAST;
    r.view.pixels = 300_000;
    await r.seconds(v.auto, 3);
    expect([v.levels, v.measured()]).toEqual([[], 0]);
    const again = r.open();
    await r.settle();
    expect([again.first, again.level()]).toEqual(['high', 'high']);
  });

  it('R1 a view kept at low that becomes a size already known to be fast opens again at that level, once', async () => {
    const cost: Partial<Record<QualityLevel, number>> = {};
    const r = rig(cost);
    r.view.pixels = 300_000;
    r.open();
    await r.settle();
    expect(r.kept()).toBe('high'); // the small view is fast
    cost.high = cost.medium = SLOW;
    r.view.pixels = 1_000_000;
    r.open();
    await r.settle();
    const large = r.open();
    expect(large.first).toBe('low');
    r.view.pixels = 300_000;
    await r.seconds(large.auto, 3);
    expect(large.log.filter((entry) => entry === 'reopen')).toHaveLength(1);
    expect(large.levels).toEqual([]); // this canvas has no antialiasing: it never draws the higher level itself
    expect(r.open().first).toBe('high');
  });

  it('a higher level chosen by hand on a canvas opened at low opens the view again, for its antialiasing', async () => {
    const r = rig({ high: SLOW, medium: SLOW });
    r.open();
    await r.settle();
    const v = r.open();
    expect(v.first).toBe('low');
    r.view.chosen = 'high';
    v.auto.chosenChanged();
    expect([v.levels, v.log.at(-1)]).toEqual([[], 'reopen']);
    r.view.chosen = 'low';
    const low = r.open();
    low.auto.chosenChanged();
    expect(low.log).not.toContain('reopen');
  });

  it('on a software renderer Automatic goes back to low', () => {
    const r = rig({}, SOFTWARE);
    r.view.chosen = 'high';
    const v = r.open();
    r.view.chosen = undefined;
    v.auto.chosenChanged();
    expect(v.levels).toEqual(['low']);
  });

  it('too slow while running steps down one level at a time for the session, and the next start measures again', async () => {
    const r = rig();
    const v = r.open();
    await r.settle();
    expect(v.auto.slow()).toBe(true);
    expect([v.level(), r.kept()]).toEqual(['medium', undefined]);
    const again = r.open(); // the same session: the level it stepped down to, not measured
    await r.settle();
    expect([again.first, again.measured()]).toEqual(['medium', 0]);
    expect(again.auto.slow()).toBe(true);
    expect(again.auto.slow()).toBe(false); // already low: the panel offers the schematic
    expect(again.level()).toBe('low');
    r.restart(); // another start of Studio
    const next = r.open();
    expect(next.first).toBe('high');
    await r.settle();
    expect(r.kept()).toBe('high');
  });

  it('a hidden view is not measured; it is when it comes back, and a view hidden midway keeps nothing', async () => {
    const r = rig();
    r.view.pixels = 0;
    const v = r.open();
    v.auto.tick();
    await r.settle();
    expect([v.measured(), r.storage.written()]).toEqual([0, false]);
    r.view.pixels = 1_000_000;
    v.auto.tick(); // the size is new: it must hold for one tick first
    await r.settle();
    expect(v.measured()).toBe(0);
    v.auto.tick();
    r.view.pixels = 0; // hidden again before a frame passed
    await r.settle();
    expect(r.storage.written()).toBe(false);
    r.view.pixels = 1_000_000;
    v.auto.tick();
    await r.settle();
    expect(r.kept()).toBe('high');
  });

  it('a much larger view that holds its size is measured again, from the kept level down', async () => {
    const cost = { high: SLOW, medium: FAST };
    const r = rig(cost);
    const v = r.open();
    await r.settle();
    const before = v.measured();
    cost.medium = SLOW;
    for (const pixels of [1_100_000, 1_400_000, 2_000_000]) {
      r.view.pixels = pixels; // a splitter being dragged
      v.auto.tick();
    }
    await r.settle();
    expect(v.measured()).toBe(before);
    v.auto.tick();
    await r.settle();
    expect([v.levels, r.kept()]).toEqual([['medium', 'low'], 'low']);
  });

  it('high contrast draws every level flat, so it is not measured until the theme is light or dark', async () => {
    const r = rig();
    r.view.flat = true;
    const v = r.open();
    v.auto.tick();
    await r.settle();
    expect([v.first, v.measured(), r.storage.written()]).toEqual(['medium', 0, false]);
    r.view.flat = false;
    v.auto.tick();
    await r.settle();
    expect([v.level(), r.kept()]).toEqual(['high', 'high']);
  });

  it('a view that closes while it is measured ends the measure', async () => {
    const r = rig();
    const v = r.open();
    v.auto.stop();
    await r.settle();
    expect([v.measured(), r.storage.written()]).toEqual([0, false]);
  });
});
