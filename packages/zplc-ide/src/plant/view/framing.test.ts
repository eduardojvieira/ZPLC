/**
 * The first view of a scene shows all of it, in a panel of any size (VIS-002), and a part is drawn once (VIS-003). The renderer
 * is the real one with a fake three, fed the real snapshots of the 21 shipped scenes; the projection below is the test's own
 * oracle, not the code under test.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as THREE from 'three';
import type { PartView, PlantSceneFile, PlantSnapshot, Quat, Vec3 } from '../contracts';
import { WORKPIECE_SIZE } from '../core/parts/items';
import '../core/plantCore'; // registers the shipped parts before the catalogue is read
import { cameraFromPreset, cameraPosition, FOV_DEG, viewAxes, type CameraState } from './camera';
import { partShape, snapshotBounds } from './geometry';
import { contextOf, partModel, pieceExtent } from './models';
import { solidsOf } from './models/clearance';
import { LIGHT, openingView } from './opening';
import { rehearse } from './rehearsal';
import { createRenderer, type PlantRenderer } from './renderer';

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const SIZES: ReadonlyArray<[number, number]> = [
  [480, 640],
  [720, 800],
  [1024, 768],
  [1280, 720],
  [1920, 1080],
];
const loadScene = (id: string): PlantSceneFile => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;

type V = readonly [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const rot = ([x, y, z, w]: Quat, [vx, vy, vz]: V): V => {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};

/** The eight corners of the box of every part view and of every item. */
function corners(snapshot: PlantSnapshot): Array<{ name: string; corners: V[] }> {
  const boxes = [
    ...snapshot.parts.map((p) => {
      const s = partShape(p);
      const size: V =
        s.shape === 'box'
          ? [...s.size]
          : s.shape === 'cylinder'
            ? [s.length, s.radius * 2, s.radius * 2]
            : [s.outerRadius * 2, s.height, s.outerRadius * 2];
      return { name: p.name, size, p: p.pose.p as V, q: p.pose.q };
    }),
    ...snapshot.items.map((i) => ({ name: i.id, size: [...i.size] as V, p: i.p as V, q: i.q })),
  ];
  return boxes.map((b) => {
    const out: V[] = [];
    for (const sx of [-0.5, 0.5])
      for (const sy of [-0.5, 0.5])
        for (const sz of [-0.5, 0.5]) {
          const c = rot(b.q, [b.size[0] * sx, b.size[1] * sy, b.size[2] * sz]);
          out.push([b.p[0] + c[0], b.p[1] + c[1], b.p[2] + c[2]]);
        }
    return { name: b.name, corners: out };
  });
}

/** The names of the boxes with a corner outside the frame of the camera `state` on a panel of `aspect`. */
function outside(state: CameraState, aspect: number, snapshot: PlantSnapshot): string[] {
  const { eye, r, u, f, shift } = viewAxes(state);
  const t = Math.tan((FOV_DEG * Math.PI) / 360);
  return corners(snapshot)
    .filter(({ corners: cs }) =>
      cs.some((c) => {
        const d = sub(c, eye as V);
        const z = dot(d, f);
        return z <= 0.1 || Math.abs(dot(d, r) / (z * t * aspect)) > 1 || Math.abs((dot(d, u) / z + shift) / t) > 1;
      }),
    )
    .map((b) => b.name);
}

/** The share of the width and of the height of the picture that the machine takes: its bodies as drawn, without light and paint. */
function share(state: CameraState, aspect: number, snapshot: PlantSnapshot): { width: number; height: number; middle: [number, number] } {
  const { eye, r, u, f, shift } = viewAxes(state);
  const t = Math.tan((FOV_DEG * Math.PI) / 360);
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const view of snapshot.parts)
    for (const piece of partModel(view, contextOf(view, snapshot.parts)) ?? []) {
      if (!piece.visible || LIGHT.test(piece.slot)) continue;
      const e = pieceExtent(piece);
      for (const sx of [-1, 1])
        for (const sy of [-1, 1])
          for (const sz of [-1, 1]) {
            const c = rot(view.pose.q, [piece.at[0] + sx * e[0], piece.at[1] + sy * e[1], piece.at[2] + sz * e[2]]);
            const d = sub([view.pose.p[0] + c[0], view.pose.p[1] + c[1], view.pose.p[2] + c[2]], eye);
            const z = dot(d, f);
            const [x, y] = [dot(d, r) / (z * t * aspect), (dot(d, u) / z + shift) / t];
            [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
          }
    }
  return { width: (x1 - x0) / 2, height: (y1 - y0) / 2, middle: [(x0 + x1) / 2, (y0 + y1) / 2] };
}

type DrawnNode = { userData?: { part?: string }; position: { x: number; y: number; z: number } };

/** Just enough of three for the renderer to run: it records the objects added to the world. */
function fakeThree() {
  class Vec {
    x = 0;
    y = 0;
    z = 0;
    set(x: number, y: number, z: number) {
      [this.x, this.y, this.z] = [x, y, z];
    }
  }
  class Obj {
    position = new Vec();
    scale = new Vec();
    visible = true;
    rotation = { x: 0 };
    quaternion = { set() {} };
    children: unknown[] = [];
    userData: Record<string, unknown> = {};
    add(...o: unknown[]) {
      this.children.push(...o);
    }
    remove(o: unknown) {
      this.children = this.children.filter((c) => c !== o);
    }
    lookAt() {}
  }
  class Color {
    constructor(public hex = 0) {}
    set(v: number) {
      this.hex = v;
    }
    copy(c: Color) {
      this.hex = c.hex;
      return this;
    }
  }
  class Material {
    color = new Color();
    emissive = new Color();
    dispose() {}
  }
  /** The geometries built and not yet disposed: what the renderer still holds on to. */
  const alive = new Set<unknown>();
  class Geometry {
    constructor() {
      alive.add(this);
    }
    dispose() {
      alive.delete(this);
    }
    rotateX() {}
    rotateY() {}
    rotateZ() {}
    translate() {}
    getAttribute() {
      return undefined;
    }
    setAttribute() {}
    setIndex() {}
    computeVertexNormals() {}
  }
  const worlds: Obj[] = [];
  const made = { meshes: 0 };
  class Mesh extends Obj {
    constructor(
      public geometry: unknown,
      public material: Material,
    ) {
      super();
      made.meshes += 1;
    }
  }
  const THREE_ = {
    Color,
    Scene: class extends Obj {
      background: Color | null = null;
      constructor() {
        super();
        worlds.push(this);
      }
    },
    PerspectiveCamera: class extends Obj {
      setViewOffset() {}
    },
    HemisphereLight: class extends Obj {
      color = new Color();
      groundColor = new Color();
    },
    Group: Obj,
    Fog: class {
      color = new Color();
    },
    DirectionalLight: class extends Obj {
      shadow = { mapSize: { set() {} } };
      target = new Obj();
    },
    Mesh,
    InstancedMesh: class extends Obj {
      instanceMatrix = { array: new Float32Array(16 * 512), setUsage() {}, needsUpdate: false };
      instanceColor = { needsUpdate: false };
      count = 0;
      constructor(
        public geometry: unknown,
        public material: Material,
      ) {
        super();
      }
      setColorAt() {}
      dispose() {}
    },
    PlaneGeometry: Geometry,
    BufferGeometry: Geometry,
    BufferAttribute: class {},
    TubeGeometry: Geometry,
    CatmullRomCurve3: class {},
    Vector3: Vec,
    BoxGeometry: Geometry,
    CylinderGeometry: Geometry,
    ExtrudeGeometry: Geometry,
    Shape: class {
      moveTo() {}
      lineTo() {}
    },
    MeshStandardMaterial: Material,
    MeshBasicMaterial: Material,
    DynamicDrawUsage: 0,
    WebGLRenderer: class {
      shadowMap = { enabled: false };
      setPixelRatio() {}
      setSize() {}
      dispose() {}
      render() {}
    },
  };
  return { THREE: THREE_ as unknown as typeof THREE, alive, made, worlds: worlds as unknown as Array<{ children: DrawnNode[] }> };
}

const frames: Array<(t: number) => void> = [];
const saved = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
beforeEach(() => {
  frames.length = 0;
  globalThis.requestAnimationFrame = ((cb: (t: number) => void) => frames.push(cb)) as unknown as typeof requestAnimationFrame;
  globalThis.cancelAnimationFrame = (() => {}) as typeof cancelAnimationFrame;
});
afterEach(() => {
  globalThis.requestAnimationFrame = saved.raf;
  globalThis.cancelAnimationFrame = saved.caf;
});
const runFrame = (t = 0): void => frames.shift()?.(t);

function build(scene: PlantSceneFile) {
  const f = fakeThree();
  const canvas = { width: 1280, height: 720, getContext: () => ({}), addEventListener() {}, removeEventListener() {} };
  const r = createRenderer(canvas as unknown as HTMLCanvasElement, scene, { quality: 'low' }, f.THREE);
  if ('unavailable' in r) throw new Error(r.unavailable);
  return { ...f, r: r as PlantRenderer };
}

/** The snapshot of a shipped scene as its real core publishes it at the start. */
async function snapshotOf(scene: PlantSceneFile): Promise<PlantSnapshot> {
  const { createPlantCore } = await import('../core/plantCore');
  const core = await createPlantCore(scene);
  try {
    return core.snapshot();
  } finally {
    core.dispose();
  }
}

describe('the first view fits the whole scene (VIS-002)', () => {
  it('VIS-002 the first view fits the whole scene in the 21 shipped scenes, from 480×640 to 1920×1080', async () => {
    expect(IDS.length).toBe(21);
    const cut: string[] = [];
    for (const id of IDS) {
      const scene = loadScene(id);
      const snapshot = await snapshotOf(scene);
      const { r } = build(scene);
      r.setSnapshot(snapshot);
      for (const [w, h] of SIZES) {
        r.resize(w, h);
        const names = outside(r.cameraState(), w / h, snapshot);
        if (names.length > 0) cut.push(`${id} ${w}x${h}: ${names.slice(0, 3).join(', ')}`);
      }
      r.dispose();
    }
    expect(cut).toEqual([]);
  }, 120_000);

  // The view is fitted to the scene at rest, which has no goods yet: a box on the far belt of merge-lines stood out of the picture.
  it('VIS-002 the goods that the belts carry are in the first view too, at the five sizes, in the 21 scenes', async () => {
    const { createPlantCore } = await import('../core/plantCore');
    const cut = new Map<string, number>();
    let carried = 0;
    for (const id of IDS) {
      const scene = loadScene(id);
      const core = await createPlantCore(scene);
      const { r } = build(scene);
      r.setSnapshot(core.snapshot());
      const cameras = SIZES.map(([w, h]) => {
        r.resize(w, h);
        return { size: `${w}x${h}`, aspect: w / h, state: r.cameraState() };
      });
      const commands = (end: string) => core.signals.filter((s) => s.direction === 'command' && s.name.endsWith(end)).map((s) => s.name);
      core.apply(Object.fromEntries(commands('.run').map((name) => [name, true])));
      for (let ms = 0; ms < 20_000; ms += 250) {
        core.apply(Object.fromEntries(commands('.emit').map((name) => [name, ms % 3000 === 0])));
        core.advance(250);
        const now = core.snapshot();
        // What the belts carry: an item that ran off the last one is on its way to the floor.
        const items = now.items.filter(({ p, size }) =>
          now.parts.some(
            ({ part, pose }) =>
              part === 'belt' &&
              Math.abs(rot([-pose.q[0], -pose.q[1], -pose.q[2], pose.q[3]], sub(p, pose.p))[0]) <= pose.size[0] / 2 &&
              Math.abs(rot([-pose.q[0], -pose.q[1], -pose.q[2], pose.q[3]], sub(p, pose.p))[2]) <= pose.size[2] / 2 &&
              Math.abs(p[1] - size[1] / 2 - pose.p[1] - pose.size[1] / 2) < 0.03,
          ),
        );
        carried += items.length;
        for (const { size, aspect, state } of cameras) {
          const out = outside(state, aspect, { ...now, parts: [], items }).length;
          if (out > 0) cut.set(`${id} ${size}`, (cut.get(`${id} ${size}`) ?? 0) + out);
        }
      }
      r.dispose();
      core.dispose();
    }
    expect(carried).toBeGreaterThan(1000);
    expect([...cut]).toEqual([]);
  }, 180_000);

  it('PL-05 the machine takes 75 % of the width or of the height of the first view or more, in its middle, in the 21 scenes', async () => {
    const small: string[] = [];
    for (const id of IDS) {
      const scene = loadScene(id);
      const snapshot = await snapshotOf(scene);
      const { r } = build(scene);
      r.setSnapshot(snapshot);
      for (const [w, h] of SIZES) {
        r.resize(w, h);
        const { width, height, middle } = share(r.cameraState(), w / h, snapshot);
        if (Math.max(width, height) >= 0.75 && Math.hypot(...middle) <= 0.15) continue;
        const [across, down, x, y] = [width, height, ...middle].map((v) => (v * 100).toFixed(0));
        small.push(`${id} ${w}x${h}: ${across} % x ${down} %, off the middle by ${x} and ${y} %`);
      }
      r.dispose();
    }
    expect(small).toEqual([]);
  }, 120_000);

  // It kept the direction of the scene's first preset, raised so that no empty horizon showed: from the front and from above, where
  // boxes hid the button and the sensors (plant-look-2 T5). The view computes it now, and behind the scene there is a hall.
  it('VIS-002 PL-05 the first view is the computed opening view, and choosing the first preset opens the same one again', async () => {
    // With the room of the goods in the choice, weight-sorting opened from behind, its button hidden by the first box.
    for (const id of ['stacker-crane-warehouse', 'three-level-lifts', 'belt-to-sensor', 'weight-sorting', 'latch-two-sensors']) {
      const scene = loadScene(id);
      const snapshot = await snapshotOf(scene);
      const { r } = build(scene);
      r.setSnapshot(snapshot);
      r.resize(1280, 720);
      const opened = r.cameraState();
      const expected = openingView(snapshot, snapshotBounds(snapshot)!, 1280 / 720, scene.cameras[0]);
      expect([opened.azimuthDeg, opened.polarDeg]).toEqual([expected.azimuthDeg, expected.polarDeg]);
      // Choosing the first preset again opens the same raised view; another preset keeps its authored framing.
      r.setCameraAnimation?.(false);
      r.orbit(20, 0);
      r.setCameraPreset(scene.cameras[0]!.name);
      expect(r.cameraState().polarDeg).toBeCloseTo(opened.polarDeg, 6);
      if (scene.cameras[1]) {
        r.setCameraPreset(scene.cameras[1].name);
        expect(r.cameraState().polarDeg).toBeCloseTo(cameraFromPreset(scene.cameras[1]).polarDeg, 6);
      }
      r.dispose();
    }
  }, 120_000);

  it('VIS-002 the renderer tells the choice of the view where the crates are filled: lift-stacking looks into the raised one', async () => {
    const scene = loadScene('lift-stacking');
    const rest = rehearse(scene)!;
    const bounds = snapshotBounds(rest)!;
    const { r } = build(scene);
    r.setSnapshot(await snapshotOf(scene));
    r.resize(1280, 720);
    const angles = ({ azimuthDeg, polarDeg }: CameraState) => [azimuthDeg, polarDeg];
    const without = openingView({ ...rest, crates: [] }, bounds, 1280 / 720, scene.cameras[0]);
    expect(angles(r.cameraState())).toEqual(angles(openingView(rest, bounds, 1280 / 720, scene.cameras[0])));
    expect(angles(r.cameraState())).not.toEqual(angles(without)); // else this says nothing
    r.dispose();
  }, 60_000);

  it('VIS-002 a resize refits while the person has not moved the camera, and leaves it alone after an orbit', async () => {
    const scene = loadScene('merge-lines');
    const snapshot = await snapshotOf(scene);
    const { r } = build(scene);
    r.setSnapshot(snapshot);
    r.resize(1920, 1080);
    const wide = r.cameraState();
    r.resize(480, 640);
    expect(r.cameraState().distance).toBeGreaterThan(wide.distance);
    expect(outside(r.cameraState(), 480 / 640, snapshot)).toEqual([]);
    r.orbit(10, 0);
    const moved = r.cameraState();
    r.resize(1920, 1080);
    expect(r.cameraState()).toEqual(moved);
    r.dispose();
  });

  it('VIS-002 Fit scene refits from the current viewing direction and a resize refits again after it', async () => {
    const scene = loadScene('merge-lines');
    const snapshot = await snapshotOf(scene);
    const { r } = build(scene);
    r.setCameraAnimation?.(false);
    r.setSnapshot(snapshot);
    r.resize(1280, 720);
    r.orbit(40, 10);
    r.zoom(4);
    r.pan(5, 5);
    const before = r.cameraState();
    expect(outside(before, 1280 / 720, snapshot).length).toBeGreaterThan(0);
    r.fitScene?.();
    runFrame();
    const after = r.cameraState();
    expect(after.azimuthDeg).toBeCloseTo(before.azimuthDeg, 6);
    expect(after.polarDeg).toBeCloseTo(before.polarDeg, 6);
    expect(outside(after, 1280 / 720, snapshot)).toEqual([]);
    r.resize(480, 640);
    expect(outside(r.cameraState(), 480 / 640, snapshot)).toEqual([]);
    r.dispose();
  });

  it('VIS-002 another named preset keeps its authored framing, with and without a resize', async () => {
    const scene = loadScene('three-level-lifts');
    expect(scene.cameras.length).toBeGreaterThan(1);
    const snapshot = await snapshotOf(scene);
    const { r } = build(scene);
    r.setCameraAnimation?.(false);
    r.setSnapshot(snapshot);
    const other = scene.cameras[1]!;
    r.setCameraPreset(other.name);
    runFrame();
    expect(r.cameraState()).toEqual(cameraFromPreset(other));
    r.resize(480, 640);
    expect(r.cameraState()).toEqual(cameraFromPreset(other));
    r.dispose();
  });
});

describe('a part is drawn once (VIS-003)', () => {
  /** World positions of the meshes drawn for a part view. */
  const drawn = (world: { children: DrawnNode[] }) =>
    world.children.filter((c) => c.userData?.part).map((c) => [c.position.x, c.position.y, c.position.z] as V);
  const same = (a: V, b: V) => Math.hypot(...sub(a, b)) < 1e-4;

  for (const id of ['layer-palletizer', 'three-axis-palletizing', 'latch-two-sensors']) {
    it(`VIS-003 ${id}: no part view is drawn on top of an item with the same pose`, async () => {
      const scene = loadScene(id);
      const snapshot = await snapshotOf(scene);
      const twins = snapshot.parts.filter((p) => snapshot.items.some((i) => i.id === p.id && same(i.p as V, p.pose.p as V)));
      expect(twins.length).toBeGreaterThan(0); // the scene really has one
      const { r, worlds } = build(scene);
      r.setSnapshot(snapshot);
      const parts = drawn(worlds[0]!);
      const doubled = parts.filter((p) => snapshot.items.some((i) => same(i.p as V, p)));
      expect(doubled.length).toBe(0);
      expect(parts.length).toBe(snapshot.parts.length - twins.length);
      r.dispose();
    });
  }
});

describe('the geometry the renderer holds does not grow with the steps (memory growth, three-axis-palletizing)', () => {
  /** Steps the real core with the gantry axes sweeping, drawing each step; returns the live geometries at each mark. */
  async function liveGeometries(marks: number[]): Promise<{ alive: number[]; limit: number }> {
    const { createPlantCore } = await import('../core/plantCore');
    const scene = loadScene('three-axis-palletizing');
    const core = await createPlantCore(scene);
    const { r, alive, made } = build(scene);
    const out: number[] = [];
    for (let step = 1; step <= marks[marks.length - 1]!; step++) {
      // The three axes sweep their strokes at three different rates, so the gantry is never twice at the same place.
      core.apply({
        'Gantry1.xSet': 0.8 + 0.8 * Math.sin(step / 97),
        'Gantry1.ySet': 0.6 + 0.6 * Math.sin(step / 61),
        'Gantry1.zSet': 0.6 + 0.6 * Math.sin(step / 43),
        'Belt1.run': true,
        'Emitter1.emit': step % 300 < 5,
      });
      core.advance(10);
      r.setSnapshot(core.snapshot());
      if (marks.includes(step)) out.push(alive.size);
    }
    r.dispose();
    core.dispose();
    // Every cache entry is held by a mesh, so no more geometries than meshes (and a few shared ones: unit box, floor) can be alive.
    return { alive: out, limit: made.meshes + 8 };
  }

  it('after 2,000 and after 20,000 steps the renderer holds no more geometries than it has meshes', async () => {
    const { alive, limit } = await liveGeometries([2000, 20000]);
    console.log(`geometry cache entries: ${alive[0]} at 2000 steps, ${alive[1]} at 20000 steps (limit ${limit})`);
    expect(Math.max(...alive)).toBeLessThanOrEqual(limit);
  }, 600_000);
});

describe('the opening view of colour-separation shows its sensors (owner decision 39)', () => {
  type Box = { c: Vec3; inv: Quat; half: Vec3; slot: string; role: string; part: string };
  const mul = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
  const turn = ([x, y, z, w]: Quat, [vx, vy, vz]: Vec3): Vec3 => {
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
  };
  /** Not a body: the light of a sensor, and where it falls. A name plate is one. */
  const SHINES = /^(beam|dash|spot)/;
  /** The bodies of the parts as the view draws them for who looks from `eye`: with their cables, their plates and what holds them. */
  const boxesOf = (views: readonly PartView[], parts: readonly PartView[], eye: Vec3): Box[] =>
    views.flatMap((view) => {
      const pq = view.pose.q as unknown as Quat;
      return (partModel(view, { ...contextOf(view, parts), eye }) ?? [])
        .filter((piece) => piece.visible && !SHINES.test(piece.slot))
        .flatMap((piece): Box[] => {
          const { slot, role } = piece;
          // A cable is measured along its run: the box round all of it holds what it only goes past.
          if (piece.shape.kind === 'tube')
            return solidsOf(view, [piece]).map(({ min, max }) => ({
              c: min.map((v, k) => (v + max[k]!) / 2) as unknown as Vec3,
              inv: [0, 0, 0, 1],
              half: min.map((v, k) => (max[k]! - v) / 2) as unknown as Vec3,
              slot,
              role,
              part: view.id,
            }));
          const q = mul(pq, piece.q ?? [0, Math.sin(piece.yaw / 2), 0, Math.cos(piece.yaw / 2)]);
          const at = turn(pq, piece.at);
          return [
            {
              c: [at[0] + view.pose.p[0], at[1] + view.pose.p[1], at[2] + view.pose.p[2]],
              inv: [-q[0], -q[1], -q[2], q[3]],
              half: pieceExtent({ ...piece, q: undefined, yaw: 0 }),
              slot,
              role,
              part: view.id,
            },
          ];
        });
    });
  const gridPoints = (b: Box, n = 9): Vec3[] => {
    const q: Quat = [-b.inv[0], -b.inv[1], -b.inv[2], b.inv[3]];
    const out: Vec3[] = [];
    for (let ix = 0; ix < n; ix++)
      for (let iy = 0; iy < n; iy++)
        for (let iz = 0; iz < n; iz++) {
          if (ix !== 0 && ix !== n - 1 && iy !== 0 && iy !== n - 1 && iz !== 0 && iz !== n - 1) continue;
          const local: Vec3 = [
            (ix / (n - 1) - 0.5) * 2 * b.half[0],
            (iy / (n - 1) - 0.5) * 2 * b.half[1],
            (iz / (n - 1) - 0.5) * 2 * b.half[2],
          ];
          const r = turn(q, local);
          out.push([b.c[0] + r[0], b.c[1] + r[1], b.c[2] + r[2]]);
        }
    return out;
  };
  const aabb = (b: Box): { min: Vec3; max: Vec3 } => {
    const q: Quat = [-b.inv[0], -b.inv[1], -b.inv[2], b.inv[3]];
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const sx of [-1, 1])
      for (const sy of [-1, 1])
        for (const sz of [-1, 1]) {
          const r = turn(q, [sx * b.half[0], sy * b.half[1], sz * b.half[2]]);
          for (let k = 0; k < 3; k++) {
            min[k] = Math.min(min[k]!, b.c[k] + r[k]);
            max[k] = Math.max(max[k]!, b.c[k] + r[k]);
          }
        }
    return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
  };
  const overlaps = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }): boolean =>
    [0, 1, 2].every((k) => a.min[k]! < b.max[k]! - 1e-9 && b.min[k]! < a.max[k]! - 1e-9);
  const blocks = (b: Box, from: Vec3, target: Vec3, end = 0.999999): boolean => {
    const d: Vec3 = [target[0] - from[0], target[1] - from[1], target[2] - from[2]];
    const o = turn(b.inv, [from[0] - b.c[0], from[1] - b.c[1], from[2] - b.c[2]]);
    const ld = turn(b.inv, d);
    let t0 = 0;
    let t1 = end;
    for (let k = 0; k < 3; k++) {
      const inv = 1 / ld[k]!;
      let lo = (-b.half[k]! - o[k]!) * inv;
      let hi = (b.half[k]! - o[k]!) * inv;
      if (lo > hi) [lo, hi] = [hi, lo];
      t0 = Math.max(t0, lo);
      t1 = Math.min(t1, hi);
      if (t0 > t1) return false;
    }
    return t0 <= t1;
  };

  it('shows at least 95% of a grid over each sensor housing and lens, 12x12 pixels, and nothing touches or blocks a box', async () => {
    const scene = loadScene('colour-separation');
    const snapshot = await snapshotOf(scene);
    const { r } = build(scene);
    r.setSnapshot(snapshot);
    r.resize(1280, 720);
    const camera = r.cameraState();
    const eye = cameraPosition(camera);
    const from: Vec3 = [eye[0] - camera.target[0], 0, eye[2] - camera.target[2]]; // the way to who looks, as the renderer tells the models
    r.dispose();

    const [wx, wy, wz] = WORKPIECE_SIZE;
    const top = scene.parts.find((p) => p.id === 'infeed')!.position[1];
    const boxAtStop: Box = {
      c: [-0.425, top + wy / 2, 0],
      inv: [0, 0, 0, 1],
      half: [wx / 2, wy / 2, wz / 2],
      slot: 'box',
      role: 'item',
      part: 'box-at-stop',
    };
    const nextBox: Box = { ...boxAtStop, c: [boxAtStop.c[0] - wx, boxAtStop.c[1], 0], part: 'next-box' };

    const pusherPart = scene.parts.find((p) => p.id === 'pusher')!;
    const cfg = pusherPart.config as { strokeM?: number; widthM?: number; heightM?: number };
    const [stroke, width, height] = [cfg.strokeM ?? 0.6, cfg.widthM ?? 0.4, cfg.heightM ?? 0.25];
    const rad = (pusherPart.rotationYDeg * Math.PI) / 180;
    const pusherAt = (fraction: number): PartView => ({
      id: pusherPart.id,
      part: 'pusher',
      name: pusherPart.name,
      pose: {
        id: pusherPart.id,
        part: 'pusher',
        kind: 'box',
        size: [width, height, 0.05],
        p: [
          pusherPart.position[0] + fraction * stroke * Math.sin(rad),
          pusherPart.position[1] + 0.005 + height / 2,
          pusherPart.position[2] + fraction * stroke * Math.cos(rad),
        ],
        q: [0, Math.sin(rad / 2), 0, Math.cos(rad / 2)],
      },
      state: { fraction, text: 'running', stuck: false },
      signals: {},
    });
    const fractions = Array.from({ length: 101 }, (_, i) => i / 100);
    const pusherBoxes = fractions.map((f) => boxesOf([pusherAt(f)], snapshot.parts, from));
    const sensors = snapshot.parts.filter((p) => p.id === 'eye' || p.id === 'colour');
    expect(sensors).toHaveLength(2);

    // The projection of the opening camera, as in `outside` above.
    const { r: right, u: up, f: fw, shift } = viewAxes(camera);
    const tan = Math.tan((FOV_DEG * Math.PI) / 360);
    const project = (p: Vec3): [number, number] => {
      const d = sub(p, eye);
      const z = dot(d, fw);
      return [((dot(d, right) / (z * tan * (1280 / 720))) * 0.5 + 0.5) * 1280, (0.5 - ((dot(d, up) / z + shift) / tan) * 0.5) * 720];
    };
    const screenSize = (boxes: readonly Box[]): [number, number] => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const b of boxes) {
        const q: Quat = [-b.inv[0], -b.inv[1], -b.inv[2], b.inv[3]];
        for (const sx of [-1, 1])
          for (const sy of [-1, 1])
            for (const sz of [-1, 1]) {
              const r = turn(q, [sx * b.half[0], sy * b.half[1], sz * b.half[2]]);
              const [px, py] = project([b.c[0] + r[0], b.c[1] + r[1], b.c[2] + r[2]]);
              xs.push(px);
              ys.push(py);
            }
      }
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };

    const blockedBoxes = (sensorId: string, targets: readonly Box[]): { seen: number; total: number } => {
      const otherParts = snapshot.parts.filter((p) => p.id !== sensorId && p.id !== 'pusher');
      const staticBoxes = boxesOf(otherParts, snapshot.parts, from);
      let seen = 0;
      let total = 0;
      for (const target of targets) {
        for (const point of gridPoints(target)) {
          total++;
          const blocked =
            staticBoxes.some((b) => blocks(b, eye, point)) ||
            pusherBoxes.some((at) => at.some((b) => blocks(b, eye, point))) ||
            blocks(boxAtStop, eye, point);
          if (!blocked) seen++;
        }
      }
      return { seen, total };
    };

    for (const sensor of sensors) {
      const solid = boxesOf([sensor], snapshot.parts, from);
      const housing = solid.filter((b) => b.role === 'housing');
      const lens = solid.filter((b) => b.role === 'lens');
      const housingLens = [...housing, ...lens];
      expect(housing.length).toBeGreaterThan(0);
      expect(lens.length).toBeGreaterThan(0);

      const { seen, total } = blockedBoxes(sensor.id, housingLens);
      expect({ sensor: sensor.name, share: seen / total >= 0.95 }).toEqual({ sensor: sensor.name, share: true });
      const [pw, ph] = screenSize(housing);
      expect({ sensor: sensor.name, width: pw >= 12, height: ph >= 12 }).toEqual({ sensor: sensor.name, width: true, height: true });

      for (let fi = 0; fi < fractions.length; fi++) {
        for (const b of solid) {
          const bb = aabb(b);
          for (const p of pusherBoxes[fi]!) {
            expect({ at: `${sensor.name} ${b.slot} vs pusher ${p.slot}`, touch: overlaps(bb, aabb(p)) }).toEqual({
              at: `${sensor.name} ${b.slot} vs pusher ${p.slot}`,
              touch: false,
            });
          }
        }
      }
      const others = snapshot.parts.filter((p) => p.id !== sensor.id && p.id !== 'pusher');
      const otherBoxes = boxesOf(others, snapshot.parts, from);
      for (const b of solid) {
        const bb = aabb(b);
        for (const o of otherBoxes) {
          expect({ at: `${sensor.name} ${b.slot} vs ${o.part} ${o.slot}`, touch: overlaps(bb, aabb(o)) }).toEqual({
            at: `${sensor.name} ${b.slot} vs ${o.part} ${o.slot}`,
            touch: false,
          });
        }
        expect({ at: `${sensor.name} ${b.slot} vs box at stop`, touch: overlaps(bb, aabb(boxAtStop)) }).toEqual({
          at: `${sensor.name} ${b.slot} vs box at stop`,
          touch: false,
        });
        expect({ at: `${sensor.name} ${b.slot} vs next box`, touch: overlaps(bb, aabb(nextBox)) }).toEqual({
          at: `${sensor.name} ${b.slot} vs next box`,
          touch: false,
        });
      }
    }

    // The colour sensor reads the box at the stop, not the next one waiting directly behind it.
    const colour = sensors.find((p) => p.id === 'colour')!;
    const colourPart = scene.parts.find((p) => p.id === 'colour')!;
    const range = Number(colourPart.config.rangeM ?? 0.5);
    const q = colour.pose.q as unknown as Quat;
    const face = colour.pose.p;
    const along = turn(q, [range, 0, 0]);
    const beamTo: Vec3 = [face[0] + along[0], face[1] + along[1], face[2] + along[2]];
    expect(blocks(boxAtStop, face, beamTo, 1)).toBe(true);
    expect(blocks(nextBox, face, beamTo, 1)).toBe(false);

    // The pushed box path (x -0.57 to -0.27) stays 20 mm clear of the sensors.
    const red = scene.parts.find((p) => p.id === 'red-bin')!;
    const sidePath = { min: [-0.57, top, -wz / 2] as Vec3, max: [-0.27, top + wy, red.position[2] + 0.2] as Vec3 };
    const swollen = {
      min: [sidePath.min[0] - 0.02, sidePath.min[1] - 0.02, sidePath.min[2] - 0.02] as Vec3,
      max: [sidePath.max[0] + 0.02, sidePath.max[1] + 0.02, sidePath.max[2] + 0.02] as Vec3,
    };
    for (const sensor of sensors) {
      const solid = boxesOf([sensor], snapshot.parts, from);
      for (const b of solid) {
        expect({ at: `${sensor.name} ${b.slot} clear of box path`, hit: overlaps(aabb(b), swollen) }).toEqual({
          at: `${sensor.name} ${b.slot} clear of box path`,
          hit: false,
        });
      }
    }
  }, 240_000);
});
