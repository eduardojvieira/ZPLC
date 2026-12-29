/**
 * Why the project of a learner cannot run the scenario of a lesson although it builds: the lesson and the plant map join things by their
 * names, and one of them is not there, or is there with another shape. The first cause is given, in the order in which a person can
 * correct them. The engine says the same in messages for the author of a scene (`bindScene` of src/test-engine).
 */
import type { DebugMap } from '../compiler';
import type { PlantMapV2 } from '../plants/plantMap';
import type { PlantSceneFile } from '../plant/contracts';
import { catalogue } from '../plant/core/catalogue';
import { findSignalVariable } from '../test-engine';
import { PLANT_SIGNALS } from '../test-engine/plantSignals';
import type { LessonMisfit } from '../../shared/lessonMisfit';

/** The scenario of a lesson, as far as it names something. */
export interface NamedScenario {
  plant?: string;
  events?: Array<{ set?: object }>;
  expectations?: Array<{ condition?: object; until?: object }>;
  scene?: { script?: Array<{ operate?: { signal: string }; fault?: { part: string } }> };
}
interface Project {
  /** Absent when the program does not build. */
  debugMap?: DebugMap | undefined;
  scene?: PlantSceneFile | undefined;
  map?: PlantMapV2 | undefined;
}

/** The facts whose second word is no part: a kind of item, with its number. */
const FACTS_OF_ITEMS = new Set(['position', 'loaded', 'stacked', 'layers']);
const partOf = (signal: string): string => signal.split('.')[0]!;
const plain = (name: string): string => name.split('.').pop()!;
const unique = (names: readonly string[]): string[] => [...new Set(names)].slice(0, 8);

const isRange = (value: unknown): value is { min?: number; max?: number } =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.keys(value).length > 0 &&
  Object.keys(value).every((key) => key === 'min' || key === 'max') &&
  Object.values(value).every((bound) => typeof bound === 'number' && Number.isFinite(bound));
const numericCondition = (value: unknown): 'integer' | 'real' | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? 'integer' : isRange(value) ? 'real' : undefined;
const INTEGER_TYPES = new Set(['SINT', 'USINT', 'BYTE', 'INT', 'UINT', 'WORD', 'DINT', 'UDINT', 'DWORD', 'TIME', 'LINT', 'ULINT', 'LWORD']);
const REAL_TYPES = new Set(['REAL', 'LREAL']);

export function findMisfit(scenario: NamedScenario, { debugMap, scene, map }: Project): LessonMisfit | undefined {
  const inputs = (scenario.events ?? []).flatMap(({ set }) => Object.keys(set ?? {}));
  const isFact = (name: string) => name.startsWith('fact:');
  const expectations = scenario.expectations ?? [];
  const condition = expectations.flatMap(({ condition }) => Object.entries(condition ?? {}));
  const read = condition.map(([name]) => name);
  const numericReads = condition
    .filter(([name, value]) => !isFact(name) && numericCondition(value) !== undefined)
    .map(([name, value]) => ({ name, kind: numericCondition(value)! }));
  const ends = expectations.flatMap(({ until }) => Object.keys(until ?? {}));
  const facts = [...read, ...ends].filter(isFact).map((name) => name.split(':').slice(1));
  const outputs = condition.filter(([name, value]) => !isFact(name) && typeof value === 'boolean').map(([name]) => name);
  // the end of an UNTIL is an input: the engine reads it there
  inputs.push(...ends.filter((name) => !isFact(name)));
  const operated = (scenario.scene?.script ?? []).flatMap(({ operate }) => (operate ? [operate.signal] : []));
  const mapped = Object.entries(map?.signals ?? {});

  if (scene) {
    const has = new Set(scene.parts.map((part) => part.name));
    const asked = facts.filter(([head, part]) => part !== undefined && !FACTS_OF_ITEMS.has(head!)).map(([, part]) => part!);
    if (debugMap) {
      asked.push(...(scenario.scene?.script ?? []).flatMap(({ fault }) => (fault ? [fault.part] : [])), ...operated.map(partOf));
      asked.push(...mapped.map(([signal]) => partOf(signal)));
    }
    const lost = unique(asked.filter((part) => !has.has(part)));
    if (lost.length > 0) return { kind: 'part', names: lost };
  }
  if (!debugMap) return undefined;

  const fixed =
    scenario.plant !== undefined && Object.hasOwn(PLANT_SIGNALS, scenario.plant)
      ? Object.values<string>(PLANT_SIGNALS[scenario.plant as keyof typeof PLANT_SIGNALS])
      : [];
  const missing = [...inputs, ...outputs, ...numericReads.map(({ name }) => name), ...fixed].filter(
    (name) => !findSignalVariable(debugMap, name),
  );
  if (missing.length > 0) {
    const programs = Object.entries(debugMap.pou).filter(([, pou]) => pou.type === 'PROGRAM');
    const program = missing[0]!.includes('.') ? partOf(missing[0]!) : (programs[0]?.[0] ?? partOf(missing[0]!));
    if (!programs.some(([name]) => name === program)) return { kind: 'program', names: [program] };
    const own = missing.filter((name) => !name.includes('.') || partOf(name) === program);
    return { kind: 'variable', names: unique(own.map(plain)), of: program };
  }
  const lost = mapped.map(([, { point }]) => point).filter((point) => !findSignalVariable(debugMap, point));
  if (lost.length > 0) return { kind: 'point', names: unique(lost) };

  const signals = scene && new Map(scene.parts.flatMap((part) => catalogue.get(part.part)?.signals(part) ?? []).map((s) => [s.name, s]));
  if (signals) {
    const foreign = [
      ...operated.filter((name) => signals.get(name)?.direction !== 'sensor'),
      ...mapped.filter(([name, { direction }]) => signals.get(name)?.direction !== direction).map(([name]) => name),
    ];
    if (foreign.length > 0) return { kind: 'signal', names: unique(foreign) };
    // a map with a BOOL for a number is wrong itself, whatever the program has
    if (mapped.some(([name, { type }]) => (type === 'BOOL') !== (signals.get(name)?.type === 'BOOL'))) return undefined;
  }
  const numericExpected = numericReads.map(({ name, kind }) => ({
    name,
    kind,
    variable: findSignalVariable(debugMap, name)!.variable,
  }));
  const badNumeric = numericExpected.find(({ kind, variable }) =>
    kind === 'real' ? !REAL_TYPES.has(variable.type) : !INTEGER_TYPES.has(variable.type),
  );
  if (badNumeric) return { kind: 'type', names: [plain(badNumeric.name)], of: badNumeric.kind === 'real' ? 'REAL' : 'INT' };
  const expected = [
    ...inputs.map((name) => ({ name, region: 'IPI', type: 'BOOL' })),
    ...outputs.map((name) => ({ name, region: 'OPI', type: 'BOOL' })),
    ...mapped.map(([, { point, direction, type }]) => ({ name: point, region: direction === 'command' ? 'OPI' : 'IPI', type })),
  ].map((one) => ({ ...one, variable: findSignalVariable(debugMap, one.name)!.variable }));
  const wrongType = expected.find(({ type, variable }) => variable.type !== type);
  if (wrongType) return { kind: 'type', names: [plain(wrongType.name)], of: wrongType.type };
  const numericInput = numericExpected.find(({ variable }) => variable.region === 'IPI');
  if (numericInput) return { kind: 'input', names: [plain(numericInput.name)] };
  const elsewhere = expected.filter(({ region, variable }) => variable.region !== region);
  const region = elsewhere[0]?.region;
  if (region === undefined) return undefined;
  const names = unique(elsewhere.filter((one) => one.region === region).map(({ name }) => plain(name)));
  return { kind: region === 'IPI' ? 'input' : 'output', names };
}
