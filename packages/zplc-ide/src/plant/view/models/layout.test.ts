import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartView, PlantSceneFile, Vec3 } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { cameraPosition } from '../camera';
import { snapshotBounds } from '../geometry';
import { openingView } from '../opening';
import { randomDrive } from '../randomDrive.fixtures';
import { rehearse } from '../rehearsal';
import { blocks, grown, solidsOf } from './clearance';
import { beltPlate, drivePieces, drivesOf, platesNearEnd, platesOf } from './conveyors';
import { contextOf, partModel, planScene, rotate, type Piece } from './index';
import { roomOf } from './layout';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
/** What a part has because of what stands round it, and what holds it: bolted down, all of it. */
const BOLTED = /^(motor-(?!fan)|drive|chain|cable|plug|guide|gate|tag|gland|conduit|bracket|post|base|plate|foot)/;
const FIXED: ReadonlySet<string> = new Set(['belt', 'emitter', 'sensor', 'push-button', 'limit-switch', 'scale', 'vision-sensor']);

/** Where every bolted piece of the parts that stand still is in the world, to the millimetre. */
function bolted(parts: readonly PartView[], atRest: readonly PartView[]): Map<string, string> {
  const out = new Map<string, string>();
  const place = (view: PartView, piece: Piece): string => {
    const at = rotate(view.pose.q, piece.at);
    return at.map((v, i) => Math.round((v + view.pose.p[i]!) * 1000) + 0).join(' ');
  };
  for (const view of parts)
    if (FIXED.has(view.part))
      for (const piece of partModel(view, contextOf(view, atRest)) ?? [])
        if (piece.visible && BOLTED.test(piece.slot)) out.set(`${view.id}.${piece.slot}`, place(view, piece));
  return out;
}

const sceneOf = (id: string) => JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
/** The parts at rest, planned, as a view that opens does it. */
function opened(scene: PlantSceneFile): readonly PartView[] {
  const { parts, strokes } = rehearse(scene)!;
  planScene(parts, strokes);
  return parts;
}

describe('PL-11 what is bolted down stays where it is', () => {
  // The layout was worked out from the moment: a pallet that settled made a motor jump 1.8 m, a pusher that was out when a belt stopped
  // made a guide appear, and a view opened during a run put a motor at another end.
  for (const id of readdirSync(SCENES).sort())
    it(`${id}: no motor, cable, guide, gate or plate moves, comes or goes in a run, nor in a view opened in the middle of it`, async () => {
      const scene = sceneOf(id);
      const core = await createPlantCore(scene);
      try {
        const rest = opened(scene);
        const first = bolted(core.snapshot().parts, rest);
        const drive = randomDrive(core, 0x1dea);
        for (let second = 0; second < 25; second++) {
          drive();
          core.advance(1000);
          const { parts } = core.snapshot();
          for (const atRest of second % 8 === 0 ? [rest, opened(scene)] : [rest]) {
            const now = bolted(parts, atRest);
            const changed = [...new Set([...first.keys(), ...now.keys()])].filter((key) => first.get(key) !== now.get(key));
            expect([second, changed]).toEqual([second, []]);
          }
        }
      } finally {
        core.dispose();
      }
    }, 60_000);

  it('PL-20 from the first view no sensor and no cable of one stands before the name of a belt', async () => {
    const hidden: string[] = [];
    for (const id of readdirSync(SCENES).sort()) {
      const scene = sceneOf(id);
      const { parts, strokes } = rehearse(scene)!;
      const snapshot = { ...rehearse(scene)!, parts };
      const plan = planScene(parts, strokes);
      const view = openingView(snapshot, snapshotBounds(snapshot)!, 16 / 9, scene.cameras[0]);
      const eye = cameraPosition(view);
      const turn = (view.azimuthDeg * Math.PI) / 180;
      const towards: Vec3 = [Math.sin(turn), 1 / Math.tan((view.polarDeg * Math.PI) / 180), Math.cos(turn)];
      plan.turnTo(towards);
      const drawn = (part: PartView) => solidsOf(part, partModel(part, { ...contextOf(part, parts), eye: towards }) ?? []);
      const sensors = parts.filter((p) => p.part === 'sensor').flatMap(drawn);
      for (const belt of parts.filter((p) => p.part === 'belt')) {
        for (const plate of drawn(belt).filter((s) => /^tag-(front|back)$/.test(s.slot))) {
          const wide = plate.max[0] - plate.min[0] > plate.max[2] - plate.min[2] ? 0 : 2;
          const middle = plate.min.map((v, i) => (v + plate.max[i]!) / 2);
          const out = 2 - wide;
          if (Math.sign(eye[out]! - middle[out]!) !== Math.sign(middle[out]! - belt.pose.p[out]!)) continue; // it is on the far side
          const covering = new Set<string>();
          for (let k = 0; k < 33; k++) {
            const from = [...middle];
            from[1] = middle[1]! + (Math.floor(k / 11) - 1) * 0.3 * (plate.max[1] - plate.min[1]);
            from[wide] = plate.min[wide]! + 0.012 + ((plate.max[wide]! - plate.min[wide]! - 0.024) * (k % 11)) / 10;
            for (const solid of sensors) if (blocks(from as unknown as Vec3, eye, solid)) covering.add(`${solid.part}.${solid.slot}`);
          }
          if (covering.size) hidden.push(`${id}: ${belt.id}.${plate.slot} behind ${[...covering].join(' ')}`);
        }
      }
    }
    expect(hidden).toEqual([]);
  }, 60_000);

  // The plan leaves out what never comes into that room: a motor or a plate outside it would be put through a machine that moves.
  it('no motor, cable or name plate of a belt can be out of the room where the plan looks for what is in its way', () => {
    const out: string[] = [];
    for (const id of readdirSync(SCENES).sort())
      for (const belt of rehearse(sceneOf(id))!.parts.filter(({ part }) => /^(belt|roller|chain-transfer)$/.test(part))) {
        const room = roomOf(belt);
        const plates = [...platesOf(belt), ...platesNearEnd(belt)].flatMap((x) => [...beltPlate(belt, 1, x), ...beltPlate(belt, -1, x)]);
        const drives = drivesOf(belt).flatMap((drive) => drivePieces(belt, drive));
        for (const solid of solidsOf(belt, [...drives, ...plates])) {
          const { min, max } = grown(solid, 0.02);
          if ([0, 1, 2].some((i) => min[i]! < room.min[i]! || max[i]! > room.max[i]!)) out.push(`${id}: ${belt.id}.${solid.slot}`);
        }
      }
    expect([...new Set(out)]).toEqual([]);
  });

  it('the stroke of a machine counts, not where it is: a belt has no guide where a pusher passes when it comes out', () => {
    const { parts } = rehearse(sceneOf('weight-sorting'))!;
    const infeed = parts.find((view) => view.part === 'belt')!;
    const pusher = parts.find((view) => view.part === 'pusher')!;
    const at = (z: number): PartView => ({
      ...pusher,
      id: 'blade',
      pose: { ...pusher.pose, p: [infeed.pose.p[0], infeed.pose.p[1] + 0.2, infeed.pose.p[2] + z] },
    });
    const guides = (strokes: PartView[]) => planScene([infeed, at(3)], strokes).belts.get(infeed.id)!.guides;
    const none = guides([]);
    const passed = guides([at(2), at(1.2), at(0.4), at(0)]);
    expect(none).toEqual([true, true]);
    expect(passed).not.toEqual(none);
  });
});
