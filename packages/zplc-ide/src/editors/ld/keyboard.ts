/**
 * Editing a ladder diagram from the keyboard (LNG-012), as commands on the document.
 *
 * The editor keeps a cursor, a cell of a rung. A key of the table (`../keymap.ts`) is a command: it takes the document
 * and the cursor and gives back the document, the cursor, what to say, and what to ask the user when the command needs
 * a choice (the element to insert, the variable to bind). Nothing here draws or reads the screen, so the whole of
 * keyboard authoring is exercised by tests that press keys on a model. A command that changes the document is one
 * gesture of the history (LNG-010): the editor commits its result once.
 */

import {
  addRow,
  convertToGridRung,
  createBranch,
  createEmptyRung,
  createNestedBranch,
  DEFAULT_GRID_CONFIG,
  getBranchesAtCell,
  isCoil,
  isContact,
  isFunctionBlock,
  isGridBasedRung,
  normalizeGridRung,
  placeElement,
  removeBranch,
  removeElementAt,
  type LDBranch,
  type LDElement,
  type LDModel,
  type LDRung,
} from '../../models/ld';
import { ldElementKind, ldFunctionLabel, LD_MODBUS_HELPERS } from '../../models/ldSupport';
import { addDeclaration } from '../../models/declarations';
import { getDefaultPorts } from '../../models/fbd';
import type { ProjectBlock } from '../../models/projectBlocks';
import type { ProjectGlobal } from '../../models/projectGlobals';
import type { PickerItem } from '../picker';
import { orderPaths } from './pathOrder';
import {
  availableSymbols,
  boolOutputsOf,
  isProjectSymbol,
  isWritable,
  sameType,
  symbolItems,
  typesForSlot,
  type DeclaredSymbol,
} from '../symbols';
import { NO_LD_SELECTION, type LDSelection } from './graphModel';
import {
  emptyFunction,
  functionPins,
  functionSlots,
  maxOperandInputs,
  slotValue,
  takesMoreOperands,
  withOperandAdded,
  withOperandRemoved,
  withSlot,
} from './ldFunctions';
import { t } from '../../i18n';

/** A cell of a rung: the place the keys act on. */
export interface LDCursor {
  rungId: string;
  row: number;
  col: number;
}

/** What the palette inserts: the face of a toolbox item. */
export interface LDInsert {
  type: string;
  fbType?: string;
  /** The IEC function of a function box (LNG-028). */
  functionName?: string;
  category: 'contact' | 'coil' | 'function_block' | 'function' | 'structure';
}

/** What the editor has to ask the user after a command, and then run another command with the answer. */
export type LDPrompt =
  | { kind: 'palette' }
  | { kind: 'bind'; elementId: string; /** A function box has several: its operands in pin order, then its output. */ slot?: number }
  | { kind: 'comment'; rungId: string }
  | { kind: 'select'; rungId: string; elementId: string };

export interface LDOutcome {
  model: LDModel;
  cursor: LDCursor | null;
  /** The document changed: the editor commits it as one gesture, with `selection` as what is selected after it. */
  changed: boolean;
  selection?: LDSelection;
  prompt?: LDPrompt;
  /** What the editor announces: where the cursor is, what was done, or why it was not. */
  say: string;
  refused?: boolean;
}

export interface LDArgument {
  insert?: LDInsert;
  /** The name chosen from the list of declared symbols (or typed, where the list allows it). */
  variable?: string;
  /** The type `variable` is declared with, as a local variable, before it is bound (LNG-032). */
  declare?: string;
  /** The operand (or, after the last pin, the output) of a function box that `variable` is for. */
  slot?: number;
}

/** The commands of the table that act on the document or the cursor; the editor itself runs the others. */
export const LD_MODEL_COMMANDS: readonly string[] = [
  'cursorLeft',
  'cursorRight',
  'cursorUp',
  'cursorDown',
  'rowStart',
  'rowEnd',
  'previousRung',
  'nextRung',
  'firstRung',
  'lastRung',
  'insertContact',
  'insertContactNC',
  'insertContactP',
  'insertCoil',
  'insertCoilSet',
  'insertCoilReset',
  'insertBranch',
  'openPalette',
  'activate',
  'bindVariable',
  'editComment',
  'insertElement',
  'moveElementLeft',
  'moveElementRight',
  'moveElementUp',
  'moveElementDown',
  'addRung',
  'moveRungUp',
  'moveRungDown',
  'widenBranch',
  'narrowBranch',
  'removeBranch',
  'deleteElement',
  'deleteRung',
];

/**
 * The commands of a box that takes more inputs (MUX, LNG-030): they add an input after the last or remove the last, never below the
 * inputs the function requires. The slot editor of the box runs them too; they are not keys of the table.
 */
export const LD_OPERAND_COMMANDS: readonly string[] = ['addOperand', 'removeOperand'];

/** The commands of the table that the editor runs because they need the screen: the clipboard, the breakpoint, the list. */
export const LD_EDITOR_COMMANDS: readonly string[] = [
  'copyRung',
  'pasteRung',
  'toggleBreakpoint',
  'showVariables',
  'showCommands',
  'clearSelection',
  'fitView',
];

const QUICK_INSERT: Record<string, LDInsert> = {
  insertContact: { type: 'contact_no', category: 'contact' },
  insertContactNC: { type: 'contact_nc', category: 'contact' },
  insertContactP: { type: 'contact_p', category: 'contact' },
  insertCoil: { type: 'coil', category: 'coil' },
  insertCoilSet: { type: 'coil_set', category: 'coil' },
  insertCoilReset: { type: 'coil_reset', category: 'coil' },
  insertBranch: { type: 'branch', category: 'structure' },
};

// ---------------------------------------------------------------------------
// The grid as the commands see it
// ---------------------------------------------------------------------------

/** The rung as a grid of the size its configuration says, whatever form the file had it in. */
function asGrid(rung: LDRung): LDRung {
  return normalizeGridRung(isGridBasedRung(rung) ? rung : convertToGridRung(rung));
}

interface Place {
  rung: LDRung;
  index: number;
  row: number;
  col: number;
  rows: number;
  cols: number;
}

/** Where a cursor is in a document: its rung as a grid, and the row and column kept inside it. */
function placeOf(model: LDModel, cursor: LDCursor | null): Place | null {
  if (model.rungs.length === 0) return null;
  const found = cursor ? model.rungs.findIndex((rung) => rung.id === cursor.rungId) : -1;
  const index = found < 0 ? 0 : found;
  const rung = asGrid(model.rungs[index]!);
  const rows = Math.max(1, rung.grid?.length ?? 1);
  const cols = Math.max(1, rung.gridConfig?.cols ?? DEFAULT_GRID_CONFIG.cols);
  const row = found < 0 || !cursor ? 0 : Math.min(Math.max(0, cursor.row), rows - 1);
  const col = found < 0 || !cursor ? 0 : Math.min(Math.max(0, cursor.col), cols - 1);
  return { rung, index, row, col, rows, cols };
}

const cursorAt = (place: Place): LDCursor => ({ rungId: place.rung.id, row: place.row, col: place.col });
const elementAt = (place: Place): LDElement | null => place.rung.grid?.[place.row]?.[place.col]?.element ?? null;

function withRung(model: LDModel, rung: LDRung): LDModel {
  return { ...model, rungs: model.rungs.map((candidate) => (candidate.id === rung.id ? rung : candidate)) };
}

const renumber = (rungs: readonly LDRung[]): LDRung[] => rungs.map((rung, index) => ({ ...rung, number: index + 1 }));

function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((id) => id.toLowerCase()));
  let suffix = 1;
  while (used.has(`${base}_${suffix}`.toLowerCase())) suffix += 1;
  return `${base}_${suffix}`;
}

function elementName(element: LDElement): string {
  const kind = ldElementKind(element.type);
  if (element.type === 'function') return `${kind} ${ldFunctionLabel(element)}`;
  const name = isFunctionBlock(element.type) ? [element.fbType, element.instance].filter(Boolean).join(' ') : element.variable;
  return name ? `${kind} ${name}` : kind;
}

/** What is said of a cursor: where it is, and what is in the cell. */
export function describeCursor(model: LDModel, cursor: LDCursor | null): string {
  const place = placeOf(model, cursor);
  if (!place) return t('ld.noRungs');
  const element = elementAt(place);
  return t('ld.cell', {
    rung: place.rung.number,
    row: place.row + 1,
    col: place.col + 1,
    what: element ? elementName(element) : t('ld.emptyCell'),
  });
}

const refuse = (model: LDModel, cursor: LDCursor | null, say: string): LDOutcome => ({ model, cursor, changed: false, say, refused: true });
/** The element of a cell, if any. */
export function elementIn(model: LDModel, cursor: LDCursor): LDElement | null {
  const place = model.rungs.some((rung) => rung.id === cursor.rungId) ? placeOf(model, cursor) : null;
  return place && elementAt(place);
}
/** The cursor in a cell, whose element is the selected one: a diagram never shows one element under the cursor and another selected. */
const moved = (model: LDModel, cursor: LDCursor | null): LDOutcome => ({
  model,
  cursor,
  changed: false,
  ...(cursor ? { selection: { rungId: cursor.rungId, elementId: elementIn(model, cursor)?.id ?? null } } : {}),
  say: describeCursor(model, cursor),
});

// ---------------------------------------------------------------------------
// Moving
// ---------------------------------------------------------------------------

type Motion =
  'cursorLeft' | 'cursorRight' | 'cursorUp' | 'cursorDown' | 'rowStart' | 'rowEnd' | 'previousRung' | 'nextRung' | 'firstRung' | 'lastRung';

/** The cursor after a motion. The edges stop it; the rungs above and below are the next cells up and down. */
export function moveCursor(model: LDModel, cursor: LDCursor | null, motion: Motion): LDCursor | null {
  const place = placeOf(model, cursor);
  if (!place) return null;
  const dims = (index: number) => {
    const rung = asGrid(model.rungs[index]!);
    return { id: rung.id, rows: Math.max(1, rung.grid?.length ?? 1), cols: Math.max(1, rung.gridConfig?.cols ?? DEFAULT_GRID_CONFIG.cols) };
  };
  const clampCol = (col: number, cols: number) => Math.min(col, cols - 1);
  switch (motion) {
    case 'cursorLeft':
      return { ...cursorAt(place), col: Math.max(0, place.col - 1) };
    case 'cursorRight':
      return { ...cursorAt(place), col: Math.min(place.cols - 1, place.col + 1) };
    case 'cursorUp': {
      if (place.row > 0) return { ...cursorAt(place), row: place.row - 1 };
      if (place.index === 0) return cursorAt(place);
      const above = dims(place.index - 1);
      return { rungId: above.id, row: above.rows - 1, col: clampCol(place.col, above.cols) };
    }
    case 'cursorDown': {
      if (place.row < place.rows - 1) return { ...cursorAt(place), row: place.row + 1 };
      if (place.index >= model.rungs.length - 1) return cursorAt(place);
      const below = dims(place.index + 1);
      return { rungId: below.id, row: 0, col: clampCol(place.col, below.cols) };
    }
    case 'rowStart':
      return { ...cursorAt(place), col: 0 };
    case 'rowEnd':
      return { ...cursorAt(place), col: place.cols - 1 };
    case 'previousRung': {
      if (place.index === 0) return cursorAt(place);
      const above = dims(place.index - 1);
      return { rungId: above.id, row: 0, col: clampCol(place.col, above.cols) };
    }
    case 'nextRung': {
      if (place.index >= model.rungs.length - 1) return cursorAt(place);
      const below = dims(place.index + 1);
      return { rungId: below.id, row: 0, col: clampCol(place.col, below.cols) };
    }
    case 'firstRung':
      return { rungId: dims(0).id, row: 0, col: 0 };
    case 'lastRung': {
      const last = dims(model.rungs.length - 1);
      return { rungId: last.id, row: last.rows - 1, col: last.cols - 1 };
    }
  }
}

// ---------------------------------------------------------------------------
// Structure shared with the mouse
// ---------------------------------------------------------------------------

/** The branches a cell is on, from the narrowest: the first is the innermost one. */
const branchesAround = (rung: LDRung, row: number, col: number): LDBranch[] =>
  getBranchesAtCell(rung, row, col).sort((first, second) => first.endCol - first.startCol - (second.endCol - second.startCol));

/** Whether power can reach a cell: the main row is wired whole, the others only inside a branch. */
const onWire = (rung: LDRung, row: number, col: number): boolean => row === 0 || getBranchesAtCell(rung, row, col).length > 0;

/** Whether two branches share columns and neither is inside the other: a rung like that has no meaning and does not build. */
function branchesOverlap(rung: LDRung): boolean {
  const branches = rung.branches ?? [];
  const inside = (branch: LDBranch, outer: LDBranch): boolean => {
    const parent = branches.find((other) => other.id === branch.parentBranchId);
    return parent !== undefined && (parent === outer || inside(parent, outer));
  };
  return branches.some((a, index) =>
    branches.slice(index + 1).some((b) => a.startCol <= b.endCol && b.startCol <= a.endCol && !inside(a, b) && !inside(b, a)),
  );
}

/**
 * The rung with a parallel branch at a cell, on a new row. On an element the branch goes around it, joined on both sides; one that
 * already goes around it gets one more path. On an empty cell it starts there and ends before the last element of the row (or two
 * columns on). A branch inside another is nested in it. The mouse and the toolbox do the same.
 */
export function addBranchAt(rung: LDRung, row: number, col: number): LDRung {
  const grid = rung.grid ?? [];
  const cols = rung.gridConfig?.cols ?? DEFAULT_GRID_CONFIG.cols;
  const outer = branchesAround(rung, row, col)[0];
  if (grid[row]?.[col]?.element) {
    if (!outer) return createBranch(rung, col, col, row);
    if (outer.startCol < outer.endCol) return createNestedBranch(rung, outer.id, col, col, row);
    const wired = addRow(rung);
    return normalizeGridRung({
      ...wired,
      branches: (wired.branches ?? []).map((branch) => (branch === outer ? { ...branch, rows: [...branch.rows, grid.length] } : branch)),
    });
  }
  let endCol = cols - 2;
  for (let c = cols - 1; c > col; c--) {
    if (grid[row]?.[c]?.element) {
      endCol = c - 1;
      break;
    }
  }
  if (endCol <= col) endCol = Math.min(col + 2, cols - 1);
  if (outer) return createNestedBranch(rung, outer.id, col, Math.min(endCol, outer.endCol), row);
  return createBranch(rung, col, endCol, row);
}

/**
 * The element a toolbox item makes, with an id the rung does not use and, for a function block, a name for its
 * instance that the document does not use; the instance is declared as a local variable of its type. The drop of an
 * item of the toolbox makes its element the same way.
 */
export function newElement(
  model: LDModel,
  item: LDInsert,
  row: number,
  col: number,
): { element: LDElement; declare?: { name: string; type: string } } {
  const taken = model.rungs.flatMap(
    (rung) =>
      asGrid(rung)
        .grid?.flat()
        .flatMap((cell) => (cell.element ? [cell.element.id] : [])) ?? [],
  );
  const id = uniqueId(item.type === 'function_block' ? `fb_${(item.fbType ?? 'block').toLowerCase()}` : item.type, taken);
  if (item.type === 'function' && item.functionName)
    return { element: { id, type: 'function', ...emptyFunction(item.functionName), row, col } };
  if (item.type !== 'function_block' || !item.fbType) return { element: { id, type: item.type as LDElement['type'], row, col } };
  if (LD_MODBUS_HELPERS.has(item.fbType)) return { element: { id, type: 'function_block', fbType: item.fbType, row, col } };
  const names = [...model.variables.local, ...(model.variables.inputs ?? []), ...model.variables.outputs].map((variable) => variable.name);
  const instance = uniqueId(item.fbType, names);
  return {
    element: { id, type: 'function_block', fbType: item.fbType, instance, row, col },
    declare: { name: instance, type: item.fbType },
  };
}

// ---------------------------------------------------------------------------
// Binding
// ---------------------------------------------------------------------------

/**
 * What an element can be bound to, from the declared symbols: a contact reads a BOOL variable or a BOOL output of a
 * declared function block (`Delay.Q`); a coil writes a BOOL variable that is not an input; a function block is one of
 * the declared variables of its type. The global variables of the project are offered with them. `free` says whether a name that
 * is not in the list may be typed, and `declare` the types it may be declared with (LNG-032).
 */
export function bindingChoices(
  model: LDModel,
  element: LDElement,
  projectBlocks?: readonly ProjectBlock[],
  slot = 0,
  globals: readonly ProjectGlobal[] = [],
): { items: PickerItem[]; free: boolean; title: string; declare: string[] } {
  const symbols = availableSymbols(model.variables, globals);
  if (element.type === 'function') {
    // an operand is a declared symbol or a typed literal; the result goes to a variable that is not an input
    const pins = functionPins(element);
    const output = slot >= pins.length;
    return {
      items: symbolItems(output ? symbols.filter(isWritable) : symbols),
      free: true,
      declare: typesForSlot(slotType(element, slot, symbols)),
      title: output
        ? t('ld.bindResult', { name: element.functionName ?? '' })
        : t('ld.bindOperand', { pin: pins[slot] ?? '', name: element.functionName ?? '' }),
    };
  }
  if (isFunctionBlock(element.type)) {
    // the instance of a block in a rung is a variable of the document
    const own = symbols.filter((symbol) => sameType(symbol.type, element.fbType) && !isProjectSymbol(symbol));
    return {
      items: symbolItems(own),
      free: false,
      declare: [],
      title: t('ld.instanceOf', { type: element.fbType ?? t('ld.fallbackBlock') }),
    };
  }
  const bools = symbols.filter((symbol) => sameType(symbol.type, 'BOOL'));
  if (isContact(element.type)) {
    const members: PickerItem[] = symbols.flatMap((symbol) =>
      boolOutputsOf(symbol.type, projectBlocks).map((member) => ({
        id: `${symbol.name}.${member}`,
        label: `${symbol.name}.${member}`,
        detail: t('ld.outputOf', { type: symbol.type }),
        group: t('ld.groupDeclared'),
      })),
    );
    return { items: [...symbolItems(bools), ...members], free: true, declare: ['BOOL'], title: t('ld.contactReads') };
  }
  return { items: symbolItems(bools.filter(isWritable)), free: true, declare: ['BOOL'], title: t('ld.coilWrites') };
}

/** The type of a slot of a function box: the one of the pin, and for a generic pin the one of an operand that is already bound. */
function slotType(element: LDElement, slot: number, symbols: readonly DeclaredSymbol[]): string | undefined {
  const ports = getDefaultPorts(element.functionName ?? '');
  const port = slot >= functionPins(element).length ? ports.outputs[0] : (ports.inputs[slot] ?? ports.inputs.at(-1));
  if (port && !/^ANY(_|$)/i.test(port.type)) return port.type;
  const generic = (element.operands ?? []).filter((_, index) =>
    /^ANY(_|$)/i.test((ports.inputs[index] ?? ports.inputs.at(-1))?.type ?? 'ANY'),
  );
  return (
    generic.flatMap((operand) => symbols.find((symbol) => symbol.name.toUpperCase() === operand.toUpperCase())?.type ?? [])[0] ?? port?.type
  );
}

// ---------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------

/**
 * The commands that delete, move or change what is in a cell. They act only on a cell the cursor is on, which the user
 * can see: with no cursor placed they do not fall back on the first cell, which would be one the user did not choose.
 */
const NEEDS_CURSOR: ReadonlySet<string> = new Set([
  'deleteElement',
  'deleteRung',
  'moveElementLeft',
  'moveElementRight',
  'moveElementUp',
  'moveElementDown',
  'moveRungUp',
  'moveRungDown',
  'bindVariable',
  'widenBranch',
  'narrowBranch',
  'removeBranch',
  'addOperand',
  'removeOperand',
]);

/** The ones that act on the element of the cell: the editor runs them only when that element is shown as selected. */
export const ON_ELEMENT: ReadonlySet<string> = new Set([
  'deleteElement',
  'moveElementLeft',
  'moveElementRight',
  'moveElementUp',
  'moveElementDown',
  'bindVariable',
  'addOperand',
  'removeOperand',
]);

/** Runs one command of the table. Unknown ids and refusals leave the document and the cursor as they were. */
export function runLDCommand(model: LDModel, given: LDCursor | null, command: string, argument: LDArgument = {}): LDOutcome {
  // a cursor on a rung that is gone (deleted, or the file changed) is no cursor: it would act on a cell nobody sees
  const cursor = given !== null && model.rungs.some((rung) => rung.id === given.rungId) ? given : null;
  if (cursor === null && NEEDS_CURSOR.has(command)) {
    return refuse(model, cursor, t('ld.refuse.noCursor'));
  }
  switch (command) {
    case 'cursorLeft':
    case 'cursorRight':
    case 'cursorUp':
    case 'cursorDown':
    case 'rowStart':
    case 'rowEnd':
    case 'previousRung':
    case 'nextRung':
    case 'firstRung':
    case 'lastRung':
      return moved(model, moveCursor(model, cursor, command));
    case 'insertContact':
    case 'insertContactNC':
    case 'insertContactP':
    case 'insertCoil':
    case 'insertCoilSet':
    case 'insertCoilReset':
    case 'insertBranch':
      return insertAt(model, cursor, QUICK_INSERT[command]!);
    case 'insertElement':
      return argument.insert ? insertAt(model, cursor, argument.insert) : refuse(model, cursor, t('ld.refuse.chooseElement'));
    case 'openPalette':
      return placeOf(model, cursor)
        ? {
            model,
            cursor: cursor ?? cursorAt(placeOf(model, cursor)!),
            changed: false,
            prompt: { kind: 'palette' },
            say: t('keyboard.palette.element'),
          }
        : refuse(model, cursor, describeCursor(model, cursor));
    case 'activate': {
      const place = placeOf(model, cursor);
      if (!place) return refuse(model, cursor, describeCursor(model, cursor));
      const element = elementAt(place);
      if (!element)
        return { model, cursor: cursorAt(place), changed: false, prompt: { kind: 'palette' }, say: t('keyboard.palette.element') };
      return {
        model,
        cursor: cursorAt(place),
        changed: false,
        prompt: { kind: 'select', rungId: place.rung.id, elementId: element.id },
        selection: { rungId: place.rung.id, elementId: element.id },
        say: t('ld.selected', { name: elementName(element) }),
      };
    }
    case 'bindVariable':
      return argument.variable === undefined
        ? askBinding(model, cursor)
        : bindAt(
            argument.declare === undefined ? model : addDeclaration(model, 'local', { name: argument.variable, type: argument.declare }),
            cursor,
            argument.variable,
            argument.slot,
          );
    case 'editComment': {
      const place = placeOf(model, cursor);
      return place
        ? {
            model,
            cursor: cursorAt(place),
            changed: false,
            prompt: { kind: 'comment', rungId: place.rung.id },
            say: t('ld.commentOfRung', { rung: place.rung.number }),
          }
        : refuse(model, cursor, describeCursor(model, cursor));
    }
    case 'moveElementLeft':
      return moveElement(model, cursor, 0, -1);
    case 'moveElementRight':
      return moveElement(model, cursor, 0, 1);
    case 'moveElementUp':
      return moveElement(model, cursor, -1, 0);
    case 'moveElementDown':
      return moveElement(model, cursor, 1, 0);
    case 'addRung':
      return addRung(model, cursor);
    case 'moveRungUp':
      return moveRung(model, cursor, -1);
    case 'moveRungDown':
      return moveRung(model, cursor, 1);
    case 'widenBranch':
      return resizeBranch(model, cursor, 1);
    case 'narrowBranch':
      return resizeBranch(model, cursor, -1);
    case 'removeBranch':
      return dropBranch(model, cursor);
    case 'deleteElement':
      return deleteElement(model, cursor);
    case 'deleteRung':
      return deleteRung(model, cursor);
    case 'addOperand':
    case 'removeOperand':
      return changeOperands(model, cursor, command === 'addOperand');
    default:
      return refuse(model, cursor, `${command} is not a command of the ladder editor.`);
  }
}

/** One more input on the box under the cursor, or one less, for a function that takes more (MUX). */
function changeOperands(model: LDModel, cursor: LDCursor | null, add: boolean): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const element = elementAt(place);
  const name = element?.functionName ?? '';
  if (!element || element.type !== 'function' || !takesMoreOperands(element))
    return refuse(model, cursor, t('fbd.input.notVariadic', { name: name || t('ld.kind.function') }));
  const changed = add ? withOperandAdded(element) : withOperandRemoved(element);
  if (!changed)
    return refuse(
      model,
      cursor,
      add ? t('fbd.input.atMost', { name, count: maxOperandInputs(element) ?? 0 }) : t('fbd.input.atLeastTwo', { name }),
    );
  const pin = functionPins(add ? changed : element).at(-1)!;
  const rung = placeElement(place.rung, changed, place.row, place.col);
  return {
    model: withRung(model, rung),
    cursor: cursorAt(place),
    changed: true,
    selection: { rungId: rung.id, elementId: changed.id },
    say: t(add ? 'fbd.input.added' : 'fbd.input.removed', { name, pin }),
  };
}

function insertAt(model: LDModel, cursor: LDCursor | null, item: LDInsert): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const here = elementAt(place);
  if (!onWire(place.rung, place.row, place.col)) return refuse(model, cursor, t('ld.refuse.noWire'));
  const at = t('ld.at', { rung: place.rung.number, row: place.row + 1, col: place.col + 1 });
  if (item.category === 'structure') {
    const { rung, rowOf } = orderPaths(addBranchAt(place.rung, place.row, place.col), model.variables);
    if (branchesOverlap(rung)) return refuse(model, cursor, t('ld.refuse.overlap'));
    return {
      model: withRung(model, rung),
      // around an element, what comes next goes on the new row: the cursor is already there
      cursor: { ...cursorAt(place), row: rowOf(here ? place.rows : place.row) },
      changed: true,
      selection: { rungId: rung.id, elementId: null },
      say: here ? t('ld.branchAround', { name: elementName(here), row: rowOf(place.rows) + 1 }) : t('ld.branchStarted', { at }),
    };
  }
  if (here) return refuse(model, cursor, t('ld.refuse.taken', { name: elementName(here) }));
  const { element, declare } = newElement(model, item, place.row, place.col);
  const rung = placeElement(place.rung, element, place.row, place.col);
  const next: LDModel = declare
    ? {
        ...withRung(model, rung),
        variables: { ...model.variables, local: [...model.variables.local, { name: declare.name, type: declare.type }] },
      }
    : withRung(model, rung);
  const bindable = !isFunctionBlock(element.type);
  const slotted = element.type === 'function' && functionSlots(element).length > 0;
  return {
    model: next,
    cursor: cursorAt(place),
    changed: true,
    selection: { rungId: rung.id, elementId: element.id },
    // a contact or a coil is of no use until it is bound: the list of symbols is asked at once
    ...(bindable ? { prompt: { kind: 'bind', elementId: element.id, ...(slotted ? { slot: 0 } : {}) } as LDPrompt } : {}),
    say: t('ld.inserted', {
      name: elementName(element),
      at,
      extra: bindable ? t('ld.chooseVariable') : declare ? t('ld.declared', { name: declare.name, type: declare.type }) : '',
    }),
  };
}

function askBinding(model: LDModel, cursor: LDCursor | null): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const element = elementAt(place);
  if (!element) return refuse(model, cursor, t('ld.refuse.nothingToBind'));
  if (isFunctionBlock(element.type) && element.fbType && LD_MODBUS_HELPERS.has(element.fbType)) {
    return refuse(model, cursor, t('ld.refuse.noInstance', { type: element.fbType }));
  }
  // a function box is asked from its first empty slot, or from the first when it is full
  const first = element.type === 'function' ? functionSlots(element).findIndex((_, index) => slotValue(element, index) === '') : -1;
  return {
    model,
    cursor: cursorAt(place),
    changed: false,
    prompt: { kind: 'bind', elementId: element.id, ...(element.type === 'function' ? { slot: Math.max(0, first) } : {}) },
    say: t('ld.bind', { name: elementName(element) }),
  };
}

function bindAt(model: LDModel, cursor: LDCursor | null, name: string, slot = 0): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const element = elementAt(place);
  if (!element) return refuse(model, cursor, t('ld.refuse.nothingToBind'));
  const text = name.trim();
  if (text === '') return refuse(model, cursor, t('ld.refuse.noName'));
  let bound: LDElement;
  let next: LDPrompt | undefined;
  if (element.type === 'function') {
    if (slot >= functionSlots(element).length) return refuse(model, cursor, t('ld.refuse.noSlot'));
    bound = withSlot(element, slot, text);
    // the next slot is asked at once, so that a box is filled by keys alone
    if (slot + 1 < functionSlots(element).length) next = { kind: 'bind', elementId: bound.id, slot: slot + 1 };
  } else if (isFunctionBlock(element.type)) {
    const declared = model.variables.local.find((variable) => variable.name === text);
    if (!declared || !sameType(declared.type, element.fbType))
      return refuse(model, cursor, t('ld.refuse.notOfType', { name: text, type: element.fbType ?? t('ld.fallbackBlock') }));
    bound = { ...element, instance: text };
  } else if (isContact(element.type) || isCoil(element.type)) {
    bound = { ...element, variable: text };
  } else {
    return refuse(model, cursor, t('ld.refuse.nothingToBind'));
  }
  const rung = placeElement(place.rung, bound, place.row, place.col);
  return {
    model: withRung(model, rung),
    cursor: cursorAt(place),
    changed: true,
    selection: { rungId: rung.id, elementId: bound.id },
    ...(next ? { prompt: next } : {}),
    say: t('ld.bound', { name: elementName(bound) }),
  };
}

function moveElement(model: LDModel, cursor: LDCursor | null, dRow: number, dCol: number): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const element = elementAt(place);
  if (!element) return refuse(model, cursor, t('ld.refuse.nothingToMove'));
  const row = place.row + dRow;
  const col = place.col + dCol;
  if (row < 0 || col < 0 || row >= place.rows || col >= place.cols) return refuse(model, cursor, t('ld.refuse.edge'));
  return moveElementTo(model, cursor, cursorAt(place), { rungId: place.rung.id, row, col });
}

/**
 * Moves the element of a cell to another cell, of its rung or of another one: what a key and a drag both do. The cell says which element:
 * the ids of a file are of one rung, and another rung may use the same ones.
 */
export function moveElementTo(model: LDModel, cursor: LDCursor | null, from: LDCursor, to: LDCursor): LDOutcome {
  const rungAt = (id: string) => model.rungs.find((rung) => rung.id === id);
  const [source, target] = [rungAt(from.rungId), rungAt(to.rungId)];
  const element = source && asGrid(source).grid?.[from.row]?.[from.col]?.element;
  if (!element || !target) return refuse(model, cursor, t('ld.refuse.nothingToMove'));
  if (from.rungId === to.rungId && from.row === to.row && from.col === to.col) return moved(model, to);
  const there = asGrid(target).grid?.[to.row]?.[to.col]?.element;
  if (there) return refuse(model, cursor, t('ld.refuse.taken', { name: elementName(there) }));
  if (!onWire(asGrid(target), to.row, to.col)) return refuse(model, cursor, t('ld.refuse.noWire'));
  const without = withRung(model, removeElementAt(asGrid(source), from.row, from.col));
  const room = asGrid(without.rungs.find((rung) => rung.id === to.rungId)!);
  const taken = (room.grid ?? []).flat().flatMap((cell) => (cell.element ? [cell.element.id] : []));
  const same = (id: string) => id.toLowerCase() === element.id.toLowerCase();
  const id = taken.some(same) ? uniqueId(element.id, taken) : element.id;
  const rung = placeElement(room, { ...element, id }, to.row, to.col);
  return {
    model: withRung(without, rung),
    cursor: to,
    changed: true,
    selection: { rungId: rung.id, elementId: id },
    say: t('ld.moved', { name: elementName(element), row: to.row + 1, col: to.col + 1 }),
  };
}

/** A rung number nobody uses, as the id of a new rung. */
function freshRungId(model: LDModel): string {
  const used = new Set(model.rungs.map((rung) => rung.id.toLowerCase()));
  let number = model.rungs.length + 1;
  while (used.has(`rung_${number}`)) number += 1;
  return `rung_${number}`;
}

/** The document with an empty rung after the one with id `after` (at the end when it is not there). */
export function insertRungAfter(model: LDModel, after: string | null): { model: LDModel; rung: LDRung } {
  const index = after === null ? -1 : model.rungs.findIndex((rung) => rung.id === after);
  const at = index < 0 ? model.rungs.length : index + 1;
  const rung: LDRung = { ...createEmptyRung(at + 1), id: freshRungId(model) };
  return { model: { ...model, rungs: renumber([...model.rungs.slice(0, at), rung, ...model.rungs.slice(at)]) }, rung };
}

function addRung(model: LDModel, cursor: LDCursor | null): LDOutcome {
  const place = placeOf(model, cursor);
  const { model: next, rung } = insertRungAfter(model, place ? place.rung.id : null);
  const added = next.rungs.find((candidate) => candidate.id === rung.id)!;
  return {
    model: next,
    cursor: { rungId: rung.id, row: 0, col: 0 },
    changed: true,
    selection: { rungId: rung.id, elementId: null },
    say: t('ld.rungAdded', { rung: added.number }),
  };
}

function moveRung(model: LDModel, cursor: LDCursor | null, delta: -1 | 1): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const target = place.index + delta;
  if (target < 0 || target >= model.rungs.length) return refuse(model, cursor, t(delta < 0 ? 'ld.refuse.firstRung' : 'ld.refuse.lastRung'));
  const rungs = [...model.rungs];
  [rungs[place.index], rungs[target]] = [rungs[target]!, rungs[place.index]!];
  const next = { ...model, rungs: renumber(rungs) };
  return {
    model: next,
    cursor: cursorAt(place),
    changed: true,
    selection: { rungId: place.rung.id, elementId: null },
    say: t('ld.rungMoved', { from: place.index + 1, to: target + 1 }),
  };
}

const innermostBranch = (place: Place) => branchesAround(place.rung, place.row, place.col)[0];

function resizeBranch(model: LDModel, cursor: LDCursor | null, delta: -1 | 1): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const branch = innermostBranch(place);
  if (!branch) return refuse(model, cursor, t('ld.refuse.noBranch'));
  return endBranchAt(model, cursor, place, branch, branch.endCol + delta);
}

/** The branch dragged by its right edge to a column, under the rules of the keys. */
export function dragBranchEnd(model: LDModel, cursor: LDCursor | null, rungId: string, branchId: string, end: number): LDOutcome {
  const place = placeOf(model, { rungId, row: 0, col: 0 });
  const branch = place?.rung.branches?.find((candidate) => candidate.id === branchId);
  return place && branch ? endBranchAt(model, cursor, place, branch, end) : refuse(model, cursor, t('ld.refuse.noBranch'));
}

function endBranchAt(model: LDModel, cursor: LDCursor | null, place: Place, branch: LDBranch, end: number): LDOutcome {
  if (end > place.cols - 1) return refuse(model, cursor, t('ld.refuse.widest'));
  if (end < branch.startCol) return refuse(model, cursor, t('ld.refuse.narrowest'));
  const parent = place.rung.branches?.find((other) => other.id === branch.parentBranchId);
  if (parent && end > parent.endCol) return refuse(model, cursor, t('ld.refuse.outerBranch'));
  if (end < branch.endCol) {
    const [source, ...rest] = branch.rows;
    const taken = rest
      .filter((row) => row !== source)
      .some((row) => (place.rung.grid?.[row] ?? []).some((cell, col) => col > end && col <= branch.endCol && cell.element));
    if (taken) return refuse(model, cursor, t('ld.refuse.columnTaken'));
    if ((place.rung.branches ?? []).some((other) => other.parentBranchId === branch.id && other.endCol > end))
      return refuse(model, cursor, t('ld.refuse.innerBranch'));
  }
  // a branch that this one now goes around becomes one inside it
  const goesAround = (other: LDBranch) =>
    other.parentBranchId === branch.parentBranchId &&
    other.startCol >= branch.startCol &&
    other.endCol <= end &&
    branch.rows.includes(other.rows[0]!);
  const branches = (place.rung.branches ?? []).map((other) =>
    other.id === branch.id ? { ...other, endCol: end } : goesAround(other) ? { ...other, parentBranchId: branch.id } : other,
  );
  const { rung: normal, rowOf } = orderPaths({ ...place.rung, branches }, model.variables);
  if (branchesOverlap(normal)) return refuse(model, cursor, t('ld.refuse.overlap'));
  return {
    model: withRung(model, normalizeGridRung(normal)),
    cursor: { ...cursorAt(place), row: rowOf(place.row) },
    changed: true,
    selection: { rungId: normal.id, elementId: null },
    say: t('ld.branchSpans', { from: branch.startCol + 1, to: end + 1 }),
  };
}

function dropBranch(model: LDModel, cursor: LDCursor | null): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const branch = innermostBranch(place);
  if (!branch) return refuse(model, cursor, t('ld.refuse.noBranch'));
  const rung = removeBranch(place.rung, branch.id);
  return {
    model: withRung(model, rung),
    // its own rows are gone: the cursor goes to the path the branch started from
    cursor: { ...cursorAt(place), row: Math.min(place.row, branch.rows[0]!) },
    changed: true,
    selection: { rungId: rung.id, elementId: null },
    say: t('ld.branchRemoved', { from: branch.startCol + 1, to: branch.endCol + 1 }),
  };
}

function deleteElement(model: LDModel, cursor: LDCursor | null): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const element = elementAt(place);
  if (!element) return refuse(model, cursor, t('ld.refuse.nothingToDelete'));
  const rung = removeElementAt(place.rung, place.row, place.col);
  return {
    model: withRung(model, rung),
    cursor: cursorAt(place),
    changed: true,
    selection: { rungId: rung.id, elementId: null },
    say: t('ld.elementDeleted', { name: elementName(element) }),
  };
}

function deleteRung(model: LDModel, cursor: LDCursor | null): LDOutcome {
  const place = placeOf(model, cursor);
  if (!place) return refuse(model, cursor, describeCursor(model, cursor));
  const rungs = renumber(model.rungs.filter((rung) => rung.id !== place.rung.id));
  const next = { ...model, rungs };
  const after = rungs[Math.min(place.index, rungs.length - 1)];
  return {
    model: next,
    cursor: after
      ? { rungId: after.id, row: 0, col: Math.min(place.col, Math.max(0, (after.gridConfig?.cols ?? DEFAULT_GRID_CONFIG.cols) - 1)) }
      : null,
    changed: true,
    selection: NO_LD_SELECTION,
    say: t('ld.rungDeleted', { rung: place.rung.number }),
  };
}
