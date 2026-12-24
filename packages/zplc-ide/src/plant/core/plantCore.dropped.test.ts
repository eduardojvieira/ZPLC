import { afterEach, describe, expect, it } from 'bun:test';
import type { PlantCore, PlantSceneFile, ScenePart, Vec3 } from '../contracts';
import beltToSensor from '../../../projects/plant_belt_to_sensor/scene.json';
import { createPlantCore } from './plantCore';

// PLT-010, the fact itemsDropped: an item is dropped when it lands on the floor and no part holds it. It counts once.
const cores: PlantCore[] = [];
afterEach(() => {
  for (const c of cores.splice(0)) c.dispose();
});
const TOP = 0.45;
const part = (id: string, partId: string, position: Vec3, config: ScenePart['config'] = {}): ScenePart => ({
  id,
  part: partId,
  name: id,
  position,
  rotationYDeg: 0,
  config,
});
const make = async (parts: ScenePart[]) => {
  const core = await createPlantCore({ schemaVersion: 1, name: 'dropped', parts, cameras: [] } as PlantSceneFile);
  cores.push(core);
  return core;
};
const run = (core: PlantCore, ms: number) => {
  for (let t = 0; t < ms; t += 10) core.advance(10);
};
const dropped = (core: PlantCore) => core.facts()['itemsDropped'];
const lowest = (core: PlantCore) => Math.min(...core.snapshot().items.map((i) => i.p[1]));

describe('PLT-010 the fact itemsDropped', () => {
  it('counts the box that runs off the belt of the first plant lesson, once, when it lands', async () => {
    const core = await createPlantCore(beltToSensor as unknown as PlantSceneFile);
    cores.push(core);
    core.apply({ 'Belt1.run': true, 'Emitter1.emit': true });
    run(core, 200);
    core.apply({ 'Emitter1.emit': false });
    const seen: number[] = [];
    let landedAt = 0;
    for (let t = 200; t < 12_000; t += 10) {
      core.advance(10);
      const n = Number(dropped(core));
      if (n !== (seen.at(-1) ?? 0)) seen.push(n);
      if (landedAt === 0 && core.snapshot().items.some((i) => i.p[1] < 0.3)) landedAt = t; // a box on the belt has its centre at 0.6
      if (n === 1 && landedAt === 0) landedAt = -t; // counted while the box was still well above the floor
    }
    expect(landedAt).toBeGreaterThan(0);
    expect(seen).toEqual([1]);
    expect(core.snapshot().items).toHaveLength(1); // the box stays where it fell: only the count changes
  });

  it('counts each box once when a second one falls on the first, and only if it reaches the floor', async () => {
    const core = await make([]);
    core.addItem('box', [0, 1, 0]);
    run(core, 2000);
    expect(dropped(core)).toBe(1);
    core.addItem('box', [0, 0.6, 0]); // lands on the box and stays there
    run(core, 2000);
    expect(dropped(core)).toBe(1);
    core.addItem('box', [0.24, 0.8, 0]); // its centre is beyond the edge of the stack: it slides off to the floor
    run(core, 3000);
    expect(dropped(core)).toBe(2);
  });

  it('counts a box that tips over the end of a belt and comes down on an edge or a corner', async () => {
    const core = await make([part('belt', 'belt', [0, TOP, 0], { length: 2 })]);
    core.addItem('box', [0.8, TOP, 0]);
    core.apply({ 'belt.run': true });
    for (let t = 0; t < 4000 && dropped(core) === 0; t += 10) core.advance(10);
    run(core, 3000);
    expect(dropped(core)).toBe(1); // the bounces after it do not count again
    expect(lowest(core)).toBeLessThan(0.25);
  });

  it('does not count what stands on the floor from the start, a pallet, or what rests on a pallet or in a crate', async () => {
    const core = await make([
      part('pal', 'pallet', [0, 0.075, 0]),
      part('stand', 'box', [2, 0, 0]),
      part('crate', 'crate', [4, 0, 0]),
      part('load', 'box', [0, 0.3, 0]),
    ]);
    core.addItem('workpiece', [4, 0.3, 0]);
    run(core, 3000);
    expect(dropped(core)).toBe(0);
    expect(core.facts()['loaded:crate:0']).toBe(1);
    expect(core.facts()['stacked:pallet:0']).toBe(1);
  });

  it('does not count a box that a remover takes, and counts one that falls outside the floor', async () => {
    const core = await make([part('belt', 'belt', [0, TOP, 0], { length: 2 }), part('bin', 'remover', [1.2, 0.6, 0])]);
    core.addItem('box', [0.5, TOP, 0]);
    core.apply({ 'belt.run': true });
    run(core, 4000);
    expect(core.facts()).toMatchObject({ itemsDropped: 0, itemsRemoved: 1 });
    core.addItem('box', [60, 1, 0]);
    run(core, 3000);
    expect(core.facts()).toMatchObject({ itemsDropped: 1, itemsRemoved: 1 });
    expect(core.snapshot().items).toHaveLength(0);
  });

  it('does not count a box that a gripper holds against the floor until the gripper lets go', async () => {
    const core = await make([part('pick', 'pick-place', [0, 0.302, 0]), part('box', 'box', [0, 0, 0])]);
    const drive = (commands: Record<string, boolean>, ms: number) => {
      core.apply({ 'pick.xPlus': false, 'pick.xMinus': false, 'pick.yPlus': false, 'pick.yMinus': false, ...commands });
      run(core, ms);
    };
    expect(core.signals.map((s) => s.name)).toContain('pick.grip');
    drive({ 'pick.yMinus': true }, 2000);
    drive({ 'pick.grip': true }, 1000);
    expect(core.sense()['pick.gripped']).toBe(true);
    drive({ 'pick.yPlus': true }, 1500);
    expect(lowest(core)).toBeGreaterThan(0.2); // lifted off the floor
    drive({ 'pick.yMinus': true }, 3000);
    expect(lowest(core)).toBeLessThan(0.17); // back on the floor, still held
    expect(dropped(core)).toBe(0);
    drive({ 'pick.grip': false }, 1000);
    expect(dropped(core)).toBe(1);
  });

  it('PLT-006 PLT-012 keeps the count through capture and restore, and gives the same bytes in two runs', async () => {
    const scene = [part('belt', 'belt', [0, TOP, 0], { length: 2 })];
    const drop = (core: PlantCore) => {
      core.addItem('box', [0.8, TOP, 0]);
      core.apply({ 'belt.run': true });
      run(core, 3000);
    };
    const [a, b] = [await make(scene), await make(scene)];
    drop(a);
    drop(b);
    expect(dropped(a)).toBe(1);
    expect(JSON.stringify(a.snapshot())).toBe(JSON.stringify(b.snapshot()));
    expect(await a.traceHash()).toBe(await b.traceHash());
    const c = await make(scene);
    c.restore(a.capture());
    run(a, 1000);
    run(c, 1000);
    expect(JSON.stringify(c.snapshot())).toBe(JSON.stringify(a.snapshot()));
    a.reset();
    expect(dropped(a)).toBe(0);
  });
});
