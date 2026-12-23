/**
 * The text of a scene's `plant-map.json` as the editors take it (R4-16). A map they cannot hold whole (cut short, from a newer version, with
 * a key they do not know) is a problem to show and never a map with nothing bound: saving over it would lose what it says.
 */
import { validatePlantMap, type PlantMapV2 } from '../plants/plantMap';

export interface MapReading {
  /** Null when there is no map, or when it has a problem. */
  map: PlantMapV2 | null;
  problem: string | null;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A signal that is complete for the validator: ZPLC itself saves a map with nothing bound yet, or with a scaling still to be given. */
const FILLED = { direction: 'sensor', type: 'BOOL', point: 'Main.Filled' };
const RANGE = { raw_min: 0, raw_max: 1, eng_min: 0, eng_max: 1, unit: '-' };
function completed(value: Record<string, unknown>): Record<string, unknown> {
  if (!isObject(value.signals)) return value;
  const signals = Object.entries(value.signals).map(([name, signal]) => [
    name,
    isObject(signal) && signal.type !== 'BOOL' && signal.range === undefined ? { ...signal, range: RANGE } : signal,
  ]);
  return { ...value, signals: signals.length > 0 ? Object.fromEntries(signals) : { FILLED } };
}

export function readMapText(text: string | undefined): MapReading {
  if (text === undefined || text === '') return { map: null, problem: null };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { map: null, problem: error instanceof Error ? error.message : String(error) };
  }
  if (isObject(value) && value.schemaVersion !== 2) return { map: null, problem: `schemaVersion: ${JSON.stringify(value.schemaVersion)}` };
  const [problem] = validatePlantMap(isObject(value) ? completed(value) : value);
  return problem === undefined ? { map: value as PlantMapV2, problem: null } : { map: null, problem };
}
