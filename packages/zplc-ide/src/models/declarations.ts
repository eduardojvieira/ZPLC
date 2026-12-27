/**
 * The variables a visual document declares (LNG-031): one model for the Ladder, FBD and SFC editors.
 *
 * The three documents hold the same tables (`variables.inputs`, `outputs` and `local`). What is here reads and changes
 * them, and finds the variable where the diagram uses it, so that a rename follows and a delete says what it leaves.
 * Whether a declaration is one the build accepts is not decided here: `editors/declare/rules.ts` asks the build.
 */

import { TokenType, tokenizeWithErrors } from '@zplc/compiler';
import type { FBDModel } from './fbd';
import type { LDElement, LDModel } from './ldTypes';
import type { SFCModel } from './sfc';

export type DeclarationSection = 'inputs' | 'outputs' | 'local';
/** The order the table lists them in, which is the order of the picker. */
export const DECLARATION_SECTIONS: readonly DeclarationSection[] = ['inputs', 'outputs', 'local'];

export interface Declaration {
  name: string;
  type: string;
  address?: string;
  initialValue?: unknown;
  comment?: string;
}

/** The place of a declaration in the document: two may have one name in a file written by hand. */
export interface DeclarationPlace {
  section: DeclarationSection;
  index: number;
}

export type VisualDocument =
  { language: 'LD'; model: LDModel } | { language: 'FBD'; model: FBDModel } | { language: 'SFC'; model: SFCModel };
export type VisualLanguage = VisualDocument['language'];
export type VisualModel = VisualDocument['model'];

type Tables = { local: Declaration[]; inputs?: Declaration[]; outputs: Declaration[] };

const tablesOf = (model: VisualModel): Tables => model.variables ?? { local: [], outputs: [] };
const withTables = <M extends VisualModel>(model: M, variables: Tables): M => ({ ...model, variables });

export function declarationsOf(model: VisualModel): Array<DeclarationPlace & { variable: Declaration }> {
  const tables = tablesOf(model);
  return DECLARATION_SECTIONS.flatMap((section) => (tables[section] ?? []).map((variable, index) => ({ section, index, variable })));
}

export function declarationNamed(model: VisualModel, name: string): (DeclarationPlace & { variable: Declaration }) | undefined {
  return declarationsOf(model).find(({ variable }) => variable.name.toUpperCase() === name.toUpperCase());
}

/** A field that holds nothing is not written: the file says only what the person said. */
export function tidy(variable: Declaration): Declaration {
  const next = { ...variable };
  for (const field of ['address', 'initialValue', 'comment'] as const)
    if (next[field] === undefined || next[field] === '') delete next[field];
  return next;
}

export function addDeclaration<M extends VisualModel>(model: M, section: DeclarationSection, variable: Declaration): M {
  const tables = tablesOf(model);
  return withTables(model, { ...tables, [section]: [...(tables[section] ?? []), tidy(variable)] });
}

export function removeDeclaration<M extends VisualModel>(model: M, place: DeclarationPlace): M {
  const tables = tablesOf(model);
  return withTables(model, { ...tables, [place.section]: (tables[place.section] ?? []).filter((_, index) => index !== place.index) });
}

/** The declaration in its place, or at the end of another section when it moves to one. Its uses are not touched: see `renameUses`. */
export function replaceDeclaration<M extends VisualModel>(
  model: M,
  place: DeclarationPlace,
  section: DeclarationSection,
  variable: Declaration,
): M {
  if (section !== place.section) return addDeclaration(removeDeclaration(model, place), section, variable);
  const tables = tablesOf(model);
  return withTables(model, {
    ...tables,
    [section]: (tables[section] ?? []).map((existing, index) => (index === place.index ? tidy(variable) : existing)),
  });
}

/**
 * `text`, an expression or statements of Structured Text, with the variable `from` named `to`, and how often it was there. A
 * member (`Pump.from`), the name of an argument (`Timer(from := 1)`), a string and a comment are not the variable.
 */
export function renameInText(text: string, from: string, to: string): { text: string; count: number } {
  const wanted = from.toUpperCase();
  if (!text.toUpperCase().includes(wanted)) return { text, count: 0 };
  const { tokens } = tokenizeWithErrors(text);
  const lines = text.split('\n');
  const found: Array<{ line: number; column: number }> = [];
  let depth = 0;
  tokens.forEach((token, index) => {
    if (token.type === TokenType.LPAREN) depth += 1;
    else if (token.type === TokenType.RPAREN) depth -= 1;
    if (token.type !== TokenType.IDENTIFIER || token.value.toUpperCase() !== wanted) return;
    if (tokens[index - 1]?.type === TokenType.DOT) return;
    const next = tokens[index + 1]?.type;
    if (depth > 0 && (next === TokenType.ASSIGN || next === TokenType.OUTPUT_ASSIGN)) return;
    found.push({ line: token.line, column: token.column });
  });
  for (const { line, column } of found.reverse()) {
    const row = lines[line - 1]!;
    lines[line - 1] = row.slice(0, column - 1) + to + row.slice(column - 1 + from.length);
  }
  return { text: lines.join('\n'), count: found.length };
}

/** The document with every text of the diagram that may name a variable passed through `each`. Comments and ids are not such texts. */
function mapReferences(document: VisualDocument, each: (text: string) => string): VisualModel {
  const map = (text: string | undefined) => (text === undefined ? undefined : each(text));
  const record = (values: Record<string, string>) =>
    Object.fromEntries(Object.entries(values).map(([pin, value]) => [pin, value === 'CONNECTED' ? value : each(value)]));
  switch (document.language) {
    case 'LD': {
      const element = (item: LDElement): LDElement => ({
        ...item,
        ...(item.variable === undefined ? {} : { variable: map(item.variable) }),
        ...(item.instance === undefined ? {} : { instance: map(item.instance) }),
        ...(item.operands === undefined ? {} : { operands: item.operands.map(each) }),
        ...(item.output === undefined ? {} : { output: map(item.output) }),
        ...(item.parameters === undefined ? {} : { parameters: record(item.parameters) }),
        ...(item.outputs === undefined ? {} : { outputs: record(item.outputs) }),
      });
      return {
        ...document.model,
        rungs: document.model.rungs.map((rung) => ({
          ...rung,
          ...(rung.grid === undefined
            ? {}
            : { grid: rung.grid.map((row) => row.map((cell) => (cell.element ? { ...cell, element: element(cell.element) } : cell))) }),
          ...(rung.elements === undefined ? {} : { elements: rung.elements.map(element) }),
        })),
      };
    }
    case 'FBD':
      return {
        ...document.model,
        blocks: document.model.blocks.map((block) => ({
          ...block,
          ...(block.variableName === undefined ? {} : { variableName: map(block.variableName) }),
          ...(block.instanceName === undefined ? {} : { instanceName: map(block.instanceName) }),
        })),
      };
    case 'SFC':
      return {
        ...document.model,
        transitions: document.model.transitions.map((transition) => ({ ...transition, condition: each(transition.condition) })),
        ...(document.model.actions === undefined
          ? {}
          : { actions: document.model.actions.map((action) => ({ ...action, body: each(action.body) })) }),
      };
  }
}

/** The document with the uses of `from` in the diagram named `to`. The declaration itself is not touched. */
export function renameUses(document: VisualDocument, from: string, to: string): VisualModel {
  return mapReferences(document, (text) => renameInText(text, from, to).text);
}

/** How many times the diagram uses the variable. */
export function countUses(document: VisualDocument, name: string): number {
  let count = 0;
  mapReferences(document, (text) => {
    count += renameInText(text, name, name).count;
    return text;
  });
  return count;
}

/** An FBD block holds a copy of the type and the address of its variable, which the canvas shows: it follows the declaration. */
function showDeclaration(document: VisualDocument, variable: Declaration): VisualModel {
  if (document.language !== 'FBD') return document.model;
  const values = new Set(['variable', 'input', 'output']);
  return {
    ...document.model,
    blocks: document.model.blocks.map((block) =>
      values.has(block.type) && block.variableName?.toUpperCase() === variable.name.toUpperCase()
        ? { ...block, dataType: variable.type, address: variable.address }
        : block,
    ),
  };
}

const withModel = (document: VisualDocument, model: VisualModel): VisualDocument => ({ ...document, model }) as VisualDocument;

/**
 * The document after a declaration is added (no `place`) or changed in its place: a new name follows into the diagram, and so
 * do the type and the address that a block shows.
 */
export function declare(
  document: VisualDocument,
  place: DeclarationPlace | undefined,
  section: DeclarationSection,
  variable: Declaration,
): VisualModel {
  const before = place && tablesOf(document.model)[place.section]?.[place.index];
  const declared = place ? replaceDeclaration(document.model, place, section, variable) : addDeclaration(document.model, section, variable);
  const renamed =
    before && before.name !== variable.name ? renameUses(withModel(document, declared), before.name, variable.name) : declared;
  return showDeclaration(withModel(document, renamed), tidy(variable));
}
