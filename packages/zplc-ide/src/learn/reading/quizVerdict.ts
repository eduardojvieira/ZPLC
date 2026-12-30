import type { QuizData } from '../readingTypes';

/** How the feedback of nearly every right answer begins. The page puts its own verdict before it, so it is not said twice (LF-04). */
const VERDICT = /^(?:Yes|Right|Correct|Sí|Correcto)\. /;

export const afterVerdict = (option: QuizData['options'][number]): string =>
  option.correct ? option.feedback.replace(VERDICT, '') : option.feedback;
