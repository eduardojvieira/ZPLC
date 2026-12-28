import { describe, expect, it } from 'bun:test';
import type { PlantMapV2 } from '../../plants/plantMap';
import type { IoMap } from '../../runtime/ioMap';
import type { ConfigField, PlantCore, PlantSnapshot, ScenePart } from '../contracts';
import { catalogue } from '../core/catalogue';
import '../core/plantCore'; // registers the shipped parts
import { PART_TEXT } from '../text/machineText';
import { besideDevice, cardOf, lastCommands } from './deviceCard';

const part = (kind: string, name: string): ScenePart => ({
  id: name,
  part: kind,
  name,
  position: [0, 0, 0],
  rotationYDeg: 0,
  config: {},
});
const choices = (field: ConfigField) =>
  field.kind === 'enum' ? [...(field.values ?? [])] : field.kind === 'boolean' ? [true, false] : [field.min ?? 0, field.max ?? 1];
const map = {
  schemaVersion: 2,
  target: { scene: 'x' },
  signals: {
    'Eye.detect': { direction: 'sensor', type: 'BOOL', point: 'Main.BoxAtEnd' },
    'Belt1.run': { direction: 'command', type: 'BOOL', point: 'Main.BeltRun' },
  },
} as unknown as PlantMapV2;
const ioMap = {
  inputs: [{ path: 'Main.BoxAtEnd', type: 'BOOL', region: 'IPI', address: 0, size: 1, bitOffset: 1 }],
  outputs: [],
} as unknown as IoMap;
const snapshot = { parts: [{ id: 'Eye', part: 'sensor', name: 'Eye', signals: { detect: true } }] } as unknown as PlantSnapshot;

describe('PL-21 what the card of a device says', () => {
  it('says what the device is, and of each signal the variable, the address, the direction and the value', () => {
    const eye = cardOf(part('sensor-diffuse', 'Eye'), { catalogue, map, ioMap, snapshot, commands: {}, locale: 'es' });
    expect(eye.name).toBe('Eye');
    expect(eye.kind).toBe(catalogue.get('sensor-diffuse')!.names.es);
    expect(eye.plant).toBe(PART_TEXT['sensor-diffuse']!.plant.es);
    expect(eye.signals).toEqual([
      {
        name: 'detect',
        direction: 'sensor',
        type: 'BOOL',
        meaning: PART_TEXT['sensor-diffuse']!.signals.detect!.es,
        variable: 'Main.BoxAtEnd',
        address: '%IX0.1',
        value: true,
      },
    ]);
  });

  it('a command shows the last value the program wrote, and nothing before it wrote one', () => {
    const context = { catalogue, map, ioMap, snapshot, locale: 'en' as const };
    const belt = (commands: Record<string, boolean>) => cardOf(part('belt', 'Belt1'), { ...context, commands }).signals[0];
    expect(belt({})).toMatchObject({ name: 'run', direction: 'command', variable: 'Main.BeltRun', value: undefined });
    expect(belt({ 'Belt1.run': false })!.value).toBe(false);
  });

  it('a program that is not built gives no address, and a signal that no program uses no variable', () => {
    const context = { catalogue, snapshot, commands: {}, locale: 'en' as const };
    const eye = (more: { map: PlantMapV2 | undefined; ioMap: IoMap }) =>
      cardOf(part('sensor-diffuse', 'Eye'), { ...context, ...more }).signals[0];
    expect(eye({ map, ioMap: { inputs: [], outputs: [] } })).toMatchObject({ variable: 'Main.BoxAtEnd', address: undefined });
    expect(eye({ map: undefined, ioMap })).toMatchObject({ variable: undefined, address: undefined, value: true });
  });

  it('every part of the catalogue has its sentence, and every signal its meaning, in both languages', () => {
    const missing: string[] = [];
    // core/catalogue.test.ts leaves its own part in the catalogue that a run of all the tests shares.
    for (const definition of catalogue.list().filter(({ id }) => id !== 'p1-test-part'))
      // Some signals are there only with a setting of their own: each choice of each setting is tried.
      for (const config of [{}, ...Object.entries(definition.config).flatMap(([key, field]) => choices(field).map((v) => ({ [key]: v })))])
        for (const locale of ['en', 'es'] as const) {
          const device = { ...part(definition.id, 'A'), config };
          const card = cardOf(device, { catalogue, map: undefined, ioMap, snapshot: undefined, commands: {}, locale });
          if (!card.plant) missing.push(`${definition.id} ${locale}`);
          for (const signal of card.signals) if (!signal.meaning) missing.push(`${definition.id}.${signal.name} ${locale}`);
        }
    expect(missing).toEqual([]);
  });
});

describe('PL-21 the commands the program gave', () => {
  it('are kept as they are given, forgotten when the plant is reset, and still reach the plant', () => {
    const calls: unknown[] = [];
    const core = {
      apply: (given: object) => {
        if ('Bad.run' in given) throw new Error('unknown');
        calls.push(given);
      },
      reset: () => void calls.push('reset'),
      restore: () => void calls.push('restore'),
    } as unknown as PlantCore;
    const commands = lastCommands(core);
    expect(commands()).toEqual({});
    core.apply({ 'Belt1.run': true });
    core.apply({ 'Emitter1.emit': false });
    expect(commands()).toEqual({ 'Belt1.run': true, 'Emitter1.emit': false });
    expect(() => core.apply({ 'Bad.run': true })).toThrow();
    expect(commands()).not.toHaveProperty('Bad.run');
    core.reset();
    expect(commands()).toEqual({});
    expect(calls).toEqual([{ 'Belt1.run': true }, { 'Emitter1.emit': false }, 'reset']);
  });
});

describe('PL-21 where the card goes', () => {
  const view = { width: 1000, height: 600 };
  const card = { width: 300, height: 180 };

  it('beside the device, inside the view and never over the device, wherever there is room', () => {
    for (const box of [
      [450, 250, 550, 330],
      [0, 0, 80, 80],
      [900, 500, 1000, 600],
      [100, 200, 980, 390],
      [20, 0, 660, 600],
    ] as const) {
      const at = besideDevice(box, card, view);
      const over = at.left < box[2] && at.left + card.width > box[0] && at.top < box[3] && at.top + card.height > box[1];
      expect({ box, over }).toEqual({ box, over: false });
      expect(at.left).toBeGreaterThanOrEqual(0);
      expect(at.top).toBeGreaterThanOrEqual(0);
      expect(at.left + card.width).toBeLessThanOrEqual(view.width);
      expect(at.top + card.height).toBeLessThanOrEqual(view.height);
    }
  });

  it('covers as little of the device as it can where there is no room, and never leaves the view', () => {
    expect(besideDevice([100, 100, 1000, 600], card, view)).toEqual({ left: 0, top: 0 });
  });
});
