/**
 * The symbols a visual document declares, as the list a variable is bound from (LNG-012).
 *
 * An element is bound to a name that the document declares: its inputs, outputs and local variables. The list is built
 * from the variable tables of the model, so a name that is not there is not offered.
 */

import { getDefaultPorts } from '../models/fbd';
import type { ProjectBlock } from '../models/projectBlocks';
import type { ProjectGlobal } from '../models/projectGlobals';
import { pinTypeProblem } from '../models/pinTypes';
import { t } from '../i18n';
import type { PickerItem } from './picker';

export interface DeclaredVariable {
  name: string;
  type: string;
  address?: string;
}

export interface VariableTables {
  local?: readonly DeclaredVariable[];
  inputs?: readonly DeclaredVariable[];
  outputs?: readonly DeclaredVariable[];
}

export interface DeclaredSymbol extends DeclaredVariable {
  /** `global` and `constant` are the variables of the project (LNG-032): the document does not declare them. */
  section: 'input' | 'output' | 'local' | 'global' | 'constant';
}

/** Every symbol of the tables, inputs first, then outputs, then locals; each section in the order of the file. */
export function declaredSymbols(tables: VariableTables | undefined): DeclaredSymbol[] {
  if (!tables) return [];
  const section = (variables: readonly DeclaredVariable[] | undefined, name: DeclaredSymbol['section']): DeclaredSymbol[] =>
    (variables ?? [])
      .filter((variable) => typeof variable?.name === 'string' && variable.name !== '')
      .map((variable) => ({ ...variable, section: name }));
  return [...section(tables.inputs, 'input'), ...section(tables.outputs, 'output'), ...section(tables.local, 'local')];
}

/** The declared symbols, then the global variables of the project that no declared name hides (LNG-032). */
export function availableSymbols(tables: VariableTables | undefined, globals: readonly ProjectGlobal[] = []): DeclaredSymbol[] {
  const declared = declaredSymbols(tables);
  const names = new Set(declared.map((symbol) => symbol.name.toUpperCase()));
  return [
    ...declared,
    ...globals
      .filter((global) => !names.has(global.name.toUpperCase()))
      .map(({ name, type, constant }): DeclaredSymbol => ({ name, type, section: constant ? 'constant' : 'global' })),
  ];
}

export const isProjectSymbol = (symbol: DeclaredSymbol): boolean => symbol.section === 'global' || symbol.section === 'constant';
/** Whether an element may write the symbol: not an input, and not a constant. */
export const isWritable = (symbol: DeclaredSymbol): boolean => symbol.section !== 'input' && symbol.section !== 'constant';

const SECTION_KEY = {
  input: 'declare.section.inputs',
  output: 'declare.section.outputs',
  local: 'declare.section.local',
  global: 'declare.section.global',
  constant: 'declare.section.constant',
} as const;

/** The types a variable is offered in when the slot takes several: one of each kind, the ones the slot takes. */
const OFFERED_TYPES = ['BOOL', 'INT', 'REAL', 'TIME', 'WORD', 'STRING'];

/** The types a new variable may be declared with for a slot of type `slot`: that type, or for a generic slot the ones it takes. */
export function typesForSlot(slot: string | undefined): string[] {
  if (slot !== undefined && !/^ANY(_|$)/i.test(slot)) return [slot.toUpperCase()];
  return OFFERED_TYPES.filter((type) => pinTypeProblem(type, slot) === undefined);
}

/** The list items for symbols: the name, with its type and section next to it. */
export function symbolItems(symbols: readonly DeclaredSymbol[]): PickerItem[] {
  return symbols.map((symbol) => ({
    id: symbol.name,
    label: symbol.name,
    detail: `${symbol.type} · ${t(SECTION_KEY[symbol.section]).toLowerCase()}${symbol.address ? ` · ${symbol.address}` : ''}`,
    group: isProjectSymbol(symbol) ? t('declare.pick.globals') : t('ld.groupDeclared'),
  }));
}

/** Whether a type name is the type named (the language is not case sensitive). */
export function sameType(first: string | undefined, second: string | undefined): boolean {
  return first !== undefined && second !== undefined && first.toUpperCase() === second.toUpperCase();
}

/** The BOOL outputs of a function block type, from the library or from the project: what `Instance.Q` reads. */
export function boolOutputsOf(type: string, projectBlocks?: readonly ProjectBlock[]): string[] {
  return getDefaultPorts(type, projectBlocks)
    .outputs.filter((port) => sameType(port.type, 'BOOL'))
    .map((port) => port.name);
}
