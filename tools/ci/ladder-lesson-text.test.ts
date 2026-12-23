/**
 * What the Guide shows of a lesson of the Ladder paths (review 2026-12-22): a hint is short enough to be a hint, not the program in
 * prose (CR-06), and the Run stage says what the check looks at, not the internal name of its scenario or scene (CR-05, GDE-005).
 * To cover the whole course, make `inScope` return every package.
 */
import { describe, expect, test } from 'bun:test';

import { expandText, type LessonTextExpanded } from '../../packages/zplc-ide/src/learn/lessonPackage';
import { loadCourse, loadLessonPackages } from '../../packages/zplc-ide/src/learn/lessonPackageFiles';
import { hasWord } from './lesson-didactics';

const HINT_WORDS = 80;

type GuideText = Pick<LessonTextExpanded, 'hints' | 'stages'>;

/** The problems of one text as the learner reads it; `names` are the internal names that must not be shown. */
function guideProblems(text: GuideText, names: readonly string[]): string[] {
  const run = text.stages.filter((stage) => stage.key === 'run').map((stage) => `${stage.body}\n${stage.checkpoint}`);
  return [
    ...text.hints.flatMap((hint) => {
      const words = hint.text.trim().split(/\s+/).length;
      return words > HINT_WORDS ? [`hint ${hint.level} has ${words} words, over ${HINT_WORDS}`] : [];
    }),
    ...names.filter((name) => run.some((shown) => hasWord(shown, name))).map((name) => `the Run stage shows the name "${name}"`),
  ];
}

const loaded = loadLessonPackages();
const inScope = (() => {
  const ids = new Set((loadCourse().course?.paths ?? []).filter((path) => path.language === 'LD').flatMap((path) => path.lessons));
  return loaded.packages.filter((pkg) => ids.has(pkg.id));
})();

describe('the text the Guide shows of a Ladder lesson', () => {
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

  // a package that does not load would leave the list without a word
  test('every lesson package loads', () => expect(loaded.problems).toEqual([]));
  test('the Ladder paths have lessons', () => expect(inScope.length).toBeGreaterThan(0));
  for (const pkg of inScope) {
    for (const lang of ['en', 'es'] as const) {
      test(`${pkg.id} ${lang}`, () => {
        const names = [pkg.scenario.id, ...(pkg.manifest.scene ? [pkg.manifest.scene] : [])];
        expect(guideProblems(expandText(pkg.texts[lang], pkg.scenario, lang).text, names)).toEqual([]);
      });
    }
  }
});
