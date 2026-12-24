/**
 * The other half of a rename (LNG-016): the files of the project that are not Structured Text. A global is named in
 * diagrams and instruction lists, and a variable of a program in the scenarios, the plant map and the tags of
 * `zplc.json`, as `Program.Variable`. What names the variable is changed in the text as written; a file whose own
 * variable has the same name is left alone. A file that names it in a way this cannot change is reported, and the rename
 * is refused with its path: a rename that leaves one use behind breaks the program.
 */

import { tokenizeWithErrors, TokenType } from '@zplc/compiler';
import { diagramOccurrences } from '../refs/diagramText';
import { ilOccurrences } from '../refs/ilText';
import { ilScope, programName } from '../refs/referenceIndex';
import type { IndexedSymbol, ProjectIndex } from './projectIndex';

/** `language` is IL, LD, FBD or SFC; anything else is a JSON document of the project. */
export interface OtherFile {
  path: string;
  language: string;
  content: string;
}

export interface OtherChanges {
  /** The new text of each file that changes. */
  changed: Map<string, string>;
  /** The files that name the variable and cannot be changed here. */
  refused: string[];
}

type Diagram = 'LD' | 'FBD' | 'SFC';

interface JsonString {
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
function jsonStrings(text: string): JsonString[] {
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
function replaceAt(text: string, places: ReadonlyArray<{ line: number; column: number }>, from: string, to: string): string {
  const lines = text.split('\n');
  for (const { line, column } of [...places].sort((a, b) => b.line - a.line || b.column - a.column)) {
    const row = lines[line - 1]!;
    lines[line - 1] = row.slice(0, column - 1) + to + row.slice(column - 1 + from.length);
  }
  return lines.join('\n');
}

/** `code` with every use of `from` written as `to`; a member after a dot and what is in a string or a comment stay. */
function renameInCode(code: string, from: string, to: string): string {
  const { tokens } = tokenizeWithErrors(code);
  const uses = tokens.filter(
    (token, i) => token.type === TokenType.IDENTIFIER && same(token.value, from) && tokens[i - 1]?.type !== TokenType.DOT,
  );
  return replaceAt(code, uses, from, to);
}

const NAMING_FIELDS = new Set(['variable', 'instance', 'output', 'instanceName', 'variableName', 'condition', 'body']);
const NAMING_GROUPS = new Set(['parameters', 'outputs', 'operands']);

/** The diagram with the global renamed, the same text when it does not name it, or undefined when it cannot be changed. */
function inDiagram(file: OtherFile, language: Diagram, from: string, to: string): string | undefined {
  const read = (content: string) => diagramOccurrences({ path: file.path, language, content });
  const count = (all: ReturnType<typeof read>, name: string): number =>
    all.occurrences.filter((one) => one.place.kind === 'element' && same(one.text, name)).length;
  const before = read(file.content);
  if (!before.ok) return mentions(file.content, from) ? undefined : file.content;
  const uses = before.declared.has(from.toUpperCase()) ? 0 : count(before, from);
  if (uses === 0) return file.content;
  if (before.declared.has(to.toUpperCase())) return undefined;
  const next = rewrite(file.content, ({ value, isKey, path }) =>
    !isKey && (NAMING_FIELDS.has(path[path.length - 1] ?? '') || NAMING_GROUPS.has(path[path.length - 2] ?? ''))
      ? renameInCode(value, from, to)
      : undefined,
  );
  // the reader of the diagram is the judge: every use has the new name
  const after = read(next);
  const renamed = same(from, to) || (count(after, from) === 0 && count(after, to) === count(before, to) + uses);
  return after.ok && renamed ? next : undefined;
}

/** The names a file of Instruction List declares as its own: a VAR_EXTERNAL and a VAR_GLOBAL name the global. */
function ownOfIL(path: string, content: string): Set<string> {
  const lines = content.split('\n');
  const own = new Set<string>();
  for (const { role, place, text } of ilOccurrences(path, content)) {
    if (role !== 'declaration' || place.kind !== 'text') continue;
    let at = place.line - 1;
    while (at > 0 && !/^\s*VAR/i.test(lines[at]!)) at--;
    if (!/^\s*VAR_(EXTERNAL|GLOBAL)\b/i.test(lines[at]!)) own.add(text.toUpperCase());
  }
  return own;
}

function inIL(file: OtherFile, from: string, to: string): string | undefined {
  const own = ownOfIL(file.path, file.content);
  if (own.has(from.toUpperCase())) return file.content;
  const places: Array<{ line: number; column: number }> = [];
  for (const { place, text } of ilOccurrences(file.path, file.content)) {
    if (!same(text, from)) continue;
    if (place.kind === 'text') places.push(place);
    // `line:<n>` and `operand:<column>`
    else if (place.kind === 'element')
      places.push({ line: Number(place.element.split(':').pop()), column: Number(place.field.split(':').pop()) });
  }
  if (places.length > 0 && own.has(to.toUpperCase())) return undefined;
  const next = replaceAt(file.content, places, from, to);
  // what the reader of the list passes over: comments, texts, members and the parameters of a call are no use of the global
  const code = next.replace(/\(\*[\s\S]*?(\*\)|$)|'[^'\n]*'|;.*|\.\s*\w+|\w+\s*:=/g, ' ');
  return !same(from, to) && mentions(code, from) ? undefined : next;
}

/** Where a JSON document of the project holds the path of a variable, and not a label that may read the same. */
function holdsPath({ isKey, path }: JsonString): boolean {
  const last = path[path.length - 1] ?? '';
  if (isKey) return last === 'set' || last === 'condition';
  return last === 'signal' || last === 'point' || last === 'symbol' || path[0] === 'reads' || path[0] === 'drives';
}

export function renameElsewhere(index: ProjectIndex, symbol: IndexedSymbol, newName: string, files: readonly OtherFile[]): OtherChanges {
  const changed = new Map<string, string>();
  const refused: string[] = [];
  const { name } = symbol;
  const owner = index.symbol(symbol.container);
  const isGlobal = symbol.kind === 'global' || symbol.kind === 'external';
  // what a function or a method keeps for itself has no name outside it
  if ((owner?.kind === 'function' || owner?.kind === 'method') && (symbol.kind === 'variable' || symbol.kind === 'temp'))
    return { changed, refused };

  /** The programs of the other languages, and whether each has a variable of its own with this name. */
  const others = new Map<string, boolean>();
  for (const { path, language, content } of files) {
    const key = name.toUpperCase();
    if (language === 'IL') others.set(ilScope(path, content).program.toUpperCase(), ownOfIL(path, content).has(key));
    else if (isDiagram(language))
      others.set(programName(path).toUpperCase(), diagramOccurrences({ path, language, content }).declared.has(key));
  }
  const seesGlobal = (program: string): boolean => {
    const declared = index.declaration(program);
    if (declared?.kind !== 'program') return others.get(program.toUpperCase()) === false;
    return !index.membersOfSymbol(declared.id).some((member) => same(member.name, name) && member.kind !== 'external');
  };
  /** `Program.Variable`, or the name of a global alone, with the variable renamed when it is the one. */
  const inPath = (path: string): string | undefined => {
    const [first = '', second = ''] = path.split('.');
    const bare = (part: string): string => part.replace(/\[.*$/, '');
    if (same(bare(second), name) && (isGlobal ? seesGlobal(first) : same(first, owner!.name)))
      return `${first}.${newName}${path.slice(first.length + 1 + name.length)}`;
    return isGlobal && same(bare(first), name) ? newName + path.slice(name.length) : undefined;
  };

  const ofProgram = isGlobal || owner?.kind === 'program';
  const renamed = (file: OtherFile): string | undefined => {
    const { language, content } = file;
    const untouched = mentions(content, name) ? undefined : content;
    if (isDiagram(language) || language === 'IL') {
      if (isGlobal) return isDiagram(language) ? inDiagram(file, language, name, newName) : inIL(file, name, newName);
      if (ofProgram) return content;
      // a member of a block, a type or a function: this cannot tell which of the words is it. What a block keeps for itself can only be
      // read through an instance
      const inner = owner?.kind === 'functionBlock' && (symbol.kind === 'variable' || symbol.kind === 'temp');
      return inner && !new RegExp(`\\.\\s*${name}\\b`, 'i').test(content) ? content : untouched;
    }
    try {
      JSON.parse(content);
    } catch {
      return untouched;
    }
    if (!ofProgram) {
      const ofInstance = ({ value }: JsonString): boolean =>
        value
          .split(/[.[]/)
          .slice(2)
          .some((part) => same(part, name));
      return owner && jsonStrings(content).some((string) => holdsPath(string) && ofInstance(string)) ? undefined : content;
    }
    const next = rewrite(content, (string) => (holdsPath(string) ? inPath(string.value) : undefined));
    // the configuration has an editor and a saving of its own
    return next !== content && file.path === 'zplc.json' ? undefined : next;
  };
  for (const file of files) {
    const next = renamed(file);
    if (next === undefined) refused.push(file.path);
    else if (next !== file.content) changed.set(file.path, next);
  }
  return { changed, refused };
}
