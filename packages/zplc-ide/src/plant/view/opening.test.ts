import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantSceneFile, PlantSnapshot } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { cameraPosition, firstViewCamera, fitCamera, type CameraState } from './camera';
import { snapshotBounds } from './geometry';
import { planScene, rotate } from './models';
import { hallSeen, hiddenDevices, openingCandidates, openingView, platesRead, STANDING_M, sunDirection } from './opening';
import { rehearse } from './rehearsal';

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const IDS = readdirSync(SCENES).sort();
const ASPECT = 16 / 9;

async function load(id: string): Promise<{ scene: PlantSceneFile; snapshot: PlantSnapshot }> {
  const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
  const core = await createPlantCore(scene);
  try {
    return { scene, snapshot: core.snapshot() };
  } finally {
    core.dispose();
  }
}

describe('PL-02 the key light', () => {
  it('lights the faces the opening view shows: the long side of the machine full, and never from behind', async () => {
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const bounds = snapshotBounds(snapshot)!;
      const opened = openingView(snapshot, bounds, ASPECT, scene.cameras[0]);
      const eye = cameraPosition(opened).map((v, i) => v - opened.target[i]!);
      const sun = sunDirection(opened, bounds);
      const side = bounds.max[0] - bounds.min[0] >= bounds.max[2] - bounds.min[2] ? 2 : 0;
      expect({ id, side: sun[side]! * Math.sign(eye[side]!) > 0.75 }).toEqual({ id, side: true });
      expect({ id, front: sun[0] * eye[0]! + sun[2] * eye[2]! > 0 }).toEqual({ id, front: true });
      expect(sun[1]).toBeGreaterThan(1); // from above: a shadow is shorter than what casts it
    }
  }, 60_000);
});

describe('PL-05 the opening view', () => {
  it('hides as few sensors and controls as any other three-quarter view, and no more than the view the scene was opened with', async () => {
    const worse: string[] = [];
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const bounds = snapshotBounds(snapshot)!;
      const opened = openingView(snapshot, bounds, ASPECT, scene.cameras[0]);
      const hidden = hiddenDevices(opened, snapshot);
      const best = Math.min(...openingCandidates(snapshot, bounds, ASPECT).map((c) => hiddenDevices(c, snapshot)));
      const before = hiddenDevices(fitCamera(firstViewCamera(scene.cameras[0]!), bounds, ASPECT), snapshot);
      console.log(
        `${id.padEnd(30)} azimuth ${opened.azimuthDeg}, polar ${opened.polarDeg}, eye at ${cameraPosition(opened)[1].toFixed(1)} m: ` +
          `${hidden.toFixed(2)} devices hidden (${best.toFixed(2)} at best, ${before.toFixed(2)} before)`,
      );
      if (hidden > best + 0.15 + 1e-9 || hidden > before + 0.3) worse.push(id);
    }
    expect(worse).toEqual([]);
  }, 60_000);

  it('shows the face of what a person reads: the scale, the display and the smart camera are never seen from behind', async () => {
    const behind: string[] = [];
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const eye = cameraPosition(openingView(snapshot, snapshotBounds(snapshot)!, ASPECT, scene.cameras[0]));
      for (const view of snapshot.parts.filter(({ part }) => ['scale', 'numeric-display', 'vision-sensor'].includes(part))) {
        const face = rotate(view.pose.q, [0, 0, 1]);
        if (face[0] * (eye[0] - view.pose.p[0]) + face[2] * (eye[2] - view.pose.p[2]) <= 0) behind.push(`${id}: ${view.name}`);
      }
    }
    expect(behind).toEqual([]);
  }, 60_000);

  // A lesson calls the devices by their names: in buffer-release it asks for StartButton, whose plate was seen from its edge.
  it('PL-20 no other view as good for the devices lets twice as many of their names be read', async () => {
    const few: string[] = [];
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const bounds = snapshotBounds(snapshot)!;
      const all = openingCandidates(snapshot, bounds, ASPECT).map((c) => ({ c, hidden: hiddenDevices(c, snapshot) }));
      const fewest = Math.min(...all.map(({ hidden }) => hidden));
      const most = Math.max(...all.filter(({ hidden }) => hidden <= fewest + 0.15).map(({ c }) => platesRead(c, snapshot).length));
      const read = platesRead(openingView(snapshot, bounds, ASPECT, scene.cameras[0]), snapshot);
      if (read.length * 2 <= most && most - read.length >= 2) few.push(`${id}: ${read.length} of ${most}`);
      if (id === 'buffer-release') expect(read).toEqual(expect.arrayContaining(['Buffer1', 'StartButton']));
    }
    expect(few).toEqual([]);
  }, 120_000);

  // What a person has to press comes before the names of the rest: at these sizes the view opened with the bin in front.
  it('PL-20 the name of a control that a person operates is read, in the shapes of view where it was lost', async () => {
    const lost: string[] = [];
    for (const [id, name, ...sizes] of [
      ['counted-queue', 'StartButton', [1280, 720], [1024, 768], [644, 471]],
      // Not at 720 x 800: there the letters of the buttons are too small from every side.
      ['buffer-release', 'StartButton', [1280, 720], [1024, 768], [644, 471]],
      ['height-sorting-chain', 'StartButton', [507, 256]],
      ['three-level-lifts', 'StartButton', [644, 471]],
    ] as ReadonlyArray<readonly [string, string, ...Array<readonly [number, number]>]>) {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const rest = rehearse(scene)!;
      planScene(rest.parts, rest.strokes);
      for (const [w, h] of sizes) {
        const opened = openingView(rest, snapshotBounds(rest)!, w / h, scene.cameras[0]);
        if (!platesRead(opened, rest).includes(name)) lost.push(`${id} ${w}x${h}: ${opened.azimuthDeg}`);
      }
    }
    expect(lost).toEqual([]);
  }, 120_000);

  // A column of the gantry stood before Belt1, and the head of the start button before Infeed: the view stays, the name moves.
  it('PL-20 the name of a belt goes out from behind what hides it from the place where the scene is looked at', () => {
    const lost: string[] = [];
    for (const [id, name] of [
      ['three-axis-palletizing', 'Belt1'],
      ['layer-palletizer', 'Infeed'],
    ] as const) {
      const scene = JSON.parse(readFileSync(join(SCENES, id, 'scene.json'), 'utf8')) as PlantSceneFile;
      const rest = rehearse(scene)!;
      const plan = planScene(rest.parts, rest.strokes);
      const opened = openingView(rest, snapshotBounds(rest)!, ASPECT, scene.cameras[0]);
      const at = cameraPosition(opened);
      plan.turnTo([at[0] - opened.target[0], at[1] - opened.target[1], at[2] - opened.target[2]], at);
      if (!platesRead(opened, rest).includes(name)) lost.push(`${id}: ${name}`);
    }
    expect(lost).toEqual([]);
  }, 60_000);

  it('PL-20 a plate is read when it is turned to the camera, near enough and with nothing in front', async () => {
    const { snapshot } = await load('belt-to-sensor');
    const fit = (azimuthDeg: number, distance = 4) => ({
      target: [0, 0.8, 0] as [number, number, number],
      azimuthDeg,
      polarDeg: 70,
      distance,
    });
    expect(platesRead(fit(150), snapshot)).toContain('StartButton');
    expect(platesRead(fit(150, 20), snapshot)).toEqual([]);
    expect(platesRead(fit(90), snapshot)).not.toContain('StartButton');
    const button = snapshot.parts.find(({ name }) => name === 'StartButton')!;
    const [x, , z] = button.pose.p;
    const wall = {
      ...button,
      id: 'wall',
      name: '',
      part: 'fixed-wall',
      pose: { ...button.pose, p: [x, 1, z - 0.3], size: [1, 2, 0.05] },
    } as never;
    expect(platesRead(fit(180), snapshot)).toContain('StartButton');
    expect(platesRead(fit(180), { ...snapshot, parts: [...snapshot.parts, wall] })).not.toContain('StartButton');
  });

  // The lesson of lift-stacking asks a person to watch the workpieces land in the crate.
  it('looks into a crate that is held up to be filled, over its near wall', () => {
    const scene = JSON.parse(readFileSync(join(SCENES, 'lift-stacking', 'scene.json'), 'utf8')) as PlantSceneFile;
    const rest = rehearse(scene)!;
    const bounds = snapshotBounds(rest)!;
    const inside = (camera: CameraState) => 1 - (hiddenDevices(camera, rest) - hiddenDevices(camera, { ...rest, crates: [] }));
    const low = openingCandidates(rest, bounds, ASPECT).find((c) => c.azimuthDeg === 140 && c.polarDeg === 75)!;
    expect(inside(low)).toBeCloseTo(0, 6); // from there its near wall hides all that is not over its rim
    for (const aspect of [ASPECT, 4 / 3, 0.9]) expect(inside(openingView(rest, bounds, aspect, scene.cameras[0]))).toBeGreaterThan(0.4);
  });

  it('shows where the crane of the warehouse hands goods over: no view behind the operator box is chosen', async () => {
    const { scene, snapshot } = await load('stacker-crane-warehouse');
    const bounds = snapshotBounds(snapshot)!;
    const behindTheBox = openingCandidates(snapshot, bounds, ASPECT).find((c) => c.azimuthDeg === -60 && c.polarDeg === 70)!;
    const hidden = hiddenDevices(behindTheBox, snapshot);
    expect(hidden).toBeGreaterThan(0.1); // less than it did: the block under its buttons is a panel on two columns
    expect(hiddenDevices(openingView(snapshot, bounds, ASPECT, scene.cameras[0]), snapshot)).toBeLessThan(hidden - 0.1);
  });

  it('is a three-quarter view from standing height or above, that looks a little down', async () => {
    for (const id of ['belt-to-sensor', 'merge-lines', 'balanced-production-line', 'tank-level-control']) {
      const { scene, snapshot } = await load(id);
      const opened = openingView(snapshot, snapshotBounds(snapshot)!, ASPECT, scene.cameras[0]);
      const off = Math.abs(opened.azimuthDeg % 90);
      expect(Math.min(off, 90 - off)).toBeGreaterThanOrEqual(30 - 1e-9);
      expect(opened.polarDeg).toBeGreaterThanOrEqual(60);
      expect(opened.polarDeg).toBeLessThanOrEqual(75);
      expect(cameraPosition(opened)[1]).toBeGreaterThan(STANDING_M - 0.25);
    }
  });

  it('PL-04 shows some of the hall over the machine, and not only its floor', async () => {
    const [bare, without]: [string[], string[]] = [[], []];
    for (const id of IDS) {
      const { scene, snapshot } = await load(id);
      const bounds = snapshotBounds(snapshot)!;
      const seen = hallSeen(openingView(snapshot, bounds, ASPECT, scene.cameras[0]), bounds, ASPECT);
      if (seen >= 0.5) continue;
      // Seeing the devices comes first (PL-05): only a scene where every view with more of the hall hides one may go without.
      const all = openingCandidates(snapshot, bounds, ASPECT).map((c) => ({ c, hidden: hiddenDevices(c, snapshot) }));
      const fewest = Math.min(...all.map(({ hidden }) => hidden));
      if (all.some(({ c, hidden }) => hidden <= fewest + 0.15 && hallSeen(c, bounds, ASPECT) >= 0.5)) bare.push(`${id}: ${seen}`);
      else without.push(id);
    }
    expect(bare).toEqual([]);
    expect(without.length).toBeLessThanOrEqual(2);
  }, 60_000);

  it('is the same every time for the same scene', async () => {
    const { scene, snapshot } = await load('merge-lines');
    const bounds = snapshotBounds(snapshot)!;
    expect(openingView(snapshot, bounds, ASPECT, scene.cameras[0])).toEqual(openingView(snapshot, bounds, ASPECT, scene.cameras[0]));
  });
});
