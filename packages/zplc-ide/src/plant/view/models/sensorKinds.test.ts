/** What every kind of sensor has in a scene (PL-10, PL-11, PL-20), and what each shows of how it works (PL-22). */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartView, PlantSceneFile, ScenePart } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { rehearse } from '../rehearsal';
import { contextOf, partModel, pieceExtent, planScene, rotate, type ModelContext, type Piece } from './index';
import { bottom, shown, slot } from './models.fixtures';

const KINDS = [
  ['Diffuse1', 'sensor-diffuse'],
  ['Retro1', 'sensor-retro'],
  ['Inductive1', 'sensor-inductive'],
  ['Capacitive1', 'sensor-capacitive'],
  ['Colour1', 'sensor-colour'],
  ['Array1', 'light-array'],
  ['Scale1', 'scale'],
  ['Vision1', 'vision-sensor'],
  ['Limit1', 'limit-switch'],
] as const;
/** One of each on its own, apart from the others: each on a post or a stand of its own. */
const apart: PlantSceneFile = {
  schemaVersion: 1,
  name: 'kinds',
  parts: KINDS.map(([name, part], i): ScenePart => ({
    ...{ id: name.toLowerCase(), part, name, position: [0, 0.6, 3 * i], rotationYDeg: 0, config: {} },
  })),
  cameras: [],
};
const SCENES = join(import.meta.dir, '../../../../plant-scenes');
const shipped = (id: string) => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;

/** A part as the renderer draws it when the scene opens, after `fault` if one is asked for. */
async function drawn(scene: PlantSceneFile, name: string, more: Partial<ModelContext> = {}, fault?: string) {
  const core = await createPlantCore(scene);
  try {
    const { parts, strokes } = rehearse(scene)!;
    planScene(parts, strokes);
    if (fault) core.act(name, fault);
    core.advance(20);
    const view: PartView = core.snapshot().parts.find((p) => p.name === name)!;
    return { view, pieces: partModel(view, { ...contextOf(view, parts), eye: [1, 0, 1], ...more })!.filter((p) => p.visible) };
  } finally {
    core.dispose();
  }
}
const reach = (p: Piece, axis: 0 | 1 | 2) => p.at[axis] + pieceExtent(p)[axis];

describe('PL-10, PL-20 every sensor is wired and has its name', () => {
  for (const [name, part] of KINDS)
    it(`${part}: a cable from it to a box on the floor, and a plate with its name`, async () => {
      const { view, pieces } = await drawn(apart, name);
      expect(slot(pieces, 'cable').role).toBe('cable');
      expect(bottom(slot(pieces, 'cable-box')) + view.pose.p[1]).toBeCloseTo(0, 6);
      const names = pieces.filter((p) => p.slot.startsWith('tag-') && p.shape.kind === 'text');
      expect(names.length).toBeGreaterThan(0);
      for (const p of names) expect(p.shape.kind === 'text' && p.shape.text).toBe(name);
      expect(new Set(pieces.map((p) => p.slot)).size).toBe(pieces.length);
      for (const p of pieces) expect([p.slot, bottom(p) + view.pose.p[1] > -1e-6]).toEqual([p.slot, true]);
    });

  for (const [scene, name] of [
    ['colour-separation', 'Colour1'],
    ['height-sorting-turntable', 'LightArray1'],
    ['weight-sorting', 'Scale1'],
    ['vision-sorting', 'Vision1'],
  ] as const)
    it(`${scene}: ${name} is wired and named where it is mounted`, async () => {
      const { pieces } = await drawn(shipped(scene), name);
      expect(pieces.some((p) => p.slot === 'cable')).toBe(true);
      expect(pieces.some((p) => p.shape.kind === 'text' && p.shape.text === name)).toBe(true);
    });
});

describe('PL-20 a name plate is read from both ends of the belt', () => {
  it('every sensor of the shipped scenes has its name on the two faces of its plate, on a rail as on a post', async () => {
    const blank: string[] = [];
    for (const id of readdirSync(SCENES).sort())
      for (const { name } of shipped(id).parts.filter(({ part }) => part.startsWith('sensor-'))) {
        const { pieces } = await drawn(shipped(id), name);
        const faces = pieces
          .filter((p) => p.slot.startsWith('tag-') && p.shape.kind === 'text')
          .map((p) => Math.round(rotate(p.q ?? [0, 0, 0, 1], [0, 0, 1])[0]));
        if (faces.length > 0 && faces.sort().join() !== '-1,1') blank.push(`${id}: ${name} ${faces.join()}`);
      }
    expect(blank).toEqual([]);
  });

  it('the two plates of a scale and of a camera stand off their post, each with a steel back and not a blank pale one', async () => {
    for (const [id, name] of [
      ['weight-sorting', 'Scale1'],
      ['vision-sorting', 'Vision1'],
    ] as const) {
      const { pieces } = await drawn(shipped(id), name);
      const backs = pieces.filter((p) => /^tag-.*-backing$/.test(p.slot));
      expect([name, backs.map((p) => p.role)]).toEqual([name, ['steel', 'steel']]);
    }
  });
});

describe('VIS-016 the state of a sensor on a post is seen past its own name', () => {
  for (const [name, part] of KINDS.slice(0, 5))
    it(`${part}: its plate stands clear over the body, for who looks down at it from behind`, async () => {
      const { pieces } = await drawn(apart, name);
      const plate = Math.min(...pieces.filter((p) => /^tag-(plate|side)/.test(p.slot) && p.slot !== 'tag-stem').map(bottom));
      const lamp = slot(pieces, 'lamp');
      expect(plate - reach(lamp, 1)).toBeGreaterThan(0.035);
      // And it says its name on both faces: a blank plate over a sensor looks like a mistake.
      const faces = pieces
        .filter((p) => p.slot.startsWith('tag-') && p.shape.kind === 'text')
        .map((p) => rotate(p.q ?? [0, 0, 0, 1], [0, 0, 1])[0]);
      expect(faces.map(Math.round).sort()).toEqual([-1, 1]);
    });
});

describe('PL-22 the true principle', () => {
  for (const [name, kind] of [
    ['Inductive1', 'inductive'],
    ['Capacitive1', 'capacitive'],
  ] as const)
    it(`an ${kind} sensor has a short field before its face, as far as it reaches, and never a beam`, async () => {
      for (const fault of [undefined, 'stuckOn'] as const) {
        const { view, pieces } = await drawn(apart, name, {}, fault);
        const range = view.state.beamLength as number;
        expect(pieces.filter((p) => p.role === 'beam' || /^(beam|dash|spot)/.test(p.slot))).toEqual([]);
        const field = shown(pieces, 'field');
        expect(field.length).toBeGreaterThan(1);
        expect(Math.max(...field.map((p) => reach(p, 0)))).toBeCloseTo(range, 2);
        // On, it is full: VIS-003 asks for a shape, and not only for a colour.
        expect(pieces.some((p) => p.slot === 'field')).toBe(fault === 'stuckOn');
      }
    });

  it('a colour sensor lights the item in the colour that it reads, and in its own white light where there is none', async () => {
    const spot = async (spotColour?: 'red' | 'blue') =>
      slot((await drawn(apart, 'Colour1', { spot: 0.2, spotColour }, 'stuckOn')).pieces, 'spot');
    expect([(await spot('red')).role, (await spot('blue')).role, (await spot()).role]).toEqual(['spotRed', 'spotBlue', 'spotWhite']);
    expect(reach(await spot('red'), 0)).toBeCloseTo(0.2, 2);
    // The light that it sends is white, whatever it reads.
    for (const fault of [undefined, 'stuckOn'] as const) {
      const { pieces } = await drawn(apart, 'Colour1', { spot: null }, fault);
      expect(new Set(pieces.filter((p) => /^(beam|dash)/.test(p.slot)).map((p) => p.role))).toEqual(new Set(['spotWhite']));
    }
    expect(shown((await drawn(apart, 'Colour1', { spot: null })).pieces, 'spot')).toEqual([]);
  });

  it('the light of a retro-reflective sensor goes to its reflector and comes back; an item stops both', async () => {
    const clear = await drawn(apart, 'Retro1', { spot: null });
    const range = clear.view.state.beamLength as number;
    for (const way of [/^dash-\d/, /^dash-back-\d/]) {
      const dashes = clear.pieces.filter((p) => way.test(p.slot));
      expect(dashes.length).toBeGreaterThan(3);
      expect(Math.max(...dashes.map((p) => reach(p, 0)))).toBeGreaterThan(range - 0.1);
    }
    expect(slot(clear.pieces, 'dash-1').at[1]).not.toBeCloseTo(slot(clear.pieces, 'dash-back-1').at[1], 3);
    const cut = await drawn(apart, 'Retro1', { spot: 0.5 }, 'stuckOn');
    expect(shown(cut.pieces, 'dash-')).toEqual([]);
    expect(reach(slot(cut.pieces, 'beam'), 0)).toBeCloseTo(0.5, 2);
    expect(slot(cut.pieces, 'spot').at[0]).toBeCloseTo(0.5, 2);
    // The reflector shines with the light it sends back, and goes dull when an item stands before it.
    expect([slot(clear.pieces, 'reflector-face').role, slot(cut.pieces, 'reflector-face').role]).toEqual(['emit', 'mark']);
  });

  // It is glass: whatever the output of the sensor says, it shines while the light reaches it.
  it('a reflector shines by the light that reaches it and not by the signal, also with the sensor stuck on or off', async () => {
    for (const fault of ['stuckOn', 'stuckOff'])
      for (const [spot, role] of [
        [null, 'emit'],
        [0.5, 'mark'],
      ] as const) {
        const { pieces } = await drawn(apart, 'Retro1', { spot }, fault);
        expect([fault, spot, slot(pieces, 'reflector-face').role]).toEqual([fault, spot, role]);
      }
  });
});
