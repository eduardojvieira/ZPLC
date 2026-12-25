/**
 * The other half of a rename (LNG-016): the files of the project that are not Structured Text. A global is named in
 * diagrams and instruction lists, and a variable of a program in the JSON documents that `pathPlaces.ts` lists. What
 * names the variable is changed in the text as written; a file whose own variable has the same name is left alone. A
 * file that names it in a way this cannot change is reported, and the rename is refused with its path: a rename that
 * leaves one use behind breaks the program.
 *
 * The code of a diagram (a contact, an operand, a condition, an action) is Structured Text: it is resolved by the same
 * `ProjectIndex` as the files of the language, so a label of a call or a member of an instance is never taken for the global.
 */

import { tokenizeWithErrors } from '@zplc/compiler';
import { diagramOccurrences } from '../refs/diagramText';
import { ilOccurrences } from '../refs/ilText';
import { ilScope, programName } from '../refs/referenceIndex';
import { PLANT_SIGNALS } from '../test-engine/plantSignals';
import { documentKind, holdsPath } from './pathPlaces';
import { t } from '../i18n';
import { buildProjectIndex, type IndexedSymbol, type ProjectIndex } from './projectIndex';

/** `language` is IL, LD, FBD or SFC; anything else is a JSON document of the project. */
export interface OtherFile {
  path: string;
  language: string;
  content: string;
  /** A document that is being edited elsewhere, with a copy of its own: it can be read and not changed. */
  locked?: boolean;
}

export interface OtherChanges {
  /** The new text of each file that changes. */
  changed: Map<string, string>;
  /** The files that name the variable and cannot be changed here, each with the cause. */
  refused: Refusal[];
}

/** Why a file cannot follow the rename; `renameRefusalText` says what the person can do about each. */
export type RefusalCause = 'tag' | 'interlock' | 'fixedPlant' | 'sceneEdit' | 'takenIn' | 'unread' | 'mention';
export interface Refusal {
  path: string;
  cause: RefusalCause;
  /** The plant of 2.0 that binds the variable by its name. */
  plant?: string;
}
type Stop = Omit<Refusal, 'path'>;
/** The text of a file after the rename, or why there is none. */
type Outcome = string | Stop;

type Diagram = 'LD' | 'FBD' | 'SFC';
type Place = { line: number; column: number };

export interface JsonString {
  /** Where the literal is in the text, quotes included. */
  start: number;
  end: number;
  value: string;
  isKey: boolean;
  /** The keys from the root to this string; for a key, to the object that holds it. */
  path: string[];
}

const same = (a: string, b: string): boolean => a.toUpperCase() === b.toUpperCase();
const isDiagram = (language: string): language is Diagram => language === 'LD' || language === 'FBD' || language === 'SFC';
const mentions = (text: string, name: string): boolean => new RegExp(`(^|[^A-Za-z0-9_])${name}($|[^A-Za-z0-9_])`, 'i').test(text);

/** The string literals of a JSON text that parses, with the place of each. */
export function jsonStrings(text: string): JsonString[] {
  const found: JsonString[] = [];
  const stack: Array<{ array: boolean; key: string }> = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}[\],]/g)) {
    const [literal] = match;
    const top = stack[stack.length - 1];
    if (literal === '{') stack.push({ array: false, key: '' });
    else if (literal === '[') stack.push({ array: true, key: '0' });
    else if (literal === '}' || literal === ']') stack.pop();
    else if (literal === ',') {
      if (top?.array) top.key = String(Number(top.key) + 1);
    } else {
      const end = match.index + literal.length;
      const isKey = top !== undefined && !top.array && /^\s*:/.test(text.slice(end));
      const value = JSON.parse(literal) as string;
      const levels = isKey ? stack.slice(0, -1) : stack;
      found.push({ start: match.index, end, value, isKey, path: levels.map((level) => level.key) });
      if (isKey) top.key = value;
    }
  }
  return found;
}

/** `text` with the strings that `change` answers for written anew. */
function rewrite(text: string, change: (string: JsonString) => string | undefined): string {
  let out = '';
  let from = 0;
  for (const string of jsonStrings(text)) {
    const next = change(string);
    if (next === undefined || next === string.value) continue;
    out += text.slice(from, string.start) + JSON.stringify(next);
    from = string.end;
  }
  return out + text.slice(from);
}

/** `text` with the name at each place (1-based) replaced. */
function replaceAt(text: string, places: readonly Place[], from: string, to: string): string {
  const lines = text.split('\n');
  for (const { line, column } of [...places].sort((a, b) => b.line - a.line || b.column - a.column)) {
    const row = lines[line - 1]!;
    lines[line - 1] = row.slice(0, column - 1) + to + row.slice(column - 1 + from.length);
  }
  return lines.join('\n');
}

/** The instruction list with the global renamed, or why it cannot be. `own` holds what hides it. */
function inIL(content: string, own: ReadonlySet<string>, from: string, to: string): Outcome {
  if (own.has(from.toUpperCase())) return content;
  const places: Place[] = [];
  for (const { place, text } of ilOccurrences('', content)) {
    if (!same(text, from)) continue;
    if (place.kind === 'text') places.push(place);
    // `line:<n>` and `operand:<column>`
    else if (place.kind === 'element')
      places.push({ line: Number(place.element.split(':').pop()), column: Number(place.field.split(':').pop()) });
  }
  if (places.length > 0 && own.has(to.toUpperCase())) return { cause: 'takenIn' };
  const next = replaceAt(content, places, from, to);
  // what the reader of the list passes over: comments, texts, members and the parameters of a call are no use of the global
  const code = next.replace(/\(\*[\s\S]*?(\*\)|$)|'[^'\n]*'|;.*|\.\s*\w+|\w+\s*:=/g, ' ');
  return !same(from, to) && mentions(code, from) ? { cause: 'mention' } : next;
}

/** The names a file of Instruction List declares as its own: a VAR_EXTERNAL and a VAR_GLOBAL name the global. */
function ownOfIL(content: string): Set<string> {
  const lines = content.split('\n');
  const own = new Set<string>();
  for (const { role, place, text } of ilOccurrences('', content)) {
    if (role !== 'declaration' || place.kind !== 'text') continue;
    let at = place.line - 1;
    while (at > 0 && !/^\s*VAR/i.test(lines[at]!)) at--;
    if (!/^\s*VAR_(EXTERNAL|GLOBAL)\b/i.test(lines[at]!)) own.add(text.toUpperCase());
  }
  return own;
}

// What holds code in a diagram. The instance of an FBD block is not here: a block without a declaration makes its own.
const CODE_FIELDS = new Set(['variable', 'instance', 'output', 'variableName', 'condition', 'body']);
const CODE_GROUPS = new Set(['parameters', 'outputs', 'operands']);
const holdsCode = ({ isKey, path }: JsonString): boolean =>
  !isKey && (CODE_FIELDS.has(path[path.length - 1] ?? '') || CODE_GROUPS.has(path[path.length - 2] ?? ''));

interface DiagramDocument {
  blocks?: Array<{ instanceName?: unknown; type?: unknown }>;
  steps?: Array<{ id?: unknown; name?: unknown }>;
  actions?: Array<{ type?: unknown }>;
}

/**
 * The diagrams with the global renamed, or why one cannot be. Each becomes a program that declares what the diagram
 * declares and has its code as statements, one after the other, and one index of the project resolves them all.
 */
function inDiagrams(index: ProjectIndex, files: readonly OtherFile[], from: string, to: string): Map<string, Outcome> {
  const results = new Map<string, Outcome>();
  const read: Array<{ file: OtherFile; own: Set<string>; unit: string; source: string; lines: Map<number, number>; il: Set<number> }> = [];
  for (const file of files) {
    const { declared, ok } = diagramOccurrences({ path: file.path, language: file.language as Diagram, content: file.content });
    if (!ok) {
      results.set(file.path, mentions(file.content, from) ? { cause: 'unread' } : file.content);
      continue;
    }
    const document = JSON.parse(file.content) as DiagramDocument;
    const types = new Map([...declared.values()].map(({ name, type }) => [name, type] as const));
    for (const { instanceName, type } of document.blocks ?? [])
      if (typeof instanceName === 'string' && /^\w+$/.test(instanceName) && !declared.has(instanceName.toUpperCase()))
        types.set(instanceName, String(type));
    const own = new Set([...types.keys()].map((name) => name.toUpperCase()));
    if (own.has(from.toUpperCase())) {
      results.set(file.path, file.content);
      continue;
    }
    const unit = `rename:${read.length}`;
    let source = `PROGRAM Renamed_${read.length}\nVAR\n${[...types].map(([name, type]) => `${name} : ${type};`).join('\n')}\nEND_VAR\n`;
    /** The line of the source where the code of each string starts, by the place of the string. */
    const lines = new Map<number, number>();
    const il = new Set<number>();
    let understood = true;
    for (const string of jsonStrings(file.content).filter(holdsCode)) {
      const [group, at] = string.path;
      if (group === 'actions' && document.actions?.[Number(at)]?.type === 'IL') il.add(string.start);
      else if (tokenizeWithErrors(string.value).errors.length > 0) understood &&= !mentions(string.value, from);
      else {
        lines.set(string.start, source.split('\n').length);
        source += `${string.value}\n;\n`;
      }
    }
    if (understood) read.push({ file, own, unit, source: `${source}END_PROGRAM\n`, lines, il });
    else results.set(file.path, { cause: 'unread' });
  }
  if (read.length === 0) return results;
  const resolved = buildProjectIndex([
    ...[...index.files.values()].map(({ path, content }) => ({ path, content })),
    ...read.map(({ unit, source }) => ({ path: unit, content: source })),
  ]);
  for (const { file, own, unit, lines, il } of read) {
    const uses = resolved.files.get(unit)!.references.filter(({ symbol }) => {
      const found = resolved.symbol(symbol);
      return found?.kind === 'global' && same(found.name, from);
    });
    // `Name.T` is how long the step of that name has been active, whatever else has the name
    const steps = (JSON.parse(file.content) as DiagramDocument).steps ?? [];
    const isStep = steps.some(({ id, name }) => same(String(id), from) || same(String(name), from));
    let refused: Stop | undefined = uses.length > 0 && own.has(to.toUpperCase()) ? { cause: 'takenIn' } : undefined;
    const next = rewrite(file.content, ({ start, value }) => {
      if (il.has(start)) {
        const list = inIL(value, own, from, to);
        if (typeof list === 'string') return list;
        refused ??= list;
        return undefined;
      }
      const first = lines.get(start);
      if (first === undefined) return undefined;
      const count = value.split('\n').length;
      const rows = value.split('\n');
      const places = uses
        .map(({ line, column }) => ({ line: line - first + 1, column }))
        .filter(
          ({ line, column }) =>
            line >= 1 && line <= count && !(isStep && /^\s*\.\s*T\b/i.test(rows[line - 1]!.slice(column - 1 + from.length))),
        );
      return replaceAt(value, places, from, to);
    });
    results.set(file.path, refused ?? next);
  }
  return results;
}

export function renameElsewhere(index: ProjectIndex, symbol: IndexedSymbol, newName: string, files: readonly OtherFile[]): OtherChanges {
  const changed = new Map<string, string>();
  const refused: Refusal[] = [];
  const { name } = symbol;
  const owner = index.symbol(symbol.container);
  const isGlobal = symbol.kind === 'global' || symbol.kind === 'external';
  const ofProgram = isGlobal || owner?.kind === 'program';
  // what a function or a method keeps for itself has no name in a diagram, and what a block keeps can only be read through an instance
  const kept = symbol.kind === 'variable' || symbol.kind === 'temp';
  const inFunction = kept && (owner?.kind === 'function' || owner?.kind === 'method');
  const inBlock = kept && owner?.kind === 'functionBlock';

  /** The programs of the other languages, and whether each has a variable of its own with this name. */
  const others = new Map<string, boolean>();
  for (const { path, language, content } of files) {
    const key = name.toUpperCase();
    if (language === 'IL') others.set(ilScope(path, content).program.toUpperCase(), ownOfIL(content).has(key));
    else if (isDiagram(language))
      others.set(programName(path).toUpperCase(), diagramOccurrences({ path, language, content }).declared.has(key));
  }
  const isIn = (program: string): boolean => {
    if (!isGlobal) return owner?.kind === 'program' && same(program, owner.name);
    const declared = index.declaration(program);
    if (declared?.kind !== 'program') return others.get(program.toUpperCase()) === false;
    return !index.membersOfSymbol(declared.id).some((member) => same(member.name, name) && member.kind !== 'external');
  };
  /** `Program.Variable`, or the name of a global alone, with the variable renamed when it is the one. */
  const inPath = (path: string): string | undefined => {
    const [first = '', second] = path.split('.');
    if (second !== undefined)
      return same(second, name) && isIn(first) ? `${first}.${newName}${path.slice(first.length + 1 + name.length)}` : undefined;
    return isGlobal && same(first, name) ? newName : undefined;
  };

  const inJson = ({ path, content }: OtherFile): Outcome => {
    const kind = documentKind(path);
    let document: unknown;
    try {
      document = JSON.parse(content);
    } catch {
      return mentions(content, name) ? { cause: 'unread' } : content;
    }
    if (kind === 'project') {
      // the build puts the tag on the first declaration of that name, whatever declares it; the configuration has its own editor and saving
      const named = jsonStrings(content).find(
        (string) =>
          holdsPath(kind, string) &&
          (string.path[0] === 'communication' ? same(string.value.split('.').pop()!, name) : inPath(string.value) !== undefined),
      );
      return named ? { cause: named.path[0] === 'communication' ? 'tag' : 'interlock' } : content;
    }
    // a scenario on a plant of 2.0 names no signal: the test reads and writes the ones of that plant, by names that are fixed
    const plant = kind === 'scenario' ? (document as { plant?: string } | null)?.plant : undefined;
    const fixed = plant !== undefined && Object.hasOwn(PLANT_SIGNALS, plant) ? PLANT_SIGNALS[plant as keyof typeof PLANT_SIGNALS] : {};
    if (Object.values<string>(fixed).some((signal) => inPath(signal) !== undefined)) return { cause: 'fixedPlant', plant: plant! };
    return rewrite(content, (string) => (kind && holdsPath(kind, string) ? inPath(string.value) : undefined));
  };

  const diagrams = isGlobal
    ? inDiagrams(
        index,
        files.filter((file) => isDiagram(file.language)),
        name,
        newName,
      )
    : undefined;
  const renamed = (file: OtherFile): Outcome => {
    const { path, language, content } = file;
    if (!isDiagram(language) && language !== 'IL') return inJson(file);
    if (isGlobal) return isDiagram(language) ? diagrams!.get(path)! : inIL(content, ownOfIL(content), name, newName);
    if (ofProgram || inFunction) return content;
    // a member of a block, a type or a function: this cannot tell which of the words is it
    if (inBlock && !new RegExp(`\\.\\s*${name}\\b`, 'i').test(content)) return content;
    return mentions(content, name) ? { cause: 'mention' } : content;
  };
  for (const file of files) {
    const next = renamed(file);
    if (typeof next !== 'string') refused.push({ path: file.path, ...next });
    else if (file.locked && next !== file.content) refused.push({ path: file.path, cause: 'sceneEdit' });
    else if (next !== file.content) changed.set(file.path, next);
  }
  return { changed, refused };
}

/** What stops the rename and what the person can do: a sentence for each cause, and the other files that have one of them. */
export function renameRefusalText(refused: readonly Refusal[], name: string, to: string): string {
  const causes = refused.filter(({ cause }, at) => refused.findIndex((other) => other.cause === cause) === at);
  const others = refused.filter((refusal) => !causes.includes(refusal)).map(({ path }) => path);
  return [
    ...causes.map(({ path, cause, plant }) => {
      const values = { file: path, name, to, plant: plant ?? '' };
      return t(`rename.${cause}`, values);
    }),
    ...(others.length > 0 ? [t('rename.more', { files: others.slice(0, 5).join(', ') + (others.length > 5 ? '…' : '') })] : []),
  ].join(' ');
}
