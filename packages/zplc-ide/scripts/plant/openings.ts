/**
 * Page side of `capture.ts --openings`: a scene opened as Studio opens it, in the canvas of the plant panel with Automatic quality, and
 * what the product's own first measure (`measureQuality`, PL-01) did there. The page is loaded again before each opening, so nothing
 * learnt by the one before it is left, and the result that an earlier start kept is thrown away.
 *
 * On a view that is measured, the frames of the measure are asked for again twice: once as the product asks for them and once one at a
 * time. A second time that costs less than the first says that the opening is what costs, and not the frame. The last time the plant
 * works meanwhile: the measure draws the one snapshot of a plant at rest, and what a plant that moves adds to a frame is not in it.
 */
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { PlantSceneFile } from '../../src/plant/contracts';
import { PlantCanvas } from '../../src/plant/ui/PlantCanvas';
import { loadPlantEngine } from '../../src/plant/ui/loadPlantEngine';
import { measureQuality, PLANT_QUALITY_STORAGE_KEY, type QualityLevel } from '../../src/plant/view/quality';
import type { PlantRenderer } from '../../src/plant/view/renderer';
import { singles } from './singles';
import { frames } from './stage';

/** One call of the measure: `frames` drawn one after another in `ms`, at a time in milliseconds since the epoch. */
export interface Drawn {
  at: number;
  level: QualityLevel;
  frames: number;
  ms: number;
}
export interface Opening {
  /** The level Studio kept for the scene; undefined when it did not end its measure. */
  picked: QualityLevel | undefined;
  /** Every call of the first measure, in order: those that warm it up and those it judges. */
  first: Drawn[];
  /** The cost of a frame of each run judged when the same view is measured again at the high level, and when it is one frame at a time. */
  again: number[];
  single: number[];
  /** One frame at a time too, each of a new snapshot: the belts run, the emitters emit and 15 ms of the plant pass between two of them. */
  live: number[];
  /** The canvas in pixels, as it was measured. */
  pixels: string;
}

const now = () => performance.timeOrigin + performance.now();

export async function opening(id: string, width: number, height: number, pretend: boolean): Promise<Opening> {
  // For a trial without a card: the page says that its graphics are not drawn by software, so that they are measured.
  if (pretend) {
    const real = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (this: WebGL2RenderingContext, name: number) {
      return name === 0x9246 ? 'a trial' : (real.call(this, name) as unknown);
    };
  }
  localStorage.removeItem(PLANT_QUALITY_STORAGE_KEY);
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px;z-index:99999;background:#fff`;
  document.body.append(host);
  const engine = await loadPlantEngine();
  const texts = await engine.shippedScene(id);
  if (!texts) throw new Error(`no scene ${id}`);
  const scene = JSON.parse(texts.scene) as PlantSceneFile;
  const core = await engine.createPlantCore(scene);
  const snapshot = core.snapshot();
  const first: Drawn[] = [];
  let level: QualityLevel = 'high';
  let renderer: PlantRenderer | undefined;
  let measure: PlantRenderer['measureFrame'];
  const root = createRoot(host);
  root.render(
    createElement(PlantCanvas, {
      engine,
      scene,
      feed: { latest: () => snapshot, subscribe: () => () => undefined, count: () => 0 },
      visible: true,
      quality: undefined,
      display: { mode: 'light', reducedMotion: false },
      label: id,
      onRenderer(next) {
        if (!next || next === renderer) return;
        renderer = next;
        const setQuality = next.setQuality.bind(next);
        next.setQuality = (to) => setQuality((level = to));
        measure = next.measureFrame!.bind(next);
        next.measureFrame = (of, count = 1) => {
          const ms = measure!(of, count);
          if (ms !== null) first.push({ at: now(), level, frames: count, ms });
          return ms;
        };
      },
      onFailure: (failure) => {
        if (failure) console.warn(`the view failed: ${JSON.stringify(failure)}`);
      },
    }),
  );
  const kept = (): QualityLevel | undefined => {
    const stored = JSON.parse(localStorage.getItem(PLANT_QUALITY_STORAGE_KEY) ?? 'null') as { scenes?: { level: QualityLevel }[] } | null;
    return stored?.scenes?.at(-1)?.level;
  };
  for (const end = now() + 120_000; now() < end && !kept();) await new Promise((resolve) => setTimeout(resolve, 100));
  const picked = kept();
  const canvas = host.querySelector('canvas');
  const pixels = `${canvas?.width ?? 0}x${canvas?.height ?? 0}`;
  const again: number[] = [];
  let single: number[] = [];
  let live: number[] = [];
  if (picked && renderer && measure) {
    const seen = first.length;
    renderer.setQuality('high');
    await renderer.ready?.();
    const port = {
      setLevel: () => undefined, // it stays at high: only the frames it judges first are wanted
      draw: (count: number) => measure!(snapshot, count),
      nextFrame: () => frames(1).then(() => again.length < 20),
      judged: (ms: number) => void again.push(ms),
    };
    await measureQuality(port, 'high');
    single = await singles(() => measure!(snapshot, 1));
    const commands = (end: string) => core.signals.filter((s) => s.direction === 'command' && s.name.endsWith(end)).map((s) => s.name);
    const all = (names: string[], on: boolean) => core.apply(Object.fromEntries(names.map((name) => [name, on])));
    all(commands('.run'), true);
    let passed = 0;
    const step = () => {
      passed += 15;
      all(commands('.emit'), passed % 1005 < 45);
      core.advance(15);
      return core.snapshot();
    };
    while (passed < 4000) step(); // there are items on the belts
    live = await singles(() => measure!(step(), 1));
    first.length = seen;
  }
  root.unmount();
  host.remove();
  core.dispose();
  return { picked, first, again: again.slice(0, 20), single, live, pixels };
}
