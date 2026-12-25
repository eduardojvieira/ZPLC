import type { Locale } from '../i18n';
import { compilerMessageText, matchedTemplate } from '../langsvc/compilerMessageText';
import { elementNames, type ElementNames } from '../models/elementNames';
import { describeElement, describeElementInUi, type SourceElementId } from '../models/sourceElements';
import { useIDEStore } from '../store/useIDEStore';

/** The names of the elements of a diagram: of the text that is given, or of the open file. Without a text there are only the ids. */
function namesOf(path: string | undefined, content?: string): ElementNames | undefined {
  if (content !== undefined) return elementNames(content);
  const file = path === undefined ? undefined : [...useIDEStore.getState().loadedFiles.values()].find((each) => each.path === path);
  return file && elementNames(file.content);
}

/** Where an element of a diagram is, in the words the editor shows (WE-12): the number of the rung, the name of the step. */
export const elementPlace = (path: string | undefined, element: SourceElementId, content?: string): string =>
  describeElementInUi(element, namesOf(path, content));

/**
 * A finding of a build about a diagram, for the person who drew it: the place, and the message with the names of the diagram in place of
 * the ids of the file and without the position in the Structured Text made from it. The command line and the Tool API keep the ids.
 */
export function diagramProblem(
  problem: { file?: string; message: string; element?: string; code?: string },
  locale: Locale,
): { message: string; place?: string } {
  const names = namesOf(problem.file);
  const { element, code } = problem;
  const message = problem.message
    .replace(' (position in the generated Structured Text)', '')
    .replace(element ? `${describeElement(element)}: ` : '', '');
  const named = names?.inMessage(message) ?? message;
  // in another language the text of the catalog goes first: with the names when it is still one of the catalog with them in it
  const known = locale === 'en' || matchedTemplate(named) !== undefined || matchedTemplate(message) === undefined;
  return {
    message: compilerMessageText(known ? named : message, locale, code),
    ...(element ? { place: describeElementInUi(element, names) } : {}),
  };
}
