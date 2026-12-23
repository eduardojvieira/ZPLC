/** The sentences the lesson journeys take out of the course text, read from the real index: a changed text fails here, without a window. */
import { describe, expect, test } from 'bun:test';

import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { RUN_ASSERTIONS } from '../journeys/courseText';
import { passedSentence } from './jrn001Learner';

describe('the Run stage the journeys read (JRN-001, CRS-025)', () => {
  for (const id of ['first-blink-simulation', 'plant-belt-to-sensor']) {
    const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === id)!;
    const count = String(entry.scenario.assertions);

    test(`${id}: the count of the text is the count of the scenario`, () => {
      const run = entry.text.en.stages.find((stage) => stage.key === 'run')!;
      expect(RUN_ASSERTIONS.exec(run.checkpoint)?.[1]).toBe(count);
    });
    test(`${id}: JRN-001 builds the sentence of a passed Check in both languages`, () => {
      for (const locale of ['en', 'es'] as const) expect(passedSentence(entry, locale)).toContain(count);
    });
  }
});
