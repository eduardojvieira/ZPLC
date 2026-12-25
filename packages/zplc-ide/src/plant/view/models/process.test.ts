/** The process model (plan-vis C7): the tank with its pipes, valves and instruments, as the real plant core publishes its view. */
import { afterEach, describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PartView, PlantCore, PlantSceneFile, ScenePart, Vec3 } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import tankLevelControl from '../../../../plant-scenes/tank-level-control/scene.json';
import timedTank from '../../../../plant-scenes/timed-tank/scene.json';
import { cameraPosition } from '../camera';
import { paletteFor } from '../displayModes';
import { SHADE_SHEET_M } from '../floor';
import { snapshotBounds } from '../geometry';
import { roleLook } from '../look';
import { openingView } from '../opening';
import { pieceGeometry } from '../renderer';
import { GAUGE, PROCESS } from './process';
import { contextOf, partModel, pieceExtent, rotate, type Piece } from './index';
import { bottom, slot, top } from './models.fixtures';
import { pairPercent, rasterize, worldBoxes } from './raster.fixtures';
import { conjugate } from './shared';

const SIZE: PartView['pose']['size'] = [0.4, 1, 0.25];
const tank = (fraction = 0.5, spilling = false): PartView => ({
  id: 'tank',
  part: 'tank',
  name: 'Tank',
  pose: { id: 'tank', part: 'tank', kind: 'box', size: SIZE, p: [0, SIZE[1] / 2, 0], q: [0, 0, 0, 1] },
  state: { level: fraction * SIZE[1], heightM: SIZE[1], fraction, spilling },
  signals: {},
});
const scenePart = (config: ScenePart['config']): ScenePart => ({
  id: 'tank',
  part: 'tank',
  name: 'Tank',
  position: [0, 0, 0],
  rotationYDeg: 0,
  config,
});
const digital = (view: PartView) => partModel(view, { travel: 0, scenePart: scenePart({ variant: 'digital' }) })!;
const numeric = (view: PartView) => partModel(view, { travel: 0, scenePart: scenePart({ variant: 'numeric' }) })!;
const has = (pieces: readonly { slot: string }[], prefix: string) => pieces.some((p) => p.slot.startsWith(prefix));

describe('process models (VIS-014)', () => {
  it('PRT-009 the process family draws the tank', () => {
    expect(Object.keys(PROCESS)).toEqual(['tank']);
  });

  it('VIS-014 the tank is a glass vessel with a dished cap on four legs, an inlet and an outlet pipe, each with a valve', () => {
    for (const pieces of [digital(tank()), numeric(tank())]) {
      for (const name of ['vessel', 'cap-lower', 'cap-upper', 'inlet-pipe', 'outlet-pipe', 'inlet-valve', 'outlet-valve'])
        expect(pieces.some((p) => p.slot === name)).toBe(true);
      expect(slot(pieces, 'vessel').role).toBe('glass');
      expect(slot(pieces, 'inlet-valve').role).toBe('housing');
      expect(pieces.filter((p) => p.slot.startsWith('leg-')).length).toBe(4);
    }
  });

  it('VIS-014 the legs end in feet on the floor, and the model stays within the pose box plus the pipe stubs', () => {
    const view = tank();
    for (const pieces of [digital(view), numeric(view)]) {
      const feet = pieces.filter((p) => p.slot.startsWith('foot-'));
      expect(feet.length).toBe(4);
      for (const f of feet) expect(bottom(f)).toBeCloseTo(-view.pose.p[1], 9);
      for (const p of pieces) {
        const e = pieceExtent(p);
        expect(Math.abs(p.at[0]) + e[0]).toBeLessThanOrEqual(SIZE[0] / 2 + 0.25);
        expect(Math.abs(p.at[2]) + e[2]).toBeLessThanOrEqual(SIZE[2] / 2 + 1e-9);
        expect(p.at[1] + e[1]).toBeLessThanOrEqual(SIZE[1] / 2 + 1e-9);
      }
    }
  });

  it('VIS-014 the numeric tank has a level transmitter and a flow meter on each pipe, and no level switches', () => {
    const pieces = numeric(tank());
    expect(has(pieces, 'transmitter')).toBe(true);
    expect(slot(pieces, 'inlet-meter').role).toBe('housing');
    expect(slot(pieces, 'outlet-meter').role).toBe('housing');
    expect(pieces.filter((p) => p.slot.endsWith('-meter-head')).map((p) => p.role)).toEqual(['painted', 'painted']);
    expect(has(pieces, 'level-switch')).toBe(false);
    expect(has(pieces, 'inlet-positioner') && has(pieces, 'outlet-positioner')).toBe(true);
    expect(has(pieces, 'inlet-actuator')).toBe(false);
  });

  it('VIS-014 the digital tank has two level switches at the configured heights, and no transmitter or meters', () => {
    const view = tank();
    const pieces = partModel(view, { travel: 0, scenePart: scenePart({ variant: 'digital', lowFraction: 0.3, highFraction: 0.9 }) })!;
    expect(has(pieces, 'transmitter') || has(pieces, 'inlet-meter') || has(pieces, 'outlet-meter')).toBe(false);
    expect(has(pieces, 'inlet-positioner')).toBe(false);
    expect(has(pieces, 'inlet-actuator') && has(pieces, 'outlet-actuator')).toBe(true);
    const [low, high] = [slot(pieces, 'level-switch-low'), slot(pieces, 'level-switch-high')];
    const vessel = slot(pieces, 'vessel');
    const length = vessel.shape.kind === 'cylinder' ? vessel.shape.length : NaN;
    expect(low.role).toBe('housing');
    expect((low.at[1] - bottom(vessel)) / length).toBeCloseTo(0.3, 9);
    expect((high.at[1] - bottom(vessel)) / length).toBeCloseTo(0.9, 9);
  });

  it('VIS-014 the default variant is the catalogue default when the scene part is not known', () => {
    expect(has(partModel(tank())!, 'transmitter')).toBe(true);
  });

  it('VIS-003 the liquid inside the glass vessel is as tall as the fraction of the vessel, and hidden when empty', () => {
    for (const build of [digital, numeric]) {
      const vessel = slot(build(tank()), 'vessel');
      const length = vessel.shape.kind === 'cylinder' ? vessel.shape.length : NaN;
      for (const f of [0, 0.5, 1]) {
        const pieces = build(tank(f));
        const liquid = slot(pieces, 'liquid');
        const height = liquid.shape.kind === 'cylinder' ? liquid.shape.length : NaN;
        expect(liquid.role).toBe('liquid');
        expect(liquid.visible).toBe(f > 0);
        expect(height).toBeCloseTo(Math.max(f * length, 0.001), 3);
        if (f > 0) expect(bottom(liquid)).toBeCloseTo(bottom(vessel), 9);
        expect(has(pieces, 'sight')).toBe(false);
      }
    }
  });

  it('VIS-003 the overflow piece is drawn only while the tank spills, in the same slot', () => {
    for (const build of [digital, numeric]) {
      expect(slot(build(tank(1, false)), 'overflow').visible).toBe(false);
      expect(slot(build(tank(1, true)), 'overflow').visible).toBe(true);
      expect(slot(build(tank(1, true)), 'overflow').role).toBe('liquid');
    }
  });

  it('VIS-014 the vessel has a steel rim at its foot, and four level marks at 25, 50, 75 and 100 % of it, outside the glass', () => {
    for (const build of [digital, numeric]) {
      const pieces = build(tank());
      const vessel = slot(pieces, 'vessel');
      const length = vessel.shape.kind === 'cylinder' ? vessel.shape.length : NaN;
      const radius = vessel.shape.kind === 'cylinder' ? vessel.shape.radius : NaN;
      const rim = slot(pieces, 'rim-lower');
      expect(rim.role).toBe('steel');
      expect(bottom(rim)).toBeCloseTo(bottom(vessel), 9);
      for (const f of [0.25, 0.5, 0.75, 1]) {
        const mark = slot(pieces, `mark-${f * 100}`);
        expect(mark.role).toBe('mark');
        expect((mark.at[1] - bottom(vessel)) / length).toBeCloseTo(f, 9);
        expect(mark.at[2] - pieceExtent(mark)[2]).toBeGreaterThanOrEqual(radius); // in front of the glass, never inside it
        if (f === 1) expect(pieceExtent(mark)[0]).toBeGreaterThan(pieceExtent(slot(pieces, 'mark-75'))[0]); // the full mark is longer
      }
    }
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The tank in its plant: with the other parts of the scene known it has all that a real one is connected to
// ---------------------------------------------------------------------------------------------------------------------

type Signals = PartView['signals'];
type Variant = 'digital' | 'numeric';
const VARIANTS: readonly Variant[] = ['digital', 'numeric'];
/** What the watch over the level (tankWatch.ts) adds to an on/off tank whose valves do what the program tells them. */
const watched = (signals: Signals): PartView['state'] => {
  const [fill, drain] = [signals['Tank1.fill'], signals['Tank1.drain']];
  if (typeof fill !== 'boolean' || typeof drain !== 'boolean') return {};
  return { inletOpen: Number(fill), inletRuns: fill, outletOpen: Number(drain), outletRuns: drain, leaking: false };
};
const plantTank = (fraction = 0.5, signals: Signals = {}, spilling = false): PartView => {
  const view = tank(fraction, spilling);
  return { ...view, name: 'Tank1', signals, state: { ...view.state, ...watched(signals) } };
};
const inPlant = (view: PartView, variant: Variant, parts: readonly PartView[] = [view], config: ScenePart['config'] = {}): Piece[] =>
  partModel(view, { ...contextOf(view, parts), scenePart: scenePart({ variant, ...config }) })!;
/** What the tank publishes, and what the program tells it, with its valves open by `fill` and `drain` (0 to 1). */
const flowing = (variant: Variant, fill: number, drain: number, fraction = 0.5): Signals =>
  variant === 'digital'
    ? { 'Tank1.fill': fill > 0, 'Tank1.drain': drain > 0, 'Tank1.levelLow': fraction <= 0.2, 'Tank1.levelHigh': fraction >= 0.8 }
    : {
        'Tank1.level': fraction,
        'Tank1.flowIn': 20 * fill,
        'Tank1.flowOut': 12 * drain * Math.sqrt(fraction),
        'Tank1.fill': 100 * fill,
        'Tank1.drain': 100 * drain,
      };
/** Every state of the checks of what touches what: empty, half and full, each with both valves shut, half way and open. */
const everyState = (check: (pieces: Piece[], label: string) => void) => {
  for (const variant of VARIANTS)
    for (const fraction of [0, 0.5, 1])
      for (const open of [0, 0.5, 1])
        check(
          inPlant(plantTank(fraction, flowing(variant, open, open, fraction), fraction === 1), variant).filter((p) => p.visible),
          `${variant}, level ${fraction}, valves ${open}`,
        );
};

const cores: PlantCore[] = [];
afterEach(() => {
  for (const core of cores.splice(0)) core.dispose();
});
const SCENES = { 'tank-level-control': tankLevelControl, 'timed-tank': timedTank } as unknown as Record<string, PlantSceneFile>;
async function sceneCore(id: string): Promise<PlantCore> {
  const core = await createPlantCore(SCENES[id]!);
  cores.push(core);
  return core;
}

const turnOf = (p: Piece) => p.q ?? ([0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)] as const);
const ownExtent = (p: Piece) => pieceExtent({ ...p, yaw: 0, q: undefined });
/** Whether a point of the part's frame is in a solid piece, more than `slack` metres under its surface. */
function inside(p: Piece, point: Vec3, slack: number): boolean {
  if (p.shape.kind === 'tube' || p.shape.kind === 'text') return false;
  const [x, y, z] = rotate(conjugate(turnOf(p)), [point[0] - p.at[0], point[1] - p.at[1], point[2] - p.at[2]]);
  if (p.shape.kind === 'cylinder') {
    const { axis, radius, length } = p.shape;
    const [along, a, b] = axis === 'x' ? [x, y, z] : axis === 'y' ? [y, x, z] : [z, x, y];
    return Math.abs(along) < length / 2 - slack && Math.hypot(a, b) < radius - slack;
  }
  const half = ownExtent(p);
  return Math.abs(x) < half[0] - slack && Math.abs(y) < half[1] - slack && Math.abs(z) < half[2] - slack;
}
/** Points all through a piece: a grid in a solid one, the curve three draws along a pipe or a cable. */
function samples(p: Piece): Vec3[] {
  if (p.shape.kind === 'text') return [p.at];
  if (p.shape.kind === 'tube') {
    const path = new THREE.CatmullRomCurve3(
      p.shape.points.map((q) => new THREE.Vector3(...q)),
      false,
      'catmullrom',
      0.35,
    );
    return path.getPoints(80).map((v): Vec3 => [v.x + p.at[0], v.y + p.at[1], v.z + p.at[2]]);
  }
  const half = ownExtent(p);
  const n = half.map((h) => Math.min(24, Math.max(2, Math.ceil(h / 0.004)))) as [number, number, number];
  const out: Vec3[] = [];
  for (let i = 0; i <= n[0]; i++)
    for (let j = 0; j <= n[1]; j++)
      for (let k = 0; k <= n[2]; k++) {
        const o = rotate(turnOf(p), [((2 * i) / n[0] - 1) * half[0], ((2 * j) / n[1] - 1) * half[1], ((2 * k) / n[2] - 1) * half[2]]);
        const at: Vec3 = [p.at[0] + o[0], p.at[1] + o[1], p.at[2] + o[2]];
        if (inside(p, at, -1e-6)) out.push(at);
      }
  return out;
}
const boxesMeet = (a: Piece, b: Piece, slack: number): boolean => {
  const [e, f] = [pieceExtent(a), pieceExtent(b)];
  return [0, 1, 2].every((i) => Math.abs(a.at[i]! - b.at[i]!) <= e[i]! + f[i]! + slack);
};
/** Whether one solid piece is more than a millimetre into the other. */
const collide = (a: Piece, b: Piece): boolean =>
  boxesMeet(a, b, -0.001) && (samples(a).some((s) => inside(b, s, 0.001)) || samples(b).some((s) => inside(a, s, 0.001)));

const isFluid = (p: Piece) => p.role === 'liquid';
const isLine = (p: Piece) => p.shape.kind === 'tube' && (p.role === 'cable' || p.role === 'hose');
/** The assembly a piece belongs to: within one, pieces are bolted, welded or screwed into each other. */
const assembly = ({ slot }: Piece): string =>
  /^(vessel|cap|rim|flange|leg-|stem-|foot-|brace)/.test(slot) ? 'tank' : /-(cable|hose)/.test(slot) ? slot : slot.replace(/-.*/, '');
/** Where one assembly is joined to another: what goes into what. */
const JOINTS: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/^(inlet|outlet)-pipe$/, /^(cap|vessel|rim)/],
  [/^inlet-branch/, /^header-/],
  [/^gauge-(nipple|boss|bracket)/, /^(cap|rim|flange|vessel)/],
  [/^level-(boss|float|arm)/, /^vessel$/], // the float hangs inside the glass
  [/^transmitter-neck$/, /^cap/],
  [/^junction-box/, /^header-post$/],
  [/^outlet-(cable|hose|meter-cable)$/, /-box(-lid)?$/], // into its box on the floor
];
const joined = (a: Piece, b: Piece): boolean =>
  assembly(a) === assembly(b) || JOINTS.some(([x, y]) => (x.test(a.slot) && y.test(b.slot)) || (x.test(b.slot) && y.test(a.slot)));
/** A cable or a hose goes into the device it feeds: its first and its last 25 mm are no collision. */
const betweenEnds = (p: Piece): Vec3[] => {
  const all = samples(p);
  const far = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  return all.filter((s) => far(s, all[0]!) > 0.025 && far(s, all.at(-1)!) > 0.025);
};

/** The characters a display shows, from left to right. */
const display = (pieces: Piece[], id: string): string =>
  pieces
    .filter((p) => p.visible && p.slot.startsWith(`${id}-digit-`))
    .sort((a, b) => a.at[0] - b.at[0])
    .map((p) => (p.shape.kind === 'text' ? p.shape.text : '.'))
    .join('');
/** The number the scale of the gauge says at height `y`, by the two engraved numbers about it. */
const readScale = (pieces: Piece[], y: number): number => {
  const numbers = GAUGE.labels.map((_, k) => Number(display(pieces, `gauge-number-${k}`)));
  const marks = GAUGE.labels.map((f) => slot(pieces, `gauge-tick-${Math.round(f * GAUGE.ticks)}`).at[1]);
  const k = Math.min(marks.length - 2, Math.max(0, marks.filter((m) => m <= y + 1e-9).length - 1));
  return numbers[k]! + ((numbers[k + 1]! - numbers[k]!) * (y - marks[k]!)) / (marks[k + 1]! - marks[k]!);
};
/** The way the bar of a valve points, in degrees from its pipe: 0 along it, 90 across it. */
const barAngle = (pieces: Piece[], valve: string): number => {
  const [x, , z] = rotate(turnOf(slot(pieces, `${valve}-bar`)), [1, 0, 0]);
  return (Math.atan2(Math.abs(z), Math.abs(x)) * 180) / Math.PI;
};

describe('PL-10 PL-11 the tank in its plant', () => {
  it('PL-10 it is filled from a header on a post and emptied into a drain in the floor, each through a valve', () => {
    const pipework = ['header-run', 'header-riser', 'header-post', 'inlet-branch', 'outlet-drop', 'drain-frame'];
    const needed = [...pipework, 'inlet-valve', 'outlet-valve'];
    for (const variant of VARIANTS) {
      const pieces = inPlant(plantTank(), variant);
      for (const name of needed) expect([name, has(pieces, name)]).toEqual([name, true]);
      expect(new Set(pieces.map((p) => p.slot)).size).toBe(pieces.length);
    }
  });

  it('PL-10 a tank asked for alone stays as it was', () => {
    for (const pieces of [digital(tank()), numeric(tank())])
      expect(pieces.filter((p) => /^(header|gauge|drain|tag|flange|junction|level-float)/.test(p.slot))).toEqual([]);
  });

  it('PL-10 with something behind it or beside it, its pipe ends in a blind flange and not in the air', () => {
    const view = plantTank();
    const block = (id: string, p: Vec3): PartView => ({ ...tank(), id, part: 'chute', pose: { ...view.pose, id, p, size: [0.2, 1, 0.1] } });
    const behind = inPlant(view, 'digital', [view, block('wall', [0, 0.5, -0.2])]);
    expect([has(behind, 'header'), has(behind, 'inlet-blind'), has(behind, 'drain')]).toEqual([false, true, true]);
    const beside = inPlant(view, 'digital', [view, block('box', [0.4, 0.5, 0])]);
    expect([has(beside, 'header'), has(beside, 'outlet-blind'), has(beside, 'drain')]).toEqual([true, true, false]);
  });

  it('PL-10 each valve has an actuator, with a pilot valve when it is on/off and a positioner when it is proportional', () => {
    for (const variant of VARIANTS) {
      const pieces = inPlant(plantTank(), variant);
      for (const valve of ['inlet', 'outlet']) {
        expect(has(pieces, `${valve}-actuator`)).toBe(true);
        expect(has(pieces, `${valve}-solenoid`)).toBe(variant === 'digital');
        expect(has(pieces, `${valve}-positioner`)).toBe(variant === 'numeric');
      }
    }
  });

  it('PL-10 every device has its cable and every actuator its air', () => {
    const lines = (variant: Variant) =>
      inPlant(plantTank(), variant)
        .filter(isLine)
        .map((p) => p.slot)
        .sort();
    expect(lines('digital')).toEqual(['inlet-cable', 'inlet-hose', 'level-high-cable', 'level-low-cable', 'outlet-cable', 'outlet-hose']);
    expect(lines('numeric')).toEqual(
      ['inlet-cable', 'inlet-hose', 'inlet-meter-cable', 'outlet-cable', 'outlet-hose', 'outlet-meter-cable', 'transmitter-cable'].sort(),
    );
  });

  it('PL-11 nothing floats: from the floor up every piece touches another, at every level and with the valves shut or open', () => {
    const FLOOR = -SIZE[1] / 2;
    everyState((pieces, label) => {
      const held = new Set(pieces.filter((p) => bottom(p) <= FLOOR + 0.0015));
      for (let grew = true; grew;) {
        grew = false;
        for (const p of pieces)
          if (!held.has(p) && [...held].some((o) => boxesMeet(p, o, 0.0015))) {
            held.add(p);
            grew = true;
          }
      }
      expect([label, pieces.filter((p) => !held.has(p)).map((p) => p.slot)]).toEqual([label, []]);
      expect(Math.min(...pieces.map(bottom))).toBeGreaterThanOrEqual(FLOOR - 1e-9);
    });
  });

  it('PL-11 nothing passes through anything else, at every level and with the valves shut, half way and open', () => {
    everyState((all, label) => {
      const pieces = all.filter((p) => !isFluid(p));
      const wrong: string[] = [];
      for (const [i, a] of pieces.entries())
        for (const b of pieces.slice(i + 1)) {
          if (joined(a, b) || (isLine(a) && isLine(b))) continue;
          const [line, other] = isLine(a) ? [a, b] : [b, a];
          if (isLine(line) ? betweenEnds(line).some((s) => inside(other, s, 0)) : collide(a, b)) wrong.push(`${a.slot} in ${b.slot}`);
        }
      expect([label, wrong]).toEqual([label, []]);
    });
  }, 60_000);

  it('PL-11 what moves is clear of all else through its whole stroke: the bars of the valves, the ring of the gauge, the floats', () => {
    for (const variant of VARIANTS)
      for (let k = 0; k <= 10; k++) {
        const part = plantTank(k / 10, flowing(variant, k / 10, k / 10, k / 10));
        const pieces = inPlant(part, variant).filter((p) => p.visible && !isFluid(p));
        for (const moving of pieces.filter((p) => /-bar$|^gauge-ring$|^level-float/.test(p.slot)))
          for (const p of pieces) {
            if (p === moving || (moving.slot === 'gauge-ring' && p.slot === 'gauge-tube')) continue; // the ring goes round the tube
            if (p.slot === moving.slot.replace('-bar', '-stem')) continue; // the bar sits on the stem
            if (moving.slot.startsWith('level-float') && /^(vessel|level-arm)/.test(p.slot)) continue; // on its arm, inside the glass
            expect([k, moving.slot, p.slot, collide(moving, p)]).toEqual([k, moving.slot, p.slot, false]);
          }
      }
  }, 60_000);

  it('PL-11 VIS-002 in its two scenes it touches no other part, and the box of the scene is the one it was', async () => {
    // The box on the floor for the wires of DrainPot ends the first at the back; the one of the panel and a sign end the other.
    const was: Record<string, { min: Vec3; max: Vec3 }> = {
      'tank-level-control': { min: [-0.7, 0, -0.3805], max: [0.7, 0.99, 0.6] },
      'timed-tank': { min: [-0.7925, 0, -0.2], max: [0.67, 0.99, 0.6] },
    };
    for (const [id, box] of Object.entries(was)) {
      const { parts, items } = (await sceneCore(id)).snapshot();
      const bounds = snapshotBounds({ parts, items })!;
      for (const i of [0, 1, 2] as const) {
        expect(bounds.min[i]).toBeCloseTo(box.min[i], 6);
        expect(bounds.max[i]).toBeCloseTo(box.max[i], 6);
      }
      const boxes = (v: PartView) =>
        partModel(v, { ...contextOf(v, parts), scenePart: SCENES[id]!.parts.find((p) => p.id === v.id)! })!.map((p) => {
          const c = rotate(v.pose.q, p.at);
          const e = pieceExtent(p); // no part of these scenes is turned
          return {
            name: `${v.id} ${p.slot}`,
            min: [0, 1, 2].map((i) => v.pose.p[i]! + c[i]! - e[i]!),
            max: [0, 1, 2].map((i) => v.pose.p[i]! + c[i]! + e[i]!),
          };
        });
      const [own, others] = [parts.filter((v) => v.part === 'tank'), parts.filter((v) => v.part !== 'tank')].map((vs) => vs.flatMap(boxes));
      const touching = own!.flatMap((a) =>
        others!.filter((b) => [0, 1, 2].every((i) => a.min[i]! < b.max[i]! && a.max[i]! > b.min[i]!)).map((b) => `${a.name} and ${b.name}`),
      );
      expect(touching).toEqual([]);
    }
  });

  it('PL-20 the plate with its name is on its front and on its back', () => {
    for (const variant of VARIANTS) {
      const pieces = inPlant(plantTank(), variant);
      for (const side of ['front', 'back']) {
        const text = slot(pieces, `tag-${side}-text`);
        expect(text.shape).toMatchObject({ kind: 'text', text: 'Tank1' });
        expect(Math.sign(text.at[2])).toBe(side === 'front' ? 1 : -1);
      }
    }
  });

  it('PL-20 nothing of the tank stands before its name in the opening view of either scene', async () => {
    for (const [id, variant] of [
      ['tank-level-control', 'numeric'],
      ['timed-tank', 'digital'],
    ] as const) {
      const snapshot = (await sceneCore(id)).snapshot();
      const eye = cameraPosition(openingView(snapshot, snapshotBounds(snapshot)!, 16 / 9, SCENES[id]!.cameras[0]));
      const view = plantTank(0.5, flowing(variant, 1, 1));
      const pieces = inPlant(view, variant).filter((p) => p.visible && !p.slot.startsWith('tag-'));
      const text = slot(pieces.concat(inPlant(view, variant)), 'tag-front-text');
      const half = pieceExtent(text)[0];
      const covered = new Set<string>();
      for (let k = -8; k <= 8; k++) {
        const from: Vec3 = [text.at[0] + (k / 8) * half, text.at[1], text.at[2]];
        const way = [0, 1, 2].map((i) => eye[i]! - view.pose.p[i]! - from[i]!) as [number, number, number];
        const far = Math.hypot(...way);
        for (let d = 0.004; d < 0.4; d += 0.002) {
          const at: Vec3 = [from[0] + (way[0] * d) / far, from[1] + (way[1] * d) / far, from[2] + (way[2] * d) / far];
          for (const p of pieces) if (inside(p, at, 0)) covered.add(p.slot);
        }
      }
      expect([id, [...covered]]).toEqual([id, []]);
    }
  });

  it('PL-20 its gauge hides no letter of its name for who goes round the front of it', () => {
    for (const variant of VARIANTS) {
      const pieces = inPlant(plantTank(0.5, flowing(variant, 1, 1)), variant).filter((p) => p.visible);
      const text = slot(pieces, 'tag-front-text');
      const half = pieceExtent(text)[0];
      for (const azimuth of [-45, -25, 0, 25, 35, 45])
        for (const polar of [62, 75]) {
          const [a, p] = [(azimuth * Math.PI) / 180, (polar * Math.PI) / 180];
          const way: Vec3 = [Math.sin(p) * Math.sin(a), Math.cos(p), Math.sin(p) * Math.cos(a)];
          const covered = new Set<string>();
          for (let k = -8; k <= 8; k++)
            for (let d = 0.004; d < 0.4; d += 0.002) {
              const at: Vec3 = [text.at[0] + (k / 8) * half + way[0] * d, text.at[1] + way[1] * d, text.at[2] + way[2] * d];
              for (const piece of pieces) if (piece.slot.startsWith('gauge') && inside(piece, at, 0)) covered.add(piece.slot);
            }
          expect([variant, azimuth, polar, [...covered]]).toEqual([variant, azimuth, polar, []]);
        }
    }
  });

  it('PL-11 every piece has a size and stands on the floor or over it in the smallest and the largest tank a scene may have', () => {
    for (const size of [
      [0.2, 0.3, 0.2],
      [2, 2, 2],
      [2, 0.3, 0.2],
    ] as Vec3[])
      for (const variant of VARIANTS) {
        const base = plantTank(0.5, flowing(variant, 1, 0));
        const view = { ...base, pose: { ...base.pose, size, p: [0, size[1] / 2, 0] as Vec3 } };
        for (const p of inPlant(view, variant)) {
          expect([p.slot, Math.min(...pieceExtent(p)) > 0]).toEqual([p.slot, true]);
          expect([p.slot, bottom(p) >= -size[1] / 2 - 1e-9]).toEqual([p.slot, true]);
        }
      }
  });
});

describe('PL-22 PL-23 the tank tells its state', () => {
  it('PL-23 the gauge, the liquid and the display say the number the program reads, in the real core as it fills and empties', async () => {
    const core = await sceneCore('tank-level-control');
    let highest = 0;
    for (const [fill, drain] of [
      [40, 0],
      [40, 30],
      [0, 100],
    ] as const)
      for (let k = 0; k < 8; k++) {
        core.apply({ 'Tank1.fill': fill, 'Tank1.drain': drain });
        for (let t = 0; t < 1000; t += 10) core.advance(10);
        const { parts } = core.snapshot();
        const view = parts.find((p) => p.part === 'tank')!;
        const pieces = partModel(view, { ...contextOf(view, parts), scenePart: SCENES['tank-level-control']!.parts[0]! })!;
        const read = core.sense() as Record<string, number>;
        const level = read['Tank1.level']!;
        highest = Math.max(highest, level);
        expect(readScale(pieces, slot(pieces, 'gauge-ring').at[1])).toBeCloseTo(level, 6);
        expect(display(pieces, 'transmitter')).toBe(level.toFixed(2));
        expect(display(pieces, 'inlet-meter')).toBe(read['Tank1.flowIn']!.toFixed(1));
        expect(display(pieces, 'outlet-meter')).toBe(read['Tank1.flowOut']!.toFixed(1));
        for (const column of ['liquid', 'gauge-liquid'])
          expect(Math.abs(readScale(pieces, top(slot(pieces, column))) - level)).toBeLessThan(0.005);
      }
    expect(highest).toBeGreaterThan(0.5);
  });

  it('PL-23 with the level sensor stuck the display keeps the number the program reads and the gauge tells the true level', async () => {
    const core = await sceneCore('tank-level-control');
    core.act('Tank1', 'levelStuck');
    core.apply({ 'Tank1.fill': 100 });
    for (let t = 0; t < 3000; t += 10) core.advance(10);
    const { parts } = core.snapshot();
    const view = parts.find((p) => p.part === 'tank')!;
    const pieces = partModel(view, contextOf(view, parts))!;
    expect(display(pieces, 'transmitter')).toBe('0.00');
    expect(readScale(pieces, slot(pieces, 'gauge-ring').at[1])).toBeCloseTo(view.state.level as number, 6);
    expect(view.state.level as number).toBeGreaterThan(0.2);
  });

  it('PL-23 the scale is in the metres of the tank: one 0.6 m high has 0.60 at its top', () => {
    const base = plantTank(0.5, { 'Tank1.level': 0.3 });
    const pose = { ...base.pose, size: [0.4, 0.6, 0.25] as Vec3, p: [0, 0.3, 0] as Vec3 };
    const pieces = inPlant({ ...base, pose, state: { ...base.state, level: 0.3, heightM: 0.6 } }, 'numeric');
    expect(readScale(pieces, top(slot(pieces, 'vessel')))).toBeCloseTo(0.6, 6);
    expect(readScale(pieces, slot(pieces, 'gauge-ring').at[1])).toBeCloseTo(0.3, 6);
  });

  it('PL-23 the bar on an actuator lies along the pipe when the valve is open and across it when it is shut, the same bar', () => {
    for (const variant of VARIANTS)
      for (const [valve, other] of [
        ['inlet', 'outlet'],
        ['outlet', 'inlet'],
      ] as const) {
        const at = (open: number) =>
          inPlant(plantTank(0.5, flowing(variant, valve === 'inlet' ? open : 0, valve === 'outlet' ? open : 0)), variant);
        const [open, shut] = [slot(at(1), `${valve}-bar`), slot(at(0), `${valve}-bar`)];
        expect(barAngle(at(1), valve)).toBeCloseTo(0, 4);
        expect(barAngle(at(0), valve)).toBeCloseTo(90, 4);
        expect(barAngle(at(1), other)).toBeCloseTo(90, 4); // the other one did not move
        if (variant === 'numeric') expect(barAngle(at(0.4), valve)).toBeCloseTo(54, 3);
        expect([open.shape, open.role]).toEqual([shut.shape, shut.role]);
      }
  });

  it('PL-23 a proportional valve that sticks keeps its bar where the flow says it is, not where the program wants it', async () => {
    const core = await sceneCore('tank-level-control');
    core.act('Tank1', 'inletStuck');
    core.apply({ 'Tank1.fill': 100, 'Tank1.drain': 0 });
    for (let t = 0; t < 2000; t += 10) core.advance(10);
    const { parts } = core.snapshot();
    const view = parts.find((p) => p.part === 'tank')!;
    const pieces = partModel({ ...view, signals: { ...view.signals, 'Tank1.fill': 100 } }, contextOf(view, parts))!;
    expect(barAngle(pieces, 'inlet')).toBeCloseTo(90, 4);
  });

  it('PL-23 a valve whose position nobody publishes shows no bar rather than a wrong one', () => {
    const untold = inPlant(plantTank(0.5, { 'Tank1.levelLow': false, 'Tank1.levelHigh': false }), 'digital');
    expect([has(untold, 'inlet-bar'), has(untold, 'outlet-bar')]).toEqual([false, false]);
    const empty = inPlant(plantTank(0, { 'Tank1.level': 0, 'Tank1.flowIn': 0, 'Tank1.flowOut': 0 }), 'numeric');
    expect([has(empty, 'inlet-bar'), has(empty, 'outlet-bar')]).toEqual([true, false]);
  });

  it('PL-23 water is seen to run only while it flows: under the lid, and into the drain', () => {
    for (const variant of VARIANTS) {
      const running = (fill: number, drain: number, fraction: number) => {
        const pieces = inPlant(plantTank(fraction, flowing(variant, fill, drain, fraction)), variant);
        return ['inlet-stream', 'outlet-stream'].map((s) => slot(pieces, s).visible);
      };
      expect(running(0, 0, 0.5)).toEqual([false, false]);
      expect(running(1, 0, 0.5)).toEqual([true, false]);
      expect(running(0, 1, 0.5)).toEqual([false, true]);
      expect(running(0, 1, 0)).toEqual([false, false]); // an open drain gives nothing from an empty tank
    }
  });

  it('PL-23 the command is on the lamp and nowhere else: a stuck valve has its lamp lit, its bar across the pipe and no water', () => {
    const view = plantTank(0.5, flowing('digital', 1, 1));
    const stuck = { ...view.state, inletOpen: 0, inletRuns: false, outletOpen: 0, outletRuns: false };
    const pieces = inPlant({ ...view, state: stuck }, 'digital');
    for (const valve of ['inlet', 'outlet']) {
      expect(slot(pieces, `${valve}-lamp`).role).toBe('lamp');
      expect(barAngle(pieces, valve)).toBeCloseTo(90, 4);
      expect(slot(pieces, `${valve}-stream`).visible).toBe(false);
    }
  });

  it('VIS-003 a tank that spills is seen to spill, and one that leaks to leak, from the opening view of its scene', async () => {
    for (const [id, variant] of [
      ['tank-level-control', 'numeric'],
      ['timed-tank', 'digital'],
    ] as const) {
      const { parts, items } = (await sceneCore(id)).snapshot();
      const snapshot = { parts, items };
      const eye = openingView(snapshot, snapshotBounds(snapshot)!, 16 / 9, SCENES[id]!.cameras[0]);
      const camera = { position: cameraPosition(eye), target: eye.target };
      const cell = { w: 320, h: 180 };
      const picture = (state: PartView['state']) => {
        const base = plantTank(1, flowing(variant, 1, 0, 1));
        const views = parts.map((v) => (v.part === 'tank' ? { ...v, signals: base.signals, state: { ...base.state, ...state } } : v));
        const config = SCENES[id]!.parts.find((p) => p.part === 'tank')!;
        return rasterize(
          worldBoxes(views, (v) => ({ ...contextOf(v, views), ...(v.part === 'tank' ? { scenePart: config } : {}) })),
          camera,
          undefined,
          cell,
        );
      };
      const still = picture({ spilling: false, leaking: false });
      const changed = (state: PartView['state']) => picture(state).reduce((n, p, i) => n + Number(p !== still[i]), 0) / still.length;
      expect([id, changed({ spilling: true }) > 0.01]).toEqual([id, true]);
      expect([id, changed({ leaking: true }) > 0.001]).toEqual([id, true]);
    }
    // Water on the floor lies over the sheet that shades it: under it, the pool was drawn and not seen.
    const wet = inPlant({ ...plantTank(1, {}, true), state: { ...plantTank(1, {}, true).state, leaking: true } }, 'digital');
    const floor = -plantTank().pose.p[1];
    for (const pool of ['overflow-pool', 'leak-pool']) {
      expect(slot(wet, pool).visible).toBe(true);
      expect(bottom(slot(wet, pool)) - floor).toBeGreaterThan(SHADE_SHEET_M);
    }
  }, 60_000);

  it('PL-22 a level switch is a float: it hangs until the liquid lifts it, and the lamp on its head is its signal', () => {
    const at = (fraction: number) => inPlant(plantTank(fraction, flowing('digital', 0, 0, fraction)), 'digital');
    const lifted = (pieces: Piece[]) => ['low', 'high'].map((id) => rotate(turnOf(slot(pieces, `level-float-${id}`)), [1, 0, 0])[1] > -0.1);
    const lamps = (pieces: Piece[]) => ['low', 'high'].map((id) => slot(pieces, `level-lamp-${id}`).role);
    expect([lifted(at(0.1)), lamps(at(0.1))]).toEqual([
      [false, false],
      ['lamp', 'lampOff'],
    ]);
    expect([lifted(at(0.5)), lamps(at(0.5))]).toEqual([
      [true, false],
      ['lampOff', 'lampOff'],
    ]);
    expect([lifted(at(0.9)), lamps(at(0.9))]).toEqual([
      [true, true],
      ['lampOff', 'lamp'],
    ]);
    const pieces = inPlant(plantTank(), 'digital', undefined, { lowFraction: 0.3, highFraction: 0.9 });
    const vessel = slot(pieces, 'vessel');
    const up = (id: string) => (slot(pieces, `level-head-${id}`).at[1] - bottom(vessel)) / (top(vessel) - bottom(vessel));
    expect(up('low')).toBeCloseTo(0.3, 9);
    expect(up('high')).toBeCloseTo(0.9, 9);
  });

  it('what moves keeps its shape: only the liquid grows, in steps', () => {
    for (const variant of VARIANTS) {
      const shapes = new Map<string, string>();
      for (let k = 0; k <= 20; k++)
        for (const p of inPlant(plantTank(k / 20, flowing(variant, k / 20, 1 - k / 20, k / 20), k === 20), variant)) {
          if (p.slot === 'liquid' || p.slot === 'gauge-liquid') continue;
          const shape = JSON.stringify(p.shape);
          expect([p.slot, shapes.get(p.slot) ?? shape]).toEqual([p.slot, shape]);
          shapes.set(p.slot, shape);
        }
    }
  });

  it('VIS-003 an open valve and a shut one differ by 1 % of the box of the tank from the opening view of its scene', async () => {
    const cell = { w: 480, h: 270 };
    const percents: number[] = [];
    for (const [id, variant] of [
      ['tank-level-control', 'numeric'],
      ['timed-tank', 'digital'],
    ] as const) {
      const snapshot = (await sceneCore(id)).snapshot();
      const camera = openingView(snapshot, snapshotBounds(snapshot)!, cell.w / cell.h, SCENES[id]!.cameras[0]);
      const glass = roleLook('glass', 'tank', paletteFor({ mode: 'light', reducedMotion: false })).colour;
      const frame = (fill: number, drain: number) =>
        rasterize(
          // The glass is seen through, which this flat cast does not know.
          worldBoxes([plantTank(0.5, flowing(variant, fill, drain))], (v) => ({
            ...contextOf(v, [v]),
            scenePart: scenePart({ variant }),
          })).filter((b) => b.colour !== glass),
          { position: cameraPosition(camera), target: camera.target },
          undefined,
          cell,
        );
      const shut = frame(0, 0);
      const box = { x0: cell.w, x1: 0, y0: cell.h, y1: 0 };
      shut.forEach((colour, i) => {
        if (colour < 0) return;
        const [x, y] = [i % cell.w, Math.floor(i / cell.w)];
        Object.assign(box, { x0: Math.min(box.x0, x), x1: Math.max(box.x1, x), y0: Math.min(box.y0, y), y1: Math.max(box.y1, y) });
      });
      const share = ((box.x1 - box.x0 + 1) * (box.y1 - box.y0 + 1)) / (cell.w * cell.h);
      for (const [valve, open] of [
        ['inlet', frame(1, 0)],
        ['outlet', frame(0, 1)],
      ] as const) {
        const percent = pairPercent(shut, open) / share;
        console.log(`${id}: the ${valve} valve open and shut differ by ${percent.toFixed(2)} % of the box of the tank`);
        percents.push(percent);
      }
    }
    expect(Math.min(...percents)).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it('PL-07 its triangles and its draws stay few', () => {
    const palette = paletteFor({ mode: 'light', reducedMotion: false });
    /** What has moved, or is seen through, draws by itself; the rest once for each material (batches.ts). */
    const cost = (pieces: Piece[], moving: RegExp) => {
      const shown = pieces.filter((p) => p.visible);
      const triangles = shown.reduce((sum, p) => {
        const g = pieceGeometry(THREE, { RoundedBoxGeometry }, p.shape);
        return sum + (g.index?.count ?? g.getAttribute('position').count) / 3;
      }, 0);
      const draws = new Map(
        shown.map((p) => {
          const { opacity, castShadow } = roleLook(p.role, 'tank', palette);
          const recess = p.shape.kind === 'extrusion' && p.shape.recessDark === true;
          return [moving.test(p.slot) || opacity < 1 ? p.slot : `${p.role} ${recess}`, castShadow];
        }),
      );
      return { pieces: shown.length, triangles, draws: draws.size, inShadow: [...draws.values()].filter(Boolean).length };
    };
    for (const variant of VARIANTS) {
      const view = plantTank(0.5, flowing(variant, 1, 1));
      const alone = /-bar$|^gauge-ring$|^(transmitter|inlet-meter|outlet-meter)-digit-|^level-(float|lamp)|-lamp$/; // what moves or changes
      const after = cost(inPlant(view, variant), alone);
      expect(after.triangles).toBeLessThan(17_000); // three boxes on the floor for its lines are 900 of them
      expect(after.draws + after.inShadow).toBeLessThan(80);
    }
  });
});
