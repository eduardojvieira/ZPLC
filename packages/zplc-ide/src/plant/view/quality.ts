/** Quality levels (VIS-005) and the look each one draws (VIS-015). Pure: no GPU, no three. */
import type { DisplayMode } from './displayModes';

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  shadows: boolean;
  /** A WebGL context attribute: it applies when the context is created, not live. */
  antialias: boolean;
  /** Upper bound for the device pixel ratio. */
  pixelRatioCap: number;
  shadowMapSize: number;
  /** Base colour, normal, roughness and metalness maps on the materials that have them. */
  textures: boolean;
  /** Image-based lighting from an environment map generated in code. */
  environment: boolean;
  /** Anisotropic filtering of the textures (1 is none). */
  anisotropy: number;
  /** The floor mirrors what stands on it: the scene is drawn once more, small, from under it. */
  reflection: boolean;
}

// Low keeps the frame-rate budget of integrated graphics (VIS-004, VIS-005): no texture, no environment, no shadow. Medium and high
// draw the physically based look; high raises the shadow resolution, the filtering and the pixel ratio.
const SETTINGS: Readonly<Record<QualityLevel, QualitySettings>> = {
  low: {
    shadows: false,
    antialias: false,
    pixelRatioCap: 1,
    shadowMapSize: 0,
    textures: false,
    environment: false,
    anisotropy: 1,
    reflection: false,
  },
  medium: {
    shadows: true,
    antialias: true,
    pixelRatioCap: 1,
    shadowMapSize: 1024,
    textures: true,
    environment: true,
    anisotropy: 4,
    reflection: false,
  },
  high: {
    shadows: true,
    antialias: true,
    pixelRatioCap: 2,
    shadowMapSize: 2048,
    textures: true,
    environment: true,
    anisotropy: 8,
    reflection: true,
  },
};

export const qualityLevels: readonly QualityLevel[] = ['low', 'medium', 'high'];

export function qualitySettings(level: QualityLevel): QualitySettings {
  return SETTINGS[level];
}

export interface Look extends QualitySettings {
  /** High contrast: flat colours, no texture, no environment, no shadow, no tone curve, outlines (VIS-009). */
  flat: boolean;
  toneMapping: 'filmic' | 'none';
}

/** What the renderer draws with at a quality level in a display mode (VIS-015). */
export function lookFor(level: QualityLevel, mode: DisplayMode): Look {
  const s = SETTINGS[level];
  const flat = mode === 'high-contrast';
  return {
    ...s,
    flat,
    shadows: s.shadows && !flat,
    textures: s.textures && !flat,
    environment: s.environment && !flat,
    reflection: s.reflection && !flat,
    toneMapping: flat ? 'none' : 'filmic',
  };
}

export interface GpuProbe {
  webgl2: boolean;
  rendererString: string;
  maxTextureSize: number;
}

const SOFTWARE = /llvmpipe|softpipe|SwiftShader|Microsoft Basic Render|Apple Software Renderer/i;

/** What the name of the graphics decides (PL-01): a software renderer draws the low level, and a real GPU is measured. */
export function chooseInitialQuality(probe: GpuProbe): QualityLevel | 'measure' {
  return !probe.webgl2 || probe.maxTextureSize < 4096 || SOFTWARE.test(probe.rendererString) ? 'low' : 'measure';
}

/**
 * The most a measured frame may cost, in ms, for its level to pass (PL-01).
 *
 * What is measured is the view alone: handing the snapshot over, drawing, and waiting for the GPU. The rest of a real frame is not in
 * it: the plant step, the compositor that puts the canvas on the screen, and the interface around it. So the bar is not the 16.7 ms of
 * 60 frames per second but 12, which leaves 4.7 ms for them. The plant step takes 0.35 ms of that in the largest shipped scene (3.3
 * steps of 5 ms in a frame, 0.10 ms each at the slowest 5 %: evidence/bench-linux-x64.json of spec 012); the other 4.3 are an allowance
 * for the compositor and the interface, which nobody has measured. A scene that needs more (the stress scene steps for 5.9 ms) is what
 * the step-down while running is for.
 */
export const FRAME_BUDGET_MS = 12;
/**
 * Frames handed over one after another before the wait for the GPU, and judged as one: their time divided by their number. The
 * processor and the GPU work at once on two frames of a view that runs, so a frame costs the longer of the two; one drawn alone and
 * waited for costs their sum. A third of that sum is still in a run of three, so a level is judged harder than it runs, never softer.
 */
const ROW = 3;
/** A frame that takes this long alone costs more than the budget in a run of three too, however it divides: 2/3 of it at the least. */
const HOPELESS_MS = (FRAME_BUDGET_MS * 3) / 2;
/** Runs judged per level (sixty frames), and how many of them may be over the budget: the slowest 5 %. */
const ROWS = 20;
const SLOW_ALLOWED = 1;
/** Frames that are drawn and not judged: shaders compile, textures upload and an idle GPU raises its clocks. */
const WARMUP_MS = 250;
const WARMUP_FRAMES = 2;
/** Time drawing in one animation frame: half of it at 60 Hz, so typing in the editor beside the view stays smooth. */
const BATCH_MS = 8;
/** Frames in one animation frame at most. If all of them took no time at all, the clock stands still and nothing can be measured. */
const BATCH_FRAMES = 200;

export interface QualityPort {
  /** Changes the level; the canvas is empty until the next `draw`. */
  setLevel(level: QualityLevel): void;
  /** Draws `frames` one after another and gives the ms until the GPU has done them all; null when the graphics context is lost. */
  draw(frames: number): number | null;
  /** Waits for the next animation frame; false when the view can no longer be measured. */
  nextFrame(): Promise<boolean>;
  /** Told the cost of a frame of each run that is judged, and of no other: for a report of what a level was judged by. */
  judged?(ms: number): void;
}

/**
 * The highest level, from `from` down, that the machine draws within the budget; undefined when the view went away first or its clock
 * measures nothing. `from` is the level the view already draws. Low is the floor and is never measured.
 */
export async function measureQuality(port: QualityPort, from: QualityLevel): Promise<QualityLevel | undefined> {
  for (let at = qualityLevels.indexOf(from); at > 0; at--) {
    const passed = await passes(port);
    if (passed === undefined) return undefined;
    if (passed) return qualityLevels[at];
    // In one go: a cleared canvas must never reach the screen.
    port.setLevel(qualityLevels[at - 1]!);
    if (port.draw(1) === null) return undefined;
  }
  return 'low';
}

async function passes(port: QualityPort): Promise<boolean | undefined> {
  let warmedMs = 0;
  let warmed = 0;
  let judged = 0;
  let slow = 0;
  let row = 1;
  while (await port.nextFrame()) {
    for (let spent = 0, drawn = 0; spent < BATCH_MS; drawn++) {
      if (drawn === BATCH_FRAMES) {
        if (spent === 0) return undefined;
        break;
      }
      const ms = port.draw(row);
      if (ms === null || !Number.isFinite(ms) || ms < 0) return undefined;
      spent += ms;
      if (warmed < WARMUP_FRAMES || warmedMs < WARMUP_MS) {
        warmed += 1;
        warmedMs += ms;
        // A machine that fails anyway is not held for the time of three of its frames.
        if (warmed >= WARMUP_FRAMES && warmedMs >= WARMUP_MS) row = ms > HOPELESS_MS ? 1 : ROW;
        continue;
      }
      if (row === 1 && ms <= HOPELESS_MS) {
        // It was a spike and not the machine: a frame alone says that a level fails, and never that it is too slow by a little.
        [row, judged, slow] = [ROW, 0, 0];
        continue;
      }
      judged += 1;
      port.judged?.(ms / row);
      if (ms / row > FRAME_BUDGET_MS && ++slow > SLOW_ALLOWED) return false;
      if (judged === ROWS) return true;
    }
  }
  return undefined;
}

/** What a frame has to draw: pixels of the drawing buffer at the high level, and parts of the scene. */
export interface DrawLoad {
  pixels: number;
  parts: number;
}

export interface KeptQuality extends DrawLoad {
  /** What the scene is (`sceneIdentity`): scenes of two projects may have one name. */
  scene: string;
  level: QualityLevel;
  /** A second start measured it too. A level below high is final only then: one busy moment must not decide for good. */
  confirmed?: true;
}

/** Whether a result kept by an earlier start is final; one that is not is measured once more. */
export const isFinal = (result: KeptQuality): boolean => result.level === 'high' || result.confirmed === true;

/** How much heavier than the measured one a view may be, and how much lighter, before a result stops holding for it. */
const HEAVIER = 1.25;
const LIGHTER = 0.5;

const isHeavier = (a: DrawLoad, b: DrawLoad): boolean => a.pixels > b.pixels * HEAVIER || a.parts > b.parts * HEAVIER;

function holds(result: KeptQuality, now: DrawLoad): boolean {
  // At low there is nothing lower to find for a heavier view, and at high nothing higher for a lighter one.
  if (isHeavier(now, result)) return result.level === 'low';
  return result.level === 'high' || now.pixels >= result.pixels * LIGHTER;
}

/** The result that says how to draw a view, if one does: of those that hold for it, the one measured at the closest size. */
export function resultFor(results: readonly KeptQuality[], now: DrawLoad): KeptQuality | undefined {
  const distance = (result: KeptQuality): number => Math.abs(Math.log(now.pixels / result.pixels));
  return results.filter((result) => holds(result, now)).sort((a, b) => distance(a) - distance(b))[0];
}

/** The level a new measure starts from: a view cannot do better than a lighter one did. */
export function measureFrom(results: readonly KeptQuality[], now: DrawLoad): QualityLevel {
  const lighter = results.filter((result) => result.pixels <= now.pixels && result.parts <= now.parts);
  return qualityLevels[Math.min(2, ...lighter.map((result) => qualityLevels.indexOf(result.level)))]!;
}

/** The identity of a scene by what it holds, short enough to be kept: two scenes with one name and as many parts are told apart. */
export function sceneIdentity(scene: { name: string; parts: readonly unknown[] }): string {
  const text = JSON.stringify([scene.name, scene.parts]);
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 2654435761);
    b = Math.imul(b ^ text.charCodeAt(i), 1597334677);
  }
  return `${scene.name}#${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
}

export const PLANT_QUALITY_STORAGE_KEY = 'zplc-ide-plant-quality';

/**
 * Raise it with every change to what a level draws that changes its cost, and to the rule that judges it: the results that were measured
 * on the old look or judged by the old rule are thrown away. 3: a level is judged by runs of three frames, and no more by single ones.
 */
export const LOOK_REVISION = 3;

/** What a kept result is true for: these graphics, this version of Studio, this look. */
export const machineKey = (gpu: string, version: string, look = LOOK_REVISION): string => `${gpu}|${version}|${look}`;

type QualityStorage = Pick<Storage, 'getItem' | 'setItem'>;

const isKept = (value: unknown): value is KeptQuality => {
  const v = value as KeptQuality | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.scene === 'string' &&
    qualityLevels.includes(v.level) &&
    Number.isFinite(v.pixels) &&
    v.pixels > 0 &&
    Number.isFinite(v.parts)
  );
};

/** The results kept for this machine, the newest last; none when they are another machine's or cannot be read. */
export function keptQualities(storage: QualityStorage | undefined, machine: string): KeptQuality[] {
  try {
    const stored = JSON.parse(storage?.getItem(PLANT_QUALITY_STORAGE_KEY) ?? 'null') as { machine?: unknown; scenes?: unknown } | null;
    return stored?.machine === machine && Array.isArray(stored.scenes) ? stored.scenes.filter(isKept) : [];
  } catch {
    return [];
  }
}

function store(storage: QualityStorage | undefined, machine: string, scenes: KeptQuality[]): void {
  try {
    storage?.setItem(PLANT_QUALITY_STORAGE_KEY, JSON.stringify({ machine, scenes }));
  } catch {
    // Not kept: it holds for this session (autoQuality.ts), and the next start measures again.
  }
}

const MAX_KEPT = 64;
/** A split view, a maximised one, and the same on a second screen. */
const MAX_SIZES = 4;

/** `results` with a new one: it replaces the one of its own size and `checked`, the one it measured again. Both counts are bounded. */
export function withResult(results: readonly KeptQuality[], result: KeptQuality, checked?: DrawLoad): KeptQuality[] {
  const same = (entry: KeptQuality): boolean =>
    (!isHeavier(entry, result) && !isHeavier(result, entry)) || (entry.pixels === checked?.pixels && entry.parts === checked.parts);
  const others = results.filter((entry) => entry.scene !== result.scene);
  const sizes = results.filter((entry) => entry.scene === result.scene && !same(entry));
  return [...others, ...sizes.slice(1 - MAX_SIZES), result].slice(-MAX_KEPT);
}

export function keepQuality(storage: QualityStorage | undefined, machine: string, result: KeptQuality, checked?: DrawLoad): void {
  store(storage, machine, withResult(keptQualities(storage, machine), result, checked));
}

export function forgetQuality(storage: QualityStorage | undefined, machine: string, scene: string): void {
  store(
    storage,
    machine,
    keptQualities(storage, machine).filter((entry) => entry.scene !== scene),
  );
}
