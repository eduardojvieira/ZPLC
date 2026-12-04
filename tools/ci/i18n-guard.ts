// The internationalisation guard of Studio (UX-029, UX-031), checked without a new dependency:
//
//   bun tools/ci/i18n-guard.ts              check the repository (also run by `bun run lint:ide`)
//   bun tools/ci/i18n-guard.ts --write      lower the listed counts that shrank and drop the entries that reached zero
//   bun tools/ci/i18n-guard.ts --list       print every hard-coded string with its line
//
// In a component (a .tsx source of packages/zplc-ide/src that is not a test, the i18n module or the component gallery) the
// guard finds, by walking the TypeScript syntax tree:
//   hard-coded-text        JSX text with letters, or a string or template literal with letters shown as a JSX child
//   hard-coded-attribute   a string literal with letters in `aria-label`, `placeholder`, `alt`, `label`, `tooltip`, `title`
//                          or `description`
// Text inside <code>, <kbd>, <pre>, <samp> and <var> is a literal of the technical vocabulary and is not translated.
// The strings go through `t()` of src/i18n instead. The sources that held hard-coded strings when the rule was added are
// on tools/ci/i18n-offenders.json, one entry per file and rule with the count it had; the list can only shrink: a count
// above its entry (or a file that is not listed) fails, a count below must be lowered (--write does it), and an entry
// that reached zero must be removed.
//
// Over the two catalogs (src/i18n/en.ts and es.ts), read as data, it fails on:
//   missing-key, extra-key, placeholder-mismatch   Spanish and English differ in their keys or in their {placeholders}
//   sentence-case                                  a capital letter in the middle of a sentence that is not an acronym,
//                                                  a code token, a quoted label or a name on PROPER_NOUNS (UX-031)
//   exclamation                                    an exclamation mark, `!` or `¡` (UX-031)
//   internal-term                                  a term of the engineering team: "candidate", "link zplc.json", "stopgap" (UX-031)
//   voseo                                          Rioplatense voseo in the Spanish text (UX-030, decision D-10)
//   tuteo                                          a "tú" imperative in the Spanish text (UX-030, decision D-10)
//   implementation-term                            MSG-002: POSIX, native, host... on a main-path key (vocabulary.ts); a key
//                                                  under a Details, Inspector or Terminal segment may hold them. The pairs
//                                                  that held one when the rule was added are on i18n-terms-offenders.json,
//                                                  a ratchet like the one above (--seed-terms writes it once, --write shrinks it)
// MSG-003: the boundary keys (BOUNDARY_KEYS) may be read only by BoundaryBadge.tsx, and the three 2.0 keys that stated the
// boundary (LEGACY_BOUNDARY_KEYS) by nothing; the sources that still read them are on the same list until V3 deletes them.
// --list-vocabulary prints, per surface, the texts that use a word a vocabulary row replaces (advisory, fails nothing).
// The other catalog rules have no list of offenders: they start clean and stay clean.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import ts from 'typescript';

import { en } from '../../packages/zplc-ide/src/i18n/en';
import { es } from '../../packages/zplc-ide/src/i18n/es';
import { DETAIL_SEGMENTS, IMPLEMENTATION_TERMS, MAIN_PATH_PREFIXES, VOCABULARY } from '../../packages/zplc-ide/src/i18n/vocabulary';

export const IDE_SRC = 'packages/zplc-ide/src';
const LIST_PATH = new URL('./i18n-offenders.json', import.meta.url);
const TERMS_LIST_PATH = new URL('./i18n-terms-offenders.json', import.meta.url);

export const RULES = ['hard-coded-text', 'hard-coded-attribute', 'hard-coded-message'] as const;
export type Rule = (typeof RULES)[number];
export const REQUIREMENT: Record<Rule, string> = {
  'hard-coded-text': 'UX-029',
  'hard-coded-attribute': 'UX-029',
  'hard-coded-message': 'UX-029',
};

export interface SourceFile {
  path: string;
  text: string;
}
export interface Violation {
  file: string;
  rule: Rule;
  line: number;
  snippet: string;
}
export interface Offender {
  file: string;
  rule: Rule;
  count: number;
  requirement: string;
  added: string;
  reason: string;
}

/** A component the guard reads: a .tsx source of the application that is not a test, the i18n module or the gallery. */
export const isGuarded = (path: string): boolean =>
  path.startsWith(`${IDE_SRC}/`) &&
  path.endsWith('.tsx') &&
  !path.endsWith('.test.tsx') &&
  !path.startsWith(`${IDE_SRC}/i18n/`) &&
  !path.startsWith(`${IDE_SRC}/ui/gallery/`);

/**
 * A plain .ts module of the application that shows text to the person: a presentation, a keyboard or a flow module. Not a
 * test, the i18n module, the gallery, or a surface for tools and developers (the MCP server, the CLI, the compiler and the
 * language service speak to programs and keep the compiler's own English; the canonical format modules of src/formats are
 * English on purpose, so the MCP resources and the docs generator never depend on the interface locale).
 */
export const isGuardedModule = (path: string): boolean =>
  path.startsWith(`${IDE_SRC}/`) &&
  path.endsWith('.ts') &&
  !path.endsWith('.d.ts') &&
  !/\.(?:test|spec)\.ts$/.test(path) &&
  !path.startsWith(`${IDE_SRC}/i18n/`) &&
  !path.startsWith(`${IDE_SRC}/ui/gallery/`) &&
  !/^packages\/zplc-ide\/src\/(?:mcp|cli|compiler|transpiler|langsvc|conformance|formats)\//.test(path) &&
  ![
    `${IDE_SRC}/ui/audit.ts`,
    `${IDE_SRC}/ui/registry.ts`,
    `${IDE_SRC}/theme/tokens.ts`,
    `${IDE_SRC}/theme/tokensCss.ts`,
    `${IDE_SRC}/theme/designDoc.ts`,
  ].includes(path);
/** Properties of a presentation object that the interface shows, and the helpers whose first argument is shown. */
const MESSAGE_PROPERTIES = new Set([
  'say',
  'title',
  'label',
  'detail',
  'message',
  'description',
  'hint',
  'heading',
  'summary',
  'placeholder',
  'tooltip',
  'ariaLabel',
]);
const MESSAGE_CALLS = new Set(['announce']);
/**
 * `declarationKindLabel`, `libraryProblem`, `stateText`, `KIND_LABEL`, `ERROR_MESSAGES`: a name that says it holds words for the person.
 */
const MESSAGE_NAME =
  /(?:^|[a-z0-9])(?:Problem|Label|Message|Text|Title|Hint|Description|Summary)s?$|(?:^|_)(?:LABEL|TITLE|TEXT|MESSAGE|HINT|PROBLEM)S?$/;

const USER_ATTRIBUTES = new Set(['aria-label', 'placeholder', 'alt', 'label', 'tooltip', 'title', 'description']);
const LITERAL_TAGS = new Set(['code', 'kbd', 'pre', 'samp', 'var', 'style', 'script']);
const hasLetters = (text: string): boolean => /\p{L}/u.test(text.replace(/&(?:#\d+|#x[0-9a-f]+|[a-z]+);/gi, ''));

/** The string literals an expression can show as they are: a literal, a template, either branch of `?:`, `&&`, `||`, `??`, `+`. */
function literalsIn(expression: ts.Expression): ts.Node[] {
  if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) return [expression];
  if (ts.isTemplateExpression(expression)) return [expression.head, ...expression.templateSpans.map((span) => span.literal)];
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) return literalsIn(expression.expression);
  if (ts.isConditionalExpression(expression)) return [...literalsIn(expression.whenTrue), ...literalsIn(expression.whenFalse)];
  if (
    ts.isBinaryExpression(expression) &&
    [
      ts.SyntaxKind.AmpersandAmpersandToken,
      ts.SyntaxKind.BarBarToken,
      ts.SyntaxKind.QuestionQuestionToken,
      ts.SyntaxKind.PlusToken,
    ].includes(expression.operatorToken.kind)
  ) {
    return [...literalsIn(expression.left), ...literalsIn(expression.right)];
  }
  return [];
}

const textOf = (node: ts.Node): string => (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) ? node.text : '');

export function violationsOf(file: SourceFile): Violation[] {
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    file.path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  if (file.path.endsWith('.ts')) return messageViolations(source, file.path);
  const found: Violation[] = [];
  const add = (node: ts.Node, rule: Rule): void => {
    found.push({
      file: file.path,
      rule,
      line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      snippet: node.getText().replace(/\s+/g, ' ').slice(0, 80),
    });
  };
  const visit = (node: ts.Node, literal: boolean): void => {
    let inLiteralTag = literal;
    if (ts.isJsxElement(node)) inLiteralTag = literal || LITERAL_TAGS.has(node.openingElement.tagName.getText());
    if (!literal && ts.isJsxText(node) && hasLetters(node.text)) add(node, 'hard-coded-text');
    if (!literal && ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
      if (literalsIn(node.expression).some((item) => hasLetters(textOf(item)))) add(node, 'hard-coded-text');
    }
    if (ts.isJsxAttribute(node) && USER_ATTRIBUTES.has(node.name.getText()) && node.initializer) {
      const shown = ts.isJsxExpression(node.initializer)
        ? node.initializer.expression
          ? literalsIn(node.initializer.expression)
          : []
        : [node.initializer];
      if (shown.some((item) => hasLetters(textOf(item)))) add(node, 'hard-coded-attribute');
    }
    ts.forEachChild(node, (child) => visit(child, inLiteralTag));
  };
  visit(source, false);
  return found;
}

/** A sentence or a name the person reads, not an identifier ('first-steps'), a state word ('info') or an upper-case token ('TRUE'). */
const reads = (text: string): boolean => hasLetters(text) && (/\s/.test(text.trim()) || /^\p{Lu}\p{Ll}/u.test(text.trim()));

/** The outermost `a + b + c` that holds a node, or the node itself. */
function plusRoot(node: ts.Node): ts.Node {
  let root = node;
  while (
    (ts.isBinaryExpression(root.parent) && root.parent.operatorToken.kind === ts.SyntaxKind.PlusToken) ||
    ts.isParenthesizedExpression(root.parent)
  )
    root = root.parent;
  return root;
}

function messageViolations(source: ts.SourceFile, path: string): Violation[] {
  const found: Violation[] = [];
  /** One violation per string, and one per template literal whose pieces read as a sentence together. */
  const check = (expression: ts.Expression): void => {
    const templates = new Set<ts.Node>();
    // 'a ' + 'b' and `a ${x}` + `b` are one message cut in two (a formatter cuts a long one at a space): it counts once
    const chains = new Set<ts.Node>();
    for (const item of literalsIn(expression)) {
      const owner = ts.isTemplateSpan(item.parent) ? item.parent.parent : ts.isTemplateExpression(item.parent) ? item.parent : item;
      const root = plusRoot(owner);
      if (root !== owner) {
        if (chains.has(root)) continue;
        chains.add(root);
        const shown = literalsIn(root as ts.Expression);
        const parts = new Set<ts.Node>();
        const joined = shown
          .map((piece) => {
            const template = ts.isTemplateSpan(piece.parent)
              ? piece.parent.parent
              : ts.isTemplateExpression(piece.parent)
                ? piece.parent
                : undefined;
            if (!template) return textOf(piece);
            if (parts.has(template)) return '';
            parts.add(template);
            return ts.isTemplateExpression(template)
              ? [template.head.text, ...template.templateSpans.map((span) => span.literal.text)].join(' ')
              : '';
          })
          .join('');
        if (reads(joined))
          found.push({
            file: path,
            rule: 'hard-coded-message',
            line: source.getLineAndCharacterOfPosition(root.getStart()).line + 1,
            snippet: root.getText().replace(/\s+/g, ' ').slice(0, 80),
          });
        continue;
      }
      const template = owner === item ? undefined : owner;
      if (template) {
        templates.add(template);
        continue;
      }
      if (reads(textOf(item)))
        found.push({
          file: path,
          rule: 'hard-coded-message',
          line: source.getLineAndCharacterOfPosition(item.getStart()).line + 1,
          snippet: item.getText().replace(/\s+/g, ' ').slice(0, 80),
        });
    }
    for (const template of templates) {
      const pieces = ts.isTemplateExpression(template)
        ? [template.head.text, ...template.templateSpans.map((span) => span.literal.text)].join(' ')
        : '';
      if (reads(pieces))
        found.push({
          file: path,
          rule: 'hard-coded-message',
          line: source.getLineAndCharacterOfPosition(template.getStart()).line + 1,
          snippet: template.getText().replace(/\s+/g, ' ').slice(0, 80),
        });
    }
  };
  /** What a message-named function returns (its `return` statements or its expression body) or a table holds (its values). */
  const shown = (node: ts.Node, into: ts.Expression[]): void => {
    if (ts.isReturnStatement(node) && node.expression) into.push(node.expression);
    ts.forEachChild(node, (child) => {
      if (!ts.isFunctionLike(child)) shown(child, into);
    });
  };
  const visit = (node: ts.Node): void => {
    if (ts.isFunctionDeclaration(node) && node.name && node.body && MESSAGE_NAME.test(node.name.text)) {
      const out: ts.Expression[] = [];
      shown(node.body, out);
      out.forEach(check);
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer && MESSAGE_NAME.test(node.name.text)) {
      const init = node.initializer;
      const out: ts.Expression[] = [];
      if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
        if (ts.isBlock(init.body)) shown(init.body, out);
        else out.push(init.body);
      } else if (ts.isObjectLiteralExpression(init))
        init.properties.forEach((property) => {
          if (ts.isPropertyAssignment(property)) out.push(property.initializer);
        });
      else out.push(init);
      out.forEach(check);
    }
    if (
      ts.isPropertyAssignment(node) &&
      (ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) &&
      MESSAGE_PROPERTIES.has(node.name.text)
    )
      check(node.initializer);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && MESSAGE_CALLS.has(node.expression.text) && node.arguments[0])
      check(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

export interface GuardOptions {
  offenders: Offender[];
}
const key = (file: string, rule: string): string => `${file}\u0000${rule}`;

function countsOf(files: readonly SourceFile[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const file of files.filter((item) => isGuarded(item.path) || isGuardedModule(item.path))) {
    for (const violation of violationsOf(file))
      counts.set(key(file.path, violation.rule), (counts.get(key(file.path, violation.rule)) ?? 0) + 1);
  }
  return counts;
}

export function checkSources(files: readonly SourceFile[], options: GuardOptions): string[] {
  const problems: string[] = [];
  const counts = countsOf(files);
  const listed = new Map(options.offenders.map((entry) => [key(entry.file, entry.rule), entry] as const));
  for (const [id, count] of [...counts].sort(([left], [right]) => left.localeCompare(right))) {
    const [file, rule] = id.split('\u0000') as [string, Rule];
    const entry = listed.get(id);
    const requirement = REQUIREMENT[rule];
    const plural = count === 1 ? '' : 's';
    if (!entry)
      problems.push(
        `${requirement}: ${file} has ${count} ${rule} string${plural}; write them in src/i18n/en.ts and es.ts and use t(); the list of ` +
          `offenders can only shrink`,
      );
    else if (count > entry.count)
      problems.push(
        `${requirement}: ${file} grew from ${entry.count} to ${count} ${rule} strings; a file on tools/ci/i18n-offenders.json can only ` +
          `shrink`,
      );
    else if (count < entry.count)
      problems.push(
        `${requirement}: ${file} now has ${count} ${rule} strings, recorded ${entry.count}; lower the entry (bun tools/ci/i18n-guard.ts ` +
          `--write)`,
      );
  }
  for (const entry of options.offenders) {
    if (!counts.has(key(entry.file, entry.rule)))
      problems.push(
        `${entry.requirement}: ${entry.file} has no ${entry.rule} string any more; remove the entry (bun tools/ci/i18n-guard.ts --write)`,
      );
  }
  return problems;
}

/** The list as it should be after work on the sources: counts lowered to what the files hold now, zero counts dropped. */
export function ratchetOffenders(files: readonly SourceFile[], offenders: readonly Offender[]): Offender[] {
  const counts = countsOf(files);
  return offenders.flatMap((entry) => {
    const count = counts.get(key(entry.file, entry.rule)) ?? 0;
    return count === 0 ? [] : [{ ...entry, count: Math.min(count, entry.count) }];
  });
}

// ---- the catalogs ---------------------------------------------------------------------------------------------------

/** Names and technical words that keep their capital inside a sentence, in both languages. */
export const PROPER_NOUNS: ReadonlySet<string> = new Set([
  'ZPLC',
  'Studio',
  'Learn',
  'Tests',
  // the one name of the assistant in both languages (AI-20), the lesson control of the Spanish catalog, and a local model server
  'Assistant',
  'Asistente',
  'Check',
  'Comprobar',
  'Ollama',
  'English',
  'Español',
  'GitHub',
  'Modbus',
  'MQTT',
  'Zephyr',
  'Windows',
  'macOS',
  'Linux',
  'Electron',
  'Raspberry',
  'Pi',
  'Pico',
  'Arduino',
  'Espressif',
  'Waveshare',
  'Docusaurus',
  'AppImage',
  'Setup',
  'Portable',
  'DevKitC',
  'Opta',
  'WiFi',
  'WebSocket',
  'Sparkplug',
  'SharedAccessKey',
  'CloudEvent',
  'QoS',
  'Ethernet',
  'Azure',
  'MHz',
  'MiB',
  'Ninja',
  'Pascal',
  'Xtensa',
  'Celsius',
  'CMake',
  'Kconfig',
  'Python',
  'Settings',
  'Force',
  'Del',
  'Supr',
]);
/** Names of services and of their features that are written with capitals in a sentence, as the vendors write them. */
export const PROPER_PHRASES: readonly string[] = [
  'AWS IoT Core',
  'Azure IoT Hub',
  'Azure Event Grid MQTT',
  'Event Grid',
  'Device Twins',
  'Direct Methods',
  'C2D Messaging',
  'Device Shadows',
  'IoT Jobs',
  'Fleet Provisioning',
  'Sparkplug B',
  'Structured Text',
  'Function Block Diagram',
  'Ladder Diagram',
  'Sequential Function Chart',
  'Claude Code',
  'VS Code',
  'Cursor',
];
/**
 * Rioplatense voseo, which decision D-10 leaves out of the interface (UX-030): the pronoun "vos", the present forms of
 * "vos" (tenés, podés) and the imperatives with the stress on the last syllable (abrí, guardá, elegí). A list of the verbs
 * an interface asks for, not a rule on accents, because "está", "así" or "aquí" are ordinary Spanish.
 */
/**
 * The "tú" imperatives that decision D-10 leaves out of the interface (UX-030), where the "usted" form is detenga, elija,
 * seleccione: the ones that open a sentence (abre, usa or elige in the middle of a sentence is a description, "usted
 * elige") and the ones with a pronoun, which are imperatives anywhere.
 */
export const TUTEO_MARKERS: RegExp = new RegExp(
  `(?:^|[.;:?]\\s+)(?:detén|elige|selecciona|arrastra|usa|abre|haz|pon|pulsa|añade)(?![\\p{L}])` +
    `|(?<![\\p{L}])(?:detén|añádel[ao]s?|ábrel[ao]s?|elígel[ao]s?|selecciónal[ao]s?|guárdal[ao]s?)(?![\\p{L}])`,
  'iu',
);
export const VOSEO_MARKERS: RegExp = new RegExp(
  `(?<![\\p{L}])(?:vos|sos|${[
    'tenés',
    'podés',
    'querés',
    'sabés',
    'hacés',
    'decís',
    'andás',
    'ponés',
    'venís',
    'salís',
    'elegís',
    'abrís',
    'ves',
    'necesitás',
    'usás',
    'creés',
    'pensás',
    'empezás',
    'seguís',
    'buscás',
    'abrí',
    'cerrá',
    'elegí',
    'seleccioná',
    'guardá',
    'cargá',
    'ejecutá',
    'corregí',
    'revisá',
    'presioná',
    'restaurá',
    'probá',
    'usá',
    'mirá',
    'escribí',
    'pasá',
    'poné',
    'decí',
    'andá',
    'mostrá',
    'borrá',
    'volvé',
    'esperá',
    'intentá',
    'copiá',
    'pegá',
    'agregá',
    'tocá',
    'buscá',
    'completá',
    'confirmá',
    'ingresá',
    'descargá',
    'activá',
    'desactivá',
    'habilitá',
    'deshabilitá',
    'conectá',
    'desconectá',
    'reiniciá',
    'detené',
    'iniciá',
    'compilá',
    'verificá',
    'hacé',
    'tené',
    'fijate',
    'acordate',
    'asegurate',
    'asegurá',
    'chequeá',
    'cambiá',
    'quitá',
    'eliminá',
    'creá',
    'importá',
    'exportá',
    'seguí',
    'arrastrá',
    'soltá',
    'pulsá',
    'clickeá',
    'ubicá',
    'indicá',
  ].join('|')})(?![\\p{L}])`,
  'iu',
);
export const INTERNAL_TERMS: readonly string[] = ['candidate', 'link zplc.json', 'stopgap', 'candidato', 'vincular zplc.json'];

/** The capital letters of a text that open a word in the middle of a sentence, apart from the acronyms, code tokens and names. */
export function midSentenceCapitals(text: string): string[] {
  const words = PROPER_PHRASES.reduce((rest, phrase) => rest.split(phrase).join('x'), text)
    .replace(/\{\w+\}/g, '0')
    .split(/\s+/)
    .filter(Boolean);
  const found: string[] = [];
  words.forEach((word, index) => {
    if (index === 0) return;
    const previous = words[index - 1]!;
    if (/[.?!:;·•–—]$/.test(previous) || previous === '•') return;
    if (/^["“«`]/.test(word)) return; // the label of a control or a file, quoted
    const bare = word.replace(/^[("'`¿¡]+|[)"'`.,;:?!…]+$/g, '');
    if (!/^\p{Lu}/u.test(bare)) return;
    // an acronym (ST, USB), a code token (zplc.json, I/O) or a key combination (Ctrl+S)
    if (/^\p{Lu}+$/u.test(bare) || /[\d./_\\+-]/.test(bare)) return;
    if (PROPER_NOUNS.has(bare)) return;
    found.push(bare);
  });
  return found;
}

const placeholdersOf = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!).sort();

/** A (key, language) pair that holds an implementation term, or (language "source") a source that reads a retired boundary key. */
export interface TermOffender {
  key: string;
  language: 'en' | 'es' | 'source';
  requirement: string;
  added: string;
  reason: string;
}

const TERM_PATTERN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${IMPLEMENTATION_TERMS.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
export const isMainPathKey = (id: string): boolean =>
  MAIN_PATH_PREFIXES.some((prefix) => id.startsWith(prefix)) && !DETAIL_SEGMENTS.some((segment) => id.includes(segment));

/** The (key, language) pairs of the catalogs that use an implementation term on a main-path key, with the matched text. */
export function termHits(
  english: Readonly<Record<string, string>>,
  spanish: Readonly<Record<string, string>>,
): { key: string; language: 'en' | 'es'; term: string }[] {
  const hits: { key: string; language: 'en' | 'es'; term: string }[] = [];
  for (const [language, catalog] of [
    ['en', english],
    ['es', spanish],
  ] as const)
    for (const [key, text] of Object.entries(catalog)) {
      const term = isMainPathKey(key) ? TERM_PATTERN.exec(text)?.[0] : undefined;
      if (term) hits.push({ key, language, term });
    }
  return hits;
}

/** The boundary texts (two badges and their tooltips); T3 adds them to the catalogs. Only BoundaryBadge.tsx may read them. */
export const BOUNDARY_KEYS: readonly string[] = [
  'u2Tests.boundary.simulation',
  'u2Tests.boundary.simulationTooltip',
  'u2Tests.boundary.board',
  'u2Tests.boundary.boardTooltip',
];
/** The 2.0 keys that stated the boundary; nothing may read them once T3 merges and V3 deletes them. */
export const LEGACY_BOUNDARY_KEYS: readonly string[] = [
  'console.hostEvidenceBadge',
  'console.recordedDuringThisHost',
  'console.nativePosixHostEvidence',
];
const BOUNDARY_HOME = `${IDE_SRC}/components/BoundaryBadge.tsx`;

export function checkBoundary(files: readonly SourceFile[], listed: readonly TermOffender[] = []): string[] {
  const problems: string[] = [];
  const tolerated = new Set(listed.filter((entry) => entry.language === 'source').map((entry) => entry.key));
  const used = new Set<string>();
  for (const file of files) {
    if (file.path.startsWith(`${IDE_SRC}/i18n/`) || /\.(?:test|spec)\.tsx?$/.test(file.path)) continue;
    for (const id of BOUNDARY_KEYS)
      if (file.path !== BOUNDARY_HOME && file.text.includes(id))
        problems.push(`MSG-003: ${file.path} reads the boundary key "${id}"; only BoundaryBadge.tsx states the boundary (boundary-twice)`);
    for (const id of LEGACY_BOUNDARY_KEYS)
      if (file.text.includes(id)) {
        used.add(id);
        if (!tolerated.has(id))
          problems.push(`MSG-003: ${file.path} reads "${id}", a 2.0 statement of the boundary; the badge states it once (boundary-twice)`);
      }
  }
  for (const id of tolerated)
    if (!used.has(id)) problems.push(`MSG-003: no source reads "${id}" any more; remove the entry (bun tools/ci/i18n-guard.ts --write)`);
  return problems;
}

/** MSG-002 against the list: a hit that is not listed is a problem, and so is a listed pair that no longer hits. */
function checkTerms(
  english: Readonly<Record<string, string>>,
  spanish: Readonly<Record<string, string>>,
  listed: readonly TermOffender[],
): string[] {
  const problems: string[] = [];
  const hits = termHits(english, spanish);
  const pair = (key: string, language: string): string => `${key}\u0000${language}`;
  const tolerated = new Set(listed.filter((entry) => entry.language !== 'source').map((entry) => pair(entry.key, entry.language)));
  const seen = new Set(hits.map((hit) => pair(hit.key, hit.language)));
  for (const hit of hits)
    if (!tolerated.has(pair(hit.key, hit.language)))
      problems.push(
        `MSG-002: ${
          hit.language === 'en' ? 'English' : 'Spanish'
        } "${hit.key}" uses the implementation term "${hit.term}" on a main-path surface ` + `(implementation-term)`,
      );
  for (const entry of listed)
    if (entry.language !== 'source' && !seen.has(pair(entry.key, entry.language)))
      problems.push(
        `MSG-002: ${entry.language} "${entry.key}" no longer uses an implementation term; remove the entry (bun tools/ci/i18n-guard.ts ` +
          `--write)`,
      );
  return problems;
}

export function checkCatalogs(
  english: Readonly<Record<string, string>> = en,
  spanish: Readonly<Record<string, string>> = es,
  termOffenders: readonly TermOffender[] = [],
): string[] {
  const problems: string[] = checkTerms(english, spanish, termOffenders);
  for (const id of Object.keys(english)) {
    if (!(id in spanish)) problems.push(`UX-029: "${id}" is in the English catalog and not in the Spanish one (missing-key)`);
    else if (placeholdersOf(english[id]!).join() !== placeholdersOf(spanish[id]!).join())
      problems.push(`UX-029: "${id}" has other {placeholders} in Spanish than in English (placeholder-mismatch)`);
  }
  for (const id of Object.keys(spanish))
    if (!(id in english)) problems.push(`UX-029: "${id}" is in the Spanish catalog and not in the English one (extra-key)`);
  for (const [language, catalog] of [
    ['English', english],
    ['Spanish', spanish],
  ] as const) {
    for (const [id, text] of Object.entries(catalog)) {
      if (/[!¡]/.test(text)) problems.push(`UX-031: ${language} "${id}" has an exclamation mark (exclamation)`);
      const voseo = language === 'Spanish' ? VOSEO_MARKERS.exec(text)?.[0] : undefined;
      if (voseo) problems.push(`UX-030: Spanish "${id}" uses voseo, "${voseo}"; write the neutral register of decision D-10 (voseo)`);
      const tuteo = language === 'Spanish' ? TUTEO_MARKERS.exec(text)?.[0].trim() : undefined;
      if (tuteo) problems.push(`UX-030: Spanish "${id}" uses "tú", "${tuteo}"; write the "usted" form of decision D-10 (tuteo)`);
      const internal = INTERNAL_TERMS.find((term) => text.toLowerCase().includes(term));
      if (internal) problems.push(`UX-031: ${language} "${id}" uses the internal term "${internal}" (internal-term)`);
      const capitals = midSentenceCapitals(text);
      if (capitals.length > 0)
        problems.push(
          `UX-031: ${language} "${id}" is not in sentence case: ${capitals.map((word) => `"${word}"`).join(', ')} (sentence-case)`,
        );
    }
  }
  return problems;
}

// ---- the repository -------------------------------------------------------------------------------------------------

export function readSources(root: string): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (path: string): void => {
    if (statSync(join(root, path)).isDirectory()) for (const name of readdirSync(join(root, path)).sort()) walk(posix.join(path, name));
    else if (path.endsWith('.tsx') || path.endsWith('.ts')) files.push({ path, text: readFileSync(join(root, path), 'utf8') });
  };
  if (existsSync(join(root, IDE_SRC))) walk(IDE_SRC);
  return files;
}

export function readOffenders(): Offender[] {
  return existsSync(LIST_PATH) ? (JSON.parse(readFileSync(LIST_PATH, 'utf8')) as Offender[]) : [];
}

export function readTermOffenders(): TermOffender[] {
  return existsSync(TERMS_LIST_PATH) ? (JSON.parse(readFileSync(TERMS_LIST_PATH, 'utf8')) as TermOffender[]) : [];
}

const TERMS_REASON = 'Held a main-path implementation term (or a 2.0 boundary key) when MSG-002 was added; V2 and V3 move it.';

/** The list as it is seeded from the repository: every pair that hits now, and every source that reads a retired key. */
export function seedTermOffenders(files: readonly SourceFile[]): TermOffender[] {
  const added = new Date().toISOString().slice(0, 10);
  const entry = (key: string, language: TermOffender['language']): TermOffender => ({
    key,
    language,
    requirement: language === 'source' ? 'MSG-003' : 'MSG-002',
    added,
    reason: TERMS_REASON,
  });
  const retired = LEGACY_BOUNDARY_KEYS.filter((id) => checkBoundary(files, []).some((problem) => problem.includes(`"${id}"`)));
  return [...termHits(en, es).map((hit) => entry(hit.key, hit.language)), ...retired.map((id) => entry(id, 'source'))];
}

/** The list after work on the catalogs and sources: the entries that no longer hit are dropped (never added). */
export function ratchetTermOffenders(files: readonly SourceFile[], listed: readonly TermOffender[]): TermOffender[] {
  const live = new Set(seedTermOffenders(files).map((entry) => `${entry.key}\u0000${entry.language}`));
  return listed.filter((entry) => live.has(`${entry.key}\u0000${entry.language}`));
}

export function checkRepository(root = resolve(dirname(new URL(import.meta.url).pathname), '../..')): string[] {
  const files = readSources(root);
  const listed = readTermOffenders();
  return [...checkSources(files, { offenders: readOffenders() }), ...checkBoundary(files, listed), ...checkCatalogs(en, es, listed)];
}

if (import.meta.main) {
  const root = resolve(dirname(new URL(import.meta.url).pathname), '../..');
  const files = readSources(root);
  if (process.argv.includes('--list')) {
    for (const file of files.filter((item) => isGuarded(item.path) || isGuardedModule(item.path)))
      for (const violation of violationsOf(file)) console.log(`${violation.file}:${violation.line} ${violation.rule} ${violation.snippet}`);
  }
  if (process.argv.includes('--list-vocabulary')) {
    for (const [concept, row] of Object.entries(VOCABULARY))
      for (const word of row.replaces)
        for (const [language, catalog] of [
          ['en', en],
          ['es', es],
        ] as const)
          for (const [id, text] of Object.entries(catalog))
            if (isMainPathKey(id) && new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu').test(text))
              console.log(`${id} (${language}) says "${word}"; the vocabulary word of ${concept} is "${row[language]}"`);
  }
  if (process.argv.includes('--seed-terms')) {
    if (readTermOffenders().length > 0) {
      console.error('i18n-guard: the terms list exists; it only shrinks (--write)');
      process.exit(1);
    }
    writeFileSync(TERMS_LIST_PATH, `${JSON.stringify(seedTermOffenders(files), null, 2)}\n`);
  } else if (process.argv.includes('--seed')) {
    if (readOffenders().length > 0) {
      console.error('i18n-guard: the list exists; it only shrinks (--write)');
      process.exit(1);
    }
    const seeded: Offender[] = [...countsOf(files)]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([id, count]) => {
        const [file, rule] = id.split('\u0000') as [string, Rule];
        return {
          file,
          rule,
          count,
          requirement: REQUIREMENT[rule],
          added: new Date().toISOString().slice(0, 10),
          reason: "Not yet moved to the catalogs of src/i18n; the surface's own work package moves it.",
        };
      });
    writeFileSync(LIST_PATH, `${JSON.stringify(seeded, null, 2)}\n`);
  } else if (process.argv.includes('--write')) {
    writeFileSync(LIST_PATH, `${JSON.stringify(ratchetOffenders(files, readOffenders()), null, 2)}\n`);
    writeFileSync(TERMS_LIST_PATH, `${JSON.stringify(ratchetTermOffenders(files, readTermOffenders()), null, 2)}\n`);
  }
  const problems = checkRepository(root);
  if (problems.length > 0) {
    console.error(problems.map((problem) => `i18n-guard: ${problem}`).join('\n'));
    process.exit(1);
  }
  const keys = Object.keys(en).length;
  console.log(
    `i18n-guard: ok (${keys} keys in both catalogs, ${readOffenders().length} entries are listed, ${relative(
      root,
      LIST_PATH.pathname,
    )}; ${readTermOffenders().length} term entries)`,
  );
}
