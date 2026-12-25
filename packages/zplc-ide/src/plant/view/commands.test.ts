import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlantSceneFile } from '../contracts';
import { createPlantCore } from '../core/plantCore';
import { withCommands } from './commands';
import { contextOf, partModel } from './models';

const load = (id: string) =>
  JSON.parse(readFileSync(join(import.meta.dir, '../../../plant-scenes', id, 'scene.json'), 'utf8')) as PlantSceneFile;

describe('PL-23 what the program told a part is drawn on it', () => {
  it('adds to each part its own commands: the last value told, and off before anything is told', async () => {
    const core = await createPlantCore(load('timed-tank'));
    try {
      const snapshot = core.snapshot();
      const tank = (told: Record<string, boolean | number>) =>
        withCommands(snapshot, core.signals, told).parts.find(({ part }) => part === 'tank')!;
      expect(tank({}).signals).toMatchObject({ 'Tank1.fill': false, 'Tank1.drain': false });
      expect(tank({ 'Tank1.fill': true }).signals).toMatchObject({ 'Tank1.fill': true, 'Tank1.drain': false });
      expect(tank({ 'Tank1.fill': true }).signals).not.toHaveProperty('StackLight1.red');
      // What the plant itself says stays, and the snapshot is left as it was: the facts and the cues are read from it.
      const own = snapshot.parts.find(({ part }) => part === 'tank')!;
      expect(tank({}).signals).toMatchObject(own.signals);
      expect(own.signals).not.toHaveProperty('Tank1.fill');
    } finally {
      core.dispose();
    }
  });

  it('shows on each valve of an on/off tank whether it is open: the core publishes only what the valves do to the level', async () => {
    const scene = load('timed-tank');
    const core = await createPlantCore(scene);
    try {
      const pieces = (told: Record<string, boolean>) => {
        const { parts } = withCommands(core.snapshot(), core.signals, told);
        const view = parts.find(({ part }) => part === 'tank')!;
        const scenePart = scene.parts.find(({ part }) => part === 'tank')!;
        return new Map(partModel(view, { ...contextOf(view, parts), scenePart })!.map((piece) => [piece.slot, piece]));
      };
      const [shut, open] = [pieces({}), pieces({ 'Tank1.fill': true })];
      for (const valve of ['inlet', 'outlet'])
        expect([valve, shut.has(`${valve}-bar`), shut.get(`${valve}-lamp`)?.role]).toEqual([valve, true, 'lampOff']);
      expect(open.get('inlet-lamp')?.role).toBe('lamp');
      expect(open.get('inlet-bar')?.q).not.toEqual(shut.get('inlet-bar')?.q);
      expect(open.get('outlet-bar')?.q).toEqual(shut.get('outlet-bar')?.q);
    } finally {
      core.dispose();
    }
  });
});
