/** PL-20: the names of the shipped scenes are read from where each scene opens, and a plate that grows or moves meets nothing (PL-11). */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PartView, PlantSceneFile, Vec3 } from '../../contracts';
import '../../core/plantCore'; // registers the parts
import { cameraPosition, fitCamera, FOV_DEG } from '../camera';
import { drawnPoints, snapshotBounds } from '../geometry';
import { openingView } from '../opening';
import { rehearse } from '../rehearsal';
import { blocks, depthOf, solidsOf, type Solid } from './clearance';
import { contextOf, partModel, planScene, rotate, showNames } from './index';

const SCENES = join(import.meta.dir, '../../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const PLATE = /^tag-[a-z]+$/;

interface Shown {
  name: string;
  /** The height of its capitals in pixels, on the best of its plates, and how much of that plate nothing hides. */
  capital: number;
  seen: number;
}

/** A scene opened as the renderer does it in a picture of this size, with what is read there. */
function open(id: string, width: number, height: number) {
  const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
  const rest = rehearse(scene)!;
  planScene(rest.parts, rest.strokes);
  const opened = openingView(rest, snapshotBounds(rest)!, width / height, scene.cameras[0]);
  const at = cameraPosition(fitCamera(opened, drawnPoints(rest), width / height));
  const eye = cameraPosition(opened).map((v, i) => v - opened.target[i]!) as unknown as Vec3;
  const made = new Map(rest.parts.map((view) => [view.id, solidsAt(view)]));
  showNames(rest.parts, eye, { at, pixels: height, fovDeg: FOV_DEG });
  function solidsAt(view: PartView): Solid[] {
    return solidsOf(view, partModel(view, { ...contextOf(view, rest.parts), eye }) ?? []);
  }
  const now = new Map(rest.parts.map((view) => [view.id, solidsAt(view)]));
  const shown = rest.parts.flatMap((view): Shown[] => {
    const pieces = partModel(view, { ...contextOf(view, rest.parts), eye }) ?? [];
    const others = [...now].flatMap(([other, solids]) => (other === view.id ? [] : solids));
    const best = pieces.flatMap((p) => {
      if (!PLATE.test(p.slot) || p.role !== 'plate') return [];
      const [solid] = solidsOf(view, [p]) as [Solid];
      const middle = solid.min.map((v, i) => (v + solid.max[i]!) / 2) as unknown as Vec3;
      const to = at.map((v, i) => v - middle[i]!) as unknown as Vec3;
      const face = rotate(view.pose.q, rotate(p.q ?? [0, 0, 0, 1], [0, 0, 1]));
      if (face[0] * to[0] + face[1] * to[1] + face[2] * to[2] <= 0) return [];
      const text = pieces.find(({ slot }) => slot === `${p.slot}-text`)!.shape;
      const capital = text.kind === 'text' ? (text.height * height) / (Math.hypot(...to) * 2 * Math.tan((FOV_DEG * Math.PI) / 360)) : 0;
      const hidden = [0.1, 0.5, 0.9].filter((u) =>
        others.some((other) => blocks(solid.min.map((v, i) => v + u * (solid.max[i]! - v)) as unknown as Vec3, at, other)),
      );
      return [{ name: view.name, capital, seen: 1 - hidden.length / 3 }];
    });
    return best.sort((a, b) => b.seen * b.capital - a.seen * a.capital).slice(0, 1);
  });
  return { rest, made, now, shown, at, eye };
}

describe('PL-20 the names are read from where a scene opens', () => {
  // As they are made, 113 of 184 were under 7 pixels, down to 2.
  it('seven plates in eight that are seen have capitals of 7 pixels or more at 1280 x 720, and none is under 4.5', () => {
    const small: string[] = [];
    let [all, least] = [0, Infinity];
    for (const id of IDS)
      for (const { name, capital, seen } of open(id, 1280, 720).shown) {
        if (seen < 0.9) continue;
        all += 1;
        if (capital < 7) small.push(`${id}: ${name} ${capital.toFixed(1)}`);
        least = Math.min(least, capital);
      }
    console.log(`  ${small.length} of ${all} under 7 pixels: ${small.join(', ')}`);
    expect(all).toBeGreaterThan(150);
    expect(small.length / all).toBeLessThan(1 / 8);
    expect(least).toBeGreaterThan(4.5); // BinMedium of the turntable: a long name on the narrow side of its bin
  }, 120_000);

  // From their side, the letters of a plate are a line: the one of this start button was 1.3 pixels wide for 3.4 of height.
  it('a button and a stack light that stand alone show their name on the side that looks at who opens the scene', () => {
    const turned: string[] = [];
    let all = 0;
    for (const id of IDS) {
      const { rest, eye, at } = open(id, 1280, 720);
      for (const view of rest.parts.filter(({ part }) => part === 'push-button' || part === 'stack-light')) {
        const context = { ...contextOf(view, rest.parts), eye };
        if (context.station) continue;
        all += 1;
        const faces = partModel(view, context)!.flatMap((p) =>
          PLATE.test(p.slot) && p.role === 'plate' ? [rotate(view.pose.q, rotate(p.q ?? [0, 0, 0, 1], [0, 0, 1]))] : [],
        );
        // From where the camera is: at the edge of a picture that is not the way from the middle of the scene.
        const [x, z] = [at[0] - view.pose.p[0], at[2] - view.pose.p[2]];
        const straight = Math.max(...faces.map((face) => (face[0] * x + face[2] * z) / Math.hypot(x, z)));
        if (straight < 0.7) turned.push(`${id}: ${view.name} ${straight.toFixed(2)}`);
      }
    }
    expect(turned).toEqual([]);
    expect(all).toBeGreaterThan(25);
  }, 120_000);

  it('the name of a gate leaves the column that stands before its middle', () => {
    const { shown } = open('three-axis-palletizing', 1280, 720);
    expect(shown.find(({ name }) => name === 'Emitter1')!.seen).toBe(1);
  }, 30_000);

  // Round the end of its conveyor, LightBin stood before the whole of StackLight1.
  it('PL-23 no bin stands before the lamps of a stack light, in a wide view and in the one of a lesson', () => {
    const hidden: string[] = [];
    for (const id of IDS)
      for (const [width, height] of [
        [1280, 720],
        [507, 256],
      ] as const) {
        const { rest, now, at } = open(id, width, height);
        const bins = rest.parts.flatMap((view) => (view.part === 'remover' ? now.get(view.id)! : []));
        for (const light of rest.parts.filter(({ part }) => part === 'stack-light')) {
          const lamps = now.get(light.id)!.filter(({ slot }) => /^(ring|cap)/.test(slot));
          const lost = lamps.filter(({ min, max }) => {
            const middle = min.map((v, i) => (v + max[i]!) / 2) as unknown as Vec3;
            return bins.some((solid) => blocks(middle, at, solid));
          });
          if (lost.length > 0) hidden.push(`${id} ${width}: ${lost.length} of ${lamps.length} of ${light.name}`);
        }
      }
    expect(hidden).toEqual([]);
  }, 120_000);

  it('PL-11 a plate that grew or went elsewhere is in nothing that it was not in as it was made, in a wide view and in the one of a lesson', () => {
    const wrong: string[] = [];
    let changed = 0;
    for (const id of IDS)
      for (const [width, height] of [
        [1280, 720],
        [507, 256],
      ] as const) {
        const { rest, made, now } = open(id, width, height);
        const moving = rest.strokes.flatMap((view) =>
          solidsOf(view, partModel(view, contextOf(view, rest.parts)) ?? []).filter(({ slot }) => !slot.startsWith('tag')),
        );
        for (const [part, solids] of now)
          for (const plate of solids.filter(({ slot }) => PLATE.test(slot))) {
            const was = made.get(part)!.find(({ slot }) => slot === plate.slot);
            if (was && was.min.every((v, i) => Math.abs(v - plate.min[i]!) < 1e-9)) continue;
            changed += 1;
            for (const other of [...[...now].flatMap(([k, all]) => (k === part ? [] : all)), ...moving]) {
              if (other.part === part) continue;
              const [depth, before] = [depthOf(plate, other), was ? depthOf(was, other) : 0];
              if (depth > Math.max(0.004, before + 1e-6))
                wrong.push(`${id} ${width}: ${part}.${plate.slot} in ${other.part}.${other.slot}`);
            }
          }
      }
    expect([...new Set(wrong)]).toEqual([]);
    expect(changed).toBeGreaterThan(100);
  }, 240_000);
});
