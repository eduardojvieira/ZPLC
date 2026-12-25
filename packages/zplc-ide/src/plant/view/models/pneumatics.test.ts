/** The stop blade, the pusher and the diverter arm in every scene that has one (PL-10, PL-11, PL-20, PL-23), through their strokes. */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartView, PlantSceneFile, Vec3 } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { contextOf, partModel, pieceExtent, rotate, type Piece } from './index';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
const KINDS: Readonly<Record<string, string>> = { 'stop-blade': 'extend', pusher: 'extend', 'diverter-arm': 'divert' };
interface Moment {
  view: PartView;
  pieces: Piece[];
}
interface Device {
  name: string;
  moments: Moment[];
}
const devices: Device[] = [];
const all = async (): Promise<Device[]> => {
  if (devices.length > 0) return devices;
  for (const id of readdirSync(SCENES).sort()) {
    const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
    for (const part of scene.parts.filter((p) => p.part in KINDS)) {
      const core = await createPlantCore(scene);
      try {
        const { parts } = core.snapshot();
        const look = (): Moment => {
          const view = core.snapshot().parts.find((v) => v.id === part.id)!;
          return { view, pieces: partModel(view, { ...contextOf(view, parts), scenePart: part })!.filter((p) => p.visible) };
        };
        const moments = [look()];
        core.apply({ [`${part.name}.${KINDS[part.part]}`]: true });
        // On its way at every moment, and at the end of the stroke.
        for (let k = 0; k < 8; k++) {
          core.advance(k < 7 ? 60 : 6000);
          moments.push(look());
        }
        devices.push({ name: `${id} ${part.name}`, moments });
      } finally {
        core.dispose();
      }
    }
  }
  return devices;
};
const world = (v: PartView, at: Vec3): Vec3 => {
  const r = rotate(v.pose.q, at);
  return [0, 1, 2].map((i) => v.pose.p[i]! + r[i]!) as unknown as Vec3;
};
const slot = (pieces: readonly Piece[], name: string) => {
  const found = pieces.find((p) => p.slot === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
};
/** What moves with the state: the rest is bolted down. */
const MOVES = /^(blade|plate|arm$|edge$|rod$|stage-|lever|cylinder-lamp)/;
const SWINGS = /^(cylinder-|clevis|valve|hose-)/;

describe('PL-10 what stops, pushes and diverts', () => {
  it('each has a cylinder with its fittings, two hoses to a valve, air from the floor and its name on both sides', async () => {
    const wrong: string[] = [];
    for (const { name, moments } of await all()) {
      const { view, pieces } = moments[0]!;
      const needed = ['cylinder-barrel', 'cylinder-cap-front', 'cylinder-fitting-rear', 'hose-rear', 'hose-front', 'valve', 'supply'];
      const names = [...needed, 'supply-box', 'tag-front', 'tag-back'];
      for (const want of names) if (!pieces.some((p) => p.slot === want)) wrong.push(`${name}: no ${want}`);
      for (const p of pieces.filter((q) => /^tag-(front|back)-text$/.test(q.slot)))
        expect(p.shape.kind === 'text' && p.shape.text).toBe(view.name);
      expect(new Set(pieces.map((p) => p.slot)).size).toBe(pieces.length);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  it('PL-20 a name plate of a stop or a pusher, whose back is in the open, has a steel back and not a blank pale one', async () => {
    for (const { name, moments } of (await all()).filter(({ moments: [first] }) => first!.view.part !== 'diverter-arm'))
      for (const [side, way] of [
        ['back', 1],
        ['front', -1],
      ] as const) {
        const [plate, back] = [`tag-${side}`, `tag-${side}-backing`].map((s) => slot(moments[0]!.pieces, s)) as [Piece, Piece];
        const [near, far] = [plate, back].map((p) => p.at[2] + way * pieceExtent(p)[2]) as [number, number];
        expect([name, side, back.role, (far - near) * way > 0.0005]).toEqual([name, side, 'steel', true]);
        for (const axis of [0, 1] as const) expect(pieceExtent(back)[axis]).toBeCloseTo(pieceExtent(plate)[axis], 6);
      }
  });

  it('PL-11 the frame of a stop stands on the floor, and no two faces of an arm lie in one plane', async () => {
    let stops = 0;
    for (const { name, moments } of await all())
      for (const { view, pieces } of moments) {
        const height = (p: Piece, k: 1 | -1) => view.pose.p[1] + p.at[1] + k * pieceExtent(p)[1];
        if (view.part === 'stop-blade') {
          stops += 1;
          for (const side of ['a', 'b']) {
            expect([name, height(slot(pieces, `bracket-foot-${side}`), -1)]).toEqual([name, expect.closeTo(0, 6)]);
            const foot = height(slot(pieces, `bracket-foot-${side}`), 1);
            expect(Math.abs(height(slot(pieces, `bracket-post-${side}`), -1) - foot)).toBeLessThan(1e-6);
          }
        } else if (view.part === 'diverter-arm')
          expect(height(slot(pieces, 'column'), 1) - height(slot(pieces, 'bearing-arm'), 1)).toBeGreaterThan(0.002);
      }
    expect(stops).toBeGreaterThan(20);
  });

  it('PL-11 what is bolted down stays where it is through the stroke, no piece changes its shape and none is under the floor', async () => {
    const wrong = new Set<string>();
    for (const { name, moments } of await all()) {
      const [first] = moments as [Moment];
      for (const { view, pieces } of moments)
        for (const p of pieces) {
          const before = slot(first.pieces, p.slot);
          if (JSON.stringify(p.shape) !== JSON.stringify(before.shape)) wrong.add(`${name}: ${p.slot} changes its shape`);
          if (world(view, p.at)[1] - pieceExtent(p)[1] < -1e-6) wrong.add(`${name}: ${p.slot} is under the floor`);
          if (MOVES.test(p.slot) || (view.part === 'diverter-arm' && SWINGS.test(p.slot))) continue;
          const [a, b] = [world(first.view, before.at), world(view, p.at)];
          if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-3) wrong.add(`${name}: ${p.slot} moves`);
        }
    }
    expect([...wrong]).toEqual([]);
  });

  it('PL-11 the rod reaches what it moves at every moment, and each stage is still inside the one before it', async () => {
    const wrong = new Set<string>();
    for (const { name, moments } of await all())
      for (const { view, pieces } of moments) {
        if (view.part === 'diverter-arm') {
          // The end of the rod is at the pin of the lever, whose length does not change.
          const rod = slot(pieces, 'cylinder-rod');
          const half = rod.shape.kind === 'cylinder' ? rod.shape.length / 2 : 0;
          const way = rotate(rod.q!, [0, 0, half]);
          const end = rod.at.map((v, i) => v + way[i]!);
          const pin = slot(pieces, 'lever-pin').at;
          if (Math.hypot(end[0]! - pin[0], end[2]! - pin[2]) > 0.002) wrong.add(`${name}: the rod is off the lever`);
          continue;
        }
        const axis = view.part === 'pusher' ? 2 : 1;
        const span = (p: Piece): [number, number] => [p.at[axis]! - pieceExtent(p)[axis]!, p.at[axis]! + pieceExtent(p)[axis]!];
        const stages = pieces.filter((p) => /^stage-\d+$/.test(p.slot)).sort((a, b) => a.slot.localeCompare(b.slot));
        const chain = [slot(pieces, 'cylinder-barrel'), ...stages, slot(pieces, 'rod')].map(span);
        for (let k = 1; k < chain.length; k++)
          if (chain[k]![0] > chain[k - 1]![1] - 0.004) wrong.add(`${name}: stage ${k} is out of the one before it`);
        const moved = span(slot(pieces, view.part === 'pusher' ? 'plate' : 'blade'));
        if (Math.abs(chain.at(-1)![1] - moved[0]) > 0.003)
          wrong.add(`${name}: the rod ends ${(moved[0] - chain.at(-1)![1]).toFixed(3)} m off`);
      }
    expect([...wrong]).toEqual([]);
  });

  it('PL-23 the switches on the cylinder say at which end it is, and neither while it is on its way', async () => {
    for (const { name, moments } of await all()) {
      const lit = ({ pieces }: Moment) => ['rear', 'front'].map((end) => slot(pieces, `cylinder-lamp-${end}`).role === 'lamp');
      expect([name, lit(moments[0]!)]).toEqual([name, [true, false]]);
      expect([name, lit(moments.at(-1)!)]).toEqual([name, [false, true]]);
      expect([name, lit(moments[2]!)]).toEqual([name, [false, false]]);
    }
  });

  // A lamp that is lit while the program reads FALSE tells a lie to who looks for a fault.
  for (const [kind, id, [rear, front]] of [
    ['stop-blade', 'weight-sorting', ['retracted', 'extended']],
    ['pusher', 'weight-sorting', ['retracted', 'extended']],
    ['diverter-arm', 'vision-sorting', ['home', 'diverted']],
  ] as const)
    it(`PL-23 the switches of the cylinder of a ${kind} are lit when their signals are TRUE, at every step out and back`, async () => {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const part = scene.parts.find((p) => p.part === kind)!;
      const core = await createPlantCore(scene);
      try {
        const { parts } = core.snapshot();
        const wrong: string[] = [];
        for (const on of [true, false]) {
          core.apply({ [`${part.name}.${KINDS[kind]}`]: on });
          for (let ms = 0; ms < 3000; ms += 5) {
            core.advance(5);
            const view = core.snapshot().parts.find((v) => v.id === part.id)!;
            const pieces = partModel(view, { ...contextOf(view, parts), scenePart: part })!;
            const lit = ['rear', 'front'].map((end) => slot(pieces, `cylinder-lamp-${end}`).role === 'lamp');
            const told = [view.signals[rear], view.signals[front]];
            if (lit.join() !== told.join()) wrong.push(`${on ? 'out' : 'back'} ${ms} ms: lit ${lit.join()}, told ${told.join()}`);
          }
        }
        expect(wrong).toEqual([]);
      } finally {
        core.dispose();
      }
    });
});
