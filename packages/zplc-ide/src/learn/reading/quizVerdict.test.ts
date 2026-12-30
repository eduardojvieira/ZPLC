import { expect, it } from 'bun:test';
import { loadLessonPackages } from '../lessonPackageFiles';
import { parseReading } from '../readingMarkdown';
import type { QuizData } from '../readingTypes';
import { afterVerdict } from './quizVerdict';

/** Every quiz under `value`, at any depth of the page. */
function quizzesOf(value: unknown): QuizData[] {
  if (Array.isArray(value)) return value.flatMap(quizzesOf);
  if (value === null || typeof value !== 'object') return [];
  const directive = value as { kind?: unknown; data?: QuizData };
  return directive.kind === 'quiz' && directive.data ? [directive.data] : Object.values(value).flatMap(quizzesOf);
}

it('LF-04 no answer of the course says its verdict twice, in either language', () => {
  const pages = loadLessonPackages().packages.flatMap(({ reading }) => (reading ? [reading.en, reading.es] : []));
  const answers = pages.flatMap((page) => quizzesOf(parseReading(page))).flatMap((quiz) => quiz.options);
  expect(answers.filter((option) => option.correct).length).toBeGreaterThan(500);
  // a verdict is the word on its own: "Sí empieza, porque…" is a sentence
  const verdict = /^(?:yes|right|correct|sí|correcto|exacto|not quite|incorrect|incorrecto|no del todo)(?=[.,:;!]|$)/i;
  expect(answers.map(afterVerdict).filter((text) => text === '' || verdict.test(text))).toEqual([]);
});
