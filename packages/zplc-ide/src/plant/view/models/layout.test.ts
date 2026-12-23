import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartView, PlantSceneFile } from '../../contracts';
import { createPlantCore } from '../../core/plantCore';
import { randomDrive } from '../randomDrive.fixtures';
import { rehearse } from '../rehearsal';
import { contextOf, partModel, planScene, rotate, type Piece } from './index';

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
