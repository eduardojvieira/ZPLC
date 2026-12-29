/**
 * The renderer with the scenes of the product and three.js itself; only the graphics card is not there. What it draws by merging the
 * pieces that stand still (batches.ts) and by looking again only at the parts that changed must be what a renderer draws that merges
 * nothing and looks at everything each time.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import type { PartView, PlantSceneFile, PlantSnapshot } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { createBatches } from './batches';
import { applyDisplayPrefs } from './displayModes';
import { NAILS } from './goods';
import { stream } from './hall';
import { planScene } from './models';
import { randomDrive } from './randomDrive.fixtures';
import { rehearse } from './rehearsal';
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
  camera: () => THREE.Camera;
}
function open(scene: PlantSceneFile, merging: boolean): Open {
  let world: THREE.Scene | undefined;
  let eye: THREE.Camera | undefined;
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
      eye = camera;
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
  return { renderer, world: () => world!, camera: () => eye! };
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
            expect([n, pointer, merged.renderer.pick!(pointer)]).toEqual([n, pointer, plain.renderer.pick!(pointer)]);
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

  it('PL-11 the renderer lays a scene out with the strokes of what moves: a guide has no place where a machine reaches', async () => {
    let told = 0;
    for (const id of readdirSync(join(import.meta.dir, '../../../plant-scenes'))) {
      const scene = sceneOf(id);
      const guides = (strokes: boolean) => {
        const rest = rehearse(scene)!;
        const { belts } = planScene(rest.parts, strokes ? rest.strokes : []);
        return [...belts].flatMap(([belt, { guides: sides }]) => sides.flatMap((has, i) => (has ? [`${belt} guide-${i ? 1 : -1}`] : [])));
      };
      const laidOut = guides(true);
      if (laidOut.length === guides(false).length) continue; // the picture would be the same without the strokes: it tells nothing
      told += 1;
      const core = await createPlantCore(scene);
      const view = open(scene, false);
      view.renderer.setSnapshot(core.snapshot());
      drawFrame();
      const drawn: string[] = [];
      view.world().traverseVisible((o) => {
        const { slot } = o.userData as { slot?: string };
        const { id: belt, part } = (o.parent?.userData ?? {}) as { id?: string; part?: string };
        if (part === 'belt' && (slot === 'guide-1' || slot === 'guide--1')) drawn.push(`${belt} ${slot}`);
      });
      expect([id, drawn.sort()]).toEqual([id, laidOut.sort()]);
      core.dispose();
      view.renderer.dispose();
    }
    expect(told).toBeGreaterThan(0); // there are scenes where the strokes decide
  }, 180_000);

  it('PL-11 a machine drawn as several parts keeps them together as it moves: the scene at rest is only its layout', async () => {
    const run = async (id: string, check: (core: Awaited<ReturnType<typeof createPlantCore>>, box: Box) => void) => {
      const scene = sceneOf(id);
      const core = await createPlantCore(scene);
      const view = open(scene, false);
      try {
        check(core, (snapshot, part, slot) => {
          view.renderer.setSnapshot(snapshot);
          drawFrame();
          const found: THREE.Object3D[] = [];
          view.world().traverseVisible((o) => {
            if ((o.userData as { slot?: string }).slot === slot && (o.parent?.userData as { id?: string } | undefined)?.id === part)
              found.push(o);
          });
          expect([part, slot, found.length]).toEqual([part, slot, 1]);
          return new THREE.Box3().setFromObject(found[0]!);
        });
      } finally {
        core.dispose();
        view.renderer.dispose();
      }
    };
    type Box = (snapshot: PlantSnapshot, part: string, slot: string) => THREE.Box3;

    await run('layer-palletizer', (core, box) => {
      const head = core.snapshot().parts.find((p) => p.part === 'layer-palletizer')!;
      const chain = () => box(core.snapshot(), head.id, 'chain-x-bend').min.x;
      const [name, bendAtRest] = [head.name, chain()];
      for (const command of [{}, { yPlus: true }, { yPlus: false, xPlus: true }, { xPlus: false, yMinus: true }]) {
        core.apply(Object.fromEntries(Object.entries(command).map(([key, on]) => [`${name}.${key}`, on])));
        core.advance(600);
        const now = core.snapshot();
        const [mast, foot] = [box(now, `${head.id}-beam`, 'column'), box(now, head.id, 'mast-foot')];
        const apart = [(mast.min.x + mast.max.x - foot.min.x - foot.max.x) / 2, mast.min.y - foot.max.y];
        expect(apart.map((v) => Math.round(v * 1000) + 0)).toEqual([0, 0]);
      }
      expect(Number(core.snapshot().parts.find((p) => p.id === head.id)!.state.x)).toBeGreaterThan(0.2);
      expect(chain() - bendAtRest).toBeGreaterThan(0.1); // the chain of the X axis is pulled along, half as far as the head
    });

    await run('balanced-production-line', (core, box) => {
      const rest = core.snapshot();
      const machine = rest.parts.find((p) => p.part === 'machining-centre')!;
      const working = (fraction: number): PlantSnapshot => ({
        ...rest,
        parts: rest.parts.map((view) => {
          if (view.id === machine.id) return { ...view, state: { ...view.state, busy: true, fraction: fraction / 10 } };
          return view.part === 'machining-door' ? { ...view, state: { ...view.state, fraction } } : view;
        }),
      });
      const tool = (fraction: number) => box(working(fraction), machine.id, 'tool').min.y;
      expect(tool(0) - tool(1)).toBeGreaterThan(0.03); // the head comes down on the workpiece as the doors close
    });
  }, 60_000);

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

describe('PL-22 the light of a sensor', () => {
  it('lies on the face of the box it meets, as the renderer draws it, while the box goes by; a clear beam has none', async () => {
    const scene = sceneOf('belt-to-sensor');
    const core = await createPlantCore(scene);
    const view = open(scene, false);
    /** The middle of each spot that is drawn, in the world. */
    const spots = (): THREE.Vector3[] => {
      const out: THREE.Vector3[] = [];
      view.world().traverseVisible((o) => {
        if (o instanceof THREE.Mesh && (o.material as THREE.Material).name.startsWith('spot'))
          out.push(o.getWorldPosition(new THREE.Vector3()));
      });
      return out;
    };
    const command = (end: string, on: boolean) =>
      core.apply(
        Object.fromEntries(core.signals.filter((s) => s.direction === 'command' && s.name.endsWith(end)).map((s) => [s.name, on])),
      );
    const show = () => {
      const snapshot = core.snapshot();
      view.renderer.setSnapshot(snapshot);
      drawFrame();
      return snapshot;
    };
    try {
      show();
      expect(spots()).toEqual([]);
      command('.emit', true);
      command('.run', true);
      core.advance(50);
      command('.emit', false);
      let met = 0;
      for (let t = 0; t < 8000; t += 40) {
        core.advance(40);
        const { parts, items } = show();
        const sensor = parts.find((p) => p.part === 'sensor')!;
        const on = Object.entries(sensor.state).some(([, value]) => value === true);
        const [spot, ...more] = spots();
        expect([t, more]).toEqual([t, []]);
        expect([t, Boolean(spot)]).toEqual([t, on]);
        if (!spot) continue;
        met += 1;
        const box = items[0]!;
        const inBox = spot
          .clone()
          .sub(new THREE.Vector3(...box.p))
          .applyQuaternion(new THREE.Quaternion(...box.q).invert());
        const out = Math.max(...inBox.toArray().map((v, i) => Math.abs(v) - box.size[i]! / 2));
        expect(Math.abs(out)).toBeLessThan(0.003);
      }
      expect(met).toBeGreaterThan(3);
    } finally {
      core.dispose();
      view.renderer.dispose();
    }
  });
});

describe('PL-20 the plates of the devices', () => {
  // F10: the cable of a sensor hung in front of the plate with its name.
  it('no name of a belt, a sensor or a button is behind another piece or name, in the first view nor from higher up', async () => {
    const wrong: string[] = [];
    for (const id of readdirSync(join(import.meta.dir, '../../../plant-scenes'))) {
      const scene = sceneOf(id);
      const core = await createPlantCore(scene);
      const view = open(scene, false);
      view.renderer.setSnapshot(core.snapshot());
      drawFrame();
      for (const up of [0, 15, 15]) {
        view.renderer.orbit(0, -up);
        drawFrame();
        const eye = view.camera().getWorldPosition(new THREE.Vector3());
        const ray = new THREE.Raycaster();
        ray.layers.enableAll();
        // The plates of the others too: two names on one rail are read as two.
        const plates: THREE.Object3D[] = [];
        view.world().traverseVisible((o) => void ((o.userData as { slot?: string }).slot?.startsWith('tag-') && plates.push(o)));
        view.world().traverseVisible((text) => {
          const { slot, shape } = text.userData as { slot?: string; shape?: { kind: string } };
          const { part, id: device } = (text.parent?.userData ?? {}) as { part?: string; id?: string };
          if (
            !(text instanceof THREE.Mesh) ||
            !slot?.startsWith('tag') ||
            shape?.kind !== 'text' ||
            !['belt', 'sensor', 'push-button'].includes(part ?? '')
          )
            return;
          const box = new THREE.Box3().setFromBufferAttribute(text.geometry.getAttribute('position') as THREE.BufferAttribute);
          const others = [...text.parent!.children, ...plates].filter((o) => o !== text && o.visible);
          let [seen, hidden] = [0, 0];
          for (let i = 0; i < 24; i++)
            for (let j = 0; j < 5; j++) {
              const at = new THREE.Vector3(
                box.min.x + ((i + 0.5) / 24) * (box.max.x - box.min.x),
                box.min.y + ((j + 0.5) / 5) * (box.max.y - box.min.y),
                box.max.z + 0.0005,
              ).applyMatrix4(text.matrixWorld);
              const out = new THREE.Vector3(0, 0, 1).transformDirection(text.matrixWorld);
              const way = eye.clone().sub(at);
              if (out.dot(way) <= 0) return; // it is read from the other side
              ray.set(at, way.normalize());
              if (ray.intersectObjects(others, false).length > 0) hidden += 1;
              else seen += 1;
            }
          const share = hidden / (seen + hidden);
          if (share > 0.05) wrong.push(`${id}, ${up} degrees up: ${device} ${slot} ${Math.round(share * 100)} %`);
        });
      }
      core.dispose();
      view.renderer.dispose();
    }
    expect(wrong).toEqual([]);
  }, 60_000);
});

describe('PL-10 the goods', () => {
  it('a pallet is drawn with its boards and its nails, and a workpiece with the shades of how it was made', async () => {
    const scene = sceneOf('three-axis-palletizing');
    const core = await createPlantCore(scene);
    const view = open(scene, true);
    try {
      view.renderer.setSnapshot(core.snapshot());
      drawFrame();
      const layers: THREE.InstancedMesh[] = [];
      view.world().traverse((o) => void (o instanceof THREE.InstancedMesh && layers.push(o)));
      const named = (name: string) => layers.filter((o) => (o.material as THREE.Material).name === name);
      expect(named('item:cardboard').map((o) => o.count)).toContain(8 + NAILS);
      const shade = (o: THREE.InstancedMesh, i: number) =>
        new THREE.Color().fromBufferAttribute(o.instanceColor!, i).getHSL({ h: 0, s: 0, l: 0 }).l;
      const boards = named('item:cardboard').find((o) => o.count === 8 + NAILS)!;
      expect(shade(boards, 8)).toBeLessThan(0.6 * shade(boards, 0)); // iron on wood
      for (const name of ['item:plastic', 'item:metal']) {
        const [layer] = named(name);
        expect(layer!.geometry.getAttribute('color')).toBeDefined();
        expect((layer!.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
      }
    } finally {
      core.dispose();
      view.renderer.dispose();
    }
  });
});
