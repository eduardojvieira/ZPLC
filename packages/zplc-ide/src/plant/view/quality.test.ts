import { describe, expect, it } from 'bun:test';
import {
  chooseInitialQuality,
  forgetQuality,
  FRAME_BUDGET_MS,
  keepQuality,
  keptQualities,
  lookFor,
  machineKey,
  measureFrom,
  measureQuality,
  qualityLevels,
  qualitySettings,
  type KeptQuality,
  type QualityLevel,
} from './quality';

const probe = (rendererString: string, maxTextureSize = 16384) => ({ webgl2: true, rendererString, maxTextureSize });

describe('quality', () => {
  // S-25, PL-01: the name of a GPU no longer decides. It gave `low` to every integrated GPU, and a Radeon 760M draws the high level
  // several times faster than 60 frames per second; only a software renderer is still known by its name.
  it('PL-01 VIS-005 a software renderer or a missing capability is low by name, and every real GPU is measured', () => {
    for (const s of [
      'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      'ANGLE (Mesa, llvmpipe (LLVM 21.1.0, 256 bits), OpenGL 4.5)',
      'softpipe',
      'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Apple Software Renderer',
    ])
      expect([s, chooseInitialQuality(probe(s))]).toEqual([s, 'low']);
    for (const s of [
      'AMD Radeon Graphics (radeonsi)',
      'Intel(R) UHD Graphics 630',
      'Apple M1',
      'NVIDIA GeForce RTX 4070',
      'Mystery GPU',
      '',
    ])
      expect([s, chooseInitialQuality(probe(s))]).toEqual([s, 'measure']);
    expect(chooseInitialQuality(probe('AMD Radeon Graphics', 2048))).toBe('low');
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
      draw() {
        const n = (seen.drawn[level] = (seen.drawn[level] ?? 0) + 1);
        whole = true;
        const ms = cost(level, n);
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

  it('judges the slowest 5 % of sixty frames: two slow ones pass, a third fails the level', async () => {
    const steady = fakeProbe(() => 2);
    await measureQuality(steady.port, 'high');
    const total = steady.seen.drawn.high!;
    const lastSlow = (slow: number) => (level: QualityLevel, n: number) => (level === 'high' && n > total - slow ? SLOW : 2);
    expect(await measureQuality(fakeProbe(lastSlow(2)).port, 'high')).toBe('high');
    expect(await measureQuality(fakeProbe(lastSlow(3)).port, 'high')).toBe('medium');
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

  it('leaves half of each animation frame to the interface', async () => {
    const p = fakeProbe(() => FAST);
    await measureQuality(p.port, 'high');
    p.endFrame();
    expect(p.seen.longest).toBeLessThanOrEqual(1000 / 60 / 2 + FAST);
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

  it('holds a bounded number of scenes, the oldest going first', () => {
    const storage = memory();
    for (let i = 0; i < 80; i++) keepQuality(storage, machine, kept({ scene: `s${i}` }));
    const scenes = keptQualities(storage, machine).map((entry) => entry.scene);
    expect(scenes).toHaveLength(64);
    expect(scenes.at(-1)).toBe('s79');
  });

  it('says where a new measure starts: high with no result, the kept level for a heavier view, high for a much lighter one', () => {
    const at = (pixels: number, parts = 10) => ({ pixels, parts });
    expect(measureFrom(undefined, at(1))).toBe('high');
    expect(measureFrom(kept(), at(1_000_000))).toBeNull();
    expect(measureFrom(kept(), at(1_250_000))).toBeNull();
    expect(measureFrom(kept(), at(600_000))).toBeNull();
    expect(measureFrom(kept(), at(1_300_000))).toBe('medium');
    expect(measureFrom(kept(), at(1_000_000, 13))).toBe('medium');
    expect(measureFrom(kept({ level: 'high' }), at(1_300_000))).toBe('high');
    expect(measureFrom(kept({ level: 'low' }), at(9_000_000))).toBeNull(); // nothing lower to find
    expect(measureFrom(kept(), at(400_000))).toBe('high');
    expect(measureFrom(kept({ level: 'high' }), at(400_000))).toBeNull();
  });
});
