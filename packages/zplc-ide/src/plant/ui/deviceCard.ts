/**
 * What the card of a device says (PL-21) and where it goes: what it is in a real plant and, for each of its signals, the variable of
 * the program, its address, its direction and its value now. The sentences are those of the machine pages of the plant lessons
 * (`text/machineText.ts`): one source for both. Pure, except for `lastCommands`.
 */
import type { Translator } from '../../i18n';
import type { PlantMapV2 } from '../../plants/plantMap';
import { inputAddressLabel } from '../../runtime/declaredInputs';
import { outputAddressLabel, type IoMap } from '../../runtime/ioMap';
import type { PlantCore, PlantSignalDef, PlantSnapshot, ScenePart } from '../contracts';
import type { Catalogue } from '../core/catalogue';
import { PART_TEXT, type Locale } from '../text/machineText';

export type SignalValues = Readonly<Record<string, boolean | number>>;

/** What the program and the plant say of the signals of a scene. */
export interface SignalSource {
  /** The plant map the scene runs by; without one no signal has a variable. */
  map: PlantMapV2 | undefined;
  /** The addresses of the program; empty until it is built. */
  ioMap: IoMap;
  /** The last value the program gave to each command (`lastCommands`). */
  commands(): SignalValues;
}

export interface CardSignal {
  /** The name of the signal on the part (`detect`). */
  name: string;
  direction: PlantSignalDef['direction'];
  type: PlantSignalDef['type'];
  unit?: string;
  meaning: string | undefined;
  variable: string | undefined;
  address: string | undefined;
  /** Undefined for a command that the program has not written yet. */
  value: boolean | number | undefined;
}

export interface Card {
  name: string;
  kind: string;
  plant: string | undefined;
  signals: CardSignal[];
}

export function cardOf(
  part: ScenePart,
  context: Omit<SignalSource, 'commands'> & {
    catalogue: Catalogue;
    snapshot: PlantSnapshot | undefined;
    commands: SignalValues;
    locale: Locale;
  },
): Card {
  const { catalogue, map, ioMap, snapshot, commands, locale } = context;
  const definition = catalogue.get(part.part);
  const text = PART_TEXT[part.part];
  // A part may be drawn as several views; one of them carries its sensors.
  const sensed: SignalValues = Object.assign({}, ...(snapshot?.parts ?? []).filter((v) => v.name === part.name).map((v) => v.signals));
  return {
    name: part.name,
    kind: definition?.names[locale] ?? part.part,
    plant: text?.plant[locale],
    signals: (definition?.signals(part) ?? []).map((signal) => {
      const name = signal.name.slice(part.name.length + 1);
      const variable = map?.signals[signal.name]?.point;
      const input = ioMap.inputs.find((entry) => entry.path === variable);
      const output = ioMap.outputs.find((entry) => entry.path === variable);
      return {
        name,
        direction: signal.direction,
        type: signal.type,
        ...(signal.unit ? { unit: signal.unit } : {}),
        meaning: text?.signals[name]?.[locale],
        variable,
        address: input ? inputAddressLabel(input) : output ? outputAddressLabel(output) : undefined,
        value: signal.direction === 'command' ? commands[signal.name] : (sensed[name] ?? sensed[signal.name]),
      };
    }),
  };
}

/** The value of a signal as the program writes it, with its unit; a word for one that nobody has written yet. */
export function valueOf({ value, unit }: CardSignal, t: Translator['t']): string {
  if (value === undefined) return t('signal.cue.unknown');
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return `${Math.round(value * 100) / 100}${unit ? ` ${unit}` : ''}`;
}

/** The variable of a signal and its address. */
export const whereOf = (signal: CardSignal, t: Translator['t']): string =>
  signal.variable ? `${signal.variable} · ${signal.address ?? t('plant.card.noAddress')}` : t('plant.card.noVariable');

/** The card as one sentence after another, for a screen reader. */
export const cardText = (card: Card, t: Translator['t']): string =>
  [
    `${card.name}, ${card.kind}.`,
    card.plant ?? '',
    ...card.signals.map((s) => `${s.name}: ${valueOf(s, t)}. ${t(`plant.card.${s.direction}`)}, ${whereOf(s, t)}.`),
  ].join(' ');

/**
 * The commands a plant was given last. The core latches them and its snapshot shows only what they do, so they are noted as they go
 * in, on this instance; a plant that is reset or put back to an earlier state has been told nothing yet.
 */
export function lastCommands(core: PlantCore): () => SignalValues {
  let told: Record<string, boolean | number> = {};
  const { apply, reset, restore } = core;
  core.apply = (commands) => {
    apply.call(core, commands);
    Object.assign(told, commands);
  };
  core.reset = () => {
    reset.call(core);
    told = {};
  };
  core.restore = (state) => {
    restore.call(core, state);
    told = {};
  };
  return () => told;
}

export interface Size {
  width: number;
  height: number;
}
/** A rectangle on the view: left, top, right, bottom. */
export type Box = readonly [left: number, top: number, right: number, bottom: number];

const GAP = 12;

/** Where the card goes: beside the device, else over or under it, else in the corner where it covers the least of it. */
export function besideDevice([x0, y0, x1, y1]: Box, card: Size, view: Size): { left: number; top: number } {
  const [right, bottom] = [Math.max(0, view.width - card.width), Math.max(0, view.height - card.height)];
  const within = (v: number, most: number) => Math.min(most, Math.max(0, v));
  const middle = within((y0 + y1 - card.height) / 2, bottom);
  const centre = within((x0 + x1 - card.width) / 2, right);
  const places: Array<readonly [number, number]> = [
    [x1 + GAP, middle],
    [x0 - GAP - card.width, middle],
    [centre, y0 - GAP - card.height],
    [centre, y1 + GAP],
    [0, 0],
    [right, 0],
    [0, bottom],
    [right, bottom],
  ];
  let best = { left: 0, top: 0, covered: Infinity };
  for (const [x, y] of places) {
    const [left, top] = [within(x, right), within(y, bottom)];
    const covered =
      Math.max(0, Math.min(left + card.width, x1) - Math.max(left, x0)) * Math.max(0, Math.min(top + card.height, y1) - Math.max(top, y0));
    if (covered < best.covered) best = { left, top, covered };
  }
  return { left: best.left, top: best.top };
}
