/**
 * What each conveyor, sensor, stop, source and sink costs to draw (PL-07), in the scene where it costs the most: its triangles, and how
 * many of its pieces draw by themselves because they move, hide or change (batches.ts). The other families have theirs in their own tests.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import others from '../../../../scripts/plant/missingStateKinds.scene.json';
import type { PartView, PlantSceneFile } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { placeOf, samePlace, type Place } from '../batches';
import { randomDrive } from '../randomDrive.fixtures';
import { rehearse } from '../rehearsal';
import { pieceGeometry } from '../renderer';
import { CONVEYORS } from './conveyors';
import { FLOW } from './flow';
import { contextOf, partModel, planScene, type Piece } from './index';
import { SENSORS } from './sensors';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
/**
 * Of each kind: the most triangles, and the most pieces that draw by themselves. Measured on 2026-12-25, with 7 to 10 % more triangles and
 * two pieces more: each letter of a longer name is some triangles, and that is no reason to stop anyone.
 */
const BUDGET: Readonly<Record<string, readonly [triangles: number, alone: number]>> = {
  belt: [16400, 21],
  roller: [11800, 19],
  curved: [15000, 9],
  'chain-transfer': [16300, 41],
  turntable: [10200, 25],
  lift: [11000, 40],
  emitter: [3950, 2],
  'stop-blade': [8350, 11],
  pusher: [8750, 10],
  'diverter-arm': [8150, 30], // its cylinder swings with its hoses
  aligner: [4900, 10],
  remover: [10300, 2],
  'sensor-diffuse': [5900, 21], // each dash of a beam goes when the beam is whole
  'sensor-retro-reflective': [5950, 18],
  'sensor-colour': [4900, 15],
  'sensor-inductive': [4250, 11],
  'sensor-capacitive': [4000, 11],
  'limit-switch': [4600, 7],
  'light-array': [8200, 43],
  scale: [5200, 2],
  'vision-sensor': [3450, 34],
};

const sizes = new Map<string, number>();
const triangles = ({ shape }: Piece): number => {
  const key = JSON.stringify(shape);
  const known = sizes.get(key);
  if (known !== undefined) return known;
  const g = pieceGeometry(THREE, { RoundedBoxGeometry }, shape);
  const count = (g.index?.count ?? g.getAttribute('position').count) / 3;
  g.dispose();
  sizes.set(key, count);
  return count;
};
const kindOf = (view: PartView): string => (view.part === 'sensor' ? `sensor-${view.state.kind}` : view.part);
const isMine = ({ part }: PartView): boolean => part in CONVEYORS || part in FLOW || part in SENSORS;

/** What a part costs over a run in which its program does anything, right or wrong. */
async function costs(scene: PlantSceneFile): Promise<Map<string, [number, number]>> {
  const out = new Map<string, [number, number]>();
  const core = await createPlantCore(scene);
  try {
    const { parts, strokes } = rehearse(scene)!;
    planScene(parts, strokes);
    const first = new Map<string, { place: Place; look: string }>();
    const alone = new Map<string, Set<string>>();
    const drive = randomDrive(core, 0x1dea);
    for (let k = 0; k < 40; k++) {
      if (k % 4 === 1) drive();
      // Every sensor also detects for a while, whether something passes before it or not.
      if (k === 30)
        for (const { name } of scene.parts.filter(({ part }) => /^(sensor-|limit-switch)/.test(part))) core.act(name, 'stuckOn');
      if (k > 0) core.advance(250);
      for (const view of core.snapshot().parts.filter(isMine)) {
        const pieces = partModel(view, { ...contextOf(view, parts, k * 0.05), scenePart: scene.parts.find(({ id }) => id === view.id) })!;
        const mine = alone.get(view.id) ?? new Set();
        alone.set(view.id, mine);
        for (const p of pieces) {
          const now = { place: placeOf(view.pose, p), look: JSON.stringify([p.visible, p.role, p.shape]) };
          const was = first.get(`${view.id}/${p.slot}`);
          if (!was) first.set(`${view.id}/${p.slot}`, now);
          if (was && (was.look !== now.look || !samePlace(was.place, now.place))) mine.add(p.slot);
        }
        const drawn = pieces.filter((p) => p.visible).reduce((sum, p) => sum + triangles(p), 0);
        const [most, moving] = out.get(kindOf(view)) ?? [0, 0];
        out.set(kindOf(view), [Math.max(most, drawn), Math.max(moving, mine.size)]);
      }
    }
    return out;
  } finally {
    core.dispose();
  }
}

describe('PL-07 what a conveyor, a sensor, a stop, a source and a sink cost', () => {
  it('each kind stays within the triangles and the pieces that draw by themselves that it was measured at', async () => {
    const most = new Map<string, [number, number]>();
    const scenes = readdirSync(SCENES).map((id) => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile);
    for (const scene of [...scenes, others as unknown as PlantSceneFile])
      for (const [kind, [t, a]] of await costs(scene)) {
        const [was, moving] = most.get(kind) ?? [0, 0];
        most.set(kind, [Math.max(was, t), Math.max(moving, a)]);
      }
    const over = [...most].filter(([kind, [t, a]]) => !(t <= (BUDGET[kind]?.[0] ?? 0) && a <= (BUDGET[kind]?.[1] ?? 0)));
    expect(over).toEqual([]);
    expect(Object.keys(BUDGET).filter((kind) => !most.has(kind))).toEqual([]); // a budget that nothing uses says nothing
  }, 60_000);
});
