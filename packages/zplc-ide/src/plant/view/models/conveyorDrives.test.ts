/** What moves a roller conveyor, a curved one, a chain transfer and a turntable (PL-10, PL-11, PL-20, PL-23). */
import { describe, expect, it } from 'bun:test';
import type { PartView, PlantSceneFile, ScenePart, Vec3 } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { rehearse } from '../rehearsal';
import beltScene from '../../../../plant-scenes/belt-to-sensor/scene.json';
import chainScene from '../../../../plant-scenes/height-sorting-chain/scene.json';
import tableScene from '../../../../plant-scenes/height-sorting-turntable/scene.json';
import { depthOf, solidsOf } from './clearance';
import { contextOf, partModel, pieceExtent, planScene, rotate, type Piece } from './index';
import { bottom, slot, top } from './models.fixtures';

const scenePart = (id: string, part: string, x: number, config: ScenePart['config']): ScenePart => ({
  ...{ id: id.toLowerCase(), part, name: id, position: [x, 0.5, 0], rotationYDeg: 0, config },
});
/** A roller conveyor and a curved one, apart from each other: no shipped scene uses them. */
const lineScene = {
  ...beltScene,
  parts: [scenePart('Rollers', 'roller', 0, { length: 2, width: 0.6 }), scenePart('Curve', 'curved', 4, { radius: 1, width: 0.6 })],
};
const KINDS = [
  ['roller', lineScene, 'Rollers'],
  ['curved', lineScene, 'Curve'],
  ['chain-transfer', chainScene, 'Chain1'],
  ['turntable', tableScene, 'Table1'],
] as const;

interface Drawn {
  view: PartView;
  pieces: Piece[];
}
/** A part of a scene planned as when a view opens on it, after `commands` for `ms`. */
async function drawn(source: unknown, name: string, commands: Record<string, boolean> = {}, ms = 0, travel = 0): Promise<Drawn> {
  const scene = source as PlantSceneFile;
  const core = await createPlantCore(scene);
  try {
    const { parts, strokes } = rehearse(scene)!;
    planScene(parts, strokes);
    core.apply(commands);
    if (ms > 0) core.advance(ms);
    const view = core.snapshot().parts.find((p) => p.name === name)!;
    return { view, pieces: partModel(view, contextOf(view, parts, travel))!.filter((p) => p.visible) };
  } finally {
    core.dispose();
  }
}
const world = ({ pose }: PartView, at: Vec3): Vec3 => rotate(pose.q, at).map((v, i) => v + pose.p[i]!) as unknown as Vec3;

describe('PL-10 what moves a conveyor', () => {
  for (const [kind, scene, name] of KINDS) {
    it(`${kind}: a gear motor whose fan turns, wired from a box on the floor, and its name on both sides`, async () => {
      const { view, pieces } = await drawn(scene, name);
      for (const want of ['motor-gearbox', 'motor-shaft', 'drive-plate', 'cable', 'cable-box', 'tag-front', 'tag-back'])
        expect([want, pieces.some((p) => p.slot === want)]).toEqual([want, true]);
      const floor = -view.pose.p[1];
      expect(bottom(slot(pieces, 'cable-box'))).toBeCloseTo(floor, 6);
      for (const p of pieces.filter(({ slot }) => /^(motor|drive|lift|cylinder)/.test(slot)))
        expect(bottom(p)).toBeGreaterThan(floor + 0.02);
      for (const p of pieces.filter(({ slot }) => /^tag-(front|back)-text$/.test(slot)))
        expect(p.shape.kind === 'text' && p.shape.text).toBe(name);
      // The motor of a turntable turns the table; those of the others move the load.
      const later = await (kind === 'turntable' ? drawn(scene, name, { [`${name}.toRight`]: true }, 700) : drawn(scene, name, {}, 0, 0.05));
      const fan = ({ view, pieces }: Drawn) => rotate(view.pose.q, rotate(slot(pieces, 'motor-fan').q!, [1, 0, 0]));
      expect(Math.hypot(...fan(later).map((v, i) => v - fan({ view, pieces })[i]!))).toBeGreaterThan(0.1);
      expect(new Set(pieces.map((p) => p.slot)).size).toBe(pieces.length);
    });

    it(`${kind}: PL-11 its motor is clear of its own legs and rollers`, async () => {
      const { view, pieces } = await drawn(scene, name);
      const solids = solidsOf(view, pieces);
      const wrong = solids
        .filter(({ slot }) => /^(motor-(gearbox|body|cover|box)|cylinder-)/.test(slot))
        .flatMap((a) =>
          solids
            .filter((b) => /^(leg|foot|roller|band|return|strand)/.test(b.slot) && depthOf(a, b) > 0.004)
            .map((b) => `${a.slot} in ${b.slot}`),
        );
      expect([...new Set(wrong)]).toEqual([]);
    });
  }
});

describe('PL-10 the lift of a chain transfer', () => {
  it('PL-23 a cylinder raises the beam that carries the strands: its rod reaches it, and its switch says up or down', async () => {
    const [low, high] = [await drawn(chainScene, 'Chain1'), await drawn(chainScene, 'Chain1', { 'Chain1.lift': true }, 800)];
    for (const { pieces } of [low, high]) {
      const beam = slot(pieces, 'lift-beam');
      expect(top(slot(pieces, 'cylinder-rod'))).toBeCloseTo(bottom(beam), 3);
      for (const strand of pieces.filter((p) => /^strand-\d+$/.test(p.slot))) expect(bottom(strand)).toBeCloseTo(top(beam), 3);
    }
    const lamps = ({ pieces }: Drawn) => ['rear', 'front'].map((end) => slot(pieces, `cylinder-lamp-${end}`).role);
    expect([lamps(low), lamps(high)]).toEqual([
      ['lamp', 'lampOff'],
      ['lampOff', 'lamp'],
    ]);
  });

  it('PL-23 the switches of its cylinder are lit when the signals raised and lowered are TRUE, at every step', async () => {
    const scene = chainScene as unknown as PlantSceneFile;
    const core = await createPlantCore(scene);
    const { parts, strokes } = rehearse(scene)!;
    planScene(parts, strokes);
    core.apply({ 'Chain1.lift': true });
    const wrong: string[] = [];
    for (let ms = 5; ms < 700; ms += 5) {
      core.advance(5);
      const view = core.snapshot().parts.find((p) => p.name === 'Chain1')!;
      const pieces = partModel(view, contextOf(view, parts))!;
      const lit = ['rear', 'front'].map((end) => slot(pieces, `cylinder-lamp-${end}`).role === 'lamp');
      if (lit.join() !== [view.signals.lowered, view.signals.raised].join()) wrong.push(`${ms} ms: lit ${lit.join()}`);
    }
    core.dispose();
    expect(wrong).toEqual([]);
  });

  it('PL-20 its two name plates hang in the open under the rails, each with a steel back and not a blank pale one', async () => {
    const { pieces } = await drawn(chainScene, 'Chain1');
    expect(['front', 'back'].map((side) => slot(pieces, `tag-${side}-backing`).role)).toEqual(['steel', 'steel']);
  });

  it('PL-11 what is bolted to its frame stays where it is while the strands rise, and every piece keeps its shape', async () => {
    const [low, high] = [await drawn(chainScene, 'Chain1'), await drawn(chainScene, 'Chain1', { 'Chain1.lift': true }, 800)];
    for (const p of low.pieces) {
      const after = high.pieces.find((q) => q.slot === p.slot);
      if (p.slot.startsWith('mark')) continue;
      expect([p.slot, JSON.stringify(after?.shape)]).toEqual([p.slot, JSON.stringify(p.shape)]);
      const moves = /^(strand|link|sprocket|lift-beam|cylinder-(rod|nut))/.test(p.slot);
      const by = world(high.view, after!.at)[1] - world(low.view, p.at)[1];
      if (moves) expect([p.slot, by > 0.04]).toEqual([p.slot, true]);
      else expect([p.slot, Math.abs(by) < 1e-6]).toEqual([p.slot, true]);
    }
  });
});

describe('PL-10 the turntable', () => {
  it('PL-23 a switch on the base lights at each place where the table stops, and none lights on the way', async () => {
    const lit = async (commands: Record<string, boolean>, ms: number) => {
      const { pieces } = await drawn(tableScene, 'Table1', commands, ms);
      return ['left', 'centre', 'right'].filter((at) => slot(pieces, `index-lamp-${at}`).role === 'lamp');
    };
    expect(await lit({}, 0)).toEqual(['centre']);
    expect(await lit({ 'Table1.toLeft': true }, 400)).toEqual([]);
    expect(await lit({ 'Table1.toLeft': true }, 6000)).toEqual(['left']);
    expect(await lit({ 'Table1.toRight': true }, 6000)).toEqual(['right']);
  });

  it('PL-11 its motor and its name stay where they are while it turns', async () => {
    const [a, b] = [await drawn(tableScene, 'Table1'), await drawn(tableScene, 'Table1', { 'Table1.toLeft': true }, 6000)];
    for (const name of ['motor-gearbox', 'drive-plate', 'cable-box', 'tag-front', 'index-lamp-left']) {
      const [p, q] = [world(a.view, slot(a.pieces, name).at), world(b.view, slot(b.pieces, name).at)];
      expect([name, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6]).toEqual([name, true]);
    }
  });
});

describe('PL-10 the curved conveyor', () => {
  it('has a plate and a bearing at each end of both frames', async () => {
    const { pieces } = await drawn(lineScene, 'Curve');
    for (const id of ['a-in', 'a-out', 'b-in', 'b-out'])
      for (const what of ['plate', 'bearing']) expect([id, pieceExtent(slot(pieces, `${what}-${id}`)).length]).toEqual([id, 3]);
  });
});
