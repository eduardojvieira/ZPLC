import { transpileToST } from '../compiler';
import { currentLocale } from '../i18n';
import { compilerMessageText } from '../langsvc/compilerMessageText';
import { collectProjectBlocks, type ProjectSourceFile } from '../models/projectBlocks';
import { collectProjectGlobals } from '../models/projectGlobals';
import type { FileLanguage } from '../types';

type Report = (entry: { type: 'error'; message: string; source: 'transpiler' }) => void;

/**
 * The Structured Text that a diagram (FBD, LD, SFC) is translated to, or null when the file is not a diagram or the
 * translation failed; what the translation found is reported, one entry per finding. `project` are the files of the project, whose
 * blocks and global variables the diagram may use.
 */
export function generateStructuredText(
  file: { language: FileLanguage; content: string },
  report: Report,
  project: readonly ProjectSourceFile[] = [],
): string | null {
  if (file.language !== 'FBD' && file.language !== 'LD' && file.language !== 'SFC') return null;
  try {
    const result = transpileToST(file.content, file.language, undefined, collectProjectBlocks(project), collectProjectGlobals(project));
    if (!result.success) {
      for (const error of result.errors)
        report({ type: 'error', message: compilerMessageText(error, currentLocale()), source: 'transpiler' });
      return null;
    }
    return result.source;
  } catch (e) {
    report({ type: 'error', message: `Transpiler error: ${e instanceof Error ? e.message : String(e)}`, source: 'transpiler' });
    return null;
  }
}
