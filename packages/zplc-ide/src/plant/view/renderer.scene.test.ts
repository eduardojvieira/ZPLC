/**
 * The renderer with the scenes of the product and three.js itself; only the graphics card is not there. What it draws by merging the
 * pieces that stand still (batches.ts) and by looking again only at the parts that changed must be what a renderer draws that merges
 * nothing and looks at everything each time.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import type { PartView, PlantSceneFile, PlantSnapshot } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { createBatches } from './batches';
import { applyDisplayPrefs } from './displayModes';
import { stream } from './hall';
import { randomDrive } from './randomDrive.fixtures';
import { createRenderer, type PlantRenderer } from './renderer';

const sceneOf = (id: string) =>
  JSON.parse(readFileSync(join(import.meta.dir, '../../../plant-scenes', id, 'scene.json'), 'utf8')) as PlantSceneFile;

const frames: Array<(at: number) => void> = [];
const real = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
beforeAll(() => {
  globalThis.requestAnimationFrame = ((frame: (at: number) => void) => frames.push(frame)) as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = () => undefined;
});
afterAll(() => {
  globalThis.requestAnimationFrame = real.raf;
  globalThis.cancelAnimationFrame = real.caf;
});
/** Every renderer draws the frame it asked for. */
const drawFrame = () => frames.splice(0).forEach((frame) => frame(0));

interface Open {
  renderer: PlantRenderer;
  world: () => THREE.Scene;
}
function open(scene: PlantSceneFile, merging: boolean): Open {
  let world: THREE.Scene | undefined;
  class NoCard {
    shadowMap = { enabled: false, autoUpdate: true };
    capabilities = { getMaxAnisotropy: () => 1 };
    setPixelRatio() {}
    getPixelRatio() {
      return 1;
    }
    setSize() {}
    dispose() {}
    render(drawn: THREE.Scene, camera: THREE.Camera) {
      world = drawn;
      drawn.updateMatrixWorld();
      camera.updateMatrixWorld();
    }
  }
  const canvas = { width: 1280, height: 720, getContext: () => ({}), addEventListener() {}, removeEventListener() {} };
  const renderer = createRenderer(
    canvas as unknown as HTMLCanvasElement,
    scene,
    { quality: 'low' },
    { ...THREE, WebGLRenderer: NoCard } as unknown as typeof THREE,
    merging ? { batches: createBatches } : {},
  );
  if ('unavailable' in renderer) throw new Error(renderer.unavailable);
  applyDisplayPrefs(renderer, { mode: 'light', reducedMotion: false });
  return { renderer, world: () => world! };
}

/** What a camera sees of the world: for each material, how many corners are drawn, and the sums that a corner out of place changes. */
function picture(world: THREE.Scene): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const at = new THREE.Vector3();
  const look = (object: THREE.Object3D): void => {
    if (!object.visible) return;
    if (object instanceof THREE.Mesh && !(object instanceof THREE.InstancedMesh) && object.layers.isEnabled(0)) {
      const { color, name } = object.material as THREE.MeshStandardMaterial;
      const key = `${name} ${color?.getHexString()} ${object.castShadow}`;
      const sums = out.get(key) ?? [0, 0, 0, 0, 0, 0, 0];
      const corners = object.geometry.getAttribute('position');
      for (let i = 0; i < corners.count; i++) {
        at.fromBufferAttribute(corners, i).applyMatrix4(object.matrixWorld);
        [1, at.x, at.y, at.z, at.x * at.x, at.y * at.y, at.z * at.z].forEach((v, k) => (sums[k]! += v));
      }
      out.set(key, sums);
    }
    object.children.forEach(look);
  };
  look(world);
  return out;
}

function expectSame(merged: Open, plain: Open, where: string): void {
  const [a, b] = [picture(merged.world()), picture(plain.world())];
  const wrong = [...new Set([...a.keys(), ...b.keys()])].filter((key) => {
    const [x, y] = [a.get(key), b.get(key)];
    return !x || !y || x.some((v, i) => Math.abs(v - y[i]!) > 0.02);
  });
  expect([where, wrong.map((key) => [key, a.get(key), b.get(key)])]).toEqual([where, []]);
}
/** Both renderers draw the same step; the plain one is told each time that the look changed, so it looks at every part. */
function step(merged: Open, plain: Open, snapshot: PlantSnapshot): void {
  merged.renderer.setSnapshot(snapshot);
  applyDisplayPrefs(plain.renderer, { mode: 'light', reducedMotion: false });
  plain.renderer.setSnapshot(snapshot);
  drawFrame();
}

describe('PL-07 what is merged and what is not looked at again draws as if everything were', () => {
  for (const id of ['belt-to-sensor', 'three-axis-palletizing', 'layer-palletizer', 'stacker-crane-warehouse', 'height-sorting-turntable'])
    it(`${id}: the same picture, the same things under the pointer and the same marks, in a run at random`, async () => {
      const scene = sceneOf(id);
      const core = await createPlantCore(scene);
      const [merged, plain] = [open(scene, true), open(scene, false)];
      const random = stream(0xf00d);
      try {
        const drive = randomDrive(core, 0xd21e);
        for (let n = 0; n < 24; n++) {
          if (n > 0) {
            if (n % 3 === 1) drive();
            // Small steps too: a piece that has just begun to move, and one that stands still while the rest of its part goes.
            core.advance(n % 3 === 0 ? 5 : 400);
          }
          const now = core.snapshot();
          // A part that goes, and comes back: an item that is taken away, a scene that is edited.
          const gone = n % 6 === 5 ? now.parts[Math.floor(random() * now.parts.length)]!.id : undefined;
          const snapshot = { ...now, parts: now.parts.filter((view) => view.id !== gone) };
          step(merged, plain, snapshot);
          expectSame(merged, plain, `${id} step ${n}`);
          for (let k = 0; k < 40; k++) {
            const pointer = [random() * 2 - 1, random() * 2 - 1] as const;
            expect([n, pointer, merged.renderer.pick(pointer)]).toEqual([n, pointer, plain.renderer.pick(pointer)]);
          }
          for (const { id: part } of snapshot.parts) {
            const [a, b] = [merged, plain].map((o) => o.renderer.boxOf!(part)?.map((v) => Math.round(v * 1e4) + 0));
            expect([n, part, a]).toEqual([n, part, b]);
          }
        }
      } finally {
        core.dispose();
        merged.renderer.dispose();
        plain.renderer.dispose();
      }
    }, 60_000);

  it('a view opened in the middle of a run draws what one opened at rest does', async () => {
    for (const id of ['layer-palletizer', 'lift-stacking', 'three-level-lifts']) {
      const scene = sceneOf(id);
      const core = await createPlantCore(scene);
      const first = open(scene, true);
      try {
        const drive = randomDrive(core, 0x0b5e);
        first.renderer.setSnapshot(core.snapshot());
        for (let n = 0; n < 12; n++) {
          drive();
          core.advance(1000);
          first.renderer.setSnapshot(core.snapshot());
        }
        // What goes round with the belts has turned in the one that saw them run: it is stopped in both, and left out.
        const still = (view: PartView): PartView => ({
          ...view,
          state: { ...view.state, ...('speedMps' in view.state ? { speedMps: 0 } : {}) },
        });
        const snapshot = { ...core.snapshot(), parts: core.snapshot().parts.map(still) };
        const late = open(scene, true);
        first.renderer.setSnapshot(snapshot);
        late.renderer.setSnapshot(snapshot);
        drawFrame();
        const boxes = (o: Open) =>
          snapshot.parts.map(({ id: part }) => [part, o.renderer.boxOf!(part)?.map((v) => Math.round(v * 1e3) + 0)]);
        expect([id, late.renderer.cameraState()]).toEqual([id, first.renderer.cameraState()]);
        expect([id, boxes(late)]).toEqual([id, boxes(first)]);
        late.renderer.dispose();
      } finally {
        core.dispose();
        first.renderer.dispose();
      }
    }
  }, 60_000);

  it('a signal alone, and a box that slides along the beam while the sensor sees it all the time, are drawn', async () => {
    const scene = sceneOf('belt-to-sensor');
    const core = await createPlantCore(scene);
    const [merged, plain] = [open(scene, true), open(scene, false)];
    try {
      core.apply({ 'Emitter1.emit': true, 'Belt1.run': true });
      for (let ms = 0; ms < 12_000 && core.sense()['EyeFar.detect'] !== true; ms += 50) core.advance(50);
      core.advance(200);
      const seen = core.snapshot();
      expect(seen.parts.find((view) => view.name === 'EyeFar')!.signals).toEqual({ detect: true });
      step(merged, plain, seen);
      const lit = JSON.stringify([...picture(merged.world())]);
      const slid = (dz: number) => ({
        ...seen,
        items: seen.items.map((item) => ({ ...item, p: [item.p[0], item.p[1], item.p[2] + dz] as const })),
      });
      for (const dz of [0.02, 0.05, 0.08]) {
        step(merged, plain, slid(dz));
        expectSame(merged, plain, `the box ${dz} m on`);
        expect(JSON.stringify([...picture(merged.world())])).not.toBe(lit);
      }
      const told = (value: boolean) => ({
        ...seen,
        parts: seen.parts.map((view) => ({ ...view, signals: Object.fromEntries(Object.keys(view.signals).map((name) => [name, value])) })),
      });
      for (const value of [false, true, false]) {
        step(merged, plain, told(value));
        expectSame(merged, plain, `every signal ${value}`);
      }
    } finally {
      core.dispose();
      merged.renderer.dispose();
      plain.renderer.dispose();
    }
  });

  it('a look that changes while the plant is paused shows at once: the still arrows of high contrast and of reduced motion', async () => {
    const scene = sceneOf('merge-lines'); // several belts: their arrows are merged, and leave the merged mesh again
    const core = await createPlantCore(scene);
    const { renderer, world } = open(scene, true);
    try {
      core.apply(Object.fromEntries(core.signals.filter(({ name }) => name.endsWith('.run')).map(({ name }) => [name, true])));
      core.advance(1000);
      renderer.setSnapshot(core.snapshot());
      drawFrame();
      const corners = () => [...picture(world()).values()].reduce((sum, [count]) => sum + count!, 0);
      const [running] = [corners()];
      for (const prefs of [
        { mode: 'light', reducedMotion: true },
        { mode: 'high-contrast', reducedMotion: false },
      ] as const) {
        applyDisplayPrefs(renderer, prefs);
        drawFrame();
        expect([prefs, corners() > running]).toEqual([prefs, true]);
        applyDisplayPrefs(renderer, { mode: 'light', reducedMotion: false });
        drawFrame();
        expect([prefs, corners()]).toEqual([prefs, running]);
      }
    } finally {
      core.dispose();
      renderer.dispose();
    }
  });
});
