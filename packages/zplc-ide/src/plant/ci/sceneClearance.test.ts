import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileSingleFileWithTask } from '../../compiler';
import { createNativeScenarioSession } from '../../cli/nativeScenarioRuntime';
import { itNative } from '../../cli/nativeRuntimeGuard';
import { validatePlantMap, type PlantMapV2 } from '../../plants/plantMap';
import { compileScenario, runScenario } from '../../test-engine';
import type { BodyPose, PartView, PlantSceneFile, PlantSnapshot, Quat, Vec3 } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { parseScene } from '../core/scene';
import { partModel, sensorMount } from '../view/models/index';
import type { Piece } from '../view/models/shared';

const SCENE_DIR = join(import.meta.dir, '../../../plant-scenes/three-axis-palletizing');
const scene = (): PlantSceneFile => {
  const parsed = parseScene(readFileSync(join(SCENE_DIR, 'scene.json'), 'utf8'));
  if ('problems' in parsed) throw new Error(parsed.problems.map((p) => `${p.path}: ${p.message}`).join('; '));
  return parsed.scene;
};
const map = (): PlantMapV2 => {
  const value = JSON.parse(readFileSync(join(SCENE_DIR, 'plant-map.json'), 'utf8')) as unknown;
  const problems = validatePlantMap(value);
  if (problems.length > 0 || (value as { schemaVersion?: number }).schemaVersion !== 2) throw new Error(problems.join('; '));
  return value as PlantMapV2;
};

type Obb = { c: Vec3; r: [Vec3, Vec3, Vec3]; h: Vec3; name: string };
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const turn = ([x, y, z, w]: Quat, [vx, vy, vz]: Vec3): Vec3 => {
  const tx = 2 * (y * vz - z * vy);
  const ty = 2 * (z * vx - x * vz);
  const tz = 2 * (x * vy - y * vx);
  return [vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx)];
};
const yawQuat = (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
const mul = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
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
const boxOf = (c: Vec3, q: Quat, h: Vec3, name: string): Obb => ({
  c,
  r: [turn(q, [1, 0, 0]), turn(q, [0, 1, 0]), turn(q, [0, 0, 1])],
  h,
  name,
});
const viewBoxes = (view: PartView, parts: readonly PartView[]): Obb[] => {
  const pieces = partModel(view, { travel: 0, mount: sensorMount(view, parts) }) ?? [];
  const out: Obb[] = [];
  for (const p of pieces) {
    if (!p.visible) continue;
    const q = mul(view.pose.q, p.q ?? yawQuat(p.yaw));
    out.push(boxOf(add(view.pose.p, turn(view.pose.q, p.at)), q, ownHalf(p), `${view.name}:${p.slot}`));
  }
  return out;
};
const itemBoxes = (items: readonly BodyPose[]): Obb[] =>
  items.map((i) => boxOf(i.p, i.q, [i.size[0] / 2, i.size[1] / 2, i.size[2] / 2], i.id));

const overlap = (a: Obb, b: Obb): boolean => {
  const d = sub(b.c, a.c);
  const axes: Vec3[] = [...a.r, ...b.r];
  for (const x of a.r) for (const y of b.r) {
    const c = cross(x, y);
    if (Math.hypot(c[0], c[1], c[2]) > 1e-6) axes.push(c);
  }
  for (const raw of axes) {
    const l = Math.hypot(raw[0], raw[1], raw[2]);
    if (l <= 1e-9) continue;
    const axis: Vec3 = [raw[0] / l, raw[1] / l, raw[2] / l];
    let ra = 0;
    let rb = 0;
    for (let i = 0; i < 3; i++) {
      ra += Math.abs(dot(a.r[i]!, axis)) * a.h[i]!;
      rb += Math.abs(dot(b.r[i]!, axis)) * b.h[i]!;
    }
    if (Math.abs(dot(d, axis)) >= ra + rb - 1e-6) return false;
  }
  return true;
};
const aabb = (o: Obb): { min: Vec3; max: Vec3 } => {
  const e = [0, 0, 0];
  for (let i = 0; i < 3; i++)
    for (let k = 0; k < 3; k++) e[k]! += Math.abs(o.r[i]![k]!) * o.h[i]!;
  return { min: [o.c[0] - e[0]!, o.c[1] - e[1]!, o.c[2] - e[2]!], max: [o.c[0] + e[0]!, o.c[1] + e[1]!, o.c[2] + e[2]!] };
};
const footprintOverlap = (a: Obb, b: Obb): boolean => {
  const x = aabb(a);
  const y = aabb(b);
  return x.min[0] < y.max[0] && x.max[0] > y.min[0] && x.min[2] < y.max[2] && x.max[2] > y.min[2];
};
const isGripper = (name: string): boolean => {
  const slot = name.slice(name.indexOf(':') + 1);
  return (
    slot === 'head' ||
    slot.startsWith('cup-') ||
    slot.startsWith('cup-stem-') ||
    slot.startsWith('grip-mark') ||
    slot.startsWith('gripper-') ||
    slot.startsWith('jaw-')
  );
};

/** Gantry pieces that overlap or sit under a fixed part, or overlap an item other than the box at the gripper. */
function problemsIn(snapshot: PlantSnapshot, start: boolean): string[] {
  const gantryView = snapshot.parts.find((v) => v.part === 'gantry');
  if (!gantryView) return ['the scene has no gantry'];
  const gantry = viewBoxes(gantryView, snapshot.parts);
  const fixed = snapshot.parts.filter((v) => v.part !== 'gantry').flatMap((v) => viewBoxes(v, snapshot.parts));
  const items = itemBoxes(snapshot.items);
  const problems: string[] = [];
  for (const g of gantry) {
    const ga = aabb(g);
    for (const f of fixed) {
      if (overlap(g, f)) problems.push(`${g.name} overlaps ${f.name}`);
      else if (start) {
        const fa = aabb(f);
        if (ga.max[1] <= fa.min[1] + 1e-6 && footprintOverlap(g, f)) problems.push(`${g.name} is under ${f.name}`);
      }
    }
    const pad = gantryView.pose;
    const padBottom = pad.p[1] - pad.size[1] / 2;
    for (const item of items) {
      if (!overlap(g, item)) continue;
      const itemPose = snapshot.items.find((i) => i.id === item.name)!;
      const top = itemPose.p[1] + itemPose.size[1] / 2;
      const touched =
        Math.abs(top - padBottom) <= 0.09 &&
        Math.abs(itemPose.p[0] - pad.p[0]) <= 0.25 &&
        Math.abs(itemPose.p[2] - pad.p[2]) <= 0.25;
      if (!(isGripper(g.name) && touched)) problems.push(`${g.name} overlaps box ${item.name}`);
    }
  }
  return problems;
}

describe('three-axis-palletizing clearance', () => {
  it('at x, y, z = 0 no piece of the gantry is inside or under the belt or another object', async () => {
    const core = await createPlantCore(scene());
    try {
      expect(problemsIn(core.snapshot(), true)).toEqual([]);
    } finally {
      core.dispose();
    }
  });

  itNative(
    'SCN-004 through the reference scenario no gantry piece crosses a fixed part or a box other than the one at the gripper',
    async () => {
      const source = readFileSync(join(SCENE_DIR, 'reference.st'), 'utf8');
      const compiled = compileSingleFileWithTask(source, 'ST', {
        programName: /\bPROGRAM\s+([A-Za-z_]\w*)/i.exec(source)?.[1] ?? 'Main',
        intervalMs: 10,
      });
      const scenario = JSON.parse(readFileSync(join(SCENE_DIR, 'scenario.json'), 'utf8')) as { tickMs: number };
      const sceneFile = scene();
      const mapFile = map();
      const core = await createPlantCore(sceneFile);
      const advance = core.advance.bind(core);
      let tookBox = false;
      core.advance = (ms: number) => {
        advance(ms);
        const snapshot = core.snapshot();
        const problems = problemsIn(snapshot, false);
        if (problems.length > 0) throw new Error(`at ${snapshot.timeMs} ms: ${problems.slice(0, 3).join('; ')}`);
        if (!tookBox && Number(snapshot.facts['picked:Gantry1'] ?? 0) > 0) {
          tookBox = true;
          const gantry = snapshot.parts.find((v) => v.part === 'gantry')!;
          const belt = snapshot.parts.find((v) => v.name === 'Belt1')!;
          const box = snapshot.items.find((i) => i.part === 'box')!;
          const stroke = (key: string) => Number(gantry.state[key]);
          const dx = Math.abs(box.p[0] - gantry.pose.p[0]);
          const dz = Math.abs(box.p[2] - gantry.pose.p[2]);
          if (dx > stroke('strokeX') / 1000 || dz > stroke('strokeZ') / 1000)
            throw new Error(
              `at ${snapshot.timeMs} ms the box is not centred under the pad: dx ${dx.toFixed(4)} m, dz ${dz.toFixed(4)} m`,
            );
          const beltTop = belt.pose.p[1] + belt.pose.size[1] / 2;
          const inX = [box.p[0] - box.size[0] / 2, box.p[0] + box.size[0] / 2];
          const inZ = [box.p[2] - box.size[2] / 2, box.p[2] + box.size[2] / 2];
          const beltX = [belt.pose.p[0] - belt.pose.size[0] / 2, belt.pose.p[0] + belt.pose.size[0] / 2];
          const beltZ = [belt.pose.p[2] - belt.pose.size[2] / 2, belt.pose.p[2] + belt.pose.size[2] / 2];
          const base = box.p[1] - box.size[1] / 2;
          if (inX[0]! < beltX[0]! - 1e-6 || inX[1]! > beltX[1]! + 1e-6 || inZ[0]! < beltZ[0]! - 1e-6 || inZ[1]! > beltZ[1]! + 1e-6)
            throw new Error(
              `at ${snapshot.timeMs} ms the box is not whole on the belt: x ${inX}, z ${inZ}, belt x ${beltX}, z ${beltZ}`,
            );
          if (Math.abs(base - beltTop) > 0.005)
            throw new Error(
              `at ${snapshot.timeMs} ms the box is not standing on the belt: base ${base.toFixed(4)} m, top ${beltTop.toFixed(4)} m`,
            );
        }
      };
      const session = await createNativeScenarioSession(process.env);
      let failure: string | undefined;
      try {
        const result = await runScenario(
          compileScenario(scenario, compiled.debugMap, { port: { core, map: mapFile }, scene: sceneFile }),
          compiled.zplcFile,
          session.runtime,
        );
        if (!result.passed) failure = 'the reference program did not pass the scenario';
      } catch (error) {
        failure = error instanceof Error ? error.message : String(error);
      } finally {
        await session.close().catch(() => undefined);
        core.dispose();
      }
      if (failure) throw new Error(failure);
    },
    120_000,
  );
});
