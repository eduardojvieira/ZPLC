/**
 * The errors and warnings of the open project, while the author types (LNG-015).
 *
 * They come from the compiler's own front end (`checkProject`): the syntax errors of every file, each with its range,
 * and the semantic errors the build would report, in every file, not only the one in the editor. Nothing is built.
 * A diagnostic is cleared the next time the project is checked and the error is gone.
 */

import { checkProject, type CheckOptions } from '@zplc/compiler';
import type { STLiveDiagnostic } from '../types';
import type { ProjectFile } from './projectIndex';

/** A file past this size is not read by the live check (the build reads it); the editor says so for its own buffer. */
export const LIVE_CHECK_FILE_LIMIT = 200_000;
/** The whole project past this many characters is not checked live. */
export const LIVE_CHECK_PROJECT_LIMIT = 2_000_000;

const sourceLimit = (path: string): STLiveDiagnostic => ({
  code: 'ST_SOURCE_LIMIT',
  type: 'warning',
  file: path,
  message: `Live ST analysis skipped for files over ${LIVE_CHECK_FILE_LIMIT.toLocaleString()} characters.`,
});

/**
 * The diagnostics of every file of the project, those of `active` first. A file past the limit is left out and the
 * active one says that it was.
 */
export function liveDiagnostics(files: readonly ProjectFile[], active: string | undefined, options: CheckOptions = {}): STLiveDiagnostic[] {
  const skipped = files.filter((file) => file.content.length > LIVE_CHECK_FILE_LIMIT);
  const readable = files.filter((file) => file.content.length <= LIVE_CHECK_FILE_LIMIT);
  const total = readable.reduce((sum, file) => sum + file.content.length, 0);
  if (total > LIVE_CHECK_PROJECT_LIMIT) return skipped.filter((file) => file.path === active).map((file) => sourceLimit(file.path));

  const found: STLiveDiagnostic[] = [];
  try {
    for (const diagnostic of checkProject(
      readable.map((file) => ({ ref: file.path, content: file.content })),
      options,
    )) {
      found.push({
        code:
          diagnostic.severity === 'warning'
            ? 'ST_WARNING'
            : diagnostic.phase === 'lexer'
              ? 'ST_LEXER'
              : diagnostic.phase === 'parser'
                ? 'ST_PARSER'
                : 'ST_SEMANTIC',
        type: diagnostic.severity,
        errorCode: diagnostic.code,
        message: diagnostic.message,
        file: diagnostic.ref,
        line: diagnostic.line,
        column: diagnostic.column,
        ...(diagnostic.endLine === undefined ? {} : { endLine: diagnostic.endLine, endColumn: diagnostic.endColumn }),
      });
    }
  } catch {
    return [{ code: 'ST_ANALYSIS_UNAVAILABLE', type: 'warning', message: 'Live ST analysis is temporarily unavailable.' }];
  }
  for (const file of skipped) if (file.path === active) found.push(sourceLimit(file.path));
  // the active file first: it is the one the author is looking at; each file keeps the order of its lines
  return [...found.filter((each) => each.file === active), ...found.filter((each) => each.file !== active)];
}

interface Said {
  type: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
}

/**
 * Whether the live check answers for this warning of the last build, so that it knows if it is still so. It does for the Structured Text
 * files that it read, and gives no warnings while the project has an error. A file that is not compiled is the build's to say.
 */
export function answersFor(
  warning: Said & { code?: string },
  live: readonly STLiveDiagnostic[] | null,
  files: readonly ProjectFile[],
): boolean {
  if (warning.type !== 'warning' || warning.code === 'SOURCE_NOT_COMPILED' || !live) return false;
  if (live.some((each) => each.type === 'error' || each.code === 'ST_ANALYSIS_UNAVAILABLE')) return false;
  const file = files.find((each) => each.path === warning.file);
  return (
    file !== undefined &&
    file.content.length <= LIVE_CHECK_FILE_LIMIT &&
    files.reduce((sum, each) => sum + each.content.length, 0) <= LIVE_CHECK_PROJECT_LIMIT
  );
}

/**
 * The warnings of the last build and the live ones as one list, each said once: one that both say stays in the row of the build, and one
 * of the build that the live check no longer finds at its place goes. Both texts are the compiler's, before any translation. Errors are
 * left as they are: some are known to the build alone.
 */
export function joinWarnings<Message extends Said & { code?: string }>(
  build: readonly Message[],
  live: readonly STLiveDiagnostic[] | null,
  files: readonly ProjectFile[],
): { build: Message[]; live: STLiveDiagnostic[] } {
  const key = ({ message, file, line, column }: Said) => JSON.stringify([message, file, line, column]);
  const found = new Set((live ?? []).filter(({ type }) => type === 'warning').map(key));
  const kept = build.filter((message) => found.has(key(message)) || !answersFor(message, live, files));
  const said = new Set(kept.filter(({ type }) => type === 'warning').map(key));
  return { build: kept, live: (live ?? []).filter((each) => each.type !== 'warning' || !said.has(key(each))) };
}

/** The diagnostics that are about `path`. */
export function diagnosticsOf(all: readonly STLiveDiagnostic[], path: string): STLiveDiagnostic[] {
  return all.filter((each) => each.file === path || each.file === undefined);
}
