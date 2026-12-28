/**
 * The manipulator models (plan-vis C5; VIS-014, VIS-016): the two-axis pick and place and the three-axis gantry as the real plant core
 * publishes them. A part view is posed at the head, so the frame is checked in the world, where it must not move.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import type { PartView, PlantCore, PlantSceneFile, Vec3 } from '../../contracts';
import sceneTransfer from '../../../../plant-scenes/belt-to-belt-transfer/scene.json';
import scene3Axis from '../../../../plant-scenes/three-axis-palletizing/scene.json';
import sceneAssembly from '../../../../plant-scenes/two-axis-assembly/scene.json';
import { BOX_BASE } from '../../core/parts/items';
import { createPlantCore } from '../../core/plantCore';
import { cameraPosition, firstViewCamera, fitCamera } from '../camera';
import { paletteFor } from '../displayModes';
import { snapshotBounds } from '../geometry';
import { roleLook } from '../look';
import { openingView } from '../opening';
import { pieceGeometry } from '../renderer';
import { contextOf, partModel, pieceExtent } from './index';
import { MANIPULATORS } from './manipulators';
import { bottom, slot, top } from './models.fixtures';
import { rasterize, worldBoxes } from './raster.fixtures';
import { rotate, type Piece } from './shared';

const cores: PlantCore[] = [];
afterEach(() => cores.splice(0).forEach((core) => core.dispose()));

/** The view of a lone manipulator of kind `part` with its axes at rest, as the real core publishes it. */
async function rest(part: string): Promise<PartView> {
  const scene: PlantSceneFile = {
    schemaVersion: 1,
    name: 'manipulator',
    parts: [{ id: 'it', part, name: 'It', position: [0, 0, 0], rotationYDeg: 0, config: {} }],
    cameras: [],
  };
  const core = await createPlantCore(scene);
  cores.push(core);
  return core.snapshot().parts.find((p) => p.id === 'it')!;
}

/** The same view with its axes at x, y, z metres: the pose follows the head, as the core's does. */
const moved = (view: PartView, [x, y, z]: Vec3): PartView => ({
  ...view,
  pose: { ...view.pose, p: [view.pose.p[0] + x, view.pose.p[1] + y, view.pose.p[2] + z] },
  state: { ...view.state, x, y, z },
});
/** The centre of a piece in the world (the part is not turned). */
const world = (view: PartView, p: Piece): Vec3 => [p.at[0] + view.pose.p[0], p.at[1] + view.pose.p[1], p.at[2] + view.pose.p[2]];
/** The box that holds every piece, in the world. */
function hull(view: PartView, pieces: readonly Piece[]): { min: Vec3; max: Vec3 } {
  const min = [Infinity, Infinity, Infinity] as [number, number, number];
  const max = [-Infinity, -Infinity, -Infinity] as [number, number, number];
  for (const p of pieces) {
    const c = world(view, p);
    const e = pieceExtent(p);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, c[i]! - e[i]!);
      max[i] = Math.max(max[i]!, c[i]! + e[i]!);
    }
  }
  return { min, max };
}
/** The x and z extent of a box. */
const footprint = (h: { min: Vec3; max: Vec3 }) => [h.min[0], h.max[0], h.min[2], h.max[2]];
/** Expect `got` to be the point `want`, within float noise. */
const same = (got: Vec3, want: Vec3) => expect(got).toEqual([...want].map((v) => expect.closeTo(v, 9)) as unknown as Vec3);
const model = (view: PartView): Piece[] => partModel(view)!;

describe('manipulator models (VIS-014)', () => {
  it('PRT-009 the manipulator family draws the pick and place and the gantry', () => {
    expect(Object.keys(MANIPULATORS)).toContain('pick-place');
    expect(Object.keys(MANIPULATORS)).toContain('gantry');
  });

  it('VIS-014 a pick and place is a beam on two columns with levelling feet, a carriage, a slide and a head', async () => {
    const view = await rest('pick-place');
    const pieces = model(view);
    expect(['beam', 'leg-a', 'leg-b', 'carriage', 'slide', 'head'].map((s) => slot(pieces, s).role)).toEqual([
      'frame',
      'frame',
      'frame',
      'housing',
      'frame',
      'steel',
    ]);
    expect(pieces.filter((p) => p.slot.startsWith('foot-')).length).toBe(2);
    for (const foot of pieces.filter((p) => p.slot.startsWith('foot-'))) expect(bottom(foot) + view.pose.p[1]).toBeCloseTo(0, 9);
    expect(slot(pieces, 'beam').shape.kind).toBe('extrusion');
    expect(pieceExtent(slot(pieces, 'head'))[0]).toBeGreaterThan(0.05);
  });

  it('VIS-014 the x axis moves the carriage, the slide and the head along the beam, and the frame stays', async () => {
    const view = await rest('pick-place');
    const a = model(view);
    const b = model(moved(view, [0.5, 0, 0]));
    const wa = (s: string) => world(view, slot(a, s));
    const wb = (s: string) => world(moved(view, [0.5, 0, 0]), slot(b, s));
    for (const s of ['carriage', 'slide', 'head']) expect(wb(s)[0] - wa(s)[0]).toBeCloseTo(0.5, 9);
    for (const s of ['beam', 'leg-a', 'leg-b', 'foot-a', 'foot-b']) same(wb(s), wa(s));
  });

  it('VIS-014 the y axis lifts the head', async () => {
    const view = await rest('pick-place');
    const up = moved(view, [0, 0.4, 0]);
    expect(world(up, slot(model(up), 'head'))[1] - world(view, slot(model(view), 'head'))[1]).toBeCloseTo(0.4, 9);
  });

  // It was one slide, made anew at each step as long as it had to be. An axis of a machine has a fixed length: it is a telescope now.
  it('PL-10 the y axis is a telescope: its stages keep their length, slide inside one another and end on the head', async () => {
    for (const part of ['pick-place', 'gantry'] as const) {
      const view = await rest(part);
      const stroke = view.state.strokeY as number;
      const shapes = new Set<string>();
      for (const y of [0, stroke / 3, stroke]) {
        const pieces = model(moved(view, [0, y, 0]));
        const nest = [slot(pieces, 'mast'), ...pieces.filter((p) => p.slot.startsWith('stage-')), slot(pieces, 'slide')];
        expect(nest.length).toBeGreaterThanOrEqual(3);
        shapes.add(JSON.stringify(nest.map((p) => p.shape)));
        for (let i = 1; i < nest.length; i++) {
          const [outer, inner] = [nest[i - 1]!, nest[i]!];
          expect(top(inner) - bottom(outer)).toBeGreaterThanOrEqual(0.05); // always held
          expect(top(inner)).toBeLessThanOrEqual(top(nest[0]!)); // and never out of the top of the housing
          expect(bottom(inner)).toBeLessThan(bottom(outer));
          expect(pieceExtent(inner)[0]).toBeLessThan(pieceExtent(outer)[0]);
        }
        expect(bottom(nest.at(-1)!)).toBeCloseTo(top(slot(pieces, 'head')), 9);
      }
      expect(shapes.size).toBe(1);
    }
  });

  it('VIS-014 the footprint of a pick and place is the same in every state', async () => {
    const view = await rest('pick-place');
    const strokeX = view.state.strokeX as number;
    const strokeY = view.state.strokeY as number;
    const frameBox = (v: PartView) =>
      hull(
        v,
        model(v).filter((p) => p.slot !== 'head'),
      );
    const first = hull(view, model(view));
    for (const at of [
      [strokeX, strokeY, 0],
      [strokeX / 2, 0, 0],
      [0, strokeY, 0],
    ] as Vec3[]) {
      const v = moved(view, at);
      const h = hull(v, model(v));
      expect(footprint(h)).toEqual(footprint(first).map((v) => expect.closeTo(v, 9)) as number[]);
      expect(frameBox(v).min[0]).toBeCloseTo(frameBox(view).min[0], 9);
    }
  });

  it('VIS-014 a gantry stands on four columns under two rails, with a bridge, a carriage, a slide and a head', async () => {
    const view = await rest('gantry');
    const pieces = model(view);
    expect(pieces.filter((p) => p.slot.startsWith('foot-')).length).toBe(4);
    expect(['rail-a', 'rail-b', 'bridge', 'carriage', 'slide', 'head'].map((s) => slot(pieces, s).role)).toEqual([
      'frame',
      'frame',
      'painted',
      'housing',
      'frame',
      'steel',
    ]);
    const [rail] = [slot(pieces, 'rail-a'), slot(pieces, 'rail-b')];
    expect(pieceExtent(rail)[0]).toBeGreaterThan(pieceExtent(rail)[2]); // the rails run along x, the bridge across them
    expect(pieceExtent(slot(pieces, 'bridge'))[2]).toBeGreaterThan(pieceExtent(slot(pieces, 'bridge'))[0]);
  });

  it('VIS-014 each gantry axis moves its own piece: x the bridge, z the carriage, y the head', async () => {
    const view = await rest('gantry');
    const rest0 = model(view);
    const w0 = (s: string) => world(view, slot(rest0, s));
    const byX = moved(view, [0.6, 0, 0]);
    const byZ = moved(view, [0, 0, 0.5]);
    const byY = moved(view, [0, 0.4, 0]);
    expect(world(byX, slot(model(byX), 'bridge'))[0] - w0('bridge')[0]).toBeCloseTo(0.6, 9);
    expect(world(byX, slot(model(byX), 'carriage'))[0] - w0('carriage')[0]).toBeCloseTo(0.6, 9);
    expect(world(byZ, slot(model(byZ), 'carriage'))[2] - w0('carriage')[2]).toBeCloseTo(0.5, 9);
    same(world(byZ, slot(model(byZ), 'bridge')), w0('bridge')); // the bridge does not follow z
    expect(world(byY, slot(model(byY), 'head'))[1] - w0('head')[1]).toBeCloseTo(0.4, 9);
    same(world(byY, slot(model(byY), 'carriage')), w0('carriage'));
    for (const s of ['rail-a', 'rail-b', 'leg-a', 'leg-d']) for (const v of [byX, byY, byZ]) same(world(v, slot(model(v), s)), w0(s));
  });

  it('VIS-014 the footprint of a gantry is the same in every state, on the floor, and holds the whole stroke', async () => {
    const view = await rest('gantry');
    const [sx, sy, sz] = [view.state.strokeX, view.state.strokeY, view.state.strokeZ] as number[];
    const first = hull(view, model(view));
    for (const at of [
      [sx, sy, sz],
      [sx / 2, 0, sz / 2],
      [0, sy, sz],
    ] as Vec3[]) {
      const v = moved(view, at);
      const h = hull(v, model(v));
      expect(footprint(h)).toEqual(footprint(first).map((v) => expect.closeTo(v, 9)) as number[]);
    }
    expect(first.min[1]).toBeCloseTo(0, 9);
    expect(first.min[0]).toBeLessThan(0);
    expect(first.max[0]).toBeGreaterThan(sx!);
    expect(first.max[2]).toBeGreaterThan(sz!);
    for (const foot of model(view).filter((p) => p.slot.startsWith('foot-'))) expect(bottom(foot) + view.pose.p[1]).toBeCloseTo(0, 9);
  });

  it('VIS-016 (S3-02) clamp gripper draws actuator housing, closing jaws with rubber pads, and gripping status lamp', async () => {
    const base = moved(await rest('pick-place'), [0.4, 0.5, 0]);
    const openView: PartView = { ...base, state: { ...base.state, gripper: 'clamp', closeFraction: 0, holding: false } };
    const gripped = { ...base.signals, gripped: true };
    const gripView: PartView = { ...base, signals: gripped, state: { ...base.state, gripper: 'clamp', closeFraction: 1, holding: true } };
    const open = model(openView);
    const grip = model(gripView);

    expect(slot(open, 'gripper-body').role).toBe('housing');
    expect(slot(open, 'gripper-bezel').role).toBe('collar');
    expect(slot(open, 'gripper-lamp').role).toBe('lampOff');
    expect(slot(grip, 'gripper-lamp').role).toBe('lamp');
    expect(slot(open, 'jaw-pad-a').role).toBe('rubber');
    expect(slot(open, 'jaw-pad-b').role).toBe('rubber');

    // Across the item (z), as wide apart as a box is; they closed along x, inside the box they held (PL-11).
    const gap = (pieces: readonly Piece[]) => Math.abs(slot(pieces, 'jaw-b').at[2] - slot(pieces, 'jaw-a').at[2]);
    expect(gap(open) - gap(grip)).toBeGreaterThanOrEqual(0.12);
    expect(slot(open, 'jaw-a').at[1]).toBeLessThan(slot(open, 'head').at[1]);
  });

  it('VIS-016 (S3-02) vacuum gripper draws manifold, 4 rubber suction cups that engage when gripping, and status lamp', async () => {
    const base = moved(await rest('gantry'), [0.5, 0.4, 0.3]);
    const openView: PartView = { ...base, state: { ...base.state, gripper: 'vacuum', closeFraction: 0, holding: false } };
    const gripped = { ...base.signals, gripped: true };
    const gripView: PartView = { ...base, signals: gripped, state: { ...base.state, gripper: 'vacuum', closeFraction: 1, holding: true } };
    const open = model(openView);
    const grip = model(gripView);

    expect(slot(open, 'gripper-manifold').role).toBe('housing');
    expect(slot(open, 'gripper-bezel').role).toBe('collar');
    expect(slot(open, 'gripper-lamp').role).toBe('lampOff');
    expect(slot(grip, 'gripper-lamp').role).toBe('lamp');
    for (let i = 0; i < 4; i++) expect(slot(open, `cup-${i}`).role).toBe('rubber');
    // When gripping, suction bellows compress upward toward the manifold.
    expect(slot(grip, 'cup-0').at[1]).toBeGreaterThan(slot(open, 'cup-0').at[1]);
  });

  it('PL-23 the lamp of a gripper says what `gripped` says: not that its jaws close, and not what a broken sensor hides', async () => {
    const scene = sceneTransfer as unknown as PlantSceneFile;
    const lampAfter = async (fault?: string) => {
      const core = await createPlantCore(scene);
      cores.push(core);
      if (fault) core.act('Pick1', fault);
      core.apply({ 'Pick1.grip': true }); // with nothing under it
      core.advance(1000);
      const view = core.snapshot().parts.find((p) => p.part === 'pick-place')!;
      expect(view.state.closeFraction).toBe(1);
      return [view.signals.gripped, slot(model(view), 'gripper-lamp').role, slot(model(view), 'gripper-front-lamp').role];
    };
    expect(await lampAfter()).toEqual([false, 'lampOff', 'lampOff']);
    expect(await lampAfter('gripFail')).toEqual([false, 'lampOff', 'lampOff']);
    expect(await lampAfter('grippedStuckOn')).toEqual([true, 'lamp', 'lamp']);
  });

  it('VIS-014 (S3-07) pick-place and gantry have steel linear rails, drive motor housings, gussets, and Y guide hardware', async () => {
    const pick = model(await rest('pick-place'));
    expect(slot(pick, 'guide-x').role).toBe('steel');
    // A drive has the colour of a drive on every part, as the motor of a belt does (PL-10); it had the blue of the carriage.
    expect(slot(pick, 'motor-x').role).toBe('motor');
    expect(slot(pick, 'gusset-a').role).toBe('steel');
    expect(slot(pick, 'gusset-b').role).toBe('steel');
    expect(slot(pick, 'motor-y').role).toBe('motor');
    expect(slot(pick, 'guide-y').role).toBe('steel');

    const gan = model(await rest('gantry'));
    expect(slot(gan, 'guide-xa').role).toBe('steel');
    expect(slot(gan, 'guide-xb').role).toBe('steel');
    expect(slot(gan, 'guide-z').role).toBe('steel');
    expect(slot(gan, 'motor-x').role).toBe('motor');
    expect(slot(gan, 'motor-z').role).toBe('motor');
    expect(slot(gan, 'motor-y').role).toBe('motor');
    expect(slot(gan, 'truck-a').role).toBe('housing');
    expect(slot(gan, 'truck-b').role).toBe('housing');
    for (const s of ['gusset-a', 'gusset-b', 'gusset-c', 'gusset-d']) expect(slot(gan, s).role).toBe('steel');
  });

  it('VIS-016 (C10) a gantry that grips shows the striped mark across its head and along its bridge; open, the mark is dark', async () => {
    const base = moved(await rest('gantry'), [0.9, 0.6, 0.6]);
    const at = (holding: boolean) => {
      const state = { ...base.state, holding, closeFraction: holding ? 1 : 0 };
      return model({ ...base, signals: { ...base.signals, gripped: holding }, state });
    };
    const marks = (pieces: readonly Piece[]) => pieces.filter((p) => p.slot.startsWith('grip-'));
    const open = marks(at(false));
    const grip = marks(at(true));
    expect(open.length).toBeGreaterThanOrEqual(5);
    expect(new Set(open.map((p) => p.role))).toEqual(new Set(['lampOff']));
    // Gripping: lit and rubber bands in turn, the pick-place's striped pad, as wide as the head.
    const roles = grip.map((p) => p.role);
    expect(new Set(roles)).toEqual(new Set(['lamp', 'rubber']));
    const across = grip.filter((p) => p.slot.startsWith('grip-mark'));
    const span = Math.max(...across.map((p) => p.at[0] + pieceExtent(p)[0])) - Math.min(...across.map((p) => p.at[0] - pieceExtent(p)[0]));
    expect(span).toBeCloseTo(base.pose.size[0], 9);
    // No deeper than the bezel they lie on: a band that sticks out meets what stands beside the belt before the gripper does (PL-11).
    const bezel = pieceExtent(slot(model(base), 'gripper-bezel'))[2];
    expect(across.map((p) => pieceExtent(p)[2])).toEqual(across.map(() => expect.closeTo(bezel, 9)));
    expect(across.map((p) => p.role)).toEqual(across.map((_, i) => (i % 2 === 0 ? 'lamp' : 'rubber')));
  });

  it('VIS-014 (C10) the fixed rails and the moving bridge of a gantry are told apart by colour and by section', async () => {
    const pieces = model(await rest('gantry'));
    const palette = paletteFor({ mode: 'light', reducedMotion: false });
    const colour = (s: string) => roleLook(slot(pieces, s).role, 'gantry', palette).colour;
    expect(colour('bridge')).not.toBe(colour('rail-a'));
    expect(slot(pieces, 'bridge').shape.kind).not.toBe(slot(pieces, 'rail-a').shape.kind);
  });

  it('VIS-014 (C10) the opening view of three-axis-palletizing does not lay the bridge over the rails', async () => {
    // The renderer's opening view: the first preset raised as firstViewCamera does, fitted to the snapshot on a 16:9 panel.
    const scene = scene3Axis as unknown as PlantSceneFile;
    const core = await createPlantCore(scene);
    cores.push(core);
    const snapshot = core.snapshot();
    const fit = fitCamera(firstViewCamera(scene.cameras[0]!), snapshotBounds(snapshot)!, 16 / 9);
    const camera = { position: cameraPosition(fit), target: fit.target };
    const gantry = snapshot.parts.find((p) => p.part === 'gantry')!;
    const shown = model(gantry).filter((p) => p.visible);
    const boxes = worldBoxes([gantry]);
    const cell = { w: 640, h: 360 };
    const frame = (prefixes: string[]) => {
      const depth = new Float64Array(cell.w * cell.h);
      const pixels = rasterize(
        boxes.filter((_, i) => prefixes.some((s) => shown[i]!.slot.startsWith(s))),
        camera,
        depth,
        cell,
      );
      return { pixels, depth };
    };
    const rails = frame(['rail-', 'guide-x']);
    const bridge = frame(['bridge', 'guide-z']);
    // A bridge pixel is laid over a rail where the rail is seen there too, more than 0.15 m nearer or farther: not where they meet.
    let bridgePixels = 0;
    let over = 0;
    for (let i = 0; i < bridge.pixels.length; i++) {
      if (bridge.pixels[i]! < 0) continue;
      bridgePixels++;
      if (rails.pixels[i]! >= 0 && Math.abs(rails.depth[i]! - bridge.depth[i]!) > 0.15) over++;
    }
    expect(bridgePixels).toBeGreaterThan(500);
    expect(over / bridgePixels).toBeLessThanOrEqual(0.02);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The three scenes that have a manipulator (PL-10, PL-11), measured on the pieces at both ends of every stroke.
// ---------------------------------------------------------------------------------------------------------------------

const SCENES = {
  'two-axis-assembly': { scene: sceneAssembly, id: 'pick' },
  'belt-to-belt-transfer': { scene: sceneTransfer, id: 'pick' },
  'three-axis-palletizing': { scene: scene3Axis, id: 'gantry' },
} as const;
/** Machines no scene has, at the ends of what a person may set: the longest and the shortest strokes, digital, with either gripper. */
const lone = (part: string, config: Record<string, string | number>) => ({
  scene: {
    schemaVersion: 1,
    name: part,
    parts: [{ id: 'it', part, name: 'It', position: [0, 0.4, 0], rotationYDeg: 0, config }],
    cameras: [],
  },
  id: 'it',
});
const LONE = {
  'gantry, long, clamp': lone('gantry', { variant: 'digital', gripper: 'clamp', strokeXM: 3, strokeYM: 0.2, strokeZM: 0.4 }),
  'gantry, deep, vacuum': lone('gantry', { variant: 'digital', strokeXM: 0.4, strokeYM: 1.2, strokeZM: 3 }),
  'pick and place, short and tall': lone('pick-place', { variant: 'digital', gripper: 'clamp', strokeXM: 0.4, strokeYM: 1.2 }),
  'pick and place, long and low': lone('pick-place', { variant: 'digital', strokeXM: 3, strokeYM: 0.2 }),
} as const;
type SceneId = keyof typeof SCENES;
type MachineId = SceneId | keyof typeof LONE;
const SCENE_IDS = Object.keys(SCENES) as SceneId[];
const MACHINES = { ...SCENES, ...LONE };
const MACHINE_IDS = Object.keys(MACHINES) as MachineId[];

type Box = { min: Vec3; max: Vec3 };
/** A piece and the boxes that hold it in the world: one, or a row of small ones along a cable. */
interface Solid {
  piece: Piece;
  boxes: Box[];
}
const NOT_SOLID: ReadonlySet<string> = new Set(['beam', 'zone', 'spot', 'emit', 'mark', 'ink']);
/** An extruded plate, bracket or half ring as the strips its section is made of, so what lies in the hollow of it is not inside it. */
function strips(p: Piece, view: PartView): Box[] {
  if (p.shape.kind !== 'extrusion') return [];
  const { axis, length, section } = p.shape;
  const turn = (v: Vec3) => rotate(view.pose.q, p.q ? rotate(p.q, v) : v);
  const centre = rotate(view.pose.q, p.at).map((v, i) => v + view.pose.p[i]!);
  const way = turn(axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1]).map(Math.abs);
  const k = way.indexOf(Math.max(...way)); // the axis of the world it runs along
  const [i, j] = [0, 1, 2].filter((n) => n !== k) as [number, number];
  const outline = section.map(([a, b]) => turn(axis === 'x' ? [0, b, a] : axis === 'y' ? [a, 0, b] : [a, b, 0]));
  const cuts = [...new Set(outline.map((v) => Number(v[i]!.toFixed(7))))].sort((a, b) => a - b);
  return cuts.slice(1).flatMap((to, n) => {
    const from = cuts[n]!;
    const middle = (from + to) / 2;
    const hits = outline
      .flatMap((v, m) => {
        const w = outline[(m + 1) % outline.length]!;
        return v[i]! < middle !== w[i]! < middle ? [v[j]! + ((w[j]! - v[j]!) * (middle - v[i]!)) / (w[i]! - v[i]!)] : [];
      })
      .sort((a, b) => a - b);
    return Array.from({ length: hits.length / 2 }, (_, m) => {
      const [min, max] = [
        [0, 0, 0],
        [0, 0, 0],
      ] as [number[], number[]];
      [min[i], max[i]] = [centre[i]! + from, centre[i]! + to];
      [min[j], max[j]] = [centre[j]! + hits[2 * m]!, centre[j]! + hits[2 * m + 1]!];
      [min[k], max[k]] = [centre[k]! - length / 2, centre[k]! + length / 2];
      return { min, max } as unknown as Box;
    });
  });
}
/** Every solid piece of a part in the world. The parts of these scenes are turned by right angles, so a box stays a box. */
function solids(view: PartView, parts: readonly PartView[], scene: PlantSceneFile): Solid[] {
  const put = (at: Vec3, half: Vec3): Box => {
    const c = rotate(view.pose.q, at).map((v, i) => v + view.pose.p[i]!);
    const e = rotate(view.pose.q, half).map(Math.abs);
    return { min: c.map((v, i) => v - e[i]!) as unknown as Vec3, max: c.map((v, i) => v + e[i]!) as unknown as Vec3 };
  };
  const pieces = partModel(view, { ...contextOf(view, parts), scenePart: scene.parts.find((p) => p.id === view.id) }) ?? [];
  return pieces
    .filter((p) => p.visible && !NOT_SOLID.has(p.role))
    .map((p) => {
      if (p.shape.kind === 'extrusion' && !p.shape.recessDark) return { piece: p, boxes: strips(p, view) };
      if (p.shape.kind !== 'tube') return { piece: p, boxes: [put(p.at, pieceExtent(p))] };
      const { radius, points } = p.shape;
      const own = points.map((q) => new THREE.Vector3(...(p.q ? rotate(p.q, q) : q)).add(new THREE.Vector3(...p.at)));
      // The same curve the renderer draws a cable along.
      const along = new THREE.CatmullRomCurve3(own, false, 'catmullrom', 0.35).getPoints(points.length * 20);
      return { piece: p, boxes: along.map((q) => put([q.x, q.y, q.z], [radius, radius, radius])) };
    });
}
/** How deep two boxes lie in each other, in metres; negative: how far apart they are. */
const depth = (a: Box, b: Box) => Math.min(...[0, 1, 2].map((i) => Math.min(a.max[i]!, b.max[i]!) - Math.max(a.min[i]!, b.min[i]!)));
const hulls = new WeakMap<Solid, Box>();
const hullOf = (s: Solid): Box => {
  if (s.boxes.length === 1) return s.boxes[0]!;
  const known = hulls.get(s);
  if (known) return known;
  const edge = (pick: 'min' | 'max', most: (...v: number[]) => number) =>
    [0, 1, 2].map((i) => most(...s.boxes.map((b) => b[pick][i]!))) as unknown as Vec3;
  const box = { min: edge('min', Math.min), max: edge('max', Math.max) };
  hulls.set(s, box);
  return box;
};
const deepest = (a: Solid, b: Solid) => {
  const far = depth(hullOf(a), hullOf(b));
  if (far < -0.01) return far;
  return Math.max(...a.boxes.flatMap((p) => b.boxes.map((q) => depth(p, q))));
};

async function inScene(id: MachineId) {
  const scene = MACHINES[id].scene as unknown as PlantSceneFile;
  const core = await createPlantCore(scene);
  cores.push(core);
  const parts = core.snapshot().parts;
  const view = parts.find((p) => p.id === MACHINES[id].id)!;
  const [sx, sy, sz] = [view.state.strokeX, view.state.strokeY, view.state.strokeZ] as [number, number, number];
  const ends = [0, sx].flatMap((x) => [0, sy].flatMap((y) => (sz ? [0, sz] : [0]).map((z): Vec3 => [x, y, z])));
  return {
    view,
    parts,
    scene,
    others: () => parts.filter((p) => p.id !== view.id).flatMap((p) => solids(p, parts, scene).map((s) => ({ ...s, of: p.id }))),
    /** Both ends of every stroke, and a place on the way. */
    stops: [...ends, [sx * 0.37, sy * 0.41, sz * 0.53] as Vec3],
    at: (stop: Vec3, state: PartView['state'] = {}): PartView => {
      const v = moved(view, stop);
      return { ...v, state: { ...v.state, ...state } };
    },
    drawn: (v: PartView) =>
      solids(
        v,
        parts.map((p) => (p.id === v.id ? v : p)),
        scene,
      ),
  };
}

/**
 * What slides inside something else on purpose: a stage in the housing or in the stage before it, the arm of
 * a jaw in the body of the clamp, and a cup that folds up into its plate.
 */
const FITS = [/^(mast|guide-y|stage-\d|slide)$/, /^(jaw-arm-[ab]|gripper-body)$/, /^(cup-\d|head)$/];
const fits = (a: string, b: string) => FITS.some((f) => f.test(a) && f.test(b));

describe('PL-11 a manipulator in its scene', () => {
  for (const id of SCENE_IDS) {
    it(`${id}: it stands beside the belts and passes through nothing of the scene`, async () => {
      const { others, stops, at, drawn } = await inScene(id);
      const around = others();
      expect(around.length).toBeGreaterThan(50);
      const bad = new Set<string>();
      for (const stop of stops) {
        for (const mine of drawn(at(stop)))
          for (const o of around) if (deepest(mine, o) > 0.001) bad.add(`${mine.piece.slot} in ${o.of}/${o.piece.slot}`);
      }
      expect([...bad]).toEqual([]);
    }, 60000);
  }

  // It stood at x 1.7, inside the stroke. Each axis is straight, so what a piece sweeps is the box round its places at the eight corners.
  it('three-axis-palletizing: the stack light stands out of the whole stroke of the head, and of a box that it carries', async () => {
    const { others, stops, at, drawn } = await inScene('three-axis-palletizing');
    const swept = new Map<string, Box>();
    const sweep = (slot: string, box: Box) => {
      const { min, max } = swept.get(slot) ?? box;
      const [low, high] = [min.map((v, i) => Math.min(v, box.min[i]!)), max.map((v, i) => Math.max(v, box.max[i]!))];
      swept.set(slot, { min: low as unknown as Vec3, max: high as unknown as Vec3 });
    };
    // Lower than this it is being put down. At the very end of X its edge would then stand 10 mm over the foot plate of the light.
    const carried = 0.02;
    for (const stop of stops)
      for (const holding of [false, true]) {
        const v = at(stop, { holding });
        for (const s of drawn(v)) if (/^(stage|slide|head|gripper|grip-mark|cup|hose)/.test(s.piece.slot)) sweep(s.piece.slot, hullOf(s));
        const [x, y, z] = v.pose.p;
        const under = Math.max(y - v.pose.size[1] / 2, carried + 0.3);
        const [w, d] = [BOX_BASE[0] / 2, BOX_BASE[1] / 2];
        sweep('box', { min: [x - w, under - 0.3, z - d], max: [x + w, under, z + d] });
      }
    const light = others().filter((o) => o.of === 'light');
    expect(light.length).toBeGreaterThan(10);
    const near = [...swept].flatMap(([slot, box]) =>
      light
        .map((o) => ({ to: o.piece.slot, mm: Math.round(-1000 * Math.max(...o.boxes.map((b) => depth(box, b)))) }))
        .filter(({ mm }) => mm < (slot === 'box' ? 0 : 40))
        .map(({ to, mm }) => `${slot} ${mm} mm from ${to}`),
    );
    expect(near).toEqual([]);
  }, 60000);

  it('three-axis-palletizing: the wires of the stack light lie on no place of the floor that the head comes down to', async () => {
    const { view, others, stops } = await inScene('three-axis-palletizing');
    const wires = others().filter((o) => o.of === 'light' && o.piece.slot.startsWith('conduit-box'));
    expect(wires.length).toBe(2);
    const reach = (i: 0 | 2) => [Math.min(...stops.map((s) => s[i])), Math.max(...stops.map((s) => s[i]))] as const;
    const [[x0, x1], [z0, z1]] = [reach(0), reach(2)];
    const [w, h, d] = view.pose.size;
    const [x, y, z] = view.pose.p;
    const swept: Box = { min: [x + x0 - w / 2, y - h / 2, z + z0 - d / 2], max: [x + x1 + w / 2, y + h / 2, z + z1 + d / 2] };
    expect(wires.filter((o) => o.boxes.some((b) => depth(b, swept) > 0)).map((o) => o.piece.slot)).toEqual([]);
  });

  for (const id of MACHINE_IDS) {
    it(`${id}: what moves passes through nothing of the machine itself`, async () => {
      const { stops, at, drawn } = await inScene(id);
      const all = stops.map((stop) => new Map(drawn(at(stop)).map((s) => [s.piece.slot, s])));
      const slots = [...new Set(all.flatMap((m) => [...m.keys()]))];
      const bad = new Set<string>();
      for (const [i, a] of slots.entries())
        for (const b of slots.slice(i + 1)) {
          if (fits(a, b)) continue;
          const pairs = all.flatMap((m) => (m.has(a) && m.has(b) ? [[m.get(a)!, m.get(b)!] as const] : []));
          // Two pieces that never move against each other are bolted together, and may well lie in each other.
          const gaps = pairs.map(([p, q]) => hullOf(p).min.map((v, k) => v - hullOf(q).min[k]!));
          if (gaps.every((g) => g.every((v, k) => Math.abs(v - gaps[0]![k]!) < 0.002))) continue;
          for (const [p, q] of pairs) if (deepest(p, q) > 0.0035) bad.add(`${a} in ${b}`);
        }
      expect([...bad]).toEqual([]);
    }, 60000);

    it(`${id}: nothing floats: every piece holds on to another, down to the floor`, async () => {
      const { stops, at, drawn } = await inScene(id);
      for (const stop of stops) {
        const all = drawn(at(stop));
        const held = new Set(all.filter((s) => s.boxes.some((b) => b.min[1] < 0.001)));
        for (let before = -1; before < held.size;) {
          before = held.size;
          for (const s of all) if (!held.has(s) && [...held].some((h) => deepest(s, h) > -0.0035)) held.add(s);
        }
        expect(all.filter((s) => !held.has(s)).map((s) => s.piece.slot)).toEqual([]);
      }
    }, 60000);
  }

  for (const id of SCENE_IDS) {
    it(`${id}: the gripper takes the item from outside, and its rubber is on it`, async () => {
      const { stops, at, drawn } = await inScene(id);
      for (const stop of stops) {
        const v = at(stop, { holding: true, closeFraction: 1 });
        const [x, y, z] = v.pose.p;
        const under = y - v.pose.size[1] / 2; // what is held touches the bottom of the core's pad
        const item: Box = {
          min: [x - BOX_BASE[0] / 2, under - 0.2, z - BOX_BASE[1] / 2],
          max: [x + BOX_BASE[0] / 2, under, z + BOX_BASE[1] / 2],
        };
        const all = drawn(v).map((s) => ({ slot: s.piece.slot, role: s.piece.role, in: Math.max(...s.boxes.map((b) => depth(b, item))) }));
        expect(all.filter((s) => s.in > 0.0005).map((s) => s.slot)).toEqual([]);
        expect(all.filter((s) => s.role === 'rubber' && s.in > -0.0005).length).toBeGreaterThanOrEqual(2);
      }
    });
  }

  it('PL-10 every motor has its cable, the machine its supply and the gripper its air, and no end of them hangs loose', async () => {
    for (const id of MACHINE_IDS) {
      const { stops, at, drawn } = await inScene(id);
      for (const stop of stops) {
        const all = drawn(at(stop));
        const tubes = all.filter((s) => s.piece.shape.kind === 'tube');
        const motors = all.filter((s) => /^motor-[xyz]$/.test(s.piece.slot)).map((s) => s.piece.slot.at(-1));
        expect(tubes.map((s) => s.piece.slot).sort()).toEqual([...motors.map((axis) => `cable-${axis}`), 'hose-grip', 'supply'].sort());
        // Those that come down a column end in a box on the floor beside its plate, not in the steel of the plate.
        for (const name of ['supply', ...motors.filter((axis) => axis === 'x').map(() => 'cable-x')]) {
          const [box] = all.filter((s) => s.piece.slot === `${name}-box`);
          const tube = tubes.find((s) => s.piece.slot === name)!;
          expect([id, stop, name, !!box && deepest(box, { piece: tube.piece, boxes: [tube.boxes.at(-1)!] }) > 0]).toEqual([
            id,
            stop,
            name,
            true,
          ]);
          expect(box!.boxes[0]!.min[1]).toBeCloseTo(0, 6);
          expect(all.filter((s) => s.piece.slot.startsWith('foot-') && deepest(box!, s) > 0).map((s) => s.piece.slot)).toEqual([]);
        }
        for (const t of tubes) {
          const rest = all.filter((s) => s !== t);
          for (const end of [t.boxes[0]!, t.boxes.at(-1)!]) {
            const nearest = Math.max(...rest.map((s) => deepest({ piece: t.piece, boxes: [end] }, s)));
            expect([id, stop, t.piece.slot, end === t.boxes[0], nearest > -0.003 || nearest]).toEqual([
              id,
              stop,
              t.piece.slot,
              end === t.boxes[0],
              true,
            ]);
          }
        }
      }
    }
  }, 60000);

  it('PL-10 no cable is folded: it does not turn back on itself within a hand of its length', async () => {
    for (const id of MACHINE_IDS) {
      const { stops, at, drawn } = await inScene(id);
      for (const { piece: p } of drawn(at(stops[0]!))) {
        if (p.shape.kind !== 'tube' || p.role !== 'cable') continue;
        const curve = new THREE.CatmullRomCurve3(
          p.shape.points.map((v) => new THREE.Vector3(...v)),
          false,
          'catmullrom',
          0.35,
        );
        const steps = Math.ceil(curve.getLength() / 0.01);
        const ways = Array.from({ length: steps + 1 }, (_, k) => curve.getTangentAt(k / steps));
        const least = Math.min(...ways.map((way, k) => way.dot(ways[Math.min(k + 8, steps)]!)));
        expect([id, p.slot, least > -0.8 || least]).toEqual([id, p.slot, true]);
      }
    }
  }, 60000);

  it('PL-20 its name plate stands on what does not move, on the side the scene opens from', async () => {
    for (const id of SCENE_IDS) {
      const scene = SCENES[id].scene as unknown as PlantSceneFile;
      const core = await createPlantCore(scene);
      cores.push(core);
      const snapshot = core.snapshot();
      const view = snapshot.parts.find((p) => p.id === SCENES[id].id)!;
      const pieces = partModel(view, contextOf(view, snapshot.parts))!;
      const [plate, text] = [slot(pieces, 'tag-name'), slot(pieces, 'tag-name-text')];
      expect(text.shape).toMatchObject({ kind: 'text', text: view.name });
      expect((text.shape as { height: number }).height).toBeGreaterThan(0.018);
      const eye = cameraPosition(openingView(snapshot, snapshotBounds(snapshot)!, 16 / 9, scene.cameras[0]));
      const face = rotate(view.pose.q, plate.q ? rotate(plate.q, [0, 0, 1]) : [0, 0, 1]);
      const to = eye.map((v, i) => v - world(view, plate)[i]!);
      expect(face[0] * to[0]! + face[1] * to[1]! + face[2] * to[2]!).toBeGreaterThan(0.5);
      const later = moved(view, [0.3, 0.2, 0]);
      const after = partModel(later, contextOf(later, snapshot.parts))!;
      same(world(later, slot(after, 'tag-name')), world(view, plate));
    }
  });

  it('PL-23 a digital axis has a switch at each end, lit when the program reads that end, and a numeric one has none', async () => {
    for (const part of ['pick-place', 'gantry'] as const) {
      const lit = async (variant: string, signals: PartView['signals'] = {}) => {
        const scene: PlantSceneFile = {
          schemaVersion: 1,
          name: 'switches',
          parts: [{ id: 'it', part, name: 'It', position: [0, 0, 0], rotationYDeg: 0, config: { variant } }],
          cameras: [],
        };
        const core = await createPlantCore(scene);
        cores.push(core);
        const parts = core.snapshot().parts;
        const own = parts.find((p) => p.id === 'it')!;
        const view = { ...own, signals: { ...own.signals, ...signals } };
        const lamps = partModel(view, contextOf(view, parts))!.filter((p) => p.slot.startsWith('limit-') && p.slot.endsWith('-lamp'));
        return {
          all: lamps.length,
          lit: lamps
            .filter((p) => p.role === 'lamp')
            .map((p) => p.slot)
            .sort(),
        };
      };
      const axes = part === 'gantry' ? ['x', 'y', 'z'] : ['x', 'y'];
      // At rest the core reads the low end of every axis.
      expect(await lit('digital')).toEqual({ all: 2 * axes.length, lit: axes.map((l) => `limit-${l}-min-lamp`) as string[] });
      const away = Object.fromEntries(axes.map((l) => [`${l}AtMin`, false]));
      expect((await lit('digital', away)).lit).toEqual([]);
      expect((await lit('digital', { ...away, xAtMax: true })).lit).toEqual(['limit-x-max-lamp']);
      expect((await lit('numeric')).all).toBe(0);
    }
  });

  it('PL-23 the carriage stops a few millimetres from the switch of the end it is at, on a machine turned half round too', async () => {
    const digital = MACHINE_IDS.filter((id) => id !== 'three-axis-palletizing');
    for (const id of digital) {
      const { view, stops, at, drawn } = await inScene(id);
      const gantry = view.part === 'gantry';
      const ends = [
        ['min', stops[0]!],
        ['max', stops.at(-2)!],
      ] as const;
      for (const [end, stop] of ends) {
        const all = new Map(drawn(at(stop)).map((s) => [s.piece.slot, s]));
        const gap = (axis: string, name: string) =>
          -deepest(all.get(`limit-${axis}-${name}`)!, all.get(axis === 'x' && gantry ? 'truck-b' : 'carriage')!);
        for (const axis of gantry ? ['x', 'z'] : ['x']) {
          expect(gap(axis, end)).toBeGreaterThan(0.002);
          expect(gap(axis, end)).toBeLessThan(0.006);
          expect(gap(axis, end === 'min' ? 'max' : 'min')).toBeGreaterThan(0.05);
        }
      }
    }
  });

  it('PL-07 what a machine draws stays within its budget of pieces and triangles', async () => {
    // Before PL-10: 35 pieces and 7,032 triangles, 31 and 7,592, 63 and 15,880.
    // The floor boxes of its two cables, with their lids, are four pieces and 630 triangles of each.
    const budget = {
      'two-axis-assembly': [64, 14130],
      'belt-to-belt-transfer': [68, 15830],
      'three-axis-palletizing': [96, 21130],
    } as const;
    const { RoundedBoxGeometry } = await import('three/examples/jsm/geometries/RoundedBoxGeometry.js');
    const triangles = (p: Piece) => {
      const g = pieceGeometry(THREE, { RoundedBoxGeometry }, p.shape);
      return (g.index?.count ?? g.getAttribute('position').count) / 3;
    };
    for (const id of SCENE_IDS) {
      const { parts, scene, stops, at } = await inScene(id);
      for (const stop of stops) {
        const v = at(stop);
        const drawn = partModel(v, { ...contextOf(v, parts), scenePart: scene.parts.find((p) => p.id === v.id) })!.filter((p) => p.visible);
        expect(drawn.length).toBeLessThanOrEqual(budget[id][0]);
        expect(drawn.reduce((sum, p) => sum + triangles(p), 0)).toBeLessThanOrEqual(budget[id][1]);
      }
    }
  }, 60000);

  it('a machine asked for alone has none of what connects it to the rest', async () => {
    for (const part of ['pick-place', 'gantry'])
      expect(model(await rest(part)).filter((p) => /^(tag|cable|supply|hose|chain|tray|limit)/.test(p.slot))).toEqual([]);
  });

  it('PL-10 a cable chain keeps its length: as many links at every place, joined from the fixed end to the carriage', async () => {
    /** Links of a run by the size its slot names, and the two ends of the chain's middle line in the plane it bends in. */
    const linksOf = (p: Piece) => Number(p.slot.split('-').at(-1));
    for (const id of MACHINE_IDS) {
      const { view, stops, at, drawn } = await inScene(id);
      for (const axis of view.part === 'gantry' ? (['x', 'z'] as const) : (['x'] as const)) {
        const [along, travel] = axis === 'x' ? [0, 0] : [2, 2];
        const counts = new Set<number>();
        const fixed = new Set<string>();
        for (let i = 0; i <= 60; i++) {
          const v = at(stops[0]!.map((_v, k) => (k === travel ? (stops.at(-2)![k]! * i) / 60 : 0)) as unknown as Vec3);
          const pieces = drawn(v);
          const run = (name: string) => pieces.filter((s) => s.piece.slot.startsWith(`chain-${axis}-${name}-`));
          const [lower, upper] = [run('lower'), run('upper')];
          const bend = pieces.find((s) => s.piece.slot === `chain-${axis}-bend`)!;
          counts.add([...lower, ...upper].reduce((sum, s) => sum + linksOf(s.piece), 0));
          const span = (list: Solid[]) =>
            [Math.min(...list.map((s) => hullOf(s).min[along]!)), Math.max(...list.map((s) => hullOf(s).max[along]!))] as const;
          const total = (list: Solid[]) => list.reduce((sum, s) => sum + hullOf(s).max[along]! - hullOf(s).min[along]!, 0);
          // Each run is one unbroken row, and both end where the bend begins.
          const [lo, hi, round] = [span(lower), span(upper), span([bend])];
          expect(total(lower)).toBeCloseTo(lo[1] - lo[0], 6);
          expect(total(upper)).toBeCloseTo(hi[1] - hi[0], 6);
          // The chain opens to one side: the run ends on that side meet the open side of the bend.
          const toMore = round[1] > Math.max(lo[1], hi[1]);
          const [open, a, b] = toMore ? [round[0], lo[1], hi[1]] : [round[1], lo[0], hi[0]];
          expect(Math.min(Math.abs(a - open), Math.abs(b - open))).toBeLessThan(0.004);
          expect(Math.abs(a - b)).toBeLessThan(0.032); // a link at most, as the bend rolls from one to the next
          fixed.add((toMore ? lo[0] : lo[1]).toFixed(6));
          const end = (toMore ? hi[0] : hi[1]) - v.pose.p[along]!;
          fixed.add(`carriage ${end.toFixed(6)}`);
        }
        expect(counts.size).toBe(1);
        expect(fixed.size).toBe(2); // one place in the world, one on the carriage
      }
    }
  }, 60000);

  it('no move makes new geometry: every slot keeps its shape through all the strokes', async () => {
    for (const id of MACHINE_IDS) {
      const { stops, at, drawn } = await inScene(id);
      const shapes = new Map<string, Set<string>>();
      // Places between the ends too, off the millimetre as the core's are.
      const between = Array.from(
        { length: 40 },
        (_, i) => stops[0]!.map((_v, k) => (stops.at(-2)![k]! * ((i * (k + 3)) % 41)) / 40.7) as unknown as Vec3,
      );
      for (const stop of [...stops, ...between])
        for (const { piece: p } of drawn(at(stop))) shapes.set(p.slot, (shapes.get(p.slot) ?? new Set()).add(JSON.stringify(p.shape)));
      expect([...shapes].filter(([, s]) => s.size > 1).map(([s]) => s)).toEqual([]);
    }
  }, 60_000);

  it('the frame stands still while the head moves, to the last digit, where the scene says where the part is', async () => {
    for (const id of SCENE_IDS) {
      const { stops, at, drawn } = await inScene(id);
      const frames = stops.map((stop, i) => {
        // The core rounds the axes it publishes to the millimetre, and the pose of the head is exact.
        const v = at([stop[0] + i * 0.0001, stop[1] - i * 0.0001, stop[2]], { x: stop[0], y: stop[1] });
        return drawn(v).filter((s) => /^(leg|foot|rail|beam|gusset)/.test(s.piece.slot));
      });
      expect(frames[0]!.length).toBeGreaterThan(5);
      for (const frame of frames)
        frame.forEach((s, i) => hullOf(s).min.forEach((v, k) => expect(v).toBeCloseTo(hullOf(frames[0]![i]!).min[k]!, 9)));
    }
  }, 60_000);
});
