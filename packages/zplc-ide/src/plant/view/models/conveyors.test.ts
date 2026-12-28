/**
 * The conveyor models (plan-vis C1; VIS-014, VIS-016): the belt of belt-to-sensor, the chain transfer, turntable and lifts of the
 * reference scenes, and a roller and a curved conveyor in a line of their own, as the real plant core publishes them.
 */
import { describe, expect, it } from 'bun:test';
import type { PartView, PlantSceneFile, ScenePart } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import beltScene from '../../../../plant-scenes/belt-to-sensor/scene.json';
import chainScene from '../../../../plant-scenes/height-sorting-chain/scene.json';
import liftScene from '../../../../plant-scenes/lift-stacking/scene.json';
import tableScene from '../../../../plant-scenes/height-sorting-turntable/scene.json';
import { levellingLeg, slotted } from './shared';
import { BELT, CHAIN, CONVEYORS, CURVE, LIFT, ROLLER } from './conveyors';
import { contextOf, modelBounds, partModel, pieceExtent, type Piece } from './index';
import { beltToSensor, bottom, shown, slot, top } from './models.fixtures';

const plant = beltToSensor();

describe('conveyor models (VIS-014)', () => {
  it('PRT-009 the conveyor family draws the belt, roller conveyor, curved conveyor, chain transfer, turntable and lift', () => {
    expect(Object.keys(CONVEYORS)).toEqual(['belt', 'roller', 'curved', 'chain-transfer', 'turntable', 'lift']);
  });

  it('VIS-014 a belt has a band, two side frames, two end drums, and legs with feet and braces that stand on the floor', async () => {
    const belt = (await plant.views()).belt!;
    const pieces = partModel(belt)!;
    const floor = -belt.pose.p[1];
    expect(['band', 'rail-a', 'rail-b', 'drum-a', 'drum-b'].map((s) => slot(pieces, s).role)).toEqual([
      'band',
      'frame',
      'frame',
      'steel',
      'steel',
    ]);
    const legs = pieces.filter((p) => p.slot.startsWith('leg-'));
    expect(legs.length).toBe(6); // a 2.4 m belt: three pairs
    const feet = pieces.filter((p) => p.slot.startsWith('foot-'));
    expect(feet.length).toBe(legs.length);
    for (const foot of feet) expect(bottom(foot)).toBeCloseTo(floor, 9);
    expect(pieces.filter((p) => p.slot.startsWith('brace-')).length).toBe(legs.length / 2);
    // The top of the band is the conveying surface the physics uses.
    const band = slot(pieces, 'band');
    expect(band.at[1] + pieceExtent(band)[1]).toBeCloseTo(belt.pose.size[1] / 2, 9);
  });

  it('VIS-014 the band wraps a steel drum at each end, and the side frames stop at the drum axis so the end shows', async () => {
    const belt = (await plant.views()).belt!;
    const pieces = partModel(belt)!;
    const [length, thickness, width] = belt.pose.size;
    for (const end of ['a', 'b']) {
      const wrap = slot(pieces, `wrap-${end}`);
      const drum = slot(pieces, `drum-${end}`);
      expect(wrap.role).toBe('band');
      expect(wrap.at[1] + pieceExtent(wrap)[1]).toBeCloseTo(thickness / 2, 9); // the band runs over the top of the drum
      expect(Math.abs(wrap.at[0]) + pieceExtent(wrap)[0]).toBeCloseTo(length / 2, 9); // and round the end of the belt
      expect(pieceExtent(wrap)[2]).toBeCloseTo(width / 2, 9);
      expect(drum.at).toEqual(wrap.at); // one axis
      expect(pieceExtent(drum)[2]).toBeGreaterThan(width / 2); // the steel shows beside the band
      for (const rail of ['rail-a', 'rail-b']) expect(pieceExtent(slot(pieces, rail))[0]).toBeLessThanOrEqual(Math.abs(drum.at[0]) + 1e-9);
    }
    // A round end cap on each side of each end holds a drum.
    const caps = pieces.filter((p) => p.slot.startsWith('cap-'));
    expect(caps.length).toBe(4);
    for (const cap of caps) expect(Math.abs(cap.at[2])).toBeGreaterThan(width / 2);
  });

  it('VIS-014 the frame of a belt is slotted aluminium profile on levelling feet, in the boxes the plain frame filled', async () => {
    const belt = (await plant.views()).belt!;
    const pieces = partModel(belt)!;
    const [length, thickness] = belt.pose.size;
    const { rail, drum, leg } = BELT;
    const railBottom = thickness / 2 + rail.lip - rail.height;
    for (const s of ['rail-a', 'rail-b']) {
      const r = slot(pieces, s);
      expect(r.shape).toEqual(slotted(rail.width, rail.height, length - 2 * drum, 'x'));
      expect(r.role).toBe('frame');
      expect(pieceExtent(r)).toEqual([length / 2 - drum, rail.height / 2, rail.width / 2]); // the sensor bracket and the bounds hold
    }
    for (const k of [0, 1, 2])
      for (const side of ['a', 'b'] as const) {
        const legPieces = pieces.filter((p) => p.slot.endsWith(`-${k}-${side}`) && /^(leg|stem|foot)-/.test(p.slot));
        const at = slot(pieces, `leg-${k}-${side}`).at;
        expect(legPieces).toEqual(levellingLeg(`${k}-${side}`, at[0], at[2], railBottom, -belt.pose.p[1], leg));
      }
    for (const k of [0, 1, 2]) {
      const brace = slot(pieces, `brace-${k}`);
      expect(brace.shape.kind).toBe('extrusion');
      expect(brace.role).toBe('frame');
    }
    // The model fills the box the pilot's belt filled (the feet 0.04 m out from the rail's centre line), so the first view of every
    // scene stays as it was (VIS-002).
    const railZ = belt.pose.size[2] / 2 + rail.width / 2;
    const bounds = modelBounds(belt)!;
    const ends = length / 2; // the end caps stood 8 mm out, into the belt that a belt hands its load to (PL-11)
    const expected = [-ends, ends, -belt.pose.p[1], -railZ - 0.04, railZ + 0.04];
    [bounds.min[0], bounds.max[0], bounds.min[1], bounds.min[2], bounds.max[2]].forEach((v, i) =>
      expect(Math.abs(v - expected[i]!)).toBeLessThanOrEqual(0.0045),
    );
  });

  it('VIS-014 a belt close to the floor has no legs', async () => {
    const belt = (await plant.views()).belt!;
    const low = { ...belt, pose: { ...belt.pose, p: [0, 0.08, 0] as const } };
    expect(partModel(low)!.some((p) => p.slot.startsWith('leg-'))).toBe(false);
  });

  // The marks were white triangles the size of a hand that travelled with every belt (T13): with motion on, the band, its joint
  // and the motor say that it runs, and the marks are left to the modes that draw no motion or no colour (PL-24).
  it('PL-24 arrow heads lie on a running belt only where still marks are asked for: they point its way and stand still', async () => {
    const belt = (await plant.views()).belt!;
    const at = (speedMps: number, context: object) =>
      shown(partModel({ ...belt, state: { ...belt.state, speedMps } }, { travel: 0, ...context })!, 'mark-');
    expect(at(0.5, {})).toEqual([]);
    expect(at(0, { stillMarks: true })).toEqual([]);
    const marks = at(0.5, { stillMarks: true });
    expect(marks.length).toBeGreaterThanOrEqual(3);
    expect(marks.every((m) => m.yaw === Math.PI / 2)).toBe(true);
    expect(at(0.5, { stillMarks: true, travel: 0.17 })).toEqual(marks);
    expect(at(-0.5, { stillMarks: true }).every((m) => m.yaw === -Math.PI / 2)).toBe(true);
    // Of a sensible size: a tenth of the band or less, and never past its ends.
    const [length, , width] = belt.pose.size;
    for (const m of marks) {
      expect(2 * BELT.markRadius).toBeLessThanOrEqual(width * 0.16);
      expect(Math.abs(m.at[0]) + BELT.markRadius).toBeLessThanOrEqual(length / 2 + 1e-9);
    }
  });

  it('PL-24 the joint of the band goes round with it: over the top, round the drum and back underneath, always on the band', async () => {
    const belt = (await plant.views()).belt!;
    const joint = (travel: number) => slot(partModel(belt, { travel })!, 'joint-0');
    const [length, thickness, width] = belt.pose.size;
    const [axle, axis] = [length / 2 - BELT.drum, thickness / 2 - BELT.drum];
    expect(joint(0.1).at[0] - joint(0).at[0]).toBeCloseTo(0.1, 9);
    const loop = 4 * axle + 2 * Math.PI * BELT.drum;
    let under = 0;
    for (let travel = -1; travel < loop; travel += 0.013) {
      const { at, shape } = joint(travel);
      const past = Math.max(0, Math.abs(at[0]) - axle);
      const off = past > 0 ? Math.hypot(past, at[1] - axis) : Math.abs(at[1] - axis);
      expect(Math.abs(off - BELT.drum)).toBeLessThan(0.002);
      expect((shape as unknown as { size: number[] }).size[2]).toBeLessThanOrEqual(width);
      if (at[1] < axis) under += 1;
    }
    expect(under).toBeGreaterThan(50);
    expect(joint(loop).at.map((v) => Number(v.toFixed(6)))).toEqual(joint(0).at.map((v) => Number(v.toFixed(6))));
  });

  // F5: with one joint on the loop, half the time it was underneath, and an empty belt that ran looked like one that stands.
  it('PL-24 VIS-003 wherever the band is, a joint of it lies whole on top, so an empty belt that runs always shows it', async () => {
    const belt = (await plant.views()).belt!;
    const size = belt.pose.size;
    for (const length of [0.6, 1, 1.5, 2, 3, 5]) {
      const view = { ...belt, pose: { ...belt.pose, size: [length, size[1], size[2]] as const } };
      for (let travel = 0; travel < 2 * length + 0.4; travel += 0.021) {
        const strips = partModel(view, { travel })!.filter((p) => p.slot.startsWith('joint-') && p.at[1] > size[1] / 2);
        const flat = strips.filter((p) => Math.abs(p.at[0]) < length / 2 - BELT.drum);
        expect(flat.length, `${length} m after ${travel.toFixed(2)}`).toBeGreaterThanOrEqual(BELT.joint.strips);
      }
    }
  });

  it('PL-10 a gear motor under the end of the belt drives it: hung from both rails, wired from the floor, its fan turning', async () => {
    const v = await plant.views();
    const belt = v.belt!;
    const drawn = (travel: number) => partModel(belt, contextOf(belt, Object.values(v), travel))!;
    const pieces = drawn(0);
    const plate = slot(pieces, 'drive-plate');
    expect(top(plate)).toBeCloseTo(bottom(slot(pieces, 'rail-a')), 9);
    expect(top(slot(pieces, 'drive-neck'))).toBeCloseTo(bottom(plate), 9);
    expect(slot(pieces, 'motor-gearbox').at[0]).toBeGreaterThan(belt.pose.size[0] / 4); // at the end the load goes to
    // Its cable reaches the floor; nothing of it does otherwise, and nothing reaches up to the band.
    const drive = pieces.filter((p) => /^(motor|drive)-/.test(p.slot));
    for (const p of drive) {
      expect(bottom(p)).toBeGreaterThan(-belt.pose.p[1] + 0.1);
      expect(top(p)).toBeLessThan(belt.pose.size[1] / 2 - 2 * BELT.drum);
    }
    expect(bottom(slot(pieces, 'cable')) + belt.pose.p[1]).toBeGreaterThanOrEqual(-1e-6);
    expect(bottom(slot(pieces, 'cable')) + belt.pose.p[1]).toBeLessThan(0.01);
    expect(slot(drawn(0.05), 'motor-fan').q).not.toEqual(slot(pieces, 'motor-fan').q);
    // A belt too near the floor for it has none.
    const low = { ...belt, pose: { ...belt.pose, p: [0, 0.2, 0] as const } };
    expect(partModel(low, contextOf(low, []))!.some((p) => p.slot === 'motor-gearbox')).toBe(false);
  });

  it('PL-07 a belt that runs is built once: its still pieces are the same ones while its joint and its fan go round', async () => {
    const v = await plant.views();
    const context = contextOf(v.belt!, Object.values(v));
    const kept = {};
    const drawn = (travel: number) => partModel(v.belt!, { ...context, travel, kept })!;
    const [first, next] = [drawn(0.1), drawn(0.7)];
    const other = next.filter((p) => !first.includes(p)).map((p) => p.slot);
    expect(new Set(other.map((s) => s.replace(/-\d+$/, '')))).toEqual(new Set(['joint', 'motor-fan']));
    const bySlot = (pieces: Piece[]) => new Map(pieces.map((p) => [p.slot, p]));
    const fresh = bySlot(partModel(v.belt!, { ...context, travel: 0.7 })!);
    expect(next).toHaveLength(fresh.size);
    for (const p of next) expect(p).toEqual(fresh.get(p.slot)!); // and none of them is out of date
    const stopped = { ...v.belt!, state: { ...v.belt!.state, speedMps: 0 } };
    const running = { ...v.belt!, state: { ...v.belt!.state, speedMps: 0.5 } };
    const role = (view: PartView) => partModel(view, { ...context, kept })!.find((p) => p.slot === 'band')!.role;
    expect([role(stopped), role(running), role(stopped)]).toEqual(['band', 'bandRun', 'band']);
  });

  it('PL-11 the motor goes to the other end, else to the middle, where something stands in its way', async () => {
    const v = await plant.views();
    const belt = v.belt!;
    const others = Object.values(v);
    const block = (id: string, p: [number, number, number], size: [number, number, number]): PartView => ({
      ...belt,
      id,
      part: 'stop-blade',
      pose: { ...belt.pose, id, p, size },
    });
    const gearbox = (parts: PartView[]) => partModel(belt, contextOf(belt, parts))!.find((p) => p.slot === 'motor-gearbox')?.at[0];
    expect(gearbox([...others, block('k', [1, 0.3, 0], [0.2, 0.3, 0.4])])).toBeLessThan(0);
    const both = [block('k', [1, 0.3, 0], [0.2, 0.3, 0.4]), block('l', [-1, 0.3, 0], [0.2, 0.3, 0.4])];
    expect(gearbox([...others, ...both])).toBeCloseTo(0.525, 3); // between two pairs of legs
    expect(gearbox([...others, block('k', [0, 0.3, 0], [2, 0.3, 0.6])])).toBeUndefined(); // no room at all
  });

  it('PL-10 a guide runs only along a side where nothing passes', async () => {
    const v = await plant.views();
    const belt = v.belt!;
    const others = Object.values(v);
    const guides = shown(partModel(belt, contextOf(belt, others))!, 'guide-').map((p) => p.slot);
    expect(guides.length).toBeGreaterThan(3);
    expect(guides.every((s) => !s.includes('--1'))).toBe(true); // the sensor looks across from the other side
  });
});

/** A part view as the real plant core publishes it after `commands` held for `ms`. */
async function viewOf(scene: unknown, id: string, commands: Record<string, boolean> = {}, ms = 0): Promise<PartView> {
  const core = await createPlantCore(scene as PlantSceneFile);
  try {
    core.apply(commands);
    if (ms > 0) core.advance(ms);
    return core.snapshot().parts.find((p) => p.id === id)!;
  } finally {
    core.dispose();
  }
}

const scenePart = (id: string, part: string, config: ScenePart['config'] = {}): ScenePart => ({
  id,
  part,
  name: id[0]!.toUpperCase() + id.slice(1),
  position: [0, 0.5, 0],
  rotationYDeg: 0,
  config,
});
/** A roller conveyor and a curved one: no reference scene uses them. */
const lineScene = {
  ...beltScene,
  parts: [scenePart('roller', 'roller', { length: 2, width: 0.6 }), scenePart('arc', 'curved', { radius: 1, width: 0.6 })],
};
/** The world height of a piece of a part view. */
const worldY = (view: PartView, p: Piece) => view.pose.p[1] + p.at[1];
const feetOnFloor = (view: PartView, pieces: readonly Piece[]) => {
  const feet = pieces.filter((p) => p.slot.startsWith('foot-'));
  expect(feet.length).toBeGreaterThanOrEqual(4);
  for (const foot of feet) expect(bottom(foot)).toBeCloseTo(-view.pose.p[1], 9);
};
const running = (view: PartView, speedMps = 0.5): PartView => ({ ...view, state: { ...view.state, speedMps } });
/** From the middle of an arrow head to its farthest corner. */
const markReach = ({ shape }: Piece) => (shape.kind === 'extrusion' ? Math.max(...shape.section.map(([a, b]) => Math.hypot(a, b))) : NaN);

describe('roller conveyor model (VIS-014, VIS-016)', () => {
  it('VIS-014 a roller conveyor is steel rollers standing proud of two slotted side frames, on levelling legs', async () => {
    const view = await viewOf(lineScene, 'roller');
    const pieces = partModel(view)!;
    const [length, thickness, width] = view.pose.size;
    const rollers = pieces.filter((p) => p.slot.startsWith('roller-'));
    expect(rollers.length).toBe(Math.round(length / ROLLER.pitch));
    for (const r of rollers) {
      expect(r.role).toBe('steel');
      expect(r.shape).toEqual({ kind: 'cylinder', radius: ROLLER.radius, length: width, axis: 'z' });
      expect(top(r)).toBeCloseTo(thickness / 2, 9); // the tops of the rollers are the conveying surface
      expect(Math.abs(r.at[0]) + ROLLER.radius).toBeLessThanOrEqual(length / 2 + 1e-9);
    }
    for (const s of ['rail-a', 'rail-b']) {
      const rail = slot(pieces, s);
      expect(rail.role).toBe('frame');
      expect(rail.shape).toEqual(slotted(ROLLER.rail.width, ROLLER.rail.height, length, 'x'));
      expect(top(rail)).toBeLessThan(thickness / 2 - 0.005);
      expect(Math.abs(rail.at[2])).toBeCloseTo(width / 2 + ROLLER.rail.width / 2, 9);
    }
    feetOnFloor(view, pieces);
    const bounds = modelBounds(view)!;
    expect([bounds.min[0], bounds.max[0]]).toEqual([-length / 2, length / 2]);
    expect(bounds.max[1]).toBeCloseTo(thickness / 2, 9);
  });

  // PL-24 took the travelling arrow heads away: the rollers themselves are seen to turn, as the joint of a belt is seen to go round.
  it('PL-24 VIS-016 a running roller conveyor is known by its rollers: the key in each turns with the load', async () => {
    const view = await viewOf(lineScene, 'roller');
    const keys = (travel: number) => shown(partModel(running(view), { travel })!, 'key-');
    const angle = (p: Piece) => 2 * Math.atan2(p.q![2], p.q![3]);
    const rollers = partModel(view)!.filter((p) => p.slot.startsWith('roller-'));
    expect(keys(0).length).toBe(rollers.length);
    for (const [k, key] of keys(0).entries()) {
      expect(key.at).toEqual(rollers[k]!.at);
      const out = Math.max(...(key.shape.kind === 'box' ? key.shape.size.slice(0, 2) : [0])) / 2 - ROLLER.radius;
      expect(out).toBeGreaterThan(0.0005); // it stands out of the roller, and no item feels it
      expect(out).toBeLessThan(0.003);
    }
    // The top of a roller goes the way of the load: forward is clockwise about +z.
    expect(angle(keys(0.01)[0]!) - angle(keys(0)[0]!)).toBeCloseTo(-0.01 / ROLLER.radius, 6);
    expect(shown(partModel(running(view), { travel: 0.1 })!, 'mark-')).toEqual([]);
  });

  it('PL-24 with still marks asked for, arrow heads of the size of those of a belt lie on it and point its way', async () => {
    const view = await viewOf(lineScene, 'roller');
    const marks = (v: PartView, travel = 0) => shown(partModel(v, { travel, stillMarks: true })!, 'mark-');
    expect(marks(view)).toEqual([]);
    expect(marks(running(view)).length).toBeGreaterThanOrEqual(3);
    expect(marks(running(view)).every((m) => m.yaw === Math.PI / 2 && m.at[1] > view.pose.size[1] / 2)).toBe(true);
    for (const m of marks(running(view))) expect(markReach(m)).toBeLessThanOrEqual(1.4 * BELT.markRadius);
    // White on bright steel is not seen: each lies on a dark one, a little larger.
    const rims = shown(partModel(running(view), { travel: 0, stillMarks: true })!, 'rim-mark-');
    expect(rims.map((p) => [p.at[0], p.yaw, p.role])).toEqual(marks(running(view)).map((p) => [p.at[0], p.yaw, 'collar']));
    for (const [k, rim] of rims.entries()) expect(markReach(rim)).toBeGreaterThan(1.3 * markReach(marks(running(view))[k]!));
    expect(marks(running(view), 0.1)).toEqual(marks(running(view)));
    expect(marks(running(view, -0.5)).every((m) => m.yaw === -Math.PI / 2)).toBe(true);
    // The rollers do not turn then: while it runs, the key of each is up, where it is seen, and flat while it does not.
    const tall = (v: PartView) =>
      shown(partModel(v, { travel: 0, stillMarks: true })!, 'key-').map((p) => pieceExtent(p)[1] > ROLLER.radius);
    expect([new Set(tall(running(view))), new Set(tall(view))]).toEqual([new Set([true]), new Set([false])]);
  });
});

describe('curved conveyor model (VIS-014, VIS-016)', () => {
  it('VIS-014 a curved conveyor is a quarter-turn band of the published radii between curved side frames, on levelling legs', async () => {
    const view = await viewOf(lineScene, 'arc');
    const pieces = partModel(view)!;
    const width = view.pose.size[0];
    const outer = view.state.radius as number;
    const inner = outer - width;
    // The band: the published annulus over the quarter turn x >= 0, z <= 0 about the view's origin, its top the conveying surface.
    const band = slot(pieces, 'band');
    expect(band.role).toBe('band');
    if (band.shape.kind !== 'extrusion') throw new Error('the band is not an extrusion');
    expect(band.shape.axis).toBe('y');
    expect(top(band)).toBeCloseTo(view.pose.size[1] / 2, 9);
    const radii = band.shape.section.map(([a, b]) => Math.hypot(band.at[0] + a, band.at[2] + b));
    expect(Math.min(...radii)).toBeCloseTo(inner, 6);
    expect(Math.max(...radii)).toBeCloseTo(outer, 6);
    for (const [a, b] of band.shape.section) {
      expect(band.at[0] + a).toBeGreaterThanOrEqual(-1e-9);
      expect(band.at[2] + b).toBeLessThanOrEqual(1e-9);
    }
    // Side frames: slotted profile in straight lengths along the inner and the outer edge.
    const rails = pieces.filter((p) => p.slot.startsWith('rail-'));
    expect(rails.length).toBe(2 * CURVE.railSegments);
    for (const r of rails) {
      expect(r.role).toBe('frame');
      const radius = Math.hypot(r.at[0], r.at[2]);
      const edge = r.slot.startsWith('rail-in') ? inner - BELT.rail.width / 2 : outer + BELT.rail.width / 2;
      expect(Math.abs(radius - edge)).toBeLessThan(0.01);
    }
    feetOnFloor(view, pieces);
    const bounds = modelBounds(view)!;
    // The quarter turn's own square, with the margin the turned pieces take (their extents are measured as if they could turn).
    expect(bounds.min[0]).toBeGreaterThan(-0.2);
    expect(bounds.max[0]).toBeLessThan(outer + 0.2);
    expect(bounds.min[2]).toBeGreaterThan(-outer - 0.2);
    expect(bounds.max[2]).toBeLessThan(0.2);
  });

  it('PL-24 VIS-016 a running curved conveyor shows the joints of its band go round the arc, the way of the load', async () => {
    const view = await viewOf(lineScene, 'arc');
    const centre = (view.state.radius as number) - view.pose.size[0] / 2;
    const joints = (travel: number) => shown(partModel(running(view), { travel })!, 'joint-');
    expect(joints(0).length).toBeGreaterThanOrEqual(1);
    for (const travel of [0, 0.2, 0.5, 0.9]) {
      expect(joints(travel).length).toBeGreaterThanOrEqual(1); // one is on top wherever the band is
      for (const p of joints(travel)) expect(Math.hypot(p.at[0], p.at[2])).toBeCloseTo(centre, 9);
    }
    // Forward runs from the 'in' end (on -z) to the 'out' end (on +x) of a right-hand curve: x grows.
    const [a, b] = [joints(0)[0]!, joints(0.05).find((p) => p.slot === joints(0)[0]!.slot)!];
    expect(b.at[0]).toBeGreaterThan(a.at[0]);
    expect(Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2])).toBeCloseTo(0.05, 3);
    expect(slot(partModel(running(view))!, 'band').role).toBe('bandRun');
    expect(shown(partModel(running(view))!, 'mark-')).toEqual([]);
  });

  it('PL-24 with still marks asked for, arrow heads along its centreline point along the arc and stand still', async () => {
    const view = await viewOf(lineScene, 'arc');
    const marks = (v: PartView, travel = 0) => shown(partModel(v, { travel, stillMarks: true })!, 'mark-');
    expect(marks(view)).toEqual([]);
    const centre = (view.state.radius as number) - view.pose.size[0] / 2;
    expect(marks(running(view)).length).toBeGreaterThanOrEqual(2);
    for (const m of marks(running(view))) {
      expect(Math.hypot(m.at[0], m.at[2])).toBeCloseTo(centre, 9);
      // The arrow's tip, (sin yaw, cos yaw), is along the arc: square to the radius, towards the end on +x.
      expect(m.at[0] * Math.sin(m.yaw) + m.at[2] * Math.cos(m.yaw)).toBeCloseTo(0, 9);
      expect(Math.sin(m.yaw)).toBeGreaterThan(0);
      expect(markReach(m)).toBeLessThanOrEqual(1.4 * BELT.markRadius);
    }
    expect(marks(running(view), 0.1)).toEqual(marks(running(view)));
  });
});

describe('chain transfer model (VIS-014, VIS-016)', () => {
  it('VIS-014 a chain transfer is a roller bed with dark chain strands, in a slotted frame on levelling legs', async () => {
    const view = await viewOf(chainScene, 'chain');
    expect(view.state.text).toBe('lowered');
    const pieces = partModel(view)!;
    const [length, thickness, width] = view.pose.size;
    const rollers = pieces.filter((p) => p.slot.startsWith('roller-'));
    const strands = pieces.filter((p) => p.slot.startsWith('strand-'));
    expect(rollers.length).toBe(Math.round(length / CHAIN.pitch));
    expect(strands.length).toBeGreaterThanOrEqual(3);
    for (const r of rollers) expect(top(r)).toBeCloseTo(thickness / 2, 9);
    for (const s of strands) {
      expect(s.role).toBe('rubber');
      expect(pieceExtent(s)[2]).toBeCloseTo(width / 2, 9); // across the module, the way they carry
      expect(top(s)).toBeLessThan(thickness / 2); // lowered: under the tops of the rollers
      for (const r of rollers) expect(Math.abs(s.at[0] - r.at[0])).toBeGreaterThan(pieceExtent(s)[0] + CHAIN.radius); // in a gap
    }
    for (const s of ['rail-a', 'rail-b']) expect(top(slot(pieces, s))).toBeLessThan(thickness / 2); // items pass over, either way
    feetOnFloor(view, pieces);
    const bounds = modelBounds(view)!;
    expect([bounds.min[0], bounds.max[0]]).toEqual([-length / 2, length / 2]);
  });

  it('VIS-016 a raised chain transfer lifts its strands above the rollers, while the rollers, frame and legs stay in place', async () => {
    const lowered = await viewOf(chainScene, 'chain');
    const raised = await viewOf(chainScene, 'chain', { 'Chain1.lift': true }, 600);
    expect(raised.state.text).toBe('raised');
    const [a, b] = [partModel(lowered)!, partModel(raised)!];
    const surface = raised.pose.size[1] / 2;
    for (const s of b.filter((p) => p.slot.startsWith('strand-'))) expect(top(s)).toBeCloseTo(surface, 9);
    for (const r of b.filter((p) => p.slot.startsWith('roller-'))) expect(top(r)).toBeCloseTo(surface - CHAIN.lift, 9);
    for (const fixed of ['roller-0', 'rail-a', 'rail-b', 'leg-0-a', 'foot-1-b'])
      expect(worldY(raised, slot(b, fixed))).toBeCloseTo(worldY(lowered, slot(a, fixed)), 9);
    const lift = (s: string) => worldY(raised, slot(b, s)) - worldY(lowered, slot(a, s));
    expect(lift('strand-0')).toBeCloseTo(CHAIN.lift + CHAIN.sink, 9);
  });

  it('PL-24 VIS-016 a running chain transfer turns its rollers while lowered, and moves the links of its strands raised', async () => {
    const lowered = await viewOf(chainScene, 'chain', { 'Chain1.run': true }, 600);
    const raised = await viewOf(chainScene, 'chain', { 'Chain1.lift': true, 'Chain1.moveRight': true }, 1500);
    expect(raised.state.axis).toBe('z');
    expect(raised.state.speedMps).toBeGreaterThan(0);
    const at = (view: PartView, prefix: string, travel: number) => shown(partModel(view, { travel })!, prefix);
    expect(at(lowered, 'key-', 0.01)).not.toEqual(at(lowered, 'key-', 0));
    expect(at(lowered, 'link-', 0.01)).toEqual(at(lowered, 'link-', 0));
    expect(at(raised, 'key-', 0.01)).toEqual(at(raised, 'key-', 0));
    const [a, b] = [at(raised, 'link-', 0), at(raised, 'link-', 0.01)];
    expect(a.length).toBeGreaterThanOrEqual(6);
    expect(b[1]!.at[2] - a[1]!.at[2]).toBeCloseTo(0.01, 9);
    for (const link of a) expect(Math.abs(link.at[2]) + pieceExtent(link)[2]).toBeLessThanOrEqual(raised.pose.size[2] / 2 + 1e-9);
    expect([...at(lowered, 'mark-', 0), ...at(raised, 'mark-', 0)]).toEqual([]);
  });

  it('PL-24 with still marks asked for, they lie along its rollers lowered, and across along its strands raised', async () => {
    const lowered = await viewOf(chainScene, 'chain', { 'Chain1.run': true }, 600);
    const raised = await viewOf(chainScene, 'chain', { 'Chain1.lift': true, 'Chain1.moveRight': true }, 1500);
    const marks = (view: PartView) => shown(partModel(view, { travel: 0, stillMarks: true })!, 'mark-');
    expect(marks(lowered).length).toBeGreaterThanOrEqual(1);
    expect(marks(lowered).every((m) => m.yaw === Math.PI / 2 && m.at[2] === 0)).toBe(true);
    expect(marks({ ...lowered, state: { ...lowered.state, speedMps: 0 } })).toEqual([]);
    expect(marks(raised).length).toBeGreaterThanOrEqual(1);
    expect(marks(raised).every((m) => m.yaw === 0 && m.at[0] === 0)).toBe(true);
  });
});

describe('turntable model (VIS-014, VIS-016)', () => {
  it('VIS-014 a turntable is a roller deck on a slewing ring over a fixed base frame on levelling legs, inside its square', async () => {
    const view = await viewOf(tableScene, 'table');
    const pieces = partModel(view)!;
    const [size, thickness] = view.pose.size;
    const rollers = pieces.filter((p) => p.slot.startsWith('roller-'));
    expect(rollers.length).toBeGreaterThanOrEqual(5);
    for (const r of rollers) {
      expect(top(r)).toBeCloseTo(thickness / 2, 9);
      expect(r.shape.kind === 'cylinder' && r.shape.axis).toBe('z');
    }
    expect(slot(pieces, 'ring').role).toBe('steel');
    feetOnFloor(view, pieces);
    const bounds = modelBounds(view)!;
    [bounds.min[0], bounds.max[0], bounds.min[2], bounds.max[2]].forEach((v, i) =>
      expect(v).toBeCloseTo([-1, 1, -1, 1][i]! * (size / 2), 9),
    );
  });

  it('VIS-016 a turned turntable turns its rollers with the platform, while its base frame and legs stay in place', async () => {
    const centre = await viewOf(tableScene, 'table');
    const right = await viewOf(tableScene, 'table', { 'Table1.toRight': true }, 2000);
    expect(right.state.text).toBe('right');
    const [a, b] = [partModel(centre)!, partModel(right)!];
    /** A piece's centre and yaw in the scene: the platform's pose turns about +y. */
    const world = (view: PartView, p: Piece) => {
      const yaw = 2 * Math.atan2(view.pose.q[1], view.pose.q[3]);
      const [x, z] = [p.at[0], p.at[2]];
      return [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw), yaw + p.yaw];
    };
    const same = (s: string) => world(right, slot(b, s)).forEach((v, i) => expect(v).toBeCloseTo(world(centre, slot(a, s))[i]!, 6));
    for (const s of ['frame-a', 'frame-b', 'leg-0', 'foot-3', 'leg-2']) same(s);
    // The rollers turned a quarter turn with the platform (they lie across the scene's x now, not along z).
    const turned = world(right, slot(b, 'roller-0'))[2]! - world(centre, slot(a, 'roller-0'))[2]!;
    expect(Math.abs(turned)).toBeCloseTo(Math.PI / 2, 2);
  });

  it('PL-24 an arrow head is longer than it is wide, and has one tip, so it reads one way from every side of the view', async () => {
    const v = await plant.views();
    const mark = partModel(running(v.belt!), { travel: 0, stillMarks: true })!.find((p) => p.slot.startsWith('mark-'))!;
    if (mark.shape.kind !== 'extrusion') throw new Error('an arrow is an outline');
    const [across, along] = [0, 1].map((i) => mark.shape.kind === 'extrusion' && mark.shape.section.map((p) => p[i]!)) as [
      number[],
      number[],
    ];
    const size = (values: number[]) => Math.max(...values) - Math.min(...values);
    expect(size(along) / size(across)).toBeGreaterThan(1.2);
    expect(along.filter((v2) => v2 === Math.max(...along))).toHaveLength(1);
  });

  it('VIS-016 a turntable carries one arrow along its rollers, so the turned platform shows its quarter turn', async () => {
    const centre = await viewOf(tableScene, 'table');
    const right = await viewOf(tableScene, 'table', { 'Table1.toRight': true }, 2000);
    const yawOf = (view: PartView) => 2 * Math.atan2(view.pose.q[1], view.pose.q[3]) + slot(partModel(view)!, 'arrow').yaw;
    expect(slot(partModel(centre)!, 'arrow').role).toBe('mark');
    expect(Math.abs(yawOf(right) - yawOf(centre))).toBeCloseTo(Math.PI / 2, 2);
  });

  it('PL-24 VIS-016 a running turntable turns its rollers; its still marks lie on both sides of its own arrow', async () => {
    const view = await viewOf(tableScene, 'table');
    const keys = (travel: number) => shown(partModel(running(view), { travel })!, 'key-');
    expect(keys(0).length).toBeGreaterThanOrEqual(5);
    expect(keys(0.01)).not.toEqual(keys(0));
    expect(shown(partModel(running(view))!, 'mark-')).toEqual([]);
    const still = (v: PartView) => shown(partModel(v, { travel: 0, stillMarks: true })!, 'mark-');
    expect(still(view)).toEqual([]);
    expect(still(running(view)).length).toBeGreaterThanOrEqual(2);
    expect(still(running(view)).every((m) => m.yaw === Math.PI / 2 && Math.abs(m.at[2]) > 0.21 * view.pose.size[0])).toBe(true);
  });

  it(
    'VIS-014 a turntable carries asymmetric orientation marks (arrow shaft + head, entry bar, one-sided side index) and a fixed ' +
      'base index inside its square',
    async () => {
      const view = await viewOf(tableScene, 'table');
      const pieces = partModel(view)!;
      const size = view.pose.size[0];
      const shaft = slot(pieces, 'arrow-shaft');
      const head = slot(pieces, 'arrow');
      expect(shaft).toBeDefined();
      expect(shaft.role).toBe('mark');
      expect(head.role).toBe('mark');
      // Together, shaft and arrowhead span most of the deck along +x.
      const minX = shaft.at[0] - pieceExtent(shaft)[0];
      const maxX = head.at[0] + pieceExtent(head)[0];
      expect(maxX - minX).toBeGreaterThanOrEqual(0.65 * size);
      expect(head.at[0]).toBeGreaterThan(shaft.at[0]);

      const entryBar = slot(pieces, 'entry-bar');
      expect(entryBar).toBeDefined();
      expect(entryBar.role).toBe('safety');
      expect(entryBar.at[0]).toBeLessThan(-size / 4);
      expect(pieceExtent(entryBar)[2]).toBeGreaterThan(size / 3);
      // No mirror bar on the exit (+x) end.
      expect(pieces.some((p) => p.slot !== 'entry-bar' && p.role === 'safety' && p.at[0] > size / 4 && pieceExtent(p)[2] > size / 3)).toBe(
        false,
      );

      const sideIndex = slot(pieces, 'side-index');
      expect(sideIndex).toBeDefined();
      expect(sideIndex.role).toBe('safety');
      expect(sideIndex.at[2]).toBeGreaterThan(size / 3);
      expect(sideIndex.at[0]).toBeGreaterThan(0);
      // Asymmetric: no matching side index on the -z rail.
      expect(pieces.some((p) => p.role === 'safety' && p.at[2] < -size / 3)).toBe(false);

      const baseIndex = slot(pieces, 'base-index');
      expect(baseIndex).toBeDefined();
      expect(baseIndex.role).toBe('safety');
      expect(baseIndex.at[0]).toBeGreaterThan(size / 4);
      expect(baseIndex.at[1]).toBeLessThan(0);

      const bounds = modelBounds(view)!;
      [bounds.min[0], bounds.max[0], bounds.min[2], bounds.max[2]].forEach((v, i) =>
        expect(v).toBeCloseTo([-1, 1, -1, 1][i]! * (size / 2), 9),
      );
    },
  );

  it(
    'VIS-016 turntable centre, left (-90 deg) and right (+90 deg) place asymmetric deck marks at distinct world positions while ' +
      'base-index stays fixed',
    async () => {
      const centre = await viewOf(tableScene, 'table');
      const left = await viewOf(tableScene, 'table', { 'Table1.toLeft': true }, 2000);
      const right = await viewOf(tableScene, 'table', { 'Table1.toRight': true }, 2000);
      expect(left.state.text).toBe('left');
      expect(right.state.text).toBe('right');
      const world = (view: PartView, p: Piece): [number, number, number] => {
        const yaw = 2 * Math.atan2(view.pose.q[1], view.pose.q[3]);
        const [x, z] = [p.at[0], p.at[2]];
        return [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw), yaw + p.yaw];
      };
      const [mc, ml, mr] = [partModel(centre)!, partModel(left)!, partModel(right)!];
      const baseC = world(centre, slot(mc, 'base-index'));
      for (const [view, pieces] of [
        [left, ml],
        [right, mr],
      ] as const) {
        world(view, slot(pieces, 'base-index')).forEach((v, i) => expect(v).toBeCloseTo(baseC[i]!, 6));
      }
      const size = centre.pose.size[0];
      // Entry bar moves to +z at left (-90 deg) and -z at right (+90 deg), while arrow points -z at left and +z at right.
      expect(world(centre, slot(mc, 'entry-bar'))[0]).toBeLessThan(-size / 4);
      expect(world(left, slot(ml, 'entry-bar'))[1]).toBeGreaterThan(size / 4);
      expect(world(right, slot(mr, 'entry-bar'))[1]).toBeLessThan(-size / 4);
      expect(world(left, slot(ml, 'arrow'))[1]).toBeLessThan(-0.1 * size);
      expect(world(right, slot(mr, 'arrow'))[1]).toBeGreaterThan(0.1 * size);
      // Side index lies at distinct world quadrants across all three positions.
      const sides = [world(centre, slot(mc, 'side-index')), world(left, slot(ml, 'side-index')), world(right, slot(mr, 'side-index'))];
      for (let i = 0; i < sides.length; i++)
        for (let j = i + 1; j < sides.length; j++) {
          const d = Math.hypot(sides[i]![0] - sides[j]![0], sides[i]![1] - sides[j]![1]);
          expect(d).toBeGreaterThan(0.25 * size);
        }
    },
  );
});

describe('lift model (VIS-014, VIS-016)', () => {
  it('VIS-014 a lift is a belt platform carried between four posts on levelling feet that reach above its top level', async () => {
    const view = await viewOf(liftScene, 'lift');
    const pieces = partModel(view)!;
    const [length, thickness, width] = view.pose.size;
    expect(['band', 'rail-a', 'rail-b', 'drum-a', 'drum-b'].map((s) => slot(pieces, s).role)).toEqual([
      'band',
      'frame',
      'frame',
      'steel',
      'steel',
    ]);
    expect(top(slot(pieces, 'band'))).toBeCloseTo(thickness / 2, 9);
    const posts = pieces.filter((p) => p.slot.startsWith('leg-post'));
    expect(posts.length).toBe(4);
    const stroke = view.state.strokeM as number;
    for (const post of posts) {
      expect(top(post)).toBeGreaterThan(thickness / 2 + stroke); // above the platform at the top level
      expect(Math.abs(post.at[2])).toBeGreaterThan(width / 2 + BELT.rail.width); // beside the platform, not in its way
      expect(Math.abs(post.at[0])).toBeLessThan(length / 2);
    }
    feetOnFloor(view, pieces);
    const bounds = modelBounds(view)!;
    expect(bounds.max[2]).toBeLessThan(width / 2 + LIFT.post + 0.1);
  });

  it('VIS-016 a lift at its upper level draws the platform one pitch higher, and its posts stay where they stand', async () => {
    const low = await viewOf(liftScene, 'lift');
    const high = await viewOf(liftScene, 'lift', { 'Lift1.up': true }, 3000);
    expect(high.state.text).toBe('level 2');
    const [a, b] = [partModel(low)!, partModel(high)!];
    expect(worldY(high, slot(b, 'band')) - worldY(low, slot(a, 'band'))).toBeCloseTo(high.state.levelPitchM as number, 6);
    for (const fixed of ['leg-post-0', 'foot-post-3', 'beam-a', 'motor'])
      expect(worldY(high, slot(b, fixed))).toBeCloseTo(worldY(low, slot(a, fixed)), 9);
    // The box that holds the lift does not change as it travels: its posts hold every level.
    const box = (v: PartView) => {
      const m = modelBounds(v)!;
      return [m.min[1] + v.pose.p[1], m.max[1] + v.pose.p[1]];
    };
    box(high).forEach((v, i) => expect(v).toBeCloseTo(box(low)[i]!, 9));
  });

  it('PL-24 VIS-016 the platform of a running lift is a belt that runs: its joint goes round, and its arrows are still marks', async () => {
    const view = await viewOf(liftScene, 'lift');
    const drawn = (context: { travel: number; stillMarks?: boolean }, v = running(view)) => partModel(v, context)!;
    expect(shown(drawn({ travel: 0.1 }), 'joint-')).not.toEqual(shown(drawn({ travel: 0 }), 'joint-'));
    expect(slot(drawn({ travel: 0 }), 'band').role).toBe('bandRun');
    expect(shown(drawn({ travel: 0 }), 'mark-')).toEqual([]);
    const marks = shown(drawn({ travel: 0, stillMarks: true }), 'mark-');
    expect(marks.length).toBeGreaterThanOrEqual(2);
    expect(marks.every((m) => m.yaw === Math.PI / 2)).toBe(true);
    expect(shown(drawn({ travel: 0, stillMarks: true }, view), 'mark-')).toEqual([]);
  });
});
