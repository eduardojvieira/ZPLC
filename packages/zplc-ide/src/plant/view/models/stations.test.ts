/**
 * The stacker crane models (plan-vis C6; VIS-014, VIS-016): the crane, its mast and its high-bay rack as the real plant core publishes
 * them. The mast and the crane are posed where they stand, so the rails and the rack are checked in the world, where they must not move.
 */
import { afterEach, describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { PartView, PlantCore, PlantSceneFile, PlantSnapshot, Quat, ScenePart, Vec3 } from '../../contracts';
import line from '../../../../plant-scenes/balanced-production-line/scene.json';
import palletizing from '../../../../plant-scenes/layer-palletizer/scene.json';
import lifts from '../../../../plant-scenes/three-level-lifts/scene.json';
import stacking from '../../../../plant-scenes/lift-stacking/scene.json';
import warehouse from '../../../../plant-scenes/stacker-crane-warehouse/scene.json';
import { scaleTime } from '../../../test/platformTime';
import { TOKENS } from '../../../theme/tokens';
import { createPlantCore } from '../../core/plantCore';
import { paletteFor } from '../displayModes';
import { controlStation } from '../controlStations';
import { roleLook } from '../look';
import { pieceGeometry } from '../renderer';
import { contextOf, partModel, pieceExtent, rotate } from './index';
import { bottom, slot, top } from './models.fixtures';
import { rasterize, worldBoxes } from './raster.fixtures';
import type { Piece, PieceShape } from './shared';
import { STATIONS } from './stations';

const cores: PlantCore[] = [];
afterEach(() => cores.splice(0).forEach((core) => core.dispose()));

const config = { columns: 3, levels: 2, bayPitchM: 1, levelPitchM: 0.6, forkStrokeM: 0.8 };
const scenePart = (rotationYDeg: number): ScenePart => ({
  id: 'crane',
  part: 'stacker-crane',
  name: 'Crane1',
  position: [2, 0, 1],
  rotationYDeg,
  config,
});

/** The three views of a crane at rest, as the real core publishes them, and the scene part they come from. */
async function crane(rotationYDeg = 0): Promise<{ views: Record<string, PartView>; part: ScenePart }> {
  const part = scenePart(rotationYDeg);
  const scene: PlantSceneFile = { schemaVersion: 1, name: 'crane', parts: [part], cameras: [] };
  const core = await createPlantCore(scene);
  cores.push(core);
  return { views: Object.fromEntries(core.snapshot().parts.map((p) => [p.part, p])), part };
}

const world = (view: PartView, p: Piece): Vec3 => {
  const r = rotate(view.pose.q, p.at);
  return [r[0] + view.pose.p[0], r[1] + view.pose.p[1], r[2] + view.pose.p[2]];
};
/** The x and z extent, in the world, of the pieces whose slot starts with one of `prefixes` (the part is turned by whole quarters). */
function footprint(view: PartView, pieces: readonly Piece[], prefixes: readonly string[]): number[] {
  const min = [Infinity, Infinity];
  const max = [-Infinity, -Infinity];
  for (const p of pieces.filter((q) => prefixes.some((s) => q.slot.startsWith(s)))) {
    const c = world(view, p);
    const e = pieceExtent(p);
    const turned = Math.abs(view.pose.q[1]) > 0.5 && Math.abs(view.pose.q[1]) < 0.9; // a quarter turn swaps the extents
    const [ex, ez] = turned ? [e[2], e[0]] : [e[0], e[2]];
    for (const [i, v, h] of [[0, c[0], ex] as const, [1, c[2], ez] as const]) {
      min[i] = Math.min(min[i]!, v - h);
      max[i] = Math.max(max[i]!, v + h);
    }
  }
  return [...min, ...max].map((v) => Math.round(v * 1e6) / 1e6);
}
const slotsOf = (pieces: readonly Piece[], prefix: string) => pieces.filter((p) => p.slot.startsWith(prefix));
const close = (got: number, want: number) => expect(got).toBeCloseTo(want, 9);

/** The mast, `dx` metres along the aisle from where it is at rest. */
const mastAt = (view: PartView, dx: number): PartView => {
  const d = rotate(view.pose.q, [dx, 0, 0]);
  return { ...view, pose: { ...view.pose, p: [view.pose.p[0] + d[0], view.pose.p[1], view.pose.p[2] + d[2]] } };
};
/** The crane, with its fork at `fraction` of the stroke and its carriage `dy` metres higher. */
const craneAt = (view: PartView, fraction: number, dy: number): PartView => {
  const d = rotate(view.pose.q, [0, 0, fraction * config.forkStrokeM]);
  return {
    ...view,
    pose: { ...view.pose, p: [view.pose.p[0] + d[0], view.pose.p[1] + dy, view.pose.p[2] + d[2]] },
    state: { ...view.state, fraction },
  };
};

describe('stacker crane models (VIS-014)', () => {
  it('PRT-009 the stations family draws the crane, its mast and its rack', () => {
    expect(Object.keys(STATIONS)).toEqual(expect.arrayContaining(['stacker-crane', 'stacker-mast', 'stacker-rack']));
  });

  it('VIS-014 the rack has an upright at every bay boundary on both faces and a load beam at every level', async () => {
    const { views } = await crane();
    const rack = views['stacker-rack']!;
    const pieces = partModel(rack)!;
    // The two faces of the rack (C10 adds the posts across the aisle and the end frames, checked in their own test).
    const faces = (prefix: string) => [...slotsOf(pieces, `${prefix}-front-`), ...slotsOf(pieces, `${prefix}-back-`)];
    expect(faces('upright').length).toBe(2 * (config.columns + 1));
    expect(new Set(faces('upright').map((p) => p.role))).toEqual(new Set(['painted']));
    expect(slotsOf(pieces, 'beam').length).toBe(2 * config.levels);
    expect(new Set(slotsOf(pieces, 'beam').map((p) => p.role))).toEqual(new Set(['steel']));
    expect(faces('base').length).toBe(2 * (config.columns + 1));
    // The beams carry the cell rails: the top of the beam of level l is l levels above the floor the rack stands on.
    const floor = -rack.pose.p[1];
    for (let l = 1; l <= config.levels; l++) {
      const b = slot(pieces, `beam-front-${l}`);
      close(b.at[1] + pieceExtent(b)[1] - floor, l * config.levelPitchM);
    }
    // Cells stay open: nothing is drawn across the middle of a bay between two levels.
    const xs = slotsOf(pieces, 'upright').map((p) => p.at[0]);
    for (let c = 1; c <= config.columns; c++) {
      const centre = (c - (config.columns + 1) / 2) * config.bayPitchM;
      expect(xs.filter((x) => Math.abs(x - centre) < 0.15).length).toBe(0);
    }
  });

  it('VIS-014 the mast follows the aisle with its pose while the floor and top rails stay where they are in the world', async () => {
    for (const yaw of [0, 90]) {
      const { views, part } = await crane(yaw);
      const mast = views['stacker-mast']!;
      const context = { travel: 0, scenePart: part };
      const rest = partModel(mast, context)!;
      expect(slot(rest, 'rail-floor').role).toBe('steel');
      expect(rest.some((p) => p.slot === 'rail-top')).toBe(false);
      expect(slot(rest, 'mast').role).toBe('painted');
      const railsAt = (dx: number) => {
        const v = mastAt(mast, dx);
        const pieces = partModel(v, context)!;
        return { v, pieces, rails: footprint(v, pieces, ['rail-']), at: world(v, slot(pieces, 'mast')) };
      };
      const home = railsAt(0);
      for (const dx of [1, 2, 3]) {
        const there = railsAt(dx);
        expect(there.rails).toEqual(home.rails);
        const moved = [there.at[0] - home.at[0], there.at[2] - home.at[2]];
        close(Math.hypot(moved[0]!, moved[1]!), dx);
      }
      // The rails cover the aisle from bay 0 to the last bay.
      const length = yaw === 0 ? home.rails[2]! - home.rails[0]! : home.rails[3]! - home.rails[1]!;
      expect(length).toBeGreaterThan(config.columns * config.bayPitchM);
    }
  });

  it('VIS-014 the carriage rides at the height of the view and the forks extend by the fork stroke from it', async () => {
    const { views } = await crane();
    const at = (fraction: number, dy: number) => {
      const v = craneAt(views['stacker-crane']!, fraction, dy);
      return { v, pieces: partModel(v)! };
    };
    const rest = at(0, 0);
    expect(slot(rest.pieces, 'carriage').role).toBe('housing');
    expect(slotsOf(rest.pieces, 'fork').every((p) => p.role === 'fork')).toBe(true);
    expect(slotsOf(rest.pieces, 'fork').length).toBeGreaterThanOrEqual(2);
    const high = at(0, 1.2);
    close(world(high.v, slot(high.pieces, 'carriage'))[1] - world(rest.v, slot(rest.pieces, 'carriage'))[1], 1.2);
    for (const f of [-1, -0.5, 0.5, 1]) {
      const { v, pieces } = at(f, 0);
      const reach = world(v, slotsOf(pieces, 'fork')[0]!)[2] - world(v, slot(pieces, 'carriage'))[2];
      close(reach, f * config.forkStrokeM);
      // The carriage stays on the mast: its place in the world does not follow the fork.
      close(world(v, slot(pieces, 'carriage'))[2], world(rest.v, slot(rest.pieces, 'carriage'))[2]);
    }
    expect(slot(rest.pieces, 'slide').visible).toBe(false);
    expect(slot(at(0.5, 0).pieces, 'slide').visible).toBe(true);
  });

  it('VIS-014 (S3-06) stacker rack has load beams, cell shelves, depth ties and diagonal bracing', async () => {
    const { views } = await crane();
    const pieces = partModel(views['stacker-rack']!)!;
    expect(slotsOf(pieces, 'shelf-').length).toBe(config.columns * config.levels);
    expect(slotsOf(pieces, 'tie-').length).toBeGreaterThanOrEqual((config.columns + 1) * config.levels);
    expect(slotsOf(pieces, 'brace-').length).toBeGreaterThan(0);
  });

  it('VIS-014 (S3-06) mast matches rack height, has twin braced columns, drive and top head, and no stray floor bar', async () => {
    const { views } = await crane();
    const rack = views['stacker-rack']!;
    const mast = views['stacker-mast']!;
    const rackTop = rack.pose.p[1] + Math.max(...partModel(rack)!.map(top));
    const rest = partModel(mast)!; // no scenePart, as renderer & catalogue call it
    const mastCol = slot(rest, 'mast');
    expect(mastCol.at[1] + pieceExtent(mastCol)[1] + mast.pose.p[1]).toBeLessThanOrEqual(rackTop);
    expect(slot(rest, 'mast-b').role).toBe('painted');
    expect(slot(rest, 'mast-head').role).toBe('housing');
    expect(slot(rest, 'drive-aisle').role).toBe('painted');
    expect(slotsOf(rest, 'wheel-').length).toBeGreaterThanOrEqual(4);

    // At bay 2 without scenePart (catalogue state "raised, bay 2, level 2"), rail-floor stays local under the truck.
    const atBay2 = mastAt(mast, 2);
    const bay2Pieces = partModel(atBay2)!;
    const rail = slot(bay2Pieces, 'rail-floor');
    expect(pieceExtent(rail)[0]).toBeLessThan(0.5);
    expect(world(atBay2, rail)[0]).toBeCloseTo(atBay2.pose.p[0], 6);
  });

  it('VIS-014 (S3-06) carriage wraps mast above the floor with guide cheeks, rollers, and fork drive', async () => {
    const { views } = await crane();
    const view = views['stacker-crane']!;
    const pieces = partModel(view)!;
    expect(slot(pieces, 'carriage-side-a').role).toBe('housing');
    expect(slot(pieces, 'carriage-side-b').role).toBe('housing');
    expect(slot(pieces, 'drive-fork').role).toBe('painted');
    expect(slotsOf(pieces, 'roller-').length).toBeGreaterThanOrEqual(4);
    for (const p of pieces) expect(bottom(p) + view.pose.p[1]).toBeGreaterThanOrEqual(-1e-6);
  });

  it('VIS-014 the rack is the same in every state the crane can be in, and Low quality and High contrast still draw it', async () => {
    const { views, part } = await crane();
    const rack = views['stacker-rack']!;
    const a = partModel(rack, { travel: 0, scenePart: part })!;
    const b = partModel({ ...rack, state: { ...rack.state, stored: 3 } }, { travel: 0, scenePart: part })!;
    expect(b).toEqual(a);
    expect(a.every((p) => p.visible)).toBe(true);
  });
});

const PALLETIZER_IDS = [
  'palletizer',
  'palletizer-frame',
  'palletizer-beam',
  'palletizer-pusher',
  'palletizer-plate-far',
  'palletizer-plate-side',
];
const palletizerPart: ScenePart = {
  id: 'palletizer',
  part: 'layer-palletizer',
  name: 'Palletizer1',
  position: [0, 0.54, 0],
  rotationYDeg: 0,
  config: { variant: 'digital', strokeXM: 1.6, strokeYM: 1, speedMps: 1.5, accelMps2: 2, columns: 2, rows: 2 },
};

/** The views of a layer palletizer at rest, by id, as the real core publishes them. */
async function palletizer(): Promise<Record<string, PartView>> {
  const scene: PlantSceneFile = { schemaVersion: 1, name: 'palletizer', parts: [palletizerPart], cameras: [] };
  const core = await createPlantCore(scene);
  cores.push(core);
  return Object.fromEntries(core.snapshot().parts.map((p) => [p.id, p]));
}
/** `view` moved by (dx, dy, dz) in the part's frame (the part is not turned). */
const moved = (view: PartView, dx: number, dy: number, dz: number): PartView => ({
  ...view,
  pose: { ...view.pose, p: [view.pose.p[0] + dx, view.pose.p[1] + dy, view.pose.p[2] + dz] },
});

describe('layer palletizer models (VIS-014)', () => {
  it('PRT-009 every view the layer palletizer publishes has a model, drawn once', async () => {
    const views = await palletizer();
    expect(Object.keys(views)).toEqual(expect.arrayContaining(PALLETIZER_IDS));
    for (const id of PALLETIZER_IDS) expect(partModel(views[id]!, { travel: 0, scenePart: palletizerPart })?.length).toBeGreaterThan(0);
  });

  it('VIS-014 the rails and their legs stay where they are in the world and the feet reach the floor', async () => {
    const view = (await palletizer())['palletizer-frame']!;
    const rest = partModel(view)!;
    expect(slotsOf(rest, 'rail').map((p) => p.role)).toEqual(['frame', 'frame']);
    expect(slotsOf(rest, 'foot').length).toBe(4);
    for (const f of slotsOf(rest, 'foot')) close(bottom(f), -view.pose.p[1]);
    // The same view in another pose (the part never moves it) is drawn as the same pieces.
    expect(partModel({ ...view, state: { x: 1 } })).toEqual(rest);
  });

  it('VIS-014 the column carries a carriage on the rail that follows the pose of the column', async () => {
    const view = (await palletizer())['palletizer-beam']!;
    expect(slot(partModel(view)!, 'column').role).toBe('frame');
    for (const dx of [0, 0.5, 1.2]) {
      const v = moved(view, dx, 0, 0);
      const carriage = slot(partModel(v)!, 'carriage');
      expect(carriage.role).toBe('housing');
      expect(world(v, carriage)[0]).toBeCloseTo(view.pose.p[0] + dx, 9);
      expect(world(v, carriage)[1]).toBeCloseTo(view.pose.p[1] + view.pose.size[1] / 2, 9);
    }
  });

  it('VIS-014 the pusher bar with its rubber face and guide rods follows its pose, and the plates have a rim', async () => {
    const views = await palletizer();
    const pusher = views['palletizer-pusher']!;
    const rest = partModel(pusher)!;
    expect(slot(rest, 'bar').role).toBe('painted');
    expect(slot(rest, 'face').role).toBe('rubber');
    expect(slotsOf(rest, 'guide').map((p) => p.role)).toEqual(['steel', 'steel']);
    const out = moved(pusher, 0, 0, 0.15);
    expect(partModel(out)).toEqual(rest);
    close(world(out, slot(rest, 'face'))[2] - world(pusher, slot(rest, 'face'))[2], 0.15);
    for (const id of ['palletizer-plate-far', 'palletizer-plate-side']) {
      const pieces = partModel(views[id]!)!;
      expect(slot(pieces, 'plate').role).toBe('steel');
      expect(slot(pieces, 'rim')).toBeDefined();
    }
  });

  it('VIS-014 the pad and its clamp jaws: the jaws close with the grip and nothing is drawn below them', async () => {
    const pad = (await palletizer())['palletizer']!;
    const context = { travel: 0, scenePart: palletizerPart };
    const at = (dx: number, dy: number, closeFraction: number) => {
      const v = { ...moved(pad, dx, dy, 0), state: { ...pad.state, closeFraction } };
      return { v, pieces: partModel(v, context)! };
    };
    const home = at(0, 0, 0);
    expect(slot(home.pieces, 'pad').role).toBe('steel');
    for (const [dx, dy] of [
      [0.8, 0.3],
      [1.6, 1],
    ] as const) {
      const there = at(dx, dy, 1);
      expect(world(there.v, slot(there.pieces, 'pad'))[0]).toBeCloseTo(dx, 9);
    }
    // Nothing hangs lower than the jaws: no base under the forming zone (it would lie in the infeed belt).
    for (const p of home.pieces) expect(bottom(p)).toBeGreaterThanOrEqual(-0.03 / 2 - 0.25 - 1e-9);
    const gap = (f: number) => {
      const { pieces } = at(0, 0, f);
      return Math.abs(slot(pieces, 'jaw-a').at[2] - slot(pieces, 'jaw-b').at[2]);
    };
    expect(gap(0) - gap(1)).toBeGreaterThanOrEqual(0.1);
    expect(gap(1)).toBeLessThan(gap(0));
    expect(partModel(pad)!.length).toBeGreaterThan(0);
  });

  it('VIS-014 (S3-07) manipulator-frame and manipulator-beam skip duplicate portals emitted by pick-place and gantry', async () => {
    for (const part of ['pick-place', 'gantry'] as const) {
      const core = await createPlantCore({
        schemaVersion: 1,
        name: 'dup',
        parts: [{ id: 'm', part, name: 'M1', position: [0, 0, 0], rotationYDeg: 0, config: {} }],
        cameras: [],
      });
      cores.push(core);
      const snap = core.snapshot().parts;
      expect(partModel(snap.find((v) => v.part === 'manipulator-frame')!)).toEqual([]);
      expect(partModel(snap.find((v) => v.part === 'manipulator-beam')!)).toEqual([]);
    }
  });
});

const machiningPart: ScenePart = {
  id: 'mc',
  part: 'machining-centre',
  name: 'Mc1',
  position: [0, 0.5, 0],
  rotationYDeg: 0,
  config: {},
};

/** The machining centre and its two doors, as the real core publishes them at rest. */
async function machining(): Promise<readonly PartView[]> {
  const core = await createPlantCore({ schemaVersion: 1, name: 'mc', parts: [machiningPart], cameras: [] });
  cores.push(core);
  return core.snapshot().parts;
}

describe('machining centre models (VIS-014)', () => {
  it(
    'VIS-014 (S3-05) housing has painted casing, housing crown & plinth, framed window, spindle/fixture, front console & ' + 'light',
    async () => {
      const views = await machining();
      const centre = views.find((v) => v.part === 'machining-centre')!;
      const doors = views.filter((v) => v.part === 'machining-door');
      expect(doors.length).toBe(2);
      const pieces = partModel(centre)!;
      expect(slot(pieces, 'window').role).toBe('glass');
      expect(slot(pieces, 'spindle').role).toBe('steel');
      expect(slot(pieces, 'table').role).toBe('steel');
      expect(slot(pieces, 'pendant').role).toBe('housing');
      expect(slot(pieces, 'wall-back').role).toBe('housing');
      // The body is inset so neighbouring machines stand apart, and its roof/plinth are housing (not a pale frame slab).
      const body = pieces.filter((p) => !p.slot.startsWith('light-') && !p.slot.startsWith('beacon-') && !p.slot.startsWith('pendant'));
      for (const p of body) expect(Math.abs(p.at[2]) + pieceExtent(p)[2]).toBeLessThanOrEqual(0.85 * (centre.pose.size[2] / 2) + 1e-9);
      expect(slot(pieces, 'roof').role).toBe('housing');
      expect(slot(pieces, 'crown').role).toBe('housing');
      expect(pieces.some((p) => p.role === 'painted')).toBe(true);
      expect(slotsOf(pieces, 'mullion-').length).toBeGreaterThanOrEqual(4);
      expect(slotsOf(pieces, 'plinth').length).toBeGreaterThan(0);
      expect(new Set(slotsOf(pieces, 'plinth').map((p) => p.role))).toEqual(new Set(['housing']));
      // Interior machining detail: headstock column, chuck, tool, clamping vise, and machine base reaching floor.
      expect(slot(pieces, 'column').role).toBe('housing');
      expect(slot(pieces, 'chuck').role).toBe('collar');
      expect(slot(pieces, 'tool').role).toBe('steel');
      expect(slotsOf(pieces, 'vise-').length).toBeGreaterThanOrEqual(2);
      expect(Math.min(...pieces.map((p) => bottom(p) + centre.pose.p[1]))).toBeCloseTo(0, 6);
      // Front operator control console is on the +z front side, visible from the first view, with screen and buttons.
      expect(slot(pieces, 'pendant').at[2]).toBeGreaterThan(0);
      expect(slot(pieces, 'pendant-screen')).toBeDefined();
      expect(slotsOf(pieces, 'pendant-btn-').length).toBeGreaterThanOrEqual(2);
      expect(slotsOf(pieces, 'light-').length).toBe(3);
      expect(slot(pieces, 'beacon-pole').role).toBe('steel');
      // No piece reaches into the volume of a door at its closed pose.
      for (const p of pieces)
        for (const d of doors) {
          const reach = Math.abs(p.at[0] + centre.pose.p[0] - d.pose.p[0]) - pieceExtent(p)[0] - d.pose.size[0] / 2;
          expect(reach).toBeGreaterThanOrEqual(-1e-9);
        }
    },
  );

  it('VIS-014 the stack light shows running (green) and done (amber); red stays off, as no fault state is published', async () => {
    const centre = (await machining()).find((v) => v.part === 'machining-centre')!;
    const roles = (state: PartView['state']) =>
      slotsOf(partModel({ ...centre, state: { ...centre.state, ...state } })!, 'light-').map((p) => p.role);
    expect(roles({ busy: false, text: 'idle' })).toEqual(['signalGreenOff', 'signalAmberOff', 'signalRedOff']);
    expect(roles({ busy: true, text: 'busy 1.0 s' })).toEqual(['signalGreen', 'signalAmberOff', 'signalRedOff']);
    expect(roles({ busy: false, text: 'done' })).toEqual(['signalGreenOff', 'signalAmber', 'signalRedOff']);
  });

  it('VIS-014 the spindle head is lowered toward the table while a cycle runs and raised otherwise', async () => {
    const centre = (await machining()).find((v) => v.part === 'machining-centre')!;
    const y = (busy: boolean) => slot(partModel({ ...centre, state: { ...centre.state, busy } })!, 'spindle').at[1];
    expect(y(true)).toBeLessThan(y(false));
    expect(y(false) - y(true)).toBeCloseTo(0.1, 9);
  });

  it('VIS-014 the door is a panel with a glass window and a handle, drawn once per view, and does not depend on its travel', async () => {
    const doors = (await machining()).filter((v) => v.part === 'machining-door');
    for (const door of doors) {
      const pieces = partModel(door)!;
      expect(slot(pieces, 'panel').role).toBe('painted');
      expect(slot(pieces, 'window').role).toBe('glass');
      expect(slot(pieces, 'handle').role).toBe('steel');
      expect(partModel({ ...door, state: { fraction: 0.5 } })).toEqual(pieces);
      expect(pieces.every((p) => p.visible)).toBe(true);
    }
    expect(doors.length).toBe(2);
  });
});

describe('stacker crane, rack and fork (C10)', () => {
  it('C10 warehouse: the mast stands between two rack frames at every bay, no taller than the rack', async () => {
    const core = await createPlantCore(warehouse as unknown as PlantSceneFile);
    cores.push(core);
    const parts = core.snapshot().parts;
    const rack = parts.find((p) => p.part === 'stacker-rack')!;
    const mast = parts.find((p) => p.part === 'stacker-mast')!;
    const rackPieces = partModel(rack)!; // the renderer finds no scene part for the mast and rack views
    const highest = (v: PartView, pieces: readonly Piece[]) => Math.max(...pieces.map((p) => world(v, p)[1] + pieceExtent(p)[1]));
    expect(highest(mast, partModel(mast)!)).toBeCloseTo(highest(rack, rackPieces), 9);
    // The upright posts of the rack in the world, as x and z extents (not the floor bed or ties).
    const posts = rackPieces
      .filter((p) => p.slot.startsWith('upright-'))
      .map((p) => footprint(rack, [p], [p.slot]))
      .map(([x0, z0, x1, z1]) => ({ x0: x0!, z0: z0!, x1: x1!, z1: z1! }));
    // A frame: posts at one place along the aisle on both sides of the mast's line.
    const frameXs = [...new Set(posts.map((p) => Math.round(((p.x0 + p.x1) / 2) * 1e4) / 1e4))];
    const [, mz0, , mz1] = footprint(mast, partModel(mast)!, ['mast']);
    const frames = frameXs.filter((x) => {
      const at = posts.filter((p) => Math.abs((p.x0 + p.x1) / 2 - x) < 1e-3);
      return at.some((p) => p.z1 <= mz0!) && at.some((p) => p.z0 >= mz1!);
    });
    const columns = warehouse.parts[0]!.config.columns as number;
    const where: string[] = [];
    for (let bay = 0; bay <= columns; bay++) {
      const v = mastAt(mast, bay);
      const [x0, z0, x1, z1] = footprint(v, partModel(v)!, ['mast']);
      const before = frames.some((x) => x < x0!);
      const after = frames.some((x) => x > x1!);
      // Within the rack's depth: the posts reach past the mast's columns on both sides across the aisle.
      const deep = Math.min(...posts.map((p) => p.z0)) <= z0! && Math.max(...posts.map((p) => p.z1)) >= z1!;
      if (!(before && after && deep)) where.push(`bay ${bay}: frame before ${before}, after ${after}, within depth ${deep}`);
    }
    expect(where).toEqual([]);
  });

  it('C10 warehouse: no operator device meets the crane, mast, carriage or fork along their travel', async () => {
    const core = await createPlantCore(warehouse as unknown as PlantSceneFile);
    cores.push(core);
    const parts = core.snapshot().parts;
    const box3 = (v: PartView, p: Piece) => {
      const c = world(v, p);
      const e = pieceExtent(p);
      return { min: [c[0] - e[0], c[1] - e[1], c[2] - e[2]], max: [c[0] + e[0], c[1] + e[1], c[2] + e[2]] };
    };
    const devices = parts
      .filter((p) => ['push-button', 'stack-light', 'emergency-stop', 'selector-switch', 'indicator-light'].includes(p.part))
      .flatMap((v) => partModel(v, { travel: 0, station: controlStation(v, parts) })!.map((p) => ({ id: v.id, ...box3(v, p) })));
    expect(devices.length).toBeGreaterThan(0);
    const mast = parts.find((p) => p.part === 'stacker-mast')!;
    const crane = parts.find((p) => p.part === 'stacker-crane')!;
    const { columns, levels } = warehouse.parts[0]!.config as { columns: number; levels: number };
    const hits = new Set<string>();
    for (let dx = 0; dx <= columns + 1e-9; dx += 0.25)
      for (let l = 0; l <= levels; l++)
        for (const raise of [0, 0.06])
          for (const f of [-1, -0.5, 0, 0.5, 1]) {
            const m = mastAt(mast, dx);
            const c = craneAt(mastAt(crane, dx), f, l * config.levelPitchM + raise);
            const moving = [...partModel(m)!.map((p) => box3(m, p)), ...partModel(c)!.map((p) => box3(c, p))];
            for (const d of devices)
              for (const b of moving) if ([0, 1, 2].every((i) => d.min[i]! < b.max[i]! && d.max[i]! > b.min[i]!)) hits.add(d.id);
          }
    expect([...hits]).toEqual([]);
  });

  it('C10 every cell of the rack has a shelf that carries a box under it, below the lowest pass of the fork', async () => {
    const { views } = await crane();
    const pieces = partModel(views['stacker-rack']!)!;
    for (let c = 1; c <= config.columns; c++)
      for (let l = 1; l <= config.levels; l++) {
        const shelf = slot(pieces, `shelf-${c}-${l}`);
        const [a, b] = [slot(pieces, `cell-${c}-${l}-a`), slot(pieces, `cell-${c}-${l}-b`)];
        const e = pieceExtent(shelf);
        // Across both rails, and deep enough for the 0.4 m box.
        expect(shelf.at[0] - e[0]).toBeLessThanOrEqual(a.at[0] - pieceExtent(a)[0] + 1e-9);
        expect(shelf.at[0] + e[0]).toBeGreaterThanOrEqual(b.at[0] + pieceExtent(b)[0] - 1e-9);
        expect(2 * e[2]).toBeGreaterThanOrEqual(0.4);
        // The fork passes 0.03 m under the rail tops and is 0.04 m thick: the shelf stays under it.
        expect(top(shelf)).toBeLessThanOrEqual(top(a) - 0.07 + 1e-9);
      }
  });

  it('C10 the fork has its own colour, the teal of the design tokens, apart from the carriage and the steel', async () => {
    const { views } = await crane();
    const pieces = partModel(views['stacker-crane']!)!;
    const palette = paletteFor({ mode: 'light', reducedMotion: false });
    const colour = (s: string) => roleLook(slot(pieces, s).role, 'stacker-crane', palette).colour;
    const teal = parseInt(TOKENS.find((t) => t.name === '--ramp-teal-300')!.light.slice(1), 16);
    expect(colour('fork-a')).toBe(teal);
    expect(colour('fork-b')).toBe(teal);
    for (const other of ['carriage', 'roller-0-0-0', 'tine-rail-a']) expect(colour(other)).not.toBe(teal);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// PL-10 and PL-11: a station is a machine, held and driven. Every piece of it is measured in the world, at rest and at the ends of each
// stroke, as the real core publishes them.
// ---------------------------------------------------------------------------------------------------------------------

/** A piece where it stands in the world. */
interface Placed {
  /** The part view and the slot. */
  name: string;
  piece: Piece;
  at: Vec3;
  q: Quat;
  min: Vec3;
  max: Vec3;
}
const times = ([ax, ay, az, aw]: Quat, [bx, by, bz, bw]: Quat): Quat => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz,
];
const back = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w];

/** Whether a point of a shape's own frame lies in it, `grow` metres larger (or smaller) all round. */
function holds(s: PieceShape, [x, y, z]: Vec3, grow: number): boolean {
  if (s.kind === 'box') return [x, y, z].every((v, i) => Math.abs(v) <= s.size[i]! / 2 + grow);
  if (s.kind === 'text') return false;
  if (s.kind === 'tube')
    return s.points.slice(1).some((b, i) => {
      const a = s.points[i]!;
      const d = b.map((v, k) => v - a[k]!);
      const l2 = d.reduce((n, v) => n + v * v, 0);
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ([x, y, z] as const).reduce((n, v, k) => n + (v - a[k]!) * d[k]!, 0) / l2));
      return Math.hypot(...[x, y, z].map((v, k) => v - a[k]! - t * d[k]!)) <= s.radius + grow;
    });
  const [along, a, b] = s.axis === 'x' ? [x, z, y] : s.axis === 'y' ? [y, x, z] : [z, x, y];
  if (Math.abs(along) > s.length / 2 + grow) return false;
  if (s.kind === 'cylinder') return Math.hypot(a, b) <= s.radius + grow;
  let inside = false;
  let near = Infinity;
  s.section.forEach(([a1, b1], i) => {
    const [a0, b0] = s.section[(i + s.section.length - 1) % s.section.length]!;
    if (b1 > b !== b0 > b && a < ((a0 - a1) * (b - b1)) / (b0 - b1) + a1) inside = !inside;
    const l2 = (a1 - a0) ** 2 + (b1 - b0) ** 2;
    const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((a - a0) * (a1 - a0) + (b - b0) * (b1 - b0)) / l2));
    near = Math.min(near, Math.hypot(a - a0 - t * (a1 - a0), b - b0 - t * (b1 - b0)));
  });
  return grow >= 0 ? inside || near <= grow : inside && near >= -grow;
}

/** The box that holds a turned piece, about its place: for an extrusion, that of its own outline, which need not lie about the middle. */
function corners(p: Piece): [number[], number[]] {
  const s = p.shape;
  if (s.kind !== 'extrusion') {
    const e = pieceExtent(p);
    return [e.map((v) => -v), [...e]];
  }
  const all = s.section.flatMap(([a, b]) =>
    [-s.length / 2, s.length / 2].map((l) => rotate(p.q!, s.axis === 'x' ? [l, b, a] : s.axis === 'y' ? [a, l, b] : [a, b, l])),
  );
  return [[0, 1, 2].map((i) => Math.min(...all.map((c) => c[i]!))), [0, 1, 2].map((i) => Math.max(...all.map((c) => c[i]!)))];
}

/** Every visible piece of the views that `which` keeps, drawn as the scene draws them, with their neighbours; `more` changes a model. */
function standing(snapshot: Pick<PlantSnapshot, 'parts'>, which: (v: PartView) => boolean = () => true): Placed[] {
  return snapshot.parts.filter(which).flatMap((v) =>
    (partModel(v, contextOf(v, snapshot.parts)) ?? [])
      .filter((p) => p.visible)
      .map((p) => {
        const q = times(v.pose.q, p.q ?? [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
        const at = world(v, p);
        const [lo, hi] = corners({ ...p, q });
        return {
          name: `${v.id}/${p.slot}`,
          piece: p,
          at,
          q,
          min: at.map((c, i) => c + lo[i]!) as unknown as Vec3,
          max: at.map((c, i) => c + hi[i]!) as unknown as Vec3,
        };
      }),
  );
}

/** Whether two pieces share a place, each made `grow` metres larger: below zero, they cut into each other; above it, they touch. */
function meet(a: Placed, b: Placed, grow: number): boolean {
  const lo = a.min.map((v, i) => Math.max(v, b.min[i]!) - grow);
  const hi = a.max.map((v, i) => Math.min(v, b.max[i]!) + grow);
  if (lo.some((v, i) => v >= hi[i]!)) return false;
  const [qa, qb] = [back(a.q), back(b.q)];
  const steps = lo.map((v, i) => Math.min(24, Math.max(3, Math.ceil((hi[i]! - v) / 0.004))));
  for (let i = 0; i <= steps[0]!; i++)
    for (let j = 0; j <= steps[1]!; j++)
      for (let k = 0; k <= steps[2]!; k++) {
        const p = [i, j, k].map((n, axis) => lo[axis]! + ((hi[axis]! - lo[axis]!) * n) / steps[axis]!);
        const inA = rotate(qa, [p[0]! - a.at[0], p[1]! - a.at[1], p[2]! - a.at[2]]);
        if (!holds(a.piece.shape, inA, grow)) continue;
        if (holds(b.piece.shape, rotate(qb, [p[0]! - b.at[0], p[1]! - b.at[1], p[2]! - b.at[2]]), grow)) return true;
      }
  return false;
}

/** The pieces that nothing holds: those that no chain of touching pieces joins to the floor. */
function floating(pieces: readonly Placed[]): string[] {
  const left = new Set(pieces.filter((p) => p.piece.shape.kind !== 'text'));
  let edge = [...left].filter((p) => p.min[1] <= 0.002);
  edge.forEach((p) => left.delete(p));
  while (edge.length > 0) {
    const next = [...left].filter((p) => edge.some((held) => meet(p, held, 0.0015)));
    next.forEach((p) => left.delete(p));
    edge = next;
  }
  return [...left].map((p) => p.name).sort();
}

/**
 * What may slide inside what: a rod in its cylinder or its bushing, a fan about its hub, the bend of a chain over its links, the stages of
 * a telescope in its housing and in each other. Everything else that moves against something keeps clear of it.
 */
const SLIDES = [
  [/-rod$/, /-(barrel|cap-front|cap-rear|gland)$/],
  [/guide-rod/, /bushing/],
  [/-fan$/, /-hub$/],
  [/chain-.-bend$/, /chain-.-(run|still)-/],
  [/-beam\/(column|stage-\d)$/, /-beam\/(mast|mast-ring|stage-\d)$/],
] as const;
const slides = (a: string, b: string) => SLIDES.some(([x, y]) => (x.test(a) && y.test(b)) || (x.test(b) && y.test(a)));

/** The pairs of pieces that move against each other from one pose of a machine to another, and cut into each other in one of them. */
function crossing(poses: readonly (readonly Placed[])[]): string[] {
  const out = new Set<string>();
  const byName = poses.map((pieces) => new Map(pieces.map((p) => [p.name, p])));
  const place = (p: Placed) => [...p.at, ...p.q];
  const travels = (a: string, b: string) => {
    const seen = byName.map((m) => [m.get(a), m.get(b)] as const).filter(([x, y]) => x && y);
    const [first] = seen;
    return seen.some(([x, y]) => {
      const [px, py, fx, fy] = [place(x!), place(y!), place(first![0]!), place(first![1]!)];
      return px.some((v, i) => Math.abs(v - fx[i]! - (py[i]! - fy[i]!)) > 1e-6);
    });
  };
  for (const pieces of poses)
    pieces.forEach((a, i) => {
      for (const b of pieces.slice(i + 1)) {
        if (a.piece.shape.kind === 'text' || b.piece.shape.kind === 'text') continue;
        if (a.min.some((v, k) => v >= b.max[k]! - 0.002 || b.min[k]! >= a.max[k]! - 0.002)) continue;
        if (slides(a.name, b.name) || !travels(a.name, b.name)) continue;
        if (meet(a, b, -0.001)) out.add([a.name, b.name].sort().join(' x '));
      }
    });
  return [...out].sort();
}

/** The pieces drawn twice: with a name that another one has, or in the place and with the shape of another. */
function doubled(pieces: readonly Placed[]): string[] {
  const keys = pieces.map((p) => [p.name, JSON.stringify([p.at.map((v) => v.toFixed(6)), p.q.map((v) => v.toFixed(6)), p.piece.shape])]);
  return keys.filter(([n, k], i) => keys.slice(0, i).some(([m, l]) => n === m || k === l)).map(([n]) => n!);
}

/** The pieces of a machine that cut into those of the other parts of the scene. */
function clashes(own: readonly Placed[], others: readonly Placed[]): string[] {
  const out = new Set<string>();
  for (const a of own) for (const b of others) if (a.piece.shape.kind !== 'text' && meet(a, b, -0.001)) out.add(`${a.name} x ${b.name}`);
  return [...out].sort();
}

/** Where a piece is, to a tenth of a millimetre, as the renderer takes one that has not moved. */
const spot = (p: Placed): string => {
  const sign = Math.sign(p.q.find((v) => Math.abs(v) > 1e-6) ?? 1); // one turn has two quaternions
  return [...p.at.map((v) => v.toFixed(4)), ...p.q.map((v) => (v * sign + 0).toFixed(4))].join().replaceAll('-0.0000', '0.0000');
};
/** A piece as another one sees it: the same in every pose when the two are one rigid body. */
const seenFrom = (a: Placed, b: Placed): string => {
  const inverse = back(a.q);
  return spot({ ...b, at: rotate(inverse, [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]]), q: times(inverse, b.q) });
};

/**
 * What a machine costs: its triangles, and how often it is drawn while it moves. The renderer draws each piece that ever leaves its place
 * by itself (`moving`) and the others merged, one mesh for each material (`still`). `bodies` is how many meshes the moving ones would
 * take with one for each rigid body and material: two pieces are of one body when neither moves as the other sees it, in any pose.
 */
function cost(poses: readonly (readonly Placed[])[]): { triangles: number; moving: number; still: number; bodies: number } {
  const [rest] = poses;
  const byName = poses.map((pieces) => new Map(pieces.map((p) => [p.name, p])));
  let triangles = 0;
  const still = new Set<string>();
  const loose: Placed[] = [];
  for (const p of rest!) {
    const g = pieceGeometry(THREE, { RoundedBoxGeometry }, p.piece.shape);
    triangles += (g.index?.count ?? g.getAttribute('position').count) / 3;
    if (byName.some((m) => !m.has(p.name) || spot(m.get(p.name)!) !== spot(p))) loose.push(p);
    else still.add(p.piece.role);
  }
  const bodies: { first: Placed; roles: Set<string> }[] = [];
  for (const p of loose) {
    const rigid = (first: Placed) =>
      byName.every((m) => {
        const [a, b] = [m.get(first.name), m.get(p.name)];
        return a && b && seenFrom(a, b) === seenFrom(first, p);
      });
    const body = bodies.find(({ first }) => rigid(first));
    if (body) body.roles.add(p.piece.role);
    else bodies.push({ first: p, roles: new Set([p.piece.role]) });
  }
  return { triangles, moving: loose.length, still: still.size, bodies: bodies.reduce((n, { roles }) => n + roles.size, 0) };
}

/**
 * The views that draw something else although nothing that they publish has changed. The renderer looks again only at a part whose own
 * pose, state or signals changed, so what follows the head of a machine is drawn by the view of its head.
 */
function stale(shots: readonly PlantSnapshot[], which: (v: PartView) => boolean): string[] {
  const out = new Set<string>();
  const said = (v: PartView) => JSON.stringify([v.pose, v.state, v.signals]);
  shots.slice(1).forEach((s, i) => {
    const before = new Map(shots[i]!.parts.map((v) => [v.id, v]));
    for (const v of s.parts.filter(which)) {
      const old = before.get(v.id)!;
      if (said(old) !== said(v)) continue;
      const [a, b] = [standing(shots[i]!, (o) => o.id === v.id), standing(s, (o) => o.id === v.id)];
      const was = new Map(a.map((p) => [p.name, p]));
      if (a.length !== b.length) out.add(v.id);
      for (const p of b) {
        const q = was.get(p.name);
        if (!q || spot(q) !== spot(p) || q.piece.role !== p.piece.role) out.add(p.name);
      }
    }
  });
  return [...out].sort();
}
/** The pieces that a model lists and hides: they are not drawn, and still count in the bounds that place the camera. */
const hidden = (s: PlantSnapshot, which: (v: PartView) => boolean): string[] =>
  s.parts
    .filter(which)
    .flatMap((v) => (partModel(v, contextOf(v, s.parts)) ?? []).filter((p) => !p.visible).map((p) => `${v.id}/${p.slot}`));
/** The snapshots of a stroke every `every` ms, so that what changes on the way is seen too. */
const slowly = (steps: readonly (readonly [Record<string, boolean | number>, number])[], every: number) =>
  steps.flatMap(([commands, ms]) => Array.from({ length: Math.ceil(ms / every) }, () => [commands, every] as const));

/** The slots whose shape is not the same in every pose: each would make new geometry while the machine moves. */
function reshaped(poses: readonly (readonly Placed[])[]): string[] {
  const shapes = new Map<string, string>();
  const out = new Set<string>();
  for (const pieces of poses)
    for (const p of pieces) {
      if (p.piece.shape.kind === 'text') continue;
      const key = JSON.stringify(p.piece.shape);
      if ((shapes.get(p.name) ?? key) !== key) out.add(p.name);
      shapes.set(p.name, key);
    }
  return [...out];
}

/**
 * The share of a machine's own picture that changes between two snapshots, seen from `eye` with every part of the scene in its place:
 * the pixels whose depth or piece changes, against those the views that `which` keeps cover in either (VIS-016 asks for 1 %). What it
 * sees is shape alone: a lamp that only changes its colour changes nothing here.
 */
function changed(a: PlantSnapshot, b: PlantSnapshot, which: (v: PartView) => boolean, eye: { position: Vec3; target: Vec3 }): number {
  const frame = (s: PlantSnapshot, views: readonly PartView[]) => {
    const depth = new Float64Array(300 * 225);
    rasterize(
      worldBoxes(views, (v) => contextOf(v, s.parts)),
      eye,
      depth,
    );
    return depth;
  };
  const own = [a, b].map((s) => frame(s, s.parts.filter(which)));
  const all = [a, b].map((s) => frame(s, s.parts));
  let [covered, differ] = [0, 0];
  own[0]!.forEach((_, i) => {
    if (!own.some((d) => Number.isFinite(d[i]!))) return;
    covered++;
    const [x, y] = [all[0]![i]!, all[1]![i]!];
    if (x !== y && !(Math.abs(x - y) < 0.01)) differ++;
  });
  return (100 * differ) / covered;
}

/** The snapshots of a scene after each run of commands, one after the other: `[commands by full name, milliseconds]`. */
async function run(
  scene: PlantSceneFile,
  steps: readonly (readonly [Record<string, boolean | number>, number])[],
): Promise<PlantSnapshot[]> {
  const core = await createPlantCore(scene);
  cores.push(core);
  const out = [core.snapshot()];
  for (const [commands, ms] of steps) {
    core.apply(commands);
    core.advance(ms);
    out.push(core.snapshot());
  }
  return out;
}
const alone = (part: ScenePart): PlantSceneFile => ({ schemaVersion: 1, name: part.id, parts: [part], cameras: [] });

describe('PL-10 the layer palletizer is a machine', () => {
  const P = 'Palletizer1.';
  const at = (commands: Record<string, boolean>) => Object.fromEntries(Object.entries(commands).map(([k, v]) => [P + k, v]));
  /** At rest; raised; closed; squared; over the pallet; and set down there, open. */
  const strokes = [
    [at({ yPlus: true }), 3000],
    [at({ yPlus: false, square: true }), 1000],
    [at({ square: false, yMinus: true }), 550],
    [at({ yMinus: false, grip: true }), 1000],
    [at({ yPlus: true }), 3000],
    [at({ yPlus: false, xPlus: true }), 3000],
    [at({ xPlus: false, yMinus: true }), 3000],
    [at({ yMinus: false, grip: false }), 1000],
  ] as const;
  const mine = (v: PartView) => v.id.startsWith('palletizer');
  const poses = async () => (await run(alone(palletizerPart), strokes)).map((s) => standing(s, mine));

  it('PL-11 nothing floats, at rest and at the ends of each stroke', async () => {
    for (const pieces of await poses()) expect([...floating(pieces), ...doubled(pieces)]).toEqual([]);
  });

  it('PL-11 nothing passes through anything else, and no piece changes its shape on the way', async () => {
    const all = await poses();
    expect(crossing(all)).toEqual([]);
    expect(reshaped(all)).toEqual([]);
  });

  it('PL-11 in its scene it keeps clear of the belt, the pallet and every device', async () => {
    const scene = palletizing as unknown as PlantSceneFile;
    const found = new Set<string>();
    for (const s of await run(scene, strokes)) {
      const others = standing(s, (v) => !mine(v));
      clashes(standing(s, mine), others).forEach((c) => found.add(c));
    }
    expect([...found]).toEqual([]);
  });

  // One bar as long as the stroke rose a metre over the portal with the head: the top of the opening picture, which is fitted to the
  // machine at rest, cut it nearly all the time.
  it('PL-05 its mast is a telescope: nothing of it ever rises over what the opening view is fitted to', async () => {
    const heights = (await run(palletizing as unknown as PlantSceneFile, slowly(strokes, 250))).map((s) =>
      Math.max(...standing(s, mine).map((p) => p.max[1])),
    );
    expect(Math.max(...heights) - heights[0]!).toBeLessThan(0.001);
  });

  it('PL-10 it has a motor for each axis, a cylinder for the pusher and for each jaw, hoses, cables and its name', async () => {
    const [rest] = await poses();
    const slots = rest!.map((p) => p.name.split('/')[1]!);
    for (const want of [
      'drive-x-body',
      'drive-z-body',
      'push-barrel',
      'clamp-a-barrel',
      'clamp-b-barrel',
      'drive-x-cable',
      'push-supply',
      'chain-x-bend',
      // The vertical axis had a cable chain up the mast: a telescope brings its lines down inside.
      'stage-3',
    ])
      expect(slots).toContain(want);
    const names = rest!.filter((p) => p.piece.shape.kind === 'text').map((p) => (p.piece.shape as { text: string }).text);
    expect(new Set(names)).toEqual(new Set(['Palletizer1']));
  });

  it('PL-23 the jaws, the pusher and both axes tell their state by where they are and by the switch that is lit there', async () => {
    const all = await poses();
    const lit = (pieces: readonly Placed[]) =>
      pieces
        .filter((p) => p.piece.role === 'lamp')
        .map((p) => p.name.split('/')[1]!)
        .sort();
    expect(lit(all[0]!)).toEqual(['clamp-a-lamp-front', 'clamp-b-lamp-front', 'push-lamp-rear', 'x-min-lamp', 'y-min-lamp']);
    expect(lit(all[2]!)).toEqual(['clamp-a-lamp-front', 'clamp-b-lamp-front', 'push-lamp-front', 'x-min-lamp', 'y-max-lamp']);
    expect(lit(all[4]!)).toEqual(['clamp-a-lamp-rear', 'clamp-b-lamp-rear', 'push-lamp-rear', 'x-min-lamp']);
    expect(lit(all[6]!)).toEqual(['clamp-a-lamp-rear', 'clamp-b-lamp-rear', 'push-lamp-rear', 'x-max-lamp', 'y-max-lamp']);
    const jaw = (pieces: readonly Placed[]) => Math.abs(pieces.find((p) => p.name === 'palletizer/jaw-a')!.at[2]);
    expect(jaw(all[0]!) - jaw(all[4]!)).toBeGreaterThan(0.15);
  });

  it('PL-23 the front switch of the pusher is lit when the program reads squared, and the rear one only at rest', async () => {
    const scene = palletizing as unknown as PlantSceneFile;
    const core = await createPlantCore(scene);
    try {
      const { parts } = core.snapshot();
      const { name } = scene.parts.find((p) => p.part === 'layer-palletizer')!;
      const rest = parts.find((p) => p.part === 'layer-pusher')!.pose.p;
      const wrong: string[] = [];
      for (const square of [true, false]) {
        core.apply({ [`${name}.square`]: square });
        for (let ms = 0; ms < 1500; ms += 5) {
          core.advance(5);
          const now = core.snapshot().parts;
          const pusher = now.find((p) => p.part === 'layer-pusher')!;
          const pieces = partModel(pusher, contextOf(pusher, parts))!;
          const lit = ['rear', 'front'].map((end) => pieces.find((p) => p.slot === `push-lamp-${end}`)!.role === 'lamp');
          const { squared } = now.find((p) => p.part === 'layer-palletizer')!.signals;
          const told = [Math.hypot(...pusher.pose.p.map((v, i) => v - rest[i]!)) < 1e-6, squared];
          if (lit.join() !== told.join()) wrong.push(`${square ? 'out' : 'back'} ${ms} ms: lit ${lit.join()}, told ${told.join()}`);
        }
      }
      expect(wrong).toEqual([]);
    } finally {
      core.dispose();
    }
  });

  it('PL-23 the jaws are plainly open or closed at the layer, in shape alone, and so is the pusher in or out', async () => {
    const all = await run(palletizing as unknown as PlantSceneFile, strokes);
    const eye = { position: [1.6, 2.2, 2.6], target: [0, 0.8, 0] } satisfies { position: Vec3; target: Vec3 };
    const head = (v: PartView) => v.id === 'palletizer';
    expect(changed(all[3]!, all[4]!, head, eye)).toBeGreaterThan(5);
    expect(changed(all[1]!, all[2]!, (v) => v.part === 'layer-pusher', eye)).toBeGreaterThan(5);
  });

  it('PL-07 each view draws what it publishes, so the renderer may leave alone one that did not change, and hides nothing', async () => {
    const shots = await run(alone(palletizerPart), slowly(strokes, 100));
    expect(stale(shots, mine)).toEqual([]);
    expect(shots.flatMap((s) => hidden(s, mine))).toEqual([]);
  });

  it('PL-07 its triangles and draws stay within what they were measured at', async () => {
    // It was 4 828 triangles, 9 pieces that move and 4 still materials: a rail on legs, a plate on a post and four plates in the air.
    const got = cost(await poses());
    expect(got.triangles).toBeLessThanOrEqual(30600); // the two boxes on the floor for its lines are 624 of them
    expect(got.moving).toBeLessThanOrEqual(113);
    expect(got.still).toBeLessThanOrEqual(14);
    expect(got.bodies).toBeLessThanOrEqual(39); // what the moving ones would take, one mesh for each rigid body and material
  });
});

describe('PL-10 the stacker crane is a machine', () => {
  const C = (commands: Record<string, boolean | number>) =>
    Object.fromEntries(Object.entries(commands).map(([k, v]) => [`Crane1.${k}`, v]));
  /** At rest; at the last bay and the top level, raised; the fork right, in the rack; centred; home and down; the fork left. */
  const strokes = [
    [C({ bay: 3, level: 2, raise: true }), 8000],
    [C({ forkRight: true }), 5000],
    [C({ forkRight: false }), 5000],
    [C({ bay: 1, level: 1, raise: false }), 6000],
    [C({ bay: 0, level: 0 }), 6000],
    [C({ forkLeft: true }), 5000],
  ] as const;
  const mine = (v: PartView) => v.id.startsWith('crane');
  const poses = async () => (await run(alone(scenePart(0)), strokes)).map((s) => standing(s, mine));
  const named = (pieces: readonly Placed[], name: string) => pieces.find((p) => p.name === name)!;

  it('the strokes are what they say', async () => {
    const at = (await run(alone(scenePart(0)), strokes)).map((s) => s.parts.find((p) => p.part === 'stacker-crane')!.state.text);
    expect(at).toEqual([
      'bay 0, level 0, fork centre',
      'bay 3, level 2, fork centre',
      'bay 3, level 2, fork right',
      'bay 3, level 2, fork centre',
      'bay 1, level 1, fork centre',
      'bay 0, level 0, fork centre',
      'bay 0, level 0, fork left',
    ]);
  });

  it('PL-11 nothing floats, at rest and at the ends of each stroke', async () => {
    for (const pieces of await poses()) expect([...floating(pieces), ...doubled(pieces)]).toEqual([]);
  });

  it('PL-11 nothing passes through anything else, and no piece changes its shape on the way', async () => {
    const all = await poses();
    expect(crossing(all)).toEqual([]);
    expect(reshaped(all)).toEqual([]);
  });

  it('PL-11 the fork travels the aisle at any bay and height without meeting a post', async () => {
    // The bays lie between the posts: what counts is the way from one to the next, at every height the carriage can have.
    const found = new Set<string>();
    const { views } = await crane();
    const rack = { parts: Object.values(views) };
    const posts = standing(rack, (v) => v.part === 'stacker-rack');
    for (let dx = 0; dx <= config.columns; dx += 0.1) {
      const parts = Object.values(views).map((v) => (v.part === 'stacker-rack' ? v : mastAt(v, dx)));
      const moving = standing({ parts }, (v) => v.part !== 'stacker-rack').map((p) =>
        p.name.startsWith('crane/') ? { ...p, min: [p.min[0], 0.2, p.min[2]] as Vec3, max: [p.max[0], 1.6, p.max[2]] as Vec3 } : p,
      );
      for (const p of moving)
        for (const post of posts)
          if (p.piece.shape.kind !== 'text' && [0, 1, 2].every((i) => p.min[i]! < post.max[i]! - 1e-3 && post.min[i]! < p.max[i]! - 1e-3))
            if (!p.name.startsWith('crane-mast') || meet(p, post, -0.001)) found.add(`${p.name} x ${post.name}`);
    }
    expect([...found]).toEqual([]);
  });

  it('PL-11 in its scene it keeps clear of the belts and every device, and a box on the fork keeps clear of the crane', async () => {
    const scene = warehouse as unknown as PlantSceneFile;
    const found = new Set<string>();
    for (const s of await run(scene, strokes)) {
      const own = standing(s, mine);
      clashes(
        own,
        standing(s, (v) => !mine(v)),
      ).forEach((c) => found.add(c));
      const { p, size } = s.parts.find((v) => v.part === 'stacker-crane')!.pose;
      const at: Vec3 = [p[0], p[1] + size[1] / 2 + 0.152, p[2]];
      const load: Placed = {
        ...{ name: 'load', at, q: [0, 0, 0, 1] },
        piece: { slot: 'load', shape: { kind: 'box', size: [0.3, 0.3, 0.4], bevel: 0 }, at, yaw: 0, role: 'painted', visible: true },
        min: [at[0] - 0.15, at[1] - 0.15, at[2] - 0.2],
        max: [at[0] + 0.15, at[1] + 0.15, at[2] + 0.2],
      };
      clashes(own, [load]).forEach((c) => found.add(c));
    }
    expect([...found]).toEqual([]);
  });

  it('PL-10 it has a motor for each axis, a hoist chain, a cable chain, a rail that stays on the floor, and its name', async () => {
    const all = await poses();
    const slots = all[0]!.map((p) => p.name);
    for (const want of [
      'mast/drive-x-body',
      'mast/hoist-body',
      '/drive-fork-body',
      'mast/hoist-chain-a',
      '/chain-y-bend',
      'rack/power-rail',
    ])
      expect(slots).toContain(want.startsWith('/') ? `crane${want}` : `crane-${want}`);
    // The rail lies along the whole aisle, and does not go with the mast.
    const rail = all.map((pieces) => named(pieces, 'crane-rack/rail-floor'));
    for (const r of rail) expect([r.min, r.max]).toEqual([rail[0]!.min, rail[0]!.max]);
    expect(rail[0]!.max[0] - rail[0]!.min[0]).toBeGreaterThan(config.columns * config.bayPitchM);
    expect(slots).not.toContain('crane-mast/rail-floor');
    const names = all[0]!.filter((p) => p.piece.shape.kind === 'text').map((p) => (p.piece.shape as { text: string }).text);
    expect(new Set(names)).toEqual(new Set(['Crane1']));
  });

  it('PL-23 each axis is seen in the machine: the slide goes half as far as the fork, and the lamp of the load tells a box', async () => {
    const all = await poses();
    const z = (i: number, name: string) => named(all[i]!, `crane/${name}`).at[2];
    expect(z(2, 'fork-a') - z(1, 'fork-a')).toBeCloseTo(0.8, 6);
    expect(z(2, 'slide') - z(1, 'slide')).toBeCloseTo(0.4, 6);
    const { views } = await crane();
    const lamp = (loaded: boolean) => {
      const parts = Object.values(views).map((v) => (v.part === 'stacker-crane' ? { ...v, signals: { ...v.signals, loaded } } : v));
      return named(standing({ parts }, mine), 'crane/load-eye-lamp').piece.role;
    };
    expect([lamp(false), lamp(true)]).toEqual(['lampOff', 'lamp']);
  });

  it('PL-23 the bars of light on the carriage are lit while the fork is out of the middle, when the crane must not travel', async () => {
    for (const [i, pieces] of (await poses()).entries()) {
      const bars = pieces.filter((p) => p.name.startsWith('crane/fork-out'));
      expect(bars.length).toBeGreaterThan(3);
      // One of them is a beacon on the mast, which stays where it is while the carriage and the fork travel.
      const beacon = named(pieces, 'crane/fork-out-beacon');
      const head = named(pieces, 'crane-mast/mast-head');
      expect(beacon.min[1]).toBeCloseTo(head.max[1], 6);
      expect([beacon.at[0], beacon.at[2]].map((v, k) => Math.abs(v - head.at[k * 2]!) < 1e-6)).toEqual([true, true]);
      const out = Math.abs(named(pieces, 'crane/fork-a').at[2] - named(pieces, 'crane/carriage-member-a').at[2] - 0.085) > 0.01;
      expect([i, ...new Set(bars.map((p) => p.piece.role))]).toEqual([i, out ? 'lamp' : 'lampOff']);
    }
  });

  it('PL-23 the fork is plainly out or in, in shape alone', async () => {
    const all = await run(warehouse as unknown as PlantSceneFile, strokes);
    const eye = { position: [-2.6, 1.6, -2.4], target: [0, 0.5, 0] } satisfies { position: Vec3; target: Vec3 };
    expect(changed(all[5]!, all[6]!, (v) => v.id === 'crane', eye)).toBeGreaterThan(5);
  });

  it('PL-07 each view draws what it publishes, so the renderer may leave alone one that did not change, and hides nothing', async () => {
    const lift = [[C({ bay: 0, level: 1, forkLeft: false }), 5000] as const, [C({ level: 0 }), 5000] as const]; // the carriage alone
    const shots = await run(alone(scenePart(0)), slowly([...strokes, ...lift], 200));
    expect(stale(shots, mine)).toEqual([]);
    expect(shots.flatMap((s) => hidden(s, mine))).toEqual([]);
  });

  it('PL-07 its triangles and draws stay within what they were measured at', async () => {
    // It was 40 348 triangles, 40 pieces that move and 3 still materials; the braces and ties of the rack have lost their round edges.
    const got = cost(await poses());
    expect(got.triangles).toBeLessThanOrEqual(20000);
    expect(got.moving).toBeLessThanOrEqual(110); // 104 before the bars of light on the carriage and the beacon of the mast
    expect(got.still).toBeLessThanOrEqual(7);
    // What the moving ones would take, one mesh for each rigid body and material; 26 before the beacon.
    expect(got.bodies).toBeLessThanOrEqual(27);
  });
});

describe('PL-10 the machining centre is a machine', () => {
  const M = (commands: Record<string, boolean>) => Object.fromEntries(Object.entries(commands).map(([k, v]) => [`Mc1.${k}`, v]));
  const blank: ScenePart = {
    ...{ id: 'w1', part: 'workpiece', name: 'W1', position: [-0.4, 0.5, 0], rotationYDeg: 0 },
    config: { colour: 'red' },
  };
  const cell: PlantSceneFile = {
    schemaVersion: 1,
    name: 'mc',
    parts: [{ ...machiningPart, config: { cycleMs: 2000 } }, blank],
    cameras: [],
  };
  /** At rest with the blank at the door; on its way in; in its place; the doors half up; at work; done; and the lid on its way out. */
  const strokes = [
    [M({ feed: true }), 300],
    [M({}), 500],
    [M({ feed: false }), 500],
    [M({ start: true }), 200],
    [M({}), 1000],
    [M({ start: false }), 2000],
    [M({ feed: true }), 400],
  ] as const;
  const mine = (v: PartView) => v.part.startsWith('machining');
  const poses = async () => (await run(cell, strokes)).map((s) => standing(s, mine));
  const named = (pieces: readonly Placed[], name: string) => pieces.find((p) => p.name === `mc/${name}`)!;

  it('the strokes are what they say', async () => {
    const states = (await run(cell, strokes)).map((s) => {
      const [centre, door] = [s.parts.find((v) => v.part === 'machining-centre')!, s.parts.find((v) => v.part === 'machining-door')!];
      return [String(centre.state.text).split(' ')[0], door.state.fraction];
    });
    expect(states).toEqual([
      ['idle', 0],
      ['idle', 0],
      ['idle', 0],
      ['idle', 0],
      ['busy', 0.5],
      ['busy', 1],
      ['done', 0],
      ['done', 0],
    ]);
  });

  it('PL-11 nothing floats, with the doors open and closed', async () => {
    for (const pieces of await poses()) expect([...floating(pieces), ...doubled(pieces)]).toEqual([]);
  });

  it('PL-11 nothing passes through anything else, and no piece changes its shape on the way', async () => {
    const all = await poses();
    expect(crossing(all)).toEqual([]);
    // A lamp of the stack light grows as it lights, when a cycle begins or ends and not on the way.
    expect(reshaped(all).filter((n) => !n.startsWith('mc/light-'))).toEqual([]);
  });

  it('PL-11 the blank goes in, is worked and leaves without passing through the machine', async () => {
    const found = new Set<string>();
    const small = { ...cell, parts: cell.parts.map((p) => (p.id === 'mc' ? { ...p, config: { ...p.config, widthM: 0.5 } } : p)) };
    for (const s of [...(await run(cell, strokes)), ...(await run(small, strokes))])
      for (const { p, q, size, id } of s.items) {
        const item: Placed = {
          ...{ name: id, at: p, q },
          piece: { slot: id, shape: { kind: 'box', size, bevel: 0 }, at: p, yaw: 0, role: 'painted', visible: true },
          min: p.map((v, i) => v - size[i]! / 2) as unknown as Vec3,
          max: p.map((v, i) => v + size[i]! / 2) as unknown as Vec3,
        };
        clashes(standing(s, mine), [item]).forEach((c) => found.add(c));
      }
    expect([...found]).toEqual([]);
  });

  it('PL-11 in its scene each machine keeps clear of all round it, and a lowered door lies where the core puts it', async () => {
    const scene = line as unknown as PlantSceneFile;
    const found = new Set<string>();
    for (const start of [false, true]) {
      const [, s] = await run(scene, [[{ 'MachineA.start': start }, 500]]);
      for (const id of ['machine-a', 'machine-b']) {
        const own = standing(s!, (v) => v.id.startsWith(id));
        clashes(
          own,
          standing(s!, (v) => !v.id.startsWith(id)),
        ).forEach((c) => found.add(c));
      }
    }
    // The core lowers a door by its own height into the end of the belt that meets it: a finding, and not one of the drawing's making.
    expect([...found].filter((c) => !/-door-(in|out)\/(panel|window|stem) x (infeed|branch-b|out-a|out-b)\//.test(c))).toEqual([]);
  });

  it('PL-10 it has motors for its spindle and its belt, a cylinder for each door, cables, a hose and its name', async () => {
    const [rest] = await poses();
    const slots = rest!.map((p) => p.name);
    for (const want of [
      'mc/drive-spindle-body',
      'mc/drive-feed-body',
      'mc/lift-in-barrel',
      'mc/lift-out-barrel',
      'mc/supply',
      'mc/lift-in-air',
      'mc/band',
    ])
      expect(slots).toContain(want);
    const names = rest!.filter((p) => p.piece.shape.kind === 'text').map((p) => (p.piece.shape as { text: string }).text);
    expect(new Set(names)).toEqual(new Set(['Mc1']));
  });

  it('PL-23 at work the tool is on the blank and the vise holds it, and the switches say where the doors are', async () => {
    const all = await poses();
    const top = 0.5 + 0.1; // of the blank on the belt
    expect(named(all[5]!, 'tool').min[1]).toBeCloseTo(top, 3);
    expect(named(all[3]!, 'tool').min[1]).toBeCloseTo(top + 0.1, 3);
    expect(named(all[5]!, 'vise-b').min[2]).toBeCloseTo(0.1, 3);
    expect(named(all[3]!, 'vise-b').min[2]).toBeGreaterThan(0.15); // the widest product passes
    const lit = (i: number) => all[i]!.filter((p) => p.piece.role === 'lamp').map((p) => p.name.split('/')[1]!);
    expect(lit(0).sort()).toEqual(['lift-in-low-lamp', 'lift-out-low-lamp']);
    expect(lit(4)).toEqual([]);
    expect(lit(5).sort()).toEqual(['lift-in-high-lamp', 'lift-out-high-lamp']);
    const shots = await run(cell, strokes);
    const eye = { position: [1.4, 1.5, 1.6], target: [0, 0.7, 0] } satisfies { position: Vec3; target: Vec3 };
    expect(changed(shots[3]!, shots[5]!, mine, eye)).toBeGreaterThan(5);
  });

  it('PL-07 each view draws what it publishes, so the renderer may leave alone one that did not change, and hides nothing', async () => {
    const shots = await run(cell, slowly(strokes, 50));
    expect(stale(shots, mine)).toEqual([]);
    expect(shots.flatMap((s) => hidden(s, mine))).toEqual([]);
  });

  it('PL-07 its triangles and draws stay within what they were measured at', async () => {
    // It was 13 688 triangles, 10 pieces that move and 14 still materials.
    const got = cost(await poses());
    expect(got.triangles).toBeLessThanOrEqual(22000);
    expect(got.moving).toBeLessThanOrEqual(15);
    expect(got.still).toBeLessThanOrEqual(23);
    expect(got.bodies).toBeLessThanOrEqual(9); // what the moving ones would take, one mesh for each rigid body and material
  });
});

describe('PL-10 the lift with its hoist, and the scale on its base', () => {
  /** What the hoist adds to the lift of conveyors.ts. */
  const ofHoist = (name: string) => /\/(hoist|level|tag)-/.test(name);
  const L = (lift: string, commands: Record<string, boolean>) =>
    Object.fromEntries(Object.entries(commands).map(([k, v]) => [`${lift}.${k}`, v]));
  const up = (lift: string) =>
    [
      [L(lift, { up: true }), 600],
      [L(lift, {}), 3000],
    ] as const;
  const cases = [
    [stacking as unknown as PlantSceneFile, 'lift', 'Lift1'],
    [lifts as unknown as PlantSceneFile, 'lift-a', 'LiftA'],
    [lifts as unknown as PlantSceneFile, 'lift-b', 'LiftB'],
  ] as const;

  it('PL-11 the hoist floats nowhere, crosses nothing and keeps its shape from the first level to the last', async () => {
    for (const [scene, id, name] of cases) {
      const shots = await run(scene, up(name));
      expect(shots.map((s) => s.parts.find((v) => v.id === id)!.state.text)).toEqual(['level 1', 'travelling', 'level 2']);
      const all = shots.map((s) => standing(s, (v) => v.id === id));
      // The caps and nuts of the platform's drums are of conveyors.ts, and so are the marks: here, what the hoist adds.
      const added = (n: string) => n.split(' x ').some(ofHoist);
      for (const pieces of all) expect([id, ...floating(pieces), ...doubled(pieces)]).toEqual([id]);
      expect(crossing(all).filter(added)).toEqual([]);
      expect(reshaped(all).filter(added)).toEqual([]);
      for (const s of shots) {
        const own = standing(s, (v) => v.id === id).filter((p) => ofHoist(p.name));
        expect(
          clashes(
            own,
            standing(s, (v) => v.id !== id),
          ),
        ).toEqual([]);
      }
    }
  });

  it('PL-10 a motor turns one shaft that lifts both sides, and PL-23 the switch of a level lights when the lift is there', async () => {
    const [scene, id, name] = cases[0];
    const all = (await run(scene, up(name))).map((s) => standing(s, (v) => v.id === id));
    const slots = all[0]!.map((p) => p.name.split('/')[1]);
    for (const want of ['hoist-body', 'hoist-shaft-x', 'hoist-chain-aa', 'hoist-chain-bb', 'hoist-lug-a', 'hoist-lug-b', 'hoist-cable'])
      expect(slots).toContain(want);
    const lit = all.map((pieces) => pieces.filter((p) => p.piece.role === 'lamp').map((p) => p.name.split('/')[1]));
    expect(lit).toEqual([['level-1-lamp'], [], ['level-2-lamp']]);
    // The chain stands still in the world while its lug goes up with the platform.
    const y = (i: number, slot: string) => all[i]!.find((p) => p.name === `${id}/${slot}`)!.at[1];
    expect(y(2, 'hoist-chain-aa')).toBeCloseTo(y(0, 'hoist-chain-aa'), 6);
    expect(y(2, 'hoist-lug-a') - y(0, 'hoist-lug-a')).toBeCloseTo(0.6, 2);
  });

  it('PL-11 a scale that stands alone rests on four load cells, a frame and legs down to the floor (T9)', () => {
    const view = {
      ...{ id: 'scale', part: 'scale', name: 'Scale1', state: {}, signals: { 'Scale1.weight': 0, 'Scale1.stable': true } },
      pose: { id: 'scale', part: 'scale', kind: 'box', size: [0.6, 0.02, 0.6], p: [0, 0.5, 0], q: [0, 0, 0, 1] },
    } as unknown as PartView;
    const after = standing({ parts: [view] });
    const before = after.filter((p) => !/\/(cell|leg|stem|foot|pad|frame|junction|tag)-?/.test(p.name));
    expect(floating(before)).toContain('scale/platform');
    expect([...floating(after), ...doubled(after)]).toEqual([]);
    const names = after.filter((p) => p.piece.shape.kind === 'text').map((p) => (p.piece.shape as { text: string }).text);
    expect(names).toEqual(['Scale1']);
    // The post of its indicator stands beside the base, not in it.
    const own = after.filter((p) => !before.some((b) => b.name === p.name));
    expect(clashes(own, before)).toEqual([]);
    // Too near the floor for legs, the frame lies on it.
    const low = { ...view, pose: { ...view.pose, p: [0, 0.1, 0] as Vec3 } };
    expect(floating(standing({ parts: [low] })).filter((n) => !n.includes('post'))).toEqual([]);
  });
});

describe('PL-11 at the ends of their settings, and turned', () => {
  const height = 0.5;
  const at = (part: string, config: ScenePart['config'], rotationYDeg = 0): PlantSceneFile =>
    alone({ id: 'm', part, name: 'M1', position: [0.3, part === 'stacker-crane' ? 0 : height, 0.2], rotationYDeg, config });
  const cmd = (commands: Record<string, boolean | number>) => Object.fromEntries(Object.entries(commands).map(([k, v]) => [`M1.${k}`, v]));
  const numeric = { variant: 'numeric', strokeXM: 1.2 };
  const pal = (config: ScenePart['config'], turn = 0) => {
    const [x, y] = [(config.strokeXM as number) ?? 1.6, (config.strokeYM as number) ?? 0.8];
    // The jaws close at the height of a layer 0.3 m high; the pusher comes in and goes back before the head comes down.
    return [
      at('layer-palletizer', { ...numeric, ...config }, turn),
      [
        [cmd({ ySet: y, square: true }), 6000],
        [cmd({ ySet: Math.min(y, 0.35), square: false }), 5000],
        [cmd({ grip: true }), 1000],
        [cmd({ ySet: y }), 5000],
        [cmd({ xSet: x }), 8000],
      ],
    ] as const;
  };
  const crane = (config: Record<string, number>, turn = 0) =>
    [
      at('stacker-crane', config, turn),
      [
        [cmd({ bay: config.columns ?? 4, level: config.levels ?? 3, raise: true }), 20000],
        [cmd({ forkRight: true }), 9000],
        [cmd({ forkRight: false }), 9000],
        [cmd({ bay: 0, level: 0, raise: false }), 20000],
        [cmd({ forkLeft: true }), 9000],
      ],
    ] as const;
  const centre = (config: ScenePart['config'], turn = 0) => [at('machining-centre', config, turn), []] as const;
  const cases = {
    'palletizer, turned': pal({}, 90),
    'palletizer, one column and one row': pal({ columns: 1, rows: 1 }),
    'palletizer, three by three, long strokes': pal({ columns: 3, rows: 3, strokeXM: 3, strokeYM: 1.5 }),
    'palletizer, short strokes': pal({ strokeXM: 0.8, strokeYM: 0.8 }),
    'crane, turned': crane({}, 90),
    'crane, one bay and one low level': crane({ columns: 1, levels: 1, bayPitchM: 0.7, levelPitchM: 0.4, forkStrokeM: 0.6 }),
    'crane, eight bays and four high levels': crane({ columns: 8, levels: 4, bayPitchM: 1.5, levelPitchM: 1, forkStrokeM: 1 }),
    'machining centre, turned': centre({}, 90),
    'machining centre, small': centre({ lengthM: 0.8, widthM: 0.5 }),
    'machining centre, large': centre({ lengthM: 1.4, widthM: 0.8 }),
  };
  for (const [name, [scene, steps]] of Object.entries(cases))
    it(
      name,
      async () => {
        const all = (await run(scene, steps)).map((s) => standing(s));
        expect(all.flatMap((pieces) => [...floating(pieces), ...doubled(pieces)])).toEqual([]);
        expect(crossing(all)).toEqual([]);
        expect(reshaped(all)).toEqual([]);
      },
      scaleTime(20_000),
    );
});
