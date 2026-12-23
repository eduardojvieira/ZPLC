/**
 * What the Guide shows of every lesson of the course (review 2026-12-22): a hint is short enough to be a hint, not the program in
 * prose (CR-06), and the Run stage says what the check looks at, not the internal name of its scenario or scene (CR-05, GDE-005).
 * A rung comment fits the header of its rung, in the starter and in the solution (CR-01).
 */
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { expandText, type LessonTextExpanded } from '../../packages/zplc-ide/src/learn/lessonPackage';
import { loadLessonPackages } from '../../packages/zplc-ide/src/learn/lessonPackageFiles';
import { hasWord } from './lesson-didactics';

const PROJECTS = resolve(import.meta.dir, '../../packages/zplc-ide/projects');
const HINT_WORDS = 80;
const COMMENT_COLUMNS = 80;

type GuideText = Pick<LessonTextExpanded, 'hints' | 'stages'>;

/** The problems of one text as the learner reads it; `names` are the internal names that must not be shown. */
function guideProblems(text: GuideText, names: readonly string[]): string[] {
  const run = text.stages.filter((stage) => stage.key === 'run').map((stage) => `${stage.body}\n${stage.checkpoint}`);
  return [
    ...text.hints.flatMap((hint) => {
      const words = hint.text.trim().split(/\s+/).length;
      return words > HINT_WORDS ? [`hint ${hint.level} has ${words} words, over ${HINT_WORDS}`] : [];
    }),
    // with its case: "Rack" is a scenario, "the rack" is what the learner sees
    ...names.filter((name) => run.some((shown) => hasWord(shown, name, true))).map((name) => `the Run stage shows the name "${name}"`),
  ];
}

/** The rung comments of a Ladder file that are too long for the header of their rung. */
function longComments(source: string): string[] {
  const { rungs = [] } = JSON.parse(source) as { rungs?: { number: number; comment?: string }[] };
  return rungs
    .filter((rung) => (rung.comment ?? '').length > COMMENT_COLUMNS)
    .map((rung) => `rung ${rung.number}: ${rung.comment!.length} columns, over ${COMMENT_COLUMNS}`);
}

const loaded = loadLessonPackages();
const inScope = loaded.packages;

describe('the text the Guide shows of a lesson', () => {
  const text = (hint: string, checkpoint: string): GuideText => ({
    hints: [{ level: 1, text: hint }],
    stages: [{ key: 'run', title: 'Run', body: 'Press Check.', checkpoint }],
  });
  test('a hint of 80 words passes and one of 81 fails', () => {
    expect(guideProblems(text('word '.repeat(80), 'ok'), ['SealIn'])).toEqual([]);
    expect(guideProblems(text('word '.repeat(81), 'ok'), ['SealIn'])).toEqual(['hint 1 has 81 words, over 80']);
  });
  test('the name of the scenario in the Run stage fails', () =>
    expect(guideProblems(text('Look.', 'The scenario is named SealIn.'), ['SealIn'])).toEqual(['the Run stage shows the name "SealIn"']));
  test('a rung comment of 80 columns passes and one of 81 fails', () => {
    const file = (length: number) => JSON.stringify({ rungs: [{ number: 1, comment: 'x'.repeat(length) }] });
    expect(longComments(file(80))).toEqual([]);
    expect(longComments(file(81))).toEqual(['rung 1: 81 columns, over 80']);
  });

  test('a word of the plant that is also the name of a scenario, in lower case, passes', () =>
    expect(guideProblems(text('Look.', 'They check the rack.'), ['Rack'])).toEqual([]));

  // a package that does not load would leave the list without a word
  test('every lesson package loads', () => expect(loaded.problems).toEqual([]));
  test('the course has lessons', () => expect(inScope.length).toBeGreaterThan(0));
  for (const pkg of inScope) {
    for (const lang of ['en', 'es'] as const) {
      test(`${pkg.id} ${lang}`, () => {
        const names = [pkg.scenario.id, ...(pkg.manifest.scene ? [pkg.manifest.scene] : [])];
        expect(guideProblems(expandText(pkg.texts[lang], pkg.scenario, lang).text, names)).toEqual([]);
      });
    }
    for (const side of [pkg.manifest.starter, pkg.manifest.solution])
      if (side.program.endsWith('.ld.json'))
        test(`${pkg.id} rung comments of ${side.project}`, () =>
          expect(longComments(readFileSync(join(PROJECTS, side.project, side.program), 'utf8'))).toEqual([]));
  }
});
