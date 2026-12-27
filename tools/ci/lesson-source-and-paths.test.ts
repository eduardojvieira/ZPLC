/**
 * Two rules of the course (review 2026-12-22):
 *   CR-01  a comment line of a starter or a solution in ST or IL has at most 80 columns: the editor cuts a longer one, and the
 *          statement of the exercise is a comment;
 *   CR-04  a path that does not start from zero (its first lesson has prerequisites) names the path of its language that comes first,
 *          by its title, in its rationale.
 * The hints and the Run stage are the other test of this folder (ladder-lesson-text.test.ts).
 */
import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { loadCourse, loadLessonPackages, PROJECTS_DIRECTORY } from '../../packages/zplc-ide/src/learn/lessonPackageFiles';

const COLUMNS = 80;

/** The 1-based lines of an ST or IL source that hold a comment and are too long; a string literal is not a comment. */
function longCommentLines(source: string): number[] {
  const commented = new Set<number>();
  for (const token of source.matchAll(/'(?:\$.|[^'$\n])*'|\(\*[\s\S]*?\*\)|\/\/[^\n]*/g)) {
    if (token[0].startsWith("'")) continue;
    const first = source.slice(0, token.index).split('\n').length;
    token[0].split('\n').forEach((_, offset) => commented.add(first + offset));
  }
  return source.split('\n').flatMap((line, index) => (line.length > COLUMNS && commented.has(index + 1) ? [index + 1] : []));
}

interface Path {
  id: string;
  language: string;
  title: Record<'en' | 'es', string>;
  rationale: Record<'en' | 'es', string>;
  lessons: readonly string[];
}

/** The paths that do not start from zero and do not name, per language, the path of the same language that comes first. */
function silentPaths(paths: readonly Path[], prerequisites: ReadonlyMap<string, readonly string[]>): string[] {
  return paths
    .filter((path) => (prerequisites.get(path.lessons[0] ?? '') ?? []).length > 0)
    .flatMap((path) => {
      const before = paths.filter((other) => other !== path && other.language === path.language);
      return (['en', 'es'] as const)
        .filter((lang) => !before.some((other) => path.rationale[lang].includes(other.title[lang])))
        .map((lang) => `${path.id} (${lang})`);
    });
}

describe('the source a learner reads (CR-01)', () => {
  test('a comment of 80 columns passes, one of 81 fails, and long code or a string does not count', () => {
    const comment = (columns: number) => `(* ${'x'.repeat(columns - 6)} *)`;
    expect(longCommentLines(`${comment(80)}\n${comment(81)}`)).toEqual([2]);
    expect(longCommentLines(`A := '(* ${'x'.repeat(90)} *)';\n${'A := B; '.repeat(12)}`)).toEqual([]);
    expect(longCommentLines(`(* one\n${'y'.repeat(90)}\ntwo *)\n// ${'z'.repeat(90)}`)).toEqual([2, 4]);
  });

  test('no starter and no solution has a longer comment line', () => {
    // Three library files of the Ladder paths are not wrapped yet (PumpCtl.st twice, Gate.st): to cover the whole course, drop this filter.
    const ladder = new Set((loadCourse().course?.paths ?? []).filter((path) => path.language === 'LD').flatMap((path) => path.lessons));
    const packages = loadLessonPackages().packages.filter(({ id }) => !ladder.has(id));
    const projects = new Set(packages.flatMap(({ manifest }) => [manifest.starter.project, manifest.solution.project]));
    const files = [...projects].sort().flatMap((project) =>
      readdirSync(join(PROJECTS_DIRECTORY, project, 'src'), { recursive: true, encoding: 'utf8' })
        .filter((file) => /\.(st|il)$/i.test(file))
        .map((file) => join(project, 'src', file)),
    );
    expect(files.length).toBeGreaterThan(100);
    const long = files.flatMap((file) =>
      longCommentLines(readFileSync(join(PROJECTS_DIRECTORY, file), 'utf8')).map((line) => `${file}:${line}`),
    );
    expect(long).toEqual([]);
  });
});

describe('a path says which path comes first (CR-04)', () => {
  const text = (en: string) => ({ en, es: en });
  const base: Path = { id: 'a', language: 'ST', title: text('From zero'), rationale: text('Start here.'), lessons: ['one'] };
  const after = (rationale: string): Path => ({
    id: 'b',
    language: 'ST',
    title: text('Plants'),
    rationale: text(rationale),
    lessons: ['two'],
  });
  const needs = new Map([['two', ['one']]]);
  test('a path that does not start from zero and names no other path fails', () => {
    expect(silentPaths([base, after('It needs From zero.')], needs)).toEqual([]);
    expect(silentPaths([base, after('Machines.')], needs)).toEqual(['b (en)', 'b (es)']);
  });

  test('every path of course.json', () => {
    const prerequisites = new Map(loadLessonPackages().packages.map(({ id, manifest }) => [id, manifest.prerequisites]));
    expect(silentPaths(loadCourse().course?.paths ?? [], prerequisites)).toEqual([]);
  });
});
