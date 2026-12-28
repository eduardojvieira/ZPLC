/**
 * The first view of a scene shows all of it, in a panel of any size (VIS-002), and a part is drawn once (VIS-003). The renderer
 * is the real one with a fake three, fed the real snapshots of the 21 shipped scenes; the projection below is the test's own
 * oracle (the vertical field of view is three's 45 degrees), not the code under test.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as THREE from 'three';
import type { PartView, PlantSceneFile, PlantSnapshot, Quat, ScenePart, Vec3 } from '../contracts';
import { WORKPIECE_SIZE } from '../core/parts/items';
import '../core/plantCore'; // registers the shipped parts before the catalogue is read
import { cameraFromPreset, cameraPosition, FIRST_VIEW_POLAR_MAX_DEG, FOV_DEG, type CameraState } from './camera';
import { partShape } from './geometry';
import { partModel } from './models/index';
import { sensorMount } from './models/sensors';
import type { Piece } from './models/shared';
import { createRenderer, type PlantRenderer } from './renderer';

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const SIZES: ReadonlyArray<[number, number]> = [
  [480, 640],
  [720, 800],
  [1280, 720],
  [1920, 1080],
];
const loadScene = (id: string): PlantSceneFile => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;

type V = [number, number, number];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};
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
  const eye = cameraPosition(state) as V;
  const f = norm(sub(state.target as V, eye));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const t = Math.tan((45 * Math.PI) / 360);
  return corners(snapshot)
    .filter(({ corners: cs }) =>
      cs.some((c) => {
        const d = sub(c, eye);
        const z = dot(d, f);
        return z <= 0.1 || Math.abs(dot(d, r) / (z * t * aspect)) > 1 || Math.abs(dot(d, u) / (z * t)) > 1;
      }),
    )
    .map((b) => b.name);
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
      aspect = 1;
      updateProjectionMatrix() {}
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
    BoxGeometry: Geometry,
    CylinderGeometry: Geometry,
    ExtrudeGeometry: Geometry,
    Shape: class {
      moveTo() {}
      lineTo() {}
    },
    MeshStandardMaterial: Material,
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
  it('VIS-002 the first view fits the whole scene at 480×640, 720×800, 1280×720 and 1920×1080, for the 21 shipped scenes', async () => {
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

  it('VIS-002 the first view keeps the direction of the first camera preset of the scene', async () => {
    for (const id of ['belt-to-sensor', 'merge-lines', 'stacker-crane-warehouse']) {
      const scene = loadScene(id);
      const authored = cameraFromPreset(scene.cameras[0]!);
      const { r } = build(scene);
      r.setSnapshot(await snapshotOf(scene));
      r.resize(720, 800);
      expect(r.cameraState().azimuthDeg).toBeCloseTo(authored.azimuthDeg, 6);
      expect(r.cameraState().polarDeg).toBeCloseTo(Math.min(authored.polarDeg, FIRST_VIEW_POLAR_MAX_DEG), 6);
      r.dispose();
    }
  });

  it('VIS-002 S3-10 a first preset that looks lower than the horizon allows opens raised to it; a higher one is kept', async () => {
    for (const id of ['stacker-crane-warehouse', 'three-level-lifts', 'belt-to-sensor']) {
      const scene = loadScene(id);
      const authored = cameraFromPreset(scene.cameras[0]!);
      const { r } = build(scene);
      r.setSnapshot(await snapshotOf(scene));
      r.resize(1280, 720);
      const opened = r.cameraState();
      // The top edge of the picture stays at or below the horizon.
      expect(opened.polarDeg + 45 / 2).toBeLessThanOrEqual(90 + 1e-9);
      if (authored.polarDeg > FIRST_VIEW_POLAR_MAX_DEG) expect(opened.polarDeg).toBeCloseTo(FIRST_VIEW_POLAR_MAX_DEG, 9);
      else expect(opened.polarDeg).toBeCloseTo(authored.polarDeg, 6);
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
  });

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
  const ownHalf = (p: Piece): Vec3 => {
    const s = p.shape;
    if (s.kind === 'box') return [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2];
    const [a, b] =
      s.kind === 'cylinder'
        ? [s.radius, s.radius]
        : [Math.max(...s.section.map((q) => Math.abs(q[0]))), Math.max(...s.section.map((q) => Math.abs(q[1])))];
    const along = s.length / 2;
    return s.axis === 'x' ? [along, b, a] : s.axis === 'y' ? [a, along, b] : [a, b, along];
  };
  const boxesOf = (views: readonly PartView[], parts: readonly PartView[], scenePart?: ScenePart): Box[] => {
    const out: Box[] = [];
    for (const view of views) {
      const pq = view.pose.q as unknown as Quat;
      const context = { travel: 0, mount: sensorMount(view, parts), ...(scenePart ? { scenePart } : {}) };
      for (const piece of partModel(view, context) ?? []) {
        if (!piece.visible) continue;
        const own: Quat = piece.q ?? [0, Math.sin(piece.yaw / 2), 0, Math.cos(piece.yaw / 2)];
        const q = mul(pq, own);
        const at = turn(pq, piece.at);
        out.push({
          c: [at[0] + view.pose.p[0], at[1] + view.pose.p[1], at[2] + view.pose.p[2]],
          inv: [-q[0], -q[1], -q[2], q[3]],
          half: ownHalf(piece),
          slot: piece.slot,
          role: piece.role,
          part: view.id,
        });
      }
    }
    return out;
  };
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
    const eye = cameraPosition(camera) as Vec3;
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
    const pusherBoxes = fractions.map((f) => boxesOf([pusherAt(f)], snapshot.parts, pusherPart));
    const sensors = snapshot.parts.filter((p) => p.id === 'eye' || p.id === 'colour');
    expect(sensors).toHaveLength(2);

    // Opening camera projection, as framing.test.ts's own projection: 45 degrees vertical at 1280x720.
    const focus: Vec3 = [camera.target[0] - eye[0], camera.target[1] - eye[1], camera.target[2] - eye[2]];
    const fl = Math.hypot(...focus);
    const fw: Vec3 = [focus[0] / fl, focus[1] / fl, focus[2] / fl];
    const rl = Math.hypot(fw[2], fw[0]);
    const right: Vec3 = [-fw[2] / rl, 0, fw[0] / rl];
    const up: Vec3 = [right[1] * fw[2] - right[2] * fw[1], right[2] * fw[0] - right[0] * fw[2], right[0] * fw[1] - right[1] * fw[0]];
    const tanV = Math.tan((FOV_DEG * Math.PI) / 360);
    const tanH = tanV * (1280 / 720);
    const project = (p: Vec3): [number, number] => {
      const d: Vec3 = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
      const z = d[0] * fw[0] + d[1] * fw[1] + d[2] * fw[2];
      const x = d[0] * right[0] + d[1] * right[1] + d[2] * right[2];
      const y = d[0] * up[0] + d[1] * up[1] + d[2] * up[2];
      return [((x / (z * tanH)) * 0.5 + 0.5) * 1280, (0.5 - (y / (z * tanV)) * 0.5) * 720];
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
      const staticBoxes = boxesOf(otherParts, snapshot.parts);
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
      const parts = boxesOf([sensor], snapshot.parts);
      const solid = parts.filter((b) => b.role !== 'beam' && !b.slot.startsWith('dash'));
      const housing = parts.filter((b) => b.role === 'housing');
      const housingLens = parts.filter((b) => b.role === 'housing' || b.role === 'lens');
      expect(housing.length).toBeGreaterThan(0);
      expect(housingLens.length).toBeGreaterThan(0);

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
      const otherBoxes = boxesOf(others, snapshot.parts);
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
    const from: Vec3 = [colour.pose.p[0], colour.pose.p[1], colour.pose.p[2]];
    const along = turn(q, [range, 0, 0]);
    const beamTo: Vec3 = [from[0] + along[0], from[1] + along[1], from[2] + along[2]];
    expect(blocks(boxAtStop, from, beamTo, 1)).toBe(true);
    expect(blocks(nextBox, from, beamTo, 1)).toBe(false);

    // The pushed box path (x -0.57 to -0.27) stays 20 mm clear of the sensors.
    const red = scene.parts.find((p) => p.id === 'red-bin')!;
    const sidePath = { min: [-0.57, top, -wz / 2] as Vec3, max: [-0.27, top + wy, red.position[2] + 0.2] as Vec3 };
    const swollen = {
      min: [sidePath.min[0] - 0.02, sidePath.min[1] - 0.02, sidePath.min[2] - 0.02] as Vec3,
      max: [sidePath.max[0] + 0.02, sidePath.max[1] + 0.02, sidePath.max[2] + 0.02] as Vec3,
    };
    for (const sensor of sensors) {
      const solid = boxesOf([sensor], snapshot.parts).filter((b) => b.role !== 'beam' && !b.slot.startsWith('dash'));
      for (const b of solid) {
        expect({ at: `${sensor.name} ${b.slot} clear of box path`, hit: overlaps(aabb(b), swollen) }).toEqual({
          at: `${sensor.name} ${b.slot} clear of box path`,
          hit: false,
        });
      }
    }
  }, 240_000);
});
