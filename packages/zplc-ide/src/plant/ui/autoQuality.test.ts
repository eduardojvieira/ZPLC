import { describe, expect, it } from 'bun:test';
import type { PlantSnapshot } from '../contracts';
import { FRAME_BUDGET_MS, keptQualities, machineKey, type GpuProbe, type QualityLevel } from '../view/quality';
import { ZPLC_REPO_VERSION } from '../../version';
import { createAutoQuality } from './autoQuality';

const GPU: GpuProbe = { webgl2: true, rendererString: 'AMD Radeon Graphics', maxTextureSize: 16384 };
const SOFTWARE: GpuProbe = { ...GPU, rendererString: 'Google SwiftShader' };
const FAST = 5;
const SLOW = FRAME_BUDGET_MS * 2;
const snapshot = { timeMs: 0, scans: 0, parts: [], items: [], facts: {} } as PlantSnapshot;

function memory() {
  let value: string | null = null;
  return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next), written: () => value !== null };
}

/** A view on a machine whose levels cost `cost` ms a frame; `open` is what opening the scene does. */
function rig(cost: Partial<Record<QualityLevel, number>> = {}, gpu = GPU) {
  const storage = memory();
  const steps = new Map<string, QualityLevel>();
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
      storage,
      steps,
      settle: () => note('settle'),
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
      measureFrame: () => (note(`draw ${level}`), (measured += 1), cost[level] ?? FAST),
    });
    return { auto, first, levels, log, level: () => level, measured: () => measured };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
  const kept = (scene = 'A') =>
    keptQualities(storage, machineKey(gpu.rendererString, ZPLC_REPO_VERSION)).find((entry) => entry.scene === scene)?.level;
  return { view, storage, steps, open, settle, kept };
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
      steps: r.steps,
      nextFrame: async () => undefined,
    });
    auto.initialQuality(GPU);
    r.view.chosen = 'low';
    auto.attach({ gpu: () => GPU, setQuality: (level) => void levels.push(level), measureFrame: () => FAST });
    await r.settle();
    expect([levels, r.storage.written()]).toEqual([['low'], false]);
  });

  it('going back to Automatic takes effect at once and measures again', async () => {
    const r = rig();
    r.view.chosen = 'low';
    const v = r.open();
    r.view.chosen = undefined;
    v.auto.chosenChanged();
    expect(v.level()).toBe('high');
    await r.settle();
    expect(r.kept()).toBe('high');
    expect(v.measured()).toBeGreaterThan(60);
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
    r.steps.clear(); // another start of Studio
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
