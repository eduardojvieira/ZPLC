/**
 * Automatic quality of one open 3D view (PL-01): which level it opens with, when the view is measured, and the step down when it falls
 * behind while running. What a measure is and how a result is kept are in `../view/quality`. Nothing here runs for a level chosen in
 * Preferences or on a software renderer, so the captures and the journeys draw the same picture every time.
 */
import type { PlantSnapshot } from '../contracts';
import {
  chooseInitialQuality,
  forgetQuality,
  isFinal,
  keepQuality,
  keptQualities,
  machineKey,
  measureFrom,
  measureQuality,
  qualityLevels,
  qualitySettings,
  resultFor,
  withResult,
  type GpuProbe,
  type KeptQuality,
  type QualityLevel,
} from '../view/quality';
import type { PlantRenderer } from '../view/renderer';
import { ZPLC_REPO_VERSION } from '../../version';

/** What was learnt since Studio started, whatever the storage does with it. */
export interface QualitySession {
  /** Levels a scene stepped down to: they hold until Studio closes, and the next start measures again. */
  steps: Map<string, QualityLevel>;
  /** The results this start measured, of every scene; they are not measured again before the next one. */
  results: KeptQuality[];
}
export const newSession = (): QualitySession => ({ steps: new Map(), results: [] });
const SESSION = newSession();

export interface AutoQualityHost {
  /** What the scene is (`sceneIdentity`, not its name alone), and how many parts it has. */
  scene: string;
  parts: number;
  /** The level chosen in Preferences; undefined is Automatic. */
  chosen(): QualityLevel | undefined;
  /** High contrast: every level draws the same flat picture, so a measure would say that all of them are fast. */
  flat(): boolean;
  /** Pixels the high level draws; 0 while the view is not on the screen. */
  pixels(): number;
  snapshot(): PlantSnapshot | undefined;
  /** The canvas holds the last picture of a level that is about to change by itself: the view can fade it into the next one. */
  settle?(): void;
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined;
  session?: QualitySession;
  /** Opens the view again on a new canvas: antialiasing belongs to the graphics context, which is made once per canvas. */
  reopen?(): void;
  nextFrame?(): Promise<void>;
}

export interface AutoQuality {
  /** The level to open with on these graphics, while Preferences says Automatic. */
  initialQuality(gpu: GpuProbe): QualityLevel;
  /** The renderer is there: measures it if it must be. */
  attach(renderer: Pick<PlantRenderer, 'setQuality' | 'measureFrame' | 'ready' | 'gpu'>): void;
  /** Once a second: a view that came back, changed its size or left high contrast may have to be measured. */
  tick(): void;
  /** The view is too slow while running: true when it was dealt with here, false when there is nothing lower to go to. */
  slow(): boolean;
  /** The choice in Preferences changed. */
  chosenChanged(): void;
  stop(): void;
}

export function createAutoQuality(host: AutoQualityHost): AutoQuality {
  const { scene, parts, storage, session = SESSION } = host;
  const { steps } = session;
  const nextFrame = host.nextFrame ?? (() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  const openedWith = host.chosen();
  let renderer: Parameters<AutoQuality['attach']>[0] | undefined;
  let machine = '';
  let measurable = false;
  let level: QualityLevel | undefined;
  /** Whether the context of this canvas was made with antialiasing. */
  let smooth = openedWith !== undefined && qualitySettings(openedWith).antialias;
  let lastPixels = 0;
  /** The measure under way, 0 for none; one that is no longer the current one stops at its next frame. */
  let current = 0;
  let count = 0;

  /** What is known of this scene: the result that holds for the view as it is now, or the measure it needs. */
  const look = (pixels: number) => {
    const now = { pixels, parts };
    const stored = keptQualities(storage, machine).filter((entry) => entry.scene === scene);
    const known = [...session.results.filter((entry) => entry.scene === scene), ...stored.filter(isFinal)];
    const holds = resultFor(known, now);
    // A level below high of an earlier start is measured once more, from high: the next result replaces it and is final.
    const doubtful = holds ? undefined : resultFor(stored, now);
    return { holds, doubtful, from: measureFrom(known, now), last: known.at(-1) };
  };
  const recognise = (gpu: GpuProbe): void => {
    machine = machineKey(gpu.rendererString, ZPLC_REPO_VERSION);
    measurable = chooseInitialQuality(gpu) === 'measure';
  };
  const openingLevel = (): QualityLevel => {
    if (!measurable) return 'low';
    if (steps.has(scene)) return steps.get(scene)!;
    const pixels = host.pixels();
    const { holds, doubtful, from, last } = look(pixels || 1);
    if (host.flat()) return (holds ?? doubtful)?.level ?? 'medium';
    // Opened at the level the measure starts from, so a machine that passes sees no change at all.
    return pixels > 0 ? (holds?.level ?? from) : (last?.level ?? 'high');
  };
  const forget = (): void => {
    session.results = session.results.filter((entry) => entry.scene !== scene);
    forgetQuality(storage, machine, scene);
  };
  const set = (next: QualityLevel): void => {
    level = next;
    renderer?.setQuality(next);
  };

  /** Hands the picture of the level that ends to the view. The canvas may be empty between two frames, so it is drawn once more. */
  const settle = (): void => {
    const snapshot = host.snapshot();
    if (snapshot && renderer?.measureFrame?.(snapshot) != null) host.settle?.();
  };
  /** A change nobody asked for. */
  const change = (next: QualityLevel): void => {
    settle();
    set(next);
  };

  const measure = async (): Promise<void> => {
    const pixels = host.pixels();
    if (!renderer?.measureFrame || !measurable || current || host.chosen() || host.flat() || steps.has(scene)) return;
    if (pixels === 0 || !host.snapshot()) return;
    const { holds, doubtful, from } = look(pixels);
    const next = holds?.level ?? from;
    // Without antialiasing a higher level is neither what the person would see nor what it costs. One that is already known for this
    // size opens the view again; one that would have to be measured waits until the view opens by itself.
    if (qualitySettings(next).antialias && !smooth) return void (holds && host.reopen && renew());
    if (holds) {
      if (level !== next) change(next);
      return;
    }
    const mine = (current = ++count);
    if (level !== from) change(from);
    await renderer.ready?.();
    const result = await measureQuality(
      {
        setLevel: change,
        draw(frames) {
          const snapshot = host.snapshot();
          return snapshot ? (renderer?.measureFrame?.(snapshot, frames) ?? null) : null;
        },
        async nextFrame() {
          await nextFrame();
          return current === mine && !host.chosen() && !host.flat() && host.pixels() === pixels;
        },
      },
      from,
    );
    if (current !== mine) return;
    current = 0;
    if (!result) return;
    const entry: KeptQuality = { scene, level: result, pixels, parts, ...(doubtful ? { confirmed: true } : {}) };
    session.results = withResult(session.results, entry);
    keepQuality(storage, machine, entry, doubtful);
  };

  /** Opens the view again on a canvas with antialiasing; this one is over. */
  const renew = (): void => {
    settle();
    measurable = false;
    host.reopen?.();
  };

  const self: AutoQuality = {
    initialQuality(gpu) {
      recognise(gpu);
      level = openingLevel();
      smooth = qualitySettings(level).antialias;
      return level;
    },
    attach(next) {
      renderer = next;
      lastPixels = host.pixels();
      if (host.chosen() !== openedWith) self.chosenChanged();
      else void measure();
    },
    tick() {
      // A size that is still changing (a splitter being dragged) is not measured.
      const pixels = host.pixels();
      const steady = pixels === lastPixels;
      lastPixels = pixels;
      if (steady) void measure();
    },
    slow() {
      if (host.chosen() || !measurable) return false;
      if (current) return true; // about to be decided
      const lower = level && qualityLevels[qualityLevels.indexOf(level) - 1];
      if (!lower) return false;
      steps.set(scene, lower);
      forget();
      change(lower);
      return true;
    },
    chosenChanged() {
      if (!renderer) return;
      current = 0;
      const chosen = host.chosen();
      if (chosen) return host.reopen && qualitySettings(chosen).antialias && !smooth ? renew() : set(chosen);
      const gpu = renderer.gpu?.();
      if (!gpu) return;
      recognise(gpu);
      // A person who asks for Automatic again asks for a new measure.
      steps.delete(scene);
      if (measurable) forget();
      const next = openingLevel();
      if (host.reopen && qualitySettings(next).antialias && !smooth) return renew();
      set(next);
      void measure();
    },
    stop() {
      current = 0;
      renderer = undefined;
    },
  };
  return self;
}
