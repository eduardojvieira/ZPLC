import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SCENE_INDEX } from '../../src/generated/sceneIndex';
import type { CaptureRecord } from '../ux/manifest';
import { mergeRuns } from '../ux/merge';
import { encodePng } from '../ux/regionCause';
import type { ShotSpec } from './shots';
import { REDUCED_SCENES, SHAPES, UXV_3D_AREA, runUxvSet, sceneHold, uxvShots } from './uxvSet';

/** A 1 by 1 PNG, what the stubbed renderer returns for every frame. */
const DOT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const cacheFolder = () => {
  const root = join(mkdtempSync(join(tmpdir(), 'uxv-3d-')), '.cache');
  mkdirSync(root, { recursive: true });
  return root;
};

describe('the 3D set of D-36 (UXV-002, UXV-003)', () => {
  test('UXV-002 the 21 scenes at three window shapes, and a reduced set at each quality, display mode and reduced motion', () => {
    const scenes = SCENE_INDEX.map((scene) => scene.id);
    expect(scenes).toHaveLength(21);
    expect(SHAPES).toEqual([
      [480, 640],
      [1280, 720],
      [1920, 1080],
    ]);
    expect(REDUCED_SCENES).toEqual(['belt-to-sensor', 'merge-lines']);
    const shots = uxvShots(scenes);
    // every scene at each shape, light, medium; each reduced scene adds low, high, dark, high contrast and reduced motion; each
    // colour scene adds dark and high contrast (XR-21)
    expect(shots).toHaveLength(21 * 3 + 2 * 5 + 2 * 2);
    expect(new Set(shots.map((shot) => shot.name)).size).toBe(shots.length);
    for (const scene of scenes)
      for (const [width, height] of SHAPES)
        expect(shots.map((shot) => shot.name)).toContain(`plant3d.${scene}--working--${width}x${height}-light-medium`);
    const reduced = shots.filter((shot) => shot.scene === 'merge-lines' && shot.spec.width === 1280).map((shot) => shot.condition);
    expect(reduced.sort()).toEqual([
      '1280x720-dark-medium',
      '1280x720-high-contrast-medium',
      '1280x720-light-high',
      '1280x720-light-low',
      '1280x720-light-medium',
      '1280x720-light-medium-reduced-motion',
    ]);
    expect(shots.find((shot) => shot.condition.endsWith('reduced-motion'))!.spec.reducedMotion).toBe(true);
  });

  test('XR-21 the reduced set adds colour-separation and tank-level-control in dark and in high contrast', () => {
    const names = uxvShots(SCENE_INDEX.map((scene) => scene.id)).map((shot) => shot.name);
    for (const scene of ['colour-separation', 'tank-level-control'])
      for (const mode of ['dark', 'high-contrast'])
        expect(names).toContain(`plant3d.${scene}--working--1280x720-${mode}-medium`);
    expect(names.filter((name) => /colour-separation|tank-level-control/.test(name))).toHaveLength(2 * 3 + 2 * 2);
  });

  test('XR-21 a run can be restricted to some of its shots, and draws only those', async () => {
    const asked: string[] = [];
    const { captures } = await runUxvSet(
      ['colour-separation', 'timed-tank'],
      join(cacheFolder(), '3d'),
      async (spec) => (asked.push(`${spec.scene} ${spec.width}x${spec.height} ${spec.mode}`), DOT),
      undefined,
      (shot) => shot.spec.width === 1280,
    );
    expect(asked.sort()).toEqual([
      'colour-separation 1280x720 dark',
      'colour-separation 1280x720 high-contrast',
      'colour-separation 1280x720 light',
      'timed-tank 1280x720 light',
    ]);
    expect(captures).toHaveLength(4);
  });

  test('UXV-003 a run writes each frame and a manifest the merge takes as an area of its own', async () => {
    const root = cacheFolder();
    const out = join(root, '3d');
    const asked: ShotSpec[] = [];
    const scenes = ['belt-to-sensor', 'merge-lines', 'timed-tank'];
    await runUxvSet(scenes, out, async (spec) => {
      asked.push(spec);
      if (spec.scene === 'timed-tank' && spec.width === 480) throw new Error('the stage did not open');
      return DOT;
    });
    expect(asked).toHaveLength(3 * 3 + 2 * 5);
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as {
      captures: CaptureRecord[];
      unreached: Array<{ surface: string; reason: string }>;
      notes: string[];
      build: string;
    };
    expect(manifest.captures).toHaveLength(3 * 3 + 2 * 5 - 1);
    expect(manifest.unreached).toEqual([{ surface: 'plant3d.timed-tank', reason: '480x640-light-medium: the stage did not open' }]);
    const first = manifest.captures.find((capture) => capture.name === 'plant3d.merge-lines--working--1920x1080-light-medium')!;
    expect(first.area).toBe(UXV_3D_AREA);
    expect(first.canvases).toEqual([{ x: 0, y: 0, width: 1920, height: 1080 }]);
    expect(existsSync(join(out, first.file))).toBe(true);
    expect(manifest.notes.join(' ')).toMatch(/software rendering/);
    expect(manifest.build).toMatch(/\S/);
    expect(existsSync(join(out, '.uxv-out'))).toBe(true);

    const merged = join(root, 'merged');
    mergeRuns([out], merged);
    // the area's sheets are paged at 8 pictures: the frame is on one of them
    const pages = readdirSync(merged).filter((file) => file.startsWith('sheet-the-3d-view-scenes-and-conditions-'));
    expect(pages.map((file) => readFileSync(join(merged, file), 'utf8')).join('\n')).toContain(first.file);
  });

  test('UXV-003 the run refuses an output folder outside a .cache folder', async () => {
    await expect(runUxvSet(['belt-to-sensor'], join(import.meta.dir, 'not-a-cache', '3d'), async () => DOT)).rejects.toThrow(
      /inside a .cache folder/,
    );
  });
});

/** A 200 by 100 frame of grey floor with a dark box from (left, top) to (right, bottom), inclusive. */
function frame(left: number, top: number, right: number, bottom: number): Buffer {
  const width = 200;
  const height = 100;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const inside = x >= left && x <= right && y >= top && y <= bottom;
      data.set(inside ? [30, 40, 50, 255] : [200, 200, 205, 255], (y * width + x) * 4);
    }
  return encodePng({ width, height, data });
}
const dataUrl = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;

describe('UXV-004 on the 3D set (XR-20): the opening camera holds the scene whole', () => {
  test('the box of what is not floor, its smallest margin, and held when no content is within 4 px of an edge', () => {
    expect(sceneHold(frame(30, 20, 150, 70))).toEqual({ held: true, margin: 20, box: { l: 30, r: 49, t: 20, b: 29 } });
    // cut at the right edge: the box reaches the last column
    expect(sceneHold(frame(60, 25, 199, 75))).toEqual({ held: false, margin: 0, box: { l: 60, r: 0, t: 25, b: 24 } });
    expect(sceneHold(frame(60, 25, 196, 75))?.held).toBe(false);
    expect(sceneHold(frame(60, 25, 195, 75))?.held).toBe(true);
  });

  test('a run fills measures.scene of every frame, and a frame whose scene is cut is a measured defect', async () => {
    const out = join(cacheFolder(), '3d');
    const { captures } = await runUxvSet(['timed-tank'], out, async (spec) =>
      dataUrl(spec.width === 480 ? frame(60, 25, 199, 75) : frame(30, 20, 150, 70)),
    );
    expect(captures).toHaveLength(3);
    for (const capture of captures) {
      const cut = capture.condition.startsWith('480x640');
      expect(capture.measures.scene).toBe(cut ? 'not held, smallest margin 0 px' : 'held, smallest margin 20 px');
      expect(capture.defects.map((defect) => defect.kind)).toEqual(cut ? ['scene-framing'] : []);
    }
    const merged = join(out, '..', 'merged');
    mergeRuns([out], merged);
    expect(readFileSync(join(merged, 'defects.md'), 'utf8')).toContain('scene-framing');
  });
});
