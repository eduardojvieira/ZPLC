/** The problems of a plant map as text: sorted by what they say, and in the language of the interface. No store, so Run reads it too. */
import type { Translator } from '../../i18n';

export type PlantMapProblemKind = 'unbound' | 'unknown' | 'mismatch' | 'other';

export interface PlantMapProblem {
  /** The signal whose row the problem opens. */
  signal: string;
  kind: PlantMapProblemKind;
  /** The located message as the map editor words it. */
  message: string;
  /** For a mismatch: what the program variable is and what the signal is. For an unknown point: the point and its side. */
  detail?: { point: string; found: string; type: string };
}

/** A problem in the language of the interface. */
export function plantMapProblemText({ kind, signal, message, detail }: PlantMapProblem, t: Translator['t']): string {
  if (kind === 'unbound') return t('plantMap.problem.unbound', { signal });
  if (kind === 'mismatch' && detail) return t('plantMap.problem.mismatch', { signal, ...detail });
  if (kind === 'unknown' && detail)
    return t(detail.type === 'output' ? 'plantMap.problem.noOutput' : 'plantMap.problem.noInput', { signal, point: detail.point });
  return message;
}

const MISMATCH = /^.+: (\S+) is (\w+), the signal is (\w+)$/;
const UNKNOWN = /^.+: the program has no (output|input) (\S+)$/;

/** One located message about the row of `signal`, sorted by what it says. */
export function classify(signal: string, message: string): PlantMapProblem {
  if (message.includes('is not bound to a program point')) return { signal, kind: 'unbound', message };
  const mismatch = MISMATCH.exec(message);
  if (mismatch) return { signal, kind: 'mismatch', message, detail: { point: mismatch[1]!, found: mismatch[2]!, type: mismatch[3]! } };
  const unknown = UNKNOWN.exec(message);
  if (unknown) return { signal, kind: 'unknown', message, detail: { point: unknown[2]!, found: '', type: unknown[1]! } };
  return { signal, kind: 'other', message };
}

/**
 * Why the plant did not start with the program (`plant: <problem>; <problem>`), in the language of the interface; any other text as it is.
 */
export function plantRunText(message: string, t: Translator['t']): string {
  if (!message.startsWith('plant: ')) return message;
  const problems = message.slice('plant: '.length).split('; ');
  return problems.map((problem) => plantMapProblemText(classify(problem.split(': ')[0]!, problem), t)).join('; ');
}
