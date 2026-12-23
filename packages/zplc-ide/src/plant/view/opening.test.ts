import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantSceneFile, PlantSnapshot } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { cameraPosition, firstViewCamera, fitCamera } from './camera';
import { snapshotBounds } from './geometry';
import { hiddenDevices, openingCandidates, openingView, STANDING_M } from './opening';

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const ASPECT = 16 / 9;

async function load(id: string): Promise<{ scene: PlantSceneFile; snapshot: PlantSnapshot }> {
  const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
  const core = await createPlantCore(scene);
  try {
    return { scene, snapshot: core.snapshot() };
  } finally {
    core.dispose();
  }
}

describe('PL-05 the opening view', () => {
  it('hides as few sensors and controls as any other three-quarter view, and no more than the view the scene was opened with', async () => {
    const worse: string[] = [];
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const bounds = snapshotBounds(snapshot)!;
      const opened = openingView(snapshot, bounds, ASPECT, scene.cameras[0]);
      const hidden = hiddenDevices(opened, snapshot);
      const best = Math.min(...openingCandidates(bounds, ASPECT).map((c) => hiddenDevices(c, snapshot)));
      const before = hiddenDevices(fitCamera(firstViewCamera(scene.cameras[0]!), bounds, ASPECT), snapshot);
      console.log(
        `${id.padEnd(30)} azimuth ${opened.azimuthDeg}, polar ${opened.polarDeg}, eye at ${cameraPosition(opened)[1].toFixed(1)} m: ` +
          `${hidden.toFixed(2)} devices hidden (${best.toFixed(2)} at best, ${before.toFixed(2)} before)`,
      );
      if (hidden > best + 0.15 + 1e-9 || hidden > before + 0.3) worse.push(id);
    }
    expect(worse).toEqual([]);
  }, 60_000);

  it('is a three-quarter view from standing height or above, that looks a little down', async () => {
    for (const id of ['belt-to-sensor', 'merge-lines', 'balanced-production-line', 'tank-level-control']) {
      const { scene, snapshot } = await load(id);
      const opened = openingView(snapshot, snapshotBounds(snapshot)!, ASPECT, scene.cameras[0]);
      const off = Math.abs(opened.azimuthDeg % 90);
      expect(Math.min(off, 90 - off)).toBeGreaterThanOrEqual(30 - 1e-9);
      expect(opened.polarDeg).toBeGreaterThanOrEqual(60);
      expect(opened.polarDeg).toBeLessThanOrEqual(70);
      expect(cameraPosition(opened)[1]).toBeGreaterThan(STANDING_M - 0.25);
    }
  });

  it('is the same every time for the same scene', async () => {
    const { scene, snapshot } = await load('merge-lines');
    const bounds = snapshotBounds(snapshot)!;
    expect(openingView(snapshot, bounds, ASPECT, scene.cameras[0])).toEqual(openingView(snapshot, bounds, ASPECT, scene.cameras[0]));
  });
});
