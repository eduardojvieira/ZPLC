/**
 * The 3D set of decision D-36 (spec 014 UXV-002, UXV-003): "the 21 scenes at three window shapes; a reduced set of scenes at each
 * quality, each display mode, reduced motion and software rendering". `bun run capture:uxv-3d --out <folder>` (capture.ts --uxv)
 * draws it with the product's renderer and writes a run the UXV merge takes (scripts/ux/merge.ts), as an area of its own.
 *
 * - The shapes are the sizes capture.ts draws by default: portrait 480 by 640, 1280 by 720, and 1920 by 1080.
 * - Every shipped scene, in the order of the scene chooser, at each shape, light, medium, at work.
 * - The reduced set is the two scenes the plant bench and the frame-rate run measure (SHIPPED of journeys/plantSupport.ts: the
 *   smallest and the largest), at 1280 by 720: each quality level in light, each display mode at medium, and reduced motion.
 * - Software rendering: every frame of the tool is drawn by SwiftShader, so the whole set is software-rendered; a software GPU starts
 *   at the level chooseInitialQuality gives it (low), which is the low frame of each reduced scene. The manifest says so in a note.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chooseInitialQuality } from '../../src/plant/view/quality';
import { SHIPPED } from '../journeys/plantSupport';
import { buildSha, prepareOut, sheet, slug } from '../ux/capture';
import { manifestText, type CaptureRecord } from '../ux/manifest';
import type { ShotSpec } from './shots';

export const SHAPES: ReadonlyArray<readonly [number, number]> = [
  [480, 640],
  [1280, 720],
  [1920, 1080],
];
export const REDUCED_SCENES: readonly string[] = [SHIPPED.smallest, SHIPPED.largest];
export const UXV_3D_AREA = 'The 3D view: scenes and conditions';
const STATE = 'working';
const SOFTWARE_LEVEL = chooseInitialQuality({ webgl2: true, rendererString: 'Google SwiftShader', maxTextureSize: 8192 });

export interface UxvShot {
  name: string;
  scene: string;
  condition: string;
  spec: ShotSpec;
}

export function uxvShots(scenes: readonly string[]): UxvShot[] {
  const shot = (scene: string, width: number, height: number, mode: ShotSpec['mode'], quality: ShotSpec['quality'], reduced = false) => {
    const condition = `${width}x${height}-${mode}-${quality}${reduced ? '-reduced-motion' : ''}`;
    const spec: ShotSpec = { scene, quality, mode, width, height, state: STATE, ...(reduced ? { reducedMotion: true } : {}) };
    return { name: `plant3d.${scene}--${STATE}--${condition}`, scene, condition, spec };
  };
  const all = scenes.flatMap((scene) => SHAPES.map(([width, height]) => shot(scene, width, height, 'light', 'medium')));
  const reduced = scenes
    .filter((scene) => REDUCED_SCENES.includes(scene))
    .flatMap((scene) => [
      ...(['low', 'medium', 'high'] as const).map((quality) => shot(scene, 1280, 720, 'light', quality)),
      ...(['light', 'dark', 'high-contrast'] as const).map((mode) => shot(scene, 1280, 720, mode, 'medium')),
      shot(scene, 1280, 720, 'light', 'medium', true),
    ]);
  return [...new Map([...all, ...reduced].map((entry) => [entry.name, entry])).values()];
}

/** Draws every shot with `shoot` (a PNG data URL back); a shot that throws is recorded as not reached and the run goes on. */
export async function runUxvSet(
  scenes: readonly string[],
  out: string,
  shoot: (spec: ShotSpec) => Promise<string>,
  log: (line: string) => void = () => undefined,
): Promise<{ captures: CaptureRecord[]; failed: Array<{ surface: string; reason: string }> }> {
  prepareOut(out);
  const captures: CaptureRecord[] = [];
  const failed: Array<{ surface: string; reason: string }> = [];
  for (const { name, scene, condition, spec } of uxvShots(scenes)) {
    let png: string;
    try {
      png = await shoot(spec);
    } catch (error) {
      failed.push({
        surface: `plant3d.${scene}`,
        reason: `${condition}: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`,
      });
      log(`  failed: ${name}`);
      continue;
    }
    writeFileSync(join(out, `${name}.png`), Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
    log(`  ${name}.png`);
    captures.push({
      name,
      surface: `plant3d.${scene}`,
      state: STATE,
      condition,
      file: `${name}.png`,
      area: UXV_3D_AREA,
      measures: { elements: 0, controls: 0, texts: 0, focusChecked: 0, focusUnchecked: 0, scene: 'unmeasured' },
      defects: [],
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
