import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SCENE_INDEX } from '../../src/generated/sceneIndex';
import type { CaptureRecord } from '../ux/manifest';
import { mergeRuns } from '../ux/merge';
import type { ShotSpec } from './shots';
import { REDUCED_SCENES, SHAPES, UXV_3D_AREA, runUxvSet, uxvShots } from './uxvSet';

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
    // every scene at each shape, light, medium; each reduced scene adds low, high, dark, high contrast and reduced motion
    expect(shots).toHaveLength(21 * 3 + 2 * 5);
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
