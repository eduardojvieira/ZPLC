/**
 * What the confirmation of Plant I/O mode says of this program (LNK-008): the firmware replaces only the inputs that the plant map binds
 * (`zplc_plant_latch`), and it holds only the pins (`zplc_io_write_outputs`): Modbus and MQTT do not know the mode.
 */
import type { DebugMap } from '../../compiler';
import { resolvePlantMap, type PlantMapV2 } from '../../plants/plantMap';
import { inputAddressLabel } from '../../runtime/declaredInputs';
import type { IoMap } from '../../runtime/ioMap';
import type { ZPLCProjectConfig } from '../../types';

export interface EntryFacts {
  /** The inputs that go on reading the terminals of the board, as `Name (%IX0.1)`. */
  onTerminals: string[];
  /** The project uses Modbus or MQTT, by its settings or by a block of its program. */
  network: boolean;
}

const COMMUNICATION_BLOCK = /^(MB|MQTT|AZURE|AWS|SPARKPLUG)_/;
/** The first and the last bit of a point in the image. */
const bitsOf = ({ address, size, bitOffset }: { address: number; size: number; bitOffset?: number }): [number, number] =>
  bitOffset === undefined ? [address * 8, (address + size) * 8 - 1] : [address * 8 + bitOffset, address * 8 + bitOffset];
const plain = (address: string): string => address.toUpperCase().replace(/^%?([IQ])X/, '%$1');

export function entryFacts(
  map: PlantMapV2,
  ioMap: IoMap,
  debugMap: DebugMap | null | undefined,
  config: Pick<ZPLCProjectConfig, 'io' | 'communication'> | null | undefined,
): EntryFacts {
  const bound = Object.values(resolvePlantMap(map, ioMap).drives).map(bitsOf);
  const virtual = new Set((config?.io?.virtual ?? []).map((pin) => plain(pin.address)));
  const onTerminals = ioMap.inputs.filter((input) => {
    if (input.region !== 'IPI' || virtual.has(plain(inputAddressLabel(input)))) return false;
    const [first, last] = bitsOf(input);
    return !bound.some(([from, to]) => from <= last && first <= to);
  });
  const { modbus, mqtt } = config?.communication ?? {};
  const blocks = Object.values(debugMap?.pou ?? {}).some(({ vars }) =>
    Object.values(vars).some(({ type }) => COMMUNICATION_BLOCK.test(type)),
  );
  return {
    onTerminals: onTerminals.map((input) => `${input.name} (${inputAddressLabel(input)})`),
    network: blocks || [mqtt?.enabled, modbus?.enabled, modbus?.client?.rtuClientEnabled, modbus?.client?.tcpClientEnabled].includes(true),
  };
}
