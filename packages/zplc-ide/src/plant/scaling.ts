/**
 * The one scaling of a numeric plant signal between the program's raw value and the plant's engineering value (rules R-S1 to
 * R-S3 of plan M2). Pure; basic operators and `min`, `max`, `round`, `fround` only, so every platform computes the same value.
 */
import { translatorFor, type Translator } from '../i18n';
import type { PlantSignal, SignalRange } from '../plants/plantMap';
import type { PlantSignalDef } from './contracts';

export type ScaledSignal = { type: 'INT' | 'REAL'; range: SignalRange };

const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));

/** Raw program value to engineering value. Rule R-S1: the raw value saturates at the raw range. */
export function toEngineering({ range: r }: ScaledSignal, raw: number): number {
  const clamped = clamp(raw, r.raw_min, r.raw_max);
  return r.eng_min + ((clamped - r.raw_min) / (r.raw_max - r.raw_min)) * (r.eng_max - r.eng_min);
}

/** Engineering value to the raw value the program variable holds. Rule R-S2: saturates, never wraps. */
export function toRaw({ type, range: r }: ScaledSignal, eng: number): number {
  const clamped = clamp(eng, r.eng_min, r.eng_max);
  const raw = r.raw_min + ((clamped - r.eng_min) / (r.eng_max - r.eng_min)) * (r.raw_max - r.raw_min);
  return type === 'INT' ? clamp(Math.round(raw), r.raw_min, r.raw_max) : Math.fround(raw);
}

/** Located problems of a map signal against the part's signal definition. Rule R-S3. Empty means valid. `t` is English for the tools. */
export function validateScaling(def: PlantSignalDef, signal: PlantSignal, t: Translator['t'] = translatorFor('en').t): string[] {
  const at = `plant map.signals.${signal.name}`;
  if (def.type === 'BOOL') return signal.type === 'BOOL' ? [] : [`${at}.type: ${t('plantMap.scaling.partIsBool', { type: signal.type })}`];
  if (signal.type === 'BOOL') return [`${at}.type: ${t('plantMap.scaling.partIsNumeric')}`];
  const r = signal.range;
  if (!def.range) return [`${at}: ${t('plantMap.scaling.partHasNoRange')}`];
  if (!r) return [`${at}.range: ${t('plantMap.scaling.required')}`];
  const problems: string[] = [];
  for (const [key, want] of [
    ['eng_min', def.range.min],
    ['eng_max', def.range.max],
  ] as const)
    if (r[key] !== want) problems.push(`${at}.range.${key}: ${t('plantMap.scaling.limit', { value: r[key], want })}`);
  if ((def.unit ?? '') !== r.unit)
    problems.push(`${at}.range.unit: ${t('plantMap.scaling.unit', { value: r.unit, want: def.unit ?? '' })}`);
  if (signal.type === 'INT' && (r.raw_min < -32768 || r.raw_max > 32767))
    problems.push(`${at}.range.raw_max: ${t('plantMap.scaling.int')}`);
  return problems;
}
