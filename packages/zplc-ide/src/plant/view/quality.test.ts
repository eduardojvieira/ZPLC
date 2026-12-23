import { describe, expect, it } from 'bun:test';
import { chooseInitialQuality, lookFor, qualityLevels, qualitySettings } from './quality';

const probe = (rendererString: string, maxTextureSize = 16384) => ({ webgl2: true, rendererString, maxTextureSize });

describe('quality', () => {
  it('VIS-005 first-run quality is low on integrated graphics and never above medium on an unknown GPU', () => {
    for (const s of ['AMD Radeon Graphics (radeonsi)', 'Intel(R) UHD Graphics 630', 'Apple M1', 'llvmpipe', 'SwiftShader']) {
      expect(chooseInitialQuality(probe(s))).toBe('low');
    }
    expect(chooseInitialQuality(probe('NVIDIA GeForce RTX 4070'))).toBe('medium');
    expect(chooseInitialQuality(probe('Mystery GPU 9000'))).toBe('medium');
    expect(chooseInitialQuality({ webgl2: false, rendererString: '', maxTextureSize: 0 })).toBe('low');
  });

  it('VIS-005 VIS-015 three levels exist: low has no texture, environment or shadow, medium and high draw the full look', () => {
    expect(qualityLevels).toEqual(['low', 'medium', 'high']);
    const [low, medium, high] = qualityLevels.map(qualitySettings);
    expect(low).toMatchObject({ shadows: false, antialias: false, pixelRatioCap: 1, textures: false, environment: false });
    expect(medium).toMatchObject({ shadows: true, antialias: true, textures: true, environment: true });
    expect(high).toMatchObject({ shadows: true, antialias: true, textures: true, environment: true, pixelRatioCap: 2 });
    expect(high!.shadowMapSize).toBeGreaterThan(medium!.shadowMapSize);
    expect(high!.anisotropy).toBeGreaterThan(medium!.anisotropy);
  });

  it('VIS-015 light and dark use a filmic tone curve at every level; high contrast is flat: no texture, environment or shadow', () => {
    for (const level of qualityLevels) {
      for (const mode of ['light', 'dark'] as const) {
        const look = lookFor(level, mode);
        expect(look).toMatchObject({ flat: false, toneMapping: 'filmic' });
        expect([look.textures, look.environment, look.shadows]).toEqual(Array(3).fill(level !== 'low'));
      }
      expect(lookFor(level, 'high-contrast')).toMatchObject({
        flat: true,
        toneMapping: 'none',
        textures: false,
        environment: false,
        shadows: false,
      });
    }
  });
});
<<<<<<< Updated upstream
=======

/** A fake probe: the nth drawn frame of a level costs what `cost` says, and that cost is the only clock there is. */
function fakeProbe(cost: (level: QualityLevel, frame: number) => number, framesUntilHidden = Infinity) {
  const seen = { levels: [] as QualityLevel[], drawn: {} as Partial<Record<QualityLevel, number>>, animationFrames: 0, longest: 0 };
  /** Whether the canvas held a whole picture at the end of each animation frame. */
  const painted: boolean[] = [];
  let level: QualityLevel = 'high';
  let whole = true;
  let busy = 0;
  const endFrame = () => {
    painted.push(whole);
    seen.longest = Math.max(seen.longest, busy);
    busy = 0;
  };
  return {
    seen,
    painted,
    endFrame,
    port: {
      setLevel(next: QualityLevel) {
        level = next;
        whole = false; // changing the level clears the drawing buffer
        seen.levels.push(next);
      },
      draw(frames: number) {
        whole = true;
        let ms = 0;
        for (let i = 0; i < frames; i++) ms += cost(level, (seen.drawn[level] = (seen.drawn[level] ?? 0) + 1));
        busy += ms;
        return ms;
      },
      async nextFrame() {
        endFrame();
        return ++seen.animationFrames < framesUntilHidden;
      },
    },
  };
}

describe('PL-01 the measure', () => {
  const FAST = 3;
  const SLOW = FRAME_BUDGET_MS + 1;

  it('the budget of a frame leaves room for the plant step, the compositor and the interface under 60 frames per second', () => {
    expect(FRAME_BUDGET_MS).toBeLessThan(1000 / 60);
  });

  it('picks high when high is fast, and never changes the level', async () => {
    const p = fakeProbe(() => FAST);
    expect(await measureQuality(p.port, 'high')).toBe('high');
    expect(p.seen.levels).toEqual([]);
  });

  it('picks medium when only high is slow, and low, which is not measured, when both are', async () => {
    const one = fakeProbe((level) => (level === 'high' ? SLOW : FAST));
    expect(await measureQuality(one.port, 'high')).toBe('medium');
    expect(one.seen.levels).toEqual(['medium']);
    const none = fakeProbe(() => SLOW);
    expect(await measureQuality(none.port, 'high')).toBe('low');
    expect(none.seen.levels).toEqual(['medium', 'low']);
    expect(none.seen.drawn.low).toBe(1); // drawn once so the canvas is whole, not measured
  });

  it('starts below the top when it is told to, and never climbs', async () => {
    const p = fakeProbe(() => FAST);
    expect(await measureQuality(p.port, 'medium')).toBe('medium');
    expect(p.seen.levels).toEqual([]);
  });

  // It judged frames one by one until the first run on the reference machine showed that a frame alone is not what a frame costs.
  it('judges the slowest 5 % of sixty frames, in runs of three: one slow run passes, a second fails the level', async () => {
    const steady = fakeProbe(() => 2);
    await measureQuality(steady.port, 'high');
    const total = steady.seen.drawn.high!;
    const lastSlow = (slow: number) => (level: QualityLevel, n: number) => (level === 'high' && n > total - slow ? SLOW : 2);
    expect(await measureQuality(fakeProbe(lastSlow(3)).port, 'high')).toBe('high');
    expect(await measureQuality(fakeProbe(lastSlow(6)).port, 'high')).toBe('medium');
  });

  /**
   * A machine that takes `cpu` ms to hand a frame over and `gpu` ms to draw it. The two work at the same time on two frames, so in a
   * view that runs a frame costs the longer of them; a frame drawn alone and waited for costs their sum.
   */
  const pipeline = (cpu: number, gpu: number) => {
    const p = fakeProbe(() => 0);
    return { ...p.port, draw: (frames: number) => cpu + gpu + (frames - 1) * Math.max(cpu, gpu) };
  };

  it('a frame is not charged for the CPU and the GPU one after the other: they work at once in a view that runs', async () => {
    // The reference machine in the largest scene: 6 ms a frame at its slowest 5 % while running, and 12 for a frame drawn alone.
    expect(await measureQuality(pipeline(6, 6), 'high')).toBe('high');
    expect(await measureQuality(pipeline(7, 7), 'high')).toBe('high');
    expect(await measureQuality(pipeline(2, 11), 'high')).toBe('high');
  });

  it('a machine that cannot keep the budget never passes, however its frames divide between the CPU and the GPU', async () => {
    for (const slowest of [FRAME_BUDGET_MS + 0.1, 14, 17, 25, 40, 90])
      for (const other of [0, 1, 4, 8, 12, slowest])
        for (const [cpu, gpu] of [
          [slowest, other],
          [other, slowest],
        ] as const)
          expect([cpu, gpu, await measureQuality(pipeline(cpu, gpu), 'high')]).toEqual([cpu, gpu, 'low']);
  });

  it('a machine so slow that a frame alone says it fails is not asked for three in a row', async () => {
    const asked: number[] = [];
    const p = fakeProbe(() => 90);
    await measureQuality({ ...p.port, draw: (frames) => (asked.push(frames), p.port.draw(frames)) }, 'high');
    expect(Math.max(...asked)).toBe(1);
  });

  it('a hopeless level is left after a few frames', async () => {
    const p = fakeProbe((level) => (level === 'high' ? 200 : FAST));
    expect(await measureQuality(p.port, 'high')).toBe('medium');
    expect(p.seen.drawn.high).toBeLessThanOrEqual(6);
  });

  it('the first frames of a level (shaders, uploads, idle clocks) are not judged', async () => {
    const p = fakeProbe((_level, n) => (n === 1 ? 150 : n < 8 ? SLOW : FAST));
    expect(await measureQuality(p.port, 'high')).toBe('high');
  });

  // Half an animation frame and one frame more, until three in a row became what is measured.
  it('leaves the interface half of each animation frame, but for the run that is under way', async () => {
    for (const cost of [1, FAST, 6]) {
      const p = fakeProbe(() => cost);
      await measureQuality(p.port, 'high');
      p.endFrame();
      expect(p.seen.longest).toBeLessThanOrEqual(1000 / 60 / 2 + 3 * cost);
    }
  });

  it('no animation frame ends with a cleared canvas, whatever the outcome', async () => {
    for (const slow of [[], ['high'], ['high', 'medium']]) {
      const p = fakeProbe((level) => (slow.includes(level) ? SLOW : FAST));
      await measureQuality(p.port, 'high');
      p.endFrame();
      expect([slow, p.painted.includes(false)]).toEqual([slow, false]);
    }
  });

  it('gives no result when the view goes away or the context is lost midway', async () => {
    expect(await measureQuality(fakeProbe(() => FAST, 5).port, 'high')).toBeUndefined();
    let n = 0;
    expect(await measureQuality({ ...fakeProbe(() => FAST).port, draw: () => (++n > 20 ? null : FAST) }, 'high')).toBeUndefined();
    // lost at the very draw that follows the last change of level
    const p = fakeProbe(() => SLOW);
    let level = 'high';
    const port = {
      ...p.port,
      setLevel: (next: QualityLevel) => p.port.setLevel((level = next) as QualityLevel),
      draw: (frames: number) => (level === 'low' ? null : p.port.draw(frames)),
    };
    expect(await measureQuality(port, 'high')).toBeUndefined();
  });
});

describe('PL-01 the kept result', () => {
  const kept = (over: Partial<KeptQuality> = {}): KeptQuality => ({ scene: 'A', level: 'medium', pixels: 1_000_000, parts: 10, ...over });
  const memory = (text?: string) => {
    let value = text ?? null;
    return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next) };
  };
  const machine = machineKey('GPU one', '2.1.0');

  it('is kept per scene and read back for the same machine, and one scene is forgotten without the others', () => {
    const storage = memory();
    keepQuality(storage, machine, kept());
    keepQuality(storage, machine, kept({ scene: 'B', level: 'high' }));
    keepQuality(storage, machine, kept({ level: 'low' }));
    expect(keptQualities(storage, machine)).toEqual([kept({ scene: 'B', level: 'high' }), kept({ level: 'low' })]);
    forgetQuality(storage, machine, 'A');
    expect(keptQualities(storage, machine)).toEqual([kept({ scene: 'B', level: 'high' })]);
  });

  it('is thrown away for another GPU, another version of Studio or another look', () => {
    const storage = memory();
    keepQuality(storage, machine, kept());
    for (const other of [machineKey('GPU two', '2.1.0'), machineKey('GPU one', '2.1.1'), machineKey('GPU one', '2.1.0', -1)])
      expect(keptQualities(storage, other)).toEqual([]);
    keepQuality(storage, machineKey('GPU two', '2.1.0'), kept({ scene: 'B' }));
    expect(keptQualities(storage, machine)).toEqual([]);
  });

  it('anything that is not a result reads as none, and a storage that throws keeps nothing and breaks nothing', () => {
    for (const text of ['', '{', 'null', '[]', '{"machine":1}', JSON.stringify({ machine, scenes: 'x' })])
      expect(keptQualities(memory(text), machine)).toEqual([]);
    const bad = [{ ...kept(), level: 'ultra' }, { ...kept(), pixels: 'x' }, { ...kept(), scene: 3 }, null, kept({ scene: 'good' })];
    expect(keptQualities(memory(JSON.stringify({ machine, scenes: bad })), machine)).toEqual([kept({ scene: 'good' })]);
    const refuse = () => {
      throw new Error('denied');
    };
    const broken = { getItem: refuse, setItem: refuse };
    expect(() => keepQuality(broken, machine, kept())).not.toThrow();
    expect(keptQualities(broken, machine)).toEqual([]);
    expect(keptQualities(undefined, machine)).toEqual([]);
  });

  it('is kept for a few sizes of a scene, the newest, and a new result replaces the one of its size and the one it checks', () => {
    const storage = memory();
    for (const pixels of [1e5, 2e5, 4e5, 8e5, 16e5, 32e5]) keepQuality(storage, machine, kept({ pixels }));
    keepQuality(storage, machine, kept({ scene: 'B' }));
    const sizes = () => keptQualities(storage, machine).flatMap((entry) => (entry.scene === 'A' ? [entry.pixels] : []));
    expect(sizes()).toEqual([4e5, 8e5, 16e5, 32e5]);
    keepQuality(storage, machine, kept({ pixels: 9e5 }));
    expect(sizes()).toEqual([4e5, 16e5, 32e5, 9e5]);
    keepQuality(storage, machine, kept({ pixels: 7e6 }), kept({ pixels: 4e5 }));
    expect(sizes()).toEqual([16e5, 32e5, 9e5, 7e6]);
    expect(keptQualities(storage, machine)).toHaveLength(5);
  });

  it('holds a bounded number of scenes, the oldest going first', () => {
    const storage = memory();
    for (let i = 0; i < 80; i++) keepQuality(storage, machine, kept({ scene: `s${i}` }));
    const scenes = keptQualities(storage, machine).map((entry) => entry.scene);
    expect(scenes).toHaveLength(64);
    expect(scenes.at(-1)).toBe('s79');
  });

  it('says which result holds for a view, the closest in size, and otherwise where a new measure starts', () => {
    const at = (pixels: number, parts = 10) => ({ pixels, parts });
    const holds = (results: KeptQuality[], now: ReturnType<typeof at>) => resultFor(results, now)?.level;
    expect(holds([], at(1))).toBeUndefined();
    expect(measureFrom([], at(1))).toBe('high');
    for (const pixels of [1_000_000, 1_250_000, 600_000]) expect(holds([kept()], at(pixels))).toBe('medium');
    // a heavier view cannot do better, so it starts there
    for (const now of [at(1_300_000), at(1_000_000, 13)])
      expect([holds([kept()], now), measureFrom([kept()], now)]).toEqual([undefined, 'medium']);
    expect(measureFrom([kept({ level: 'high' })], at(1_300_000))).toBe('high');
    expect(holds([kept({ level: 'low' })], at(9_000_000))).toBe('low'); // nothing lower to find
    expect([holds([kept()], at(400_000)), measureFrom([kept()], at(400_000))]).toEqual([undefined, 'high']);
    expect(holds([kept({ level: 'high' })], at(400_000))).toBe('high');
    const two = [kept({ level: 'high' }), kept({ pixels: 2_200_000 })];
    expect([holds(two, at(1_100_000)), holds(two, at(2_000_000))]).toEqual(['high', 'medium']);
    expect(measureFrom(two, at(3_000_000))).toBe('medium');
  });
});
>>>>>>> Stashed changes
