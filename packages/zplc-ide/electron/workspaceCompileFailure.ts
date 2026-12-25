/**
 * What the renderer may learn from a failed workspace build, built in the main process from the Tool API result.
 * Pure TypeScript with no Electron import, so that it can be tested without a window.
 */

export function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function safeRelativePath(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    value.length === 0 ||
    value.length > 512 ||
    value.includes('\0') ||
    value.startsWith('/') ||
    value.startsWith('\\') ||
    /^[a-zA-Z]:/.test(value)
  )
    return undefined;
  return value.split(/[\\/]/).some((part) => part === '..') ? undefined : value;
}

/**
 * The element of a diagram or IL source that a diagnostic is about (LNG-003): `rung:rung_1/cell:0,3`, `block:and_1`,
 * `step:s1/enter`, at most 256 characters. Anything else is dropped, as a path that leaves the project is.
 * Repeats `isSourceElementId` of `src/models/sourceElements.ts`: electron/ is compiled apart from src/ and cannot import
 * it. workspaceCompileFailure.test.ts keeps the two equal.
 */
const ELEMENT_ID_FORM = new RegExp(
  String.raw`^(?:line|rung|block|connection|step|transition|action):[A-Za-z0-9_%.,!~*'()` +
    String.raw`-]+(?:\/(?:cell:\d+,\d+|element:[A-Za-z0-9_%.,!~*'()-]+|enter|fire))?$`,
);
function safeElement(value: unknown): string | undefined {
  return typeof value === 'string' && value.length <= 256 && ELEMENT_ID_FORM.test(value) ? value : undefined;
}

function safeLocation(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 1_000_000 ? value : undefined;
}

/** The longest compiler message the renderer receives, in characters. */
const MAX_MESSAGE_CHARS = 300;
/**
 * An absolute path: a drive (a letter, a colon, then a slash or backslash), a UNC share (two backslashes) or a "/" that
 * starts a name. A "/" inside a relative path ("src/Motor.st", "./a", "../a"), an operator ("/=") and a division ("3/4") do not.
 * ponytail: a path ends at white space or a quote, so the tail of a path that contains a space is kept. Upgrade: have
 * the compiler report the path as a field instead of inside its message.
 */
const ABSOLUTE_PATH = /(?<![\w.)\]\\/])(?:[A-Za-z]:[\\/]|\\\\|\/(?=[\w.~@+-]))[^\s'"`<>|]*/g;

/**
 * The compiler's own message as plain text: no control character, no absolute path, at most 300 characters; undefined when nothing is left.
 */
export function safeMessage(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value
    .slice(0, 4096)
    .replace(/\p{Cc}+/gu, ' ')
    .replace(ABSOLUTE_PATH, '<path>')
    .replace(/\s+/g, ' ')
    .trim();
  return text === '' ? undefined : [...text].slice(0, MAX_MESSAGE_CHARS).join('').trim();
}

/** What the renderer may learn of one diagnostic. */
export interface SafeDiagnostic {
  code: string;
  message?: string;
  path?: string;
  line?: number;
  column?: number;
  endLine?: number;
  endColumn?: number;
  element?: string;
}

export type WorkspaceCompileFailure = {
  ok: false;
  warnings?: SafeDiagnostic[];
  evidence: { outcome: 'failed'; diagnostics: SafeDiagnostic[] };
};

const MAX_DIAGNOSTICS = 128;

function safeDiagnostic(value: unknown): SafeDiagnostic[] {
  const diagnostic = record(value);
  if (!diagnostic || typeof diagnostic.code !== 'string' || diagnostic.code.length === 0 || diagnostic.code.length > 96) return [];
  const message = safeMessage(diagnostic.message);
  return [
    {
      code: diagnostic.code,
      ...(message ? { message } : {}),
      ...(safeRelativePath(diagnostic.path) ? { path: safeRelativePath(diagnostic.path) } : {}),
      ...(safeLocation(diagnostic.line) ? { line: safeLocation(diagnostic.line) } : {}),
      ...(safeLocation(diagnostic.column) ? { column: safeLocation(diagnostic.column) } : {}),
      ...(safeLocation(diagnostic.endLine) ? { endLine: safeLocation(diagnostic.endLine) } : {}),
      ...(safeLocation(diagnostic.endColumn) ? { endColumn: safeLocation(diagnostic.endColumn) } : {}),
      ...(safeElement(diagnostic.element) ? { element: safeElement(diagnostic.element) } : {}),
    },
  ];
}

const diagnosticsOf = (value: unknown): unknown[] => {
  const evidence = record(record(value)?.evidence);
  return Array.isArray(evidence?.diagnostics) ? evidence.diagnostics : [];
};

/** The warning about a `.gvl` file, the one that the application shows. */
function isWarning(value: unknown): boolean {
  const diagnostic = record(value);
  return diagnostic?.code === 'SOURCE_NOT_COMPILED' && typeof diagnostic.path === 'string' && /\.gvl$/i.test(diagnostic.path);
}

/** The warnings of a build that the application shows, whether it passed or failed. */
export const buildWarnings = (value: unknown): SafeDiagnostic[] =>
  diagnosticsOf(value).filter(isWarning).slice(0, MAX_DIAGNOSTICS).flatMap(safeDiagnostic);

export function workspaceCompileFailure(value: unknown): WorkspaceCompileFailure {
  const errors = diagnosticsOf(value).filter((diagnostic) => !isWarning(diagnostic));
  const warnings = buildWarnings(value);
  return {
    ok: false,
    evidence: { outcome: 'failed', diagnostics: errors.slice(0, MAX_DIAGNOSTICS).flatMap(safeDiagnostic) },
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}
