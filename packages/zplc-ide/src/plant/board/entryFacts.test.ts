/** R4-12: what the confirmation of Plant I/O mode has to say of this program, on projects that ship with ZPLC. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';
import { compileMultiTaskProject } from '../../compiler';
import { listIoMap } from '../../runtime/ioMap';
import { entryFacts } from './entryFacts';

const shipped = (project: string, program: string) => {
  const text = (path: string) => readFileSync(join(import.meta.dir, '../../../projects', project, path), 'utf8');
  const config = JSON.parse(text('zplc.json'));
  const { debugMap } = compileMultiTaskProject(config, [{ name: `${program}.st`, content: text(`src/${program}.st`), language: 'ST' }]);
  return { config, debugMap, map: () => JSON.parse(text('plant-map.json')) };
};
const NO_MAP = { schemaVersion: 2 as const, target: { scene: 'x' }, signals: {} };

describe('what a program keeps on the board while a plant feeds it (LNK-008)', () => {
  it('LNK-008 an input that the plant map does not bind stays on its terminal, and is named', () => {
    const { config, debugMap, map } = shipped('plant_build_belt_scene_starter', 'BeltToSensor');
    expect(entryFacts(map(), listIoMap(debugMap), debugMap, config)).toEqual({ onTerminals: ['EyeFar (%IX0.1)'], network: false });
  });

  it('LNK-008 a program with every input bound keeps none', () => {
    const { config, debugMap, map } = shipped('plant_counted_queue', 'CountedQueue');
    expect(entryFacts(map(), listIoMap(debugMap), debugMap, config)).toEqual({ onTerminals: [], network: false });
  });

  it('LNK-008 an input that no pin of the board drives is not named', () => {
    const { config, debugMap, map } = shipped('plant_build_belt_scene_starter', 'BeltToSensor');
    const io = { virtual: [{ name: 'EyeFar', address: '%I0.1' }] };
    expect(entryFacts(map(), listIoMap(debugMap), debugMap, { ...config, io }).onTerminals).toEqual([]);
  });

  it('LNK-008 Modbus or MQTT counts, from a block of the program or from the settings of the project', () => {
    for (const [project, program] of [
      ['modbus_register', 'ModbusRegister'],
      ['mqtt_loop', 'MqttLoop'],
    ] as const) {
      const { config, debugMap } = shipped(project, program);
      expect([project, entryFacts(NO_MAP, listIoMap(debugMap), debugMap, config).network]).toEqual([project, true]);
    }
    const { config, debugMap, map } = shipped('plant_counted_queue', 'CountedQueue');
    const network = (communication: object) => entryFacts(map(), listIoMap(debugMap), debugMap, { ...config, communication }).network;
    expect(network({ modbus: { enabled: true } })).toBe(true);
    expect(network({ mqtt: { enabled: true } })).toBe(true);
    expect(network({ modbus: { enabled: false, client: { tcpClientEnabled: true } } })).toBe(true);
    expect(network({ modbus: { enabled: false }, mqtt: { enabled: false } })).toBe(false);
  });
});
