/**
 * Automatic quality of one open 3D view (PL-01): which level it opens with, when the view is measured, and the step down when it falls
 * behind while running. What a measure is and how a result is kept are in `../view/quality`. Nothing here runs for a level chosen in
 * Preferences or on a software renderer, so the captures and the journeys draw the same picture every time.
 */
import type { PlantSnapshot } from '../contracts';
import {
  chooseInitialQuality,
  forgetQuality,
  keepQuality,
  keptQualities,
  machineKey,
  measureFrom,
  measureQuality,
  qualityLevels,
  type GpuProbe,
  type QualityLevel,
} from '../view/quality';
import type { PlantRenderer } from '../view/renderer';
import { ZPLC_REPO_VERSION } from '../../version';

/** Levels a scene stepped down to since Studio started: they hold until it closes, and the next start measures again. */
const SESSION_STEPS = new Map<string, QualityLevel>();

export interface AutoQualityHost {
  /** The name of the scene, and how many parts it has. */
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
  steps?: Map<string, QualityLevel>;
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
  const { scene, parts, storage, steps = SESSION_STEPS } = host;
  const nextFrame = host.nextFrame ?? (() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  const openedWith = host.chosen();
  let renderer: Parameters<AutoQuality['attach']>[0] | undefined;
  let machine = '';
  let measurable = false;
  let level: QualityLevel | undefined;
  let lastPixels = 0;
  /** The measure under way, 0 for none; one that is no longer the current one stops at its next frame. */
  let current = 0;
  let count = 0;

  const kept = () => keptQualities(storage, machine).find((entry) => entry.scene === scene);
  const recognise = (gpu: GpuProbe): void => {
    machine = machineKey(gpu.rendererString, ZPLC_REPO_VERSION);
    measurable = chooseInitialQuality(gpu) === 'measure';
  };
  const openingLevel = (): QualityLevel => {
    if (!measurable) return 'low';
    const result = kept();
    const pixels = host.pixels();
    if (steps.has(scene)) return steps.get(scene)!;
    if (host.flat()) return result?.level ?? 'medium';
    // Opened at the level the measure starts from, so a machine that passes sees no change at all.
    return (pixels > 0 ? measureFrom(result, { pixels, parts }) : null) ?? result?.level ?? 'high';
  };
  const set = (next: QualityLevel): void => {
    level = next;
    renderer?.setQuality(next);
  };

  /** A change nobody asked for. The canvas may be empty between two frames, so the old level is drawn once more for the fade. */
  const change = (next: QualityLevel): void => {
    const snapshot = host.snapshot();
    if (snapshot && renderer?.measureFrame?.(snapshot) != null) host.settle?.();
    set(next);
  };

  const measure = async (): Promise<void> => {
    const pixels = host.pixels();
    if (!renderer?.measureFrame || !measurable || current || host.chosen() || host.flat() || steps.has(scene)) return;
    if (pixels === 0 || !host.snapshot()) return;
    const from = measureFrom(kept(), { pixels, parts });
    if (!from) return;
    const mine = (current = ++count);
    if (level !== from) change(from);
    await renderer.ready?.();
    const result = await measureQuality(
      {
        setLevel: change,
        draw() {
          const snapshot = host.snapshot();
          return snapshot ? (renderer?.measureFrame?.(snapshot) ?? null) : null;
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
    if (result) keepQuality(storage, machine, { scene, level: result, pixels, parts });
  };

  const self: AutoQuality = {
    initialQuality(gpu) {
      recognise(gpu);
      return (level = openingLevel());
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
      forgetQuality(storage, machine, scene);
      change(lower);
      return true;
    },
    chosenChanged() {
      if (!renderer) return;
      current = 0;
      const chosen = host.chosen();
      if (chosen) return set(chosen);
      const gpu = renderer.gpu?.();
      if (!gpu) return;
      recognise(gpu);
      // A person who asks for Automatic again asks for a new measure.
      steps.delete(scene);
      if (measurable) forgetQuality(storage, machine, scene);
      set(openingLevel());
      void measure();
    },
    stop() {
      current = 0;
      renderer = undefined;
    },
  };
  return self;
}
