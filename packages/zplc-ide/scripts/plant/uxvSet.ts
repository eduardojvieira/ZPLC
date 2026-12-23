/**
 * The 3D set of decision D-36 (spec 014 UXV-002, UXV-003): "the 21 scenes at three window shapes; a reduced set of scenes at each
 * quality, each display mode, reduced motion and software rendering". `bun run capture:uxv-3d --out <folder>` (capture.ts --uxv)
 * draws it with the product's renderer and writes a run the UXV merge takes (scripts/ux/merge.ts), as an area of its own.
 *
 * - The shapes are the sizes capture.ts draws by default: portrait 480 by 640, 1280 by 720, and 1920 by 1080.
 * - Every shipped scene, in the order of the scene chooser, at each shape, light, medium, at work.
 * - The reduced set is the two scenes the plant bench and the frame-rate run measure (SHIPPED of journeys/plantSupport.ts: the
 *   smallest and the largest), at 1280 by 720: each quality level in light, each display mode at medium, and reduced motion.
 * - Every frame is measured as UXV-004 asks (XR-20): does the opening camera hold the scene whole (sceneHold)? A frame that does
 *   not is a `scene-framing` defect of the run.
 * - The colour scenes (XR-21): colour-separation (red and blue items) and tank-level-control (a stack light), at 1280 by 720, in dark
 *   and in high contrast at medium, so a reviewer can tell whether colour still carries its meaning there. The stack light is also
 *   drawn with each lamp lit, in light, dark and high contrast (SR-02: lit against unlit), and colour-separation with a red and a
 *   blue item in one frame, in dark and in high contrast (SR-03: at work it has emitted one item only).
 * - Software rendering: every frame of the tool is drawn by SwiftShader, so the whole set is software-rendered; a software GPU starts
 *   at the level chooseInitialQuality gives it (low), which is the low frame of each reduced scene. The manifest says so in a note.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chooseInitialQuality } from '../../src/plant/view/quality';
import { SHIPPED } from '../journeys/plantSupport';
import { buildSha, prepareOut, sheet, slug } from '../ux/capture';
import { decodePng } from '../ux/compare';
import type { Defect } from '../ux/detectors';
import { manifestText, type CaptureRecord } from '../ux/manifest';
import type { ShotSpec } from './shots';

export const SHAPES: ReadonlyArray<readonly [number, number]> = [
  [480, 640],
  [1280, 720],
  [1920, 1080],
];
export const REDUCED_SCENES: readonly string[] = [SHIPPED.smallest, SHIPPED.largest];
export const COLOUR_SCENES: readonly string[] = ['colour-separation', 'tank-level-control'];
export const UXV_3D_AREA = 'The 3D view: scenes and conditions';
const STATE = 'working';
const LAMP_SCENE = 'tank-level-control';
const PAIR_SCENE = 'colour-separation';
const SOFTWARE_LEVEL = chooseInitialQuality({ webgl2: true, rendererString: 'Google SwiftShader', maxTextureSize: 8192 });

export interface UxvShot {
  name: string;
  scene: string;
  condition: string;
  spec: ShotSpec;
}

export function uxvShots(scenes: readonly string[]): UxvShot[] {
  const shot = (
    scene: string,
    width: number,
    height: number,
    mode: ShotSpec['mode'],
    quality: ShotSpec['quality'],
    reduced = false,
    state = STATE,
  ) => {
    const condition = `${width}x${height}-${mode}-${quality}${reduced ? '-reduced-motion' : ''}`;
    const spec: ShotSpec = { scene, quality, mode, width, height, state, ...(reduced ? { reducedMotion: true } : {}) };
    return { name: `plant3d.${scene}--${state}--${condition}`, scene, condition, spec };
  };
  const all = scenes.flatMap((scene) => SHAPES.map(([width, height]) => shot(scene, width, height, 'light', 'medium')));
  const reduced = scenes
    .filter((scene) => REDUCED_SCENES.includes(scene))
    .flatMap((scene) => [
      ...(['low', 'medium', 'high'] as const).map((quality) => shot(scene, 1280, 720, 'light', quality)),
      ...(['light', 'dark', 'high-contrast'] as const).map((mode) => shot(scene, 1280, 720, mode, 'medium')),
      shot(scene, 1280, 720, 'light', 'medium', true),
    ]);
  const colour = scenes
    .filter((scene) => COLOUR_SCENES.includes(scene))
    .flatMap((scene) => (['dark', 'high-contrast'] as const).map((mode) => shot(scene, 1280, 720, mode, 'medium')));
  const lamps = scenes
    .filter((scene) => scene === LAMP_SCENE)
    .flatMap((scene) =>
      ['lamp-red', 'lamp-amber', 'lamp-green'].flatMap((state) =>
        (['light', 'dark', 'high-contrast'] as const).map((mode) => shot(scene, 1280, 720, mode, 'medium', false, state)),
      ),
    );
  const pairs = scenes
    .filter((scene) => scene === PAIR_SCENE)
    .flatMap((scene) => (['dark', 'high-contrast'] as const).map((mode) => shot(scene, 1280, 720, mode, 'medium', false, 'red-and-blue')));
  return [...new Map([...all, ...reduced, ...colour, ...lamps, ...pairs].map((entry) => [entry.name, entry])).values()];
}

/** Keeps the shots of these window sizes and these states; an absent list keeps them all (capture.ts --sizes, --states). */
export const onlyShots =
  (sizes?: ReadonlyArray<readonly [number, number]>, states?: readonly string[]) =>
  ({ spec }: UxvShot): boolean =>
    (!sizes || sizes.some(([w, h]) => spec.width === w && spec.height === h)) && (!states || states.includes(spec.state));

/** A pixel is the scene when a channel differs from the floor (the median colour of the frame) by more than this. */
const NOT_FLOOR = 48;
/** The scene is held whole when nothing of it is within this many pixels of an edge of the frame. */
const EDGE = 4;

/**
 * UXV-004 on a 3D frame (XR-20), the measure of the reviewer's measure_3d.py: the box of what is not floor, its margins to the
 * left, right, top and bottom of the frame, and whether the smallest of them keeps the scene off the edges. Null for a frame of
 * floor only.
 */
export function sceneHold(file: Buffer): { held: boolean; margin: number; box: { l: number; r: number; t: number; b: number } } | null {
  const { width, height, data } = decodePng(file);
  const count = width * height;
  // the median of each channel, as numpy's: the mean of the two middle values when the count is even
  const floor = [0, 1, 2].map((channel) => {
    const histogram = new Array<number>(256).fill(0);
    for (let at = channel; at < data.length; at += 4) histogram[data[at]!]!++;
    const nth = (n: number) => {
      for (let value = 0, seen = 0; value < 256; value++) if ((seen += histogram[value]!) > n) return value;
      return 255;
    };
    return (nth(Math.floor((count - 1) / 2)) + nth(Math.floor(count / 2))) / 2;
  });
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      if ([0, 1, 2].every((c) => Math.abs(data[at + c]! - floor[c]!) <= NOT_FLOOR)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (right < 0) return null;
  const box = { l: left, r: width - 1 - right, t: top, b: height - 1 - bottom };
  const margin = Math.min(box.l, box.r, box.t, box.b);
  return { held: margin >= EDGE, margin, box };
}

/**
 * What a run records of a frame for UXV-004: `measures.scene`, and the defect when the scene is not held whole. It throws for a frame of
 * floor only: a shipped scene always has something to draw, so an empty frame is a render that failed.
 */
function sceneMeasure(file: Buffer): { scene: string; defects: Defect[] } {
  const hold = sceneHold(file);
  if (!hold) throw new Error('the frame is uniform: nothing was drawn');
  const scene = `${hold.held ? 'held' : 'not held'}, smallest margin ${hold.margin} px`;
  const { l, r, t, b } = hold.box;
  const detail = `the scene is not held whole: margins left ${l}, right ${r}, top ${t}, bottom ${b} px (under ${EDGE} is cut)`;
  return { scene, defects: hold.held ? [] : [{ kind: 'scene-framing', where: 'the opening camera', detail }] };
}

/**
 * A frame, and the same one without the hall round the scene (`ShotSpec.bare`). The scene is measured on the second: in the first, the
 * walls and the painted line are not floor either and reach every edge. Both must show something.
 */
export interface Drawn {
  png: string;
  bare: string;
}
const bytesOf = (dataUrl: string): Buffer => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

/**
 * Draws every shot with `shoot` (PNG data URLs back), or only those `only` keeps; a shot that throws or that draws nothing is recorded
 * as not reached and the run goes on.
 */
export async function runUxvSet(
  scenes: readonly string[],
  out: string,
  shoot: (spec: ShotSpec) => Promise<string | Drawn>,
  log: (line: string) => void = () => undefined,
  only: (shot: UxvShot) => boolean = () => true,
): Promise<{ captures: CaptureRecord[]; failed: Array<{ surface: string; reason: string }> }> {
  const shots = uxvShots(scenes).filter(only);
  if (shots.length === 0) throw new Error('nothing to draw: no frame of the 3D set matches --scenes, --sizes and --states');
  prepareOut(out);
  const captures: CaptureRecord[] = [];
  const failed: Array<{ surface: string; reason: string }> = [];
  for (const { name, scene, condition, spec } of shots) {
    let file: Buffer;
    let measured: ReturnType<typeof sceneMeasure>;
    try {
      const drawn = await shoot(spec);
      const { png, bare } = typeof drawn === 'string' ? { png: drawn, bare: undefined } : drawn;
      file = bytesOf(png);
      measured = sceneMeasure(file);
      if (bare) measured = sceneMeasure(bytesOf(bare));
    } catch (error) {
      failed.push({
        surface: `plant3d.${scene}`,
        reason: `${spec.state === STATE ? '' : `${spec.state} `}${condition}: ${
          (error instanceof Error ? error.message : String(error)).split('\n')[0]
        }`,
      });
      log(`  failed: ${name}`);
      continue;
    }
    writeFileSync(join(out, `${name}.png`), file);
    log(`  ${name}.png`);
    captures.push({
      name,
      surface: `plant3d.${scene}`,
      state: spec.state,
      condition,
      file: `${name}.png`,
      area: UXV_3D_AREA,
      measures: { elements: 0, controls: 0, texts: 0, focusChecked: 0, focusUnchecked: 0, scene: measured.scene },
      defects: measured.defects,
      // the whole frame is the canvas: the tolerance of compare.ts for software GL applies to all of it
      canvases: [{ x: 0, y: 0, width: spec.width, height: spec.height }],
      unchecked: [],
    });
  }
  const note =
    'software rendering: every frame of the 3D set is drawn by SwiftShader (software GL); a software GPU starts at the ' +
    `${SOFTWARE_LEVEL} level (chooseInitialQuality), the ${SOFTWARE_LEVEL} frames of ${REDUCED_SCENES.join(' and ')}`;
  writeFileSync(join(out, 'manifest.json'), manifestText(captures, failed, [], [note], {}, { build: buildSha() }));
  writeFileSync(join(out, `sheet-${slug(UXV_3D_AREA)}.html`), sheet(UXV_3D_AREA, captures));
  return { captures, failed };
}
