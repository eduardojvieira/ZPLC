/**
 * Editing a function block diagram from the keyboard (LNG-012), as commands on the canvas.
 *
 * The cursor of the editor is the selected block. A key of the table (`../keymap.ts`) is a command: it takes the
 * document's declarations and the nodes and wires of the canvas, and gives back the nodes and wires, what to say, and
 * what to ask the user when the command needs a choice (the block to insert, the symbol to bind, the wire to draw).
 * Nothing here draws or reads the screen, so keyboard authoring is exercised by tests that press keys on a diagram.
 * A command that changes the document is one gesture of the history (LNG-010): the editor commits its result once.
 */

import type { Edge, Node } from '@xyflow/react';
import type { MenuItem } from '../../ui';
import { getDefaultPorts, type FBDModel, type FBDPort } from '../../models/fbd';
import { stdFunction } from '../../catalog/stdFunctions';
import { judgeConnection } from '../../models/pinTypes';
import { fbdNeedsInstance } from '../../transpiler/fbdToST';
import { findProjectBlock, projectPalette, type ProjectBlock, type ProjectSourceFile } from '../../models/projectBlocks';
import type { ProjectGlobal } from '../../models/projectGlobals';
import { FBD_VALUE_BLOCKS, blockGroupLabel, fbdPaletteCategories } from './palette';
import { connectBlocks, edgesToConnections, nodesToBlocks } from './graphModel';
import { getNodeType } from './nodes/nodeType';
import { cursorNode, firstNode, freeId, freePosition, nearestNode, numberedId, selectOnly, type Direction } from '../graphNav';
import type { PickerItem } from '../picker';
import { EXTEND_COMMANDS, extendSelection, isExtendCommand } from '../extendSelection';
import { ARRANGE_COMMANDS, arrangeSelection, isArrangeCommand } from '../arrange';
import type { CanvasCommands } from '../useCanvasKeyboard';
import { declareItems } from '../declare/offer';
import { initialValueText } from '../declare/rules';
import { availableSymbols, isProjectSymbol, sameType, symbolItems, typesForSlot } from '../symbols';
import { t, tn } from '../../i18n';
import { parseConstant } from './constantText';

export { parseConstant };

export interface FBDState {
  nodes: Node[];
  edges: Edge[];
}

export type FBDPrompt =
  | { kind: 'palette' }
  | { kind: 'bind'; blockId: string }
  | { kind: 'connect'; blockId: string }
  | { kind: 'disconnect'; blockId: string }
  | { kind: 'comment'; blockId: string };

export interface FBDOutcome extends FBDState {
  /** The document changed: the editor commits it as one gesture. */
  changed: boolean;
  /** What the editor announces: where the cursor is, what was done, or why it was not. */
  say: string;
  refused?: boolean;
  prompt?: FBDPrompt;
  /** What the prompt lists. */
  choices?: PickerItem[];
  /** The title of the prompt. */
  title?: string;
  /** Whether the prompt takes text that is not in the list. */
  allowFreeText?: boolean;
  /** What the block that is asked about holds now. */
  initial?: string;
  /** The types that a name nobody declared may be declared with (LNG-032). */
  declareTypes?: readonly string[];
  /** A variable the command declares, in the same gesture. */
  declare?: { name: string; type: string };
}

export interface FBDArgument {
  blockType?: string;
  /** Where the block goes; beside the cursor when absent. */
  position?: { x: number; y: number };
  /** The symbol, instance name or constant that answers a bind prompt. */
  name?: string;
  /** The type `name` is declared with, as a local variable, before the block is bound to it. */
  declare?: string;
  /** The id of the wire chosen from a connect prompt. */
  wire?: string;
  /** The id of the wire chosen from a disconnect prompt. */
  edgeId?: string;
  /** The comment that answers a comment prompt. */
  text?: string;
}

/** The commands of the table that act on the canvas; the editor itself runs the others. */
export const FBD_MODEL_COMMANDS: readonly string[] = [
  'focusLeft',
  'focusRight',
  'focusUp',
  'focusDown',
  'focusFirst',
  'insertVariable',
  'insertConstant',
  'openPalette',
  'insertElement',
  'bindVariable',
  'connect',
  'disconnect',
  'editComment',
  'deleteSelection',
  ...ARRANGE_COMMANDS,
  ...EXTEND_COMMANDS,
];

/**
 * The commands of a block that takes more inputs (MUX, LNG-029): its context menu runs them, and the menu opens from the keyboard
 * as every context menu does. They are not keys of the table.
 */
export const FBD_INPUT_COMMANDS: readonly string[] = ['addInput', 'removeInput'];

/** Whether a block of this type takes more inputs, so that `addInput` and `removeInput` apply to it. */
export const fbdTakesMoreInputs = (type: string): boolean => stdFunction(type)?.variadic === true;

/** The commands of the table that the editor runs because they need the screen: the clipboard, the breakpoint, the list. */
export const FBD_EDITOR_COMMANDS: readonly string[] = [
  'copySelection',
  'pasteSelection',
  'toggleBreakpoint',
  'showVariables',
  'showCommands',
  'fitView',
];

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
/** A variable reference: a name, or a member or element of one (`Pump.Run`, `Table[3]`). */
const REFERENCE = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*|\[[^\]]+\])*$/;

const data = (node: Node): Record<string, unknown> => node.data as Record<string, unknown>;
const blockType = (node: Node): string => String(data(node).type ?? '');

/** What a block is called when it is announced or listed. */
export function blockTitle(node: Node): string {
  const own = data(node);
  const name =
    typeof own.variableName === 'string' && own.variableName !== ''
      ? own.variableName
      : typeof own.instanceName === 'string' && own.instanceName !== ''
        ? own.instanceName
        : undefined;
  if (name) return name;
  const type = blockType(node);
  return type === 'constant' && own.value !== undefined
    ? `constant ${typeof own.value === 'string' && own.dataType === 'STRING' ? `'${own.value}'` : String(own.value)}`
    : type;
}

function currentModel(model: FBDModel, state: FBDState): FBDModel {
  return { ...model, blocks: nodesToBlocks(state.nodes), connections: edgesToConnections(state.edges) };
}

const refuse = (state: FBDState, say: string): FBDOutcome => ({ ...state, changed: false, refused: true, say });

// ---------------------------------------------------------------------------
// The palette
// ---------------------------------------------------------------------------

/** The blocks the palette of the editor offers as list items: the project's first, then the catalogue's, then the I/O blocks. */
export function paletteChoices(projectBlocks: readonly ProjectBlock[]): PickerItem[] {
  const items: PickerItem[] = [];
  const seen = new Set<string>();
  const add = (id: string, group: string, detail?: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    items.push({ id, label: id, group, ...(detail ? { detail } : {}) });
  };
  const project = projectPalette(projectBlocks);
  if (project)
    for (const name of project.blocks)
      add(
        name,
        t('fbd.group.project'),
        findProjectBlock(projectBlocks, name)?.kind === 'FUNCTION' ? t('fbd.detail.function') : t('fbd.detail.functionBlock'),
      );
  for (const category of fbdPaletteCategories())
    for (const name of category.blocks) add(name, blockGroupLabel(category.name), blockGroupLabel(category.name));
  for (const name of FBD_VALUE_BLOCKS) add(name, t('fbd.group.io'), name === 'constant' ? t('fbd.detail.value') : t('fbd.detail.variable'));
  return items;
}

/** The node of a new block: its ports are those of its type, and it has an instance name when its type is a function block. */
export function newBlockNode(
  type: string,
  id: string,
  position: { x: number; y: number },
  projectBlocks: readonly ProjectBlock[] | undefined,
  instanceName?: string,
): Node {
  const ports = getDefaultPorts(type, projectBlocks);
  return {
    id,
    type: getNodeType(type),
    position,
    selected: true,
    data: {
      type,
      inputs: ports.inputs,
      outputs: ports.outputs,
      variableName: type.startsWith('COMM_') ? `${type}_TAG` : undefined,
      instanceName,
    },
  };
}

function instanceNames(nodes: readonly Node[]): string[] {
  return nodes.flatMap((node) => (typeof data(node).instanceName === 'string' ? [data(node).instanceName as string] : []));
}

/** The nodes and wires after a block of `type` is put on the canvas, selected, beside the cursor or at `position`. */
export function placeBlock(
  state: FBDState,
  type: string,
  projectBlocks?: readonly ProjectBlock[],
  position?: { x: number; y: number },
): { nodes: Node[]; edges: Edge[]; node: Node } {
  const anchor = cursorNode(state.nodes);
  const id = freeId(
    type.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
    state.nodes.map((node) => node.id),
  );
  // a block of a function block type is an instance the program declares: a timer, a Modbus or MQTT client, a block of the project
  const needsInstance = fbdNeedsInstance(type, projectBlocks);
  const node = newBlockNode(
    type,
    id,
    position ?? freePosition(state.nodes, anchor),
    projectBlocks,
    needsInstance ? numberedId(type, instanceNames(state.nodes)) : undefined,
  );
  return {
    nodes: [...state.nodes.map((existing) => (existing.selected ? { ...existing, selected: false } : existing)), node],
    edges: state.edges.map((edge) => (edge.selected ? { ...edge, selected: false } : edge)),
    node,
  };
}

// ---------------------------------------------------------------------------
// Binding
// ---------------------------------------------------------------------------

type Binding = 'variable' | 'instance' | 'constant' | 'none';

function bindingOf(node: Node): Binding {
  const type = blockType(node);
  if (type === 'constant') return 'constant';
  if (type === 'variable' || type === 'input' || type === 'output') return 'variable';
  if (typeof data(node).instanceName === 'string') return 'instance';
  return 'none';
}

/** The type a variable block has to have for the wires it has: the one of the first pin at the other end that says one. */
function wiredType(
  model: FBDModel,
  state: FBDState,
  node: Node,
  globals: readonly ProjectGlobal[],
  projectBlocks?: readonly ProjectBlock[],
): string | undefined {
  const symbols = availableSymbols(model.variables, globals);
  let generic: string | undefined;
  for (const edge of state.edges) {
    const source = edge.source === node.id;
    if (!source && edge.target !== node.id) continue;
    const other = state.nodes.find((candidate) => candidate.id === (source ? edge.target : edge.source));
    if (!other) continue;
    const name = data(other).variableName;
    const variable = typeof name === 'string' ? symbols.find((symbol) => symbol.name.toUpperCase() === name.toUpperCase()) : undefined;
    const constant = blockType(other) === 'constant' ? (data(other).dataType as string | undefined) : undefined;
    const ports = getDefaultPorts(blockType(other), projectBlocks);
    const handle = source ? edge.targetHandle : edge.sourceHandle;
    const port = (source ? ports.inputs : ports.outputs).find((candidate) => candidate.name === handle)?.type;
    const type = variable?.type ?? constant ?? port;
    if (type && !/^ANY(_|$)/i.test(type)) return type;
    generic ??= type;
  }
  return generic;
}

function askBinding(
  model: FBDModel,
  state: FBDState,
  node: Node,
  globals: readonly ProjectGlobal[],
  projectBlocks?: readonly ProjectBlock[],
): FBDOutcome {
  const binding = bindingOf(node);
  const at = `${blockTitle(node)}`;
  if (binding === 'none')
    return refuse(state, `${blockType(node)} has nothing to bind: it holds neither a variable, an instance nor a value.`);
  const symbols = availableSymbols(model.variables, globals);
  if (binding === 'constant') {
    return {
      ...state,
      changed: false,
      say: t('fbd.constant.say', { at }),
      prompt: { kind: 'bind', blockId: node.id },
      choices: [],
      initial: initialValueText(data(node).value, String(data(node).dataType ?? '')),
      allowFreeText: true,
      title: t('fbd.constant.title'),
    };
  }
  if (binding === 'instance') {
    const own = symbols.filter((symbol) => sameType(symbol.type, blockType(node)) && !isProjectSymbol(symbol));
    return {
      ...state,
      changed: false,
      say: t('fbd.instance.say', { type: blockType(node) }),
      prompt: { kind: 'bind', blockId: node.id },
      choices: symbolItems(own),
      initial: data(node).instanceName as string,
      allowFreeText: true,
      title: t('fbd.instance.title', { type: blockType(node) }),
    };
  }
  return {
    ...state,
    changed: false,
    say: t('fbd.bind.say', { at }),
    prompt: { kind: 'bind', blockId: node.id },
    // an output block writes its variable
    choices: symbolItems(blockType(node) === 'output' ? symbols.filter((symbol) => symbol.section !== 'constant') : symbols),
    initial: data(node).variableName as string | undefined,
    allowFreeText: true,
    declareTypes: typesForSlot(wiredType(model, state, node, globals, projectBlocks)),
    title: t('fbd.bind.title'),
  };
}

function bindTo(
  model: FBDModel,
  state: FBDState,
  node: Node,
  answer: string,
  globals: readonly ProjectGlobal[],
  declare?: string,
): FBDOutcome {
  const text = answer.trim();
  const binding = bindingOf(node);
  const patch = (fields: Record<string, unknown>, say: string): FBDOutcome => ({
    nodes: state.nodes.map((candidate) =>
      candidate.id === node.id ? { ...candidate, data: { ...candidate.data, ...fields } } : candidate,
    ),
    edges: state.edges,
    changed: true,
    say,
  });
  if (binding === 'none') return refuse(state, `${blockType(node)} has nothing to bind.`);
  if (binding === 'constant') {
    const parsed = parseConstant(text);
    if (!parsed)
      return refuse(state, `'${text}' is not a value: write TRUE, FALSE, a number, a time such as T#500ms, or a string in single quotes.`);
    return patch({ value: parsed.value, dataType: parsed.dataType }, `Set the constant to ${text}.`);
  }
  if (binding === 'instance') {
    if (!IDENTIFIER.test(text))
      return refuse(state, `'${text}' is not a name: use letters, digits and underscores, not starting with a digit.`);
    if (
      state.nodes.some(
        (candidate) =>
          candidate.id !== node.id &&
          typeof data(candidate).instanceName === 'string' &&
          (data(candidate).instanceName as string).toLowerCase() === text.toLowerCase(),
      )
    ) {
      return refuse(state, `${text} is already the instance name of another block.`);
    }
    return patch({ instanceName: text }, `Named the instance ${text}.`);
  }
  if (!REFERENCE.test(text)) return refuse(state, `'${text}' is not a variable: use a declared name, or a member such as Pump.Run.`);
  if (declare !== undefined)
    return {
      ...patch({ variableName: text, dataType: declare, address: undefined }, t('declare.done.added', { name: text, type: declare })),
      declare: { name: text, type: declare },
    };
  const declared = availableSymbols(model.variables, globals).find((symbol) => symbol.name === text);
  return patch(
    { variableName: text, dataType: declared?.type, address: declared?.address ?? data(node).address },
    declared
      ? `Bound ${blockType(node)} to ${text}, type ${declared.type}.`
      : `Bound ${blockType(node)} to ${text}, which is not declared in this file.`,
  );
}

// ---------------------------------------------------------------------------
// Wires
// ---------------------------------------------------------------------------

export interface WireChoice extends PickerItem {
  from: { block: string; port: string };
  to: { block: string; port: string };
}

const wireId = (from: { block: string; port: string }, to: { block: string; port: string }): string =>
  JSON.stringify([from.block, from.port, to.block, to.port]);

/**
 * The wires the block can have: each of its outputs to an input of another block that takes it, and each output of
 * another block to an input of it. A wire the pin types refuse, or into an input that has a wire, is not listed (it is
 * what drawing it by hand refuses, with the same reason).
 */
export function wireChoices(model: FBDModel, blockId: string, projectBlocks?: readonly ProjectBlock[]): WireChoice[] {
  const byId = new Map(model.blocks.map((block) => [block.id, block]));
  const self = byId.get(blockId);
  if (!self) return [];
  const portsOf = (id: string) => {
    const block = byId.get(id)!;
    const defaults = getDefaultPorts(block.type, projectBlocks);
    return { inputs: block.inputs ?? defaults.inputs, outputs: block.outputs ?? defaults.outputs };
  };
  const title = (id: string): string => {
    const block = byId.get(id)!;
    return block.variableName || block.instanceName || block.type;
  };
  const choices: WireChoice[] = [];
  const consider = (from: { block: string; port: string }, to: { block: string; port: string }) => {
    const verdict = judgeConnection(model, from, to, projectBlocks);
    if (verdict.reason !== undefined || !verdict.from || !verdict.to) return;
    const a = verdict.from;
    const b = verdict.to;
    choices.push({
      id: wireId(a, b),
      label: `${title(a.block)}.${a.port} → ${title(b.block)}.${b.port}`,
      detail: `${a.block} → ${b.block}`,
      group: t('keyboard.group.wires'),
      keywords: [a.block, b.block],
      from: a,
      to: b,
    });
  };
  for (const other of model.blocks) {
    if (other.id === blockId) continue;
    for (const output of portsOf(blockId).outputs)
      for (const input of portsOf(other.id).inputs) consider({ block: blockId, port: output.name }, { block: other.id, port: input.name });
    for (const output of portsOf(other.id).outputs)
      for (const input of portsOf(blockId).inputs) consider({ block: other.id, port: output.name }, { block: blockId, port: input.name });
  }
  return choices;
}

function wiresOf(model: FBDModel, state: FBDState, blockId: string): PickerItem[] {
  const names = new Map(model.blocks.map((block) => [block.id, block.variableName || block.instanceName || block.type]));
  return state.edges
    .filter((edge) => edge.source === blockId || edge.target === blockId)
    .map((edge) => ({
      id: edge.id,
      label: `${names.get(edge.source) ?? edge.source}.${edge.sourceHandle ?? 'OUT'} → ${
        names.get(edge.target) ?? edge.target
      }.${edge.targetHandle ?? 'IN'}`,
      detail: `${edge.source} → ${edge.target}`,
      group: t('keyboard.group.wires'),
    }));
}

// ---------------------------------------------------------------------------
// The commands
// ---------------------------------------------------------------------------

/** Runs one command of the table. A refusal gives the canvas back as it was, with the reason. */
export function runFBDCommand(
  model: FBDModel,
  state: FBDState,
  command: string,
  argument: FBDArgument = {},
  projectBlocks?: readonly ProjectBlock[],
  globals: readonly ProjectGlobal[] = [],
): FBDOutcome {
  if (isArrangeCommand(command)) {
    const arranged = arrangeSelection(state.nodes, command);
    return {
      nodes: arranged.nodes,
      edges: state.edges,
      changed: arranged.changed,
      say: arranged.say,
      ...(arranged.refused ? { refused: true } : {}),
    };
  }
  if (isExtendCommand(command)) {
    const extended = extendSelection(state.nodes, state.edges, command);
    return { ...extended, ...(extended.refused ? { refused: true } : {}) };
  }
  const here = cursorNode(state.nodes);
  switch (command) {
    case 'focusLeft':
    case 'focusRight':
    case 'focusUp':
    case 'focusDown': {
      const direction = command.slice('focus'.length).toLowerCase() as Direction;
      if (state.nodes.length === 0) return refuse(state, 'There are no blocks on the diagram.');
      if (!here) return select(state, firstNode(state.nodes)!);
      const next = nearestNode(state.nodes, here, direction);
      return next ? select(state, next) : { ...state, changed: false, say: t(`fbd.noBlock.${direction}`, { name: blockTitle(here) }) };
    }
    case 'focusFirst': {
      const first = firstNode(state.nodes);
      return first ? select(state, first) : refuse(state, 'There are no blocks on the diagram.');
    }
    case 'insertVariable':
      return insert(model, state, 'variable', argument, projectBlocks, globals);
    case 'insertConstant':
      return insert(model, state, 'constant', argument, projectBlocks, globals);
    case 'insertElement':
      return argument.blockType
        ? insert(model, state, argument.blockType, argument, projectBlocks, globals)
        : refuse(state, 'Choose the block to insert.');
    case 'openPalette':
      return { ...state, changed: false, say: t('keyboard.palette.block'), prompt: { kind: 'palette' } };
    case 'bindVariable': {
      if (!here) return refuse(state, 'Select a block first.');
      return argument.name === undefined
        ? askBinding(model, state, here, globals, projectBlocks)
        : bindTo(model, state, here, argument.name, globals, argument.declare);
    }
    case 'connect': {
      if (!here) return refuse(state, 'Select a block first: a wire is drawn from or to the selected block.');
      if (argument.wire === undefined) {
        const choices = wireChoices(currentModel(model, state), here.id, projectBlocks);
        if (choices.length === 0)
          return refuse(
            state,
            `${blockTitle(here)} has no wire that can be drawn: every pin that fits is already wired, or no pin of another block takes ` +
              `its type.`,
          );
        return {
          ...state,
          changed: false,
          say: t('keyboard.wiresDrawable', { name: blockTitle(here), count: choices.length }),
          prompt: { kind: 'connect', blockId: here.id },
          choices,
          title: t('keyboard.drawWireTitle', { name: blockTitle(here) }),
        };
      }
      return drawWire(model, state, argument.wire, projectBlocks);
    }
    case 'disconnect': {
      if (!here) return refuse(state, 'Select a block first.');
      if (argument.edgeId === undefined) {
        const choices = wiresOf(currentModel(model, state), state, here.id);
        if (choices.length === 0) return refuse(state, `${blockTitle(here)} has no wire to remove.`);
        return {
          ...state,
          changed: false,
          say: t('keyboard.wiresRemovable', { name: blockTitle(here), count: choices.length }),
          prompt: { kind: 'disconnect', blockId: here.id },
          choices,
          title: t('keyboard.removeWireTitle', { name: blockTitle(here) }),
        };
      }
      if (!state.edges.some((edge) => edge.id === argument.edgeId)) return refuse(state, 'That wire is not on the diagram any more.');
      return {
        nodes: state.nodes,
        edges: state.edges.filter((edge) => edge.id !== argument.edgeId),
        changed: true,
        say: t('keyboard.wireRemoved'),
      };
    }
    case 'editComment': {
      if (!here) return refuse(state, 'Select a block first.');
      if (argument.text === undefined)
        return {
          ...state,
          changed: false,
          say: t('keyboard.commentOf', { name: blockTitle(here) }),
          prompt: { kind: 'comment', blockId: here.id },
          initial: data(here).comment as string | undefined,
        };
      const text = argument.text.trim();
      return {
        nodes: state.nodes.map((node) =>
          node.id === here.id ? { ...node, data: { ...node.data, comment: text === '' ? undefined : text } } : node,
        ),
        edges: state.edges,
        changed: true,
        say: text === '' ? t('keyboard.commentCleared') : t('keyboard.commentSet'),
      };
    }
    case 'deleteSelection': {
      const doomed = new Set(state.nodes.filter((node) => node.selected).map((node) => node.id));
      const wires = state.edges.filter((edge) => edge.selected || doomed.has(edge.source) || doomed.has(edge.target));
      if (doomed.size === 0 && wires.length === 0) return refuse(state, 'Nothing is selected to delete.');
      const gone = new Set(wires.map((edge) => edge.id));
      return {
        nodes: state.nodes.filter((node) => !doomed.has(node.id)),
        edges: state.edges.filter((edge) => !gone.has(edge.id)),
        changed: true,
        say: t('keyboard.deleted', { things: tn('keyboard.blocks', doomed.size), wires: tn('keyboard.wires', wires.length) }),
      };
    }
    case 'addInput':
    case 'removeInput':
      return changeInputs(state, here, command === 'addInput', projectBlocks);
    default:
      return refuse(state, `${command} is not a command of the function block editor.`);
  }
}

/**
 * The items `Add input` and `Remove input` of the context menu of a block that takes more inputs, when it is the one selected block;
 * none for any other block. An item that cannot run is disabled and says why.
 */
export function fbdInputMenuItems(nodes: readonly Node[], readOnly: boolean, run: (command: string) => void): MenuItem[] {
  const here = cursorNode(nodes);
  if (!here || !fbdTakesMoreInputs(blockType(here))) return [];
  const extra = ((data(here).inputs as FBDPort[] | undefined) ?? []).filter((port) => /^IN\d+$/.test(port.name));
  const editing = readOnly ? t('editor.menu.readOnly') : undefined;
  const keep = editing ?? (extra.length <= 2 ? t('fbd.input.atLeastTwo', { name: blockTitle(here) }) : undefined);
  const max = stdFunction(blockType(here))?.maxInputs;
  const full =
    editing ?? (max !== undefined && extra.length >= max ? t('fbd.input.atMost', { name: blockTitle(here), count: max }) : undefined);
  return [
    {
      id: 'addInput',
      label: t('fbd.input.add'),
      separatorBefore: true,
      onSelect: () => run('addInput'),
      ...(full ? { disabled: true, disabledReason: full } : {}),
    },
    {
      id: 'removeInput',
      label: t('fbd.input.remove'),
      onSelect: () => run('removeInput'),
      ...(keep ? { disabled: true, disabledReason: keep } : {}),
    },
  ];
}

/** One more input `IN<n>` on a block that takes more, or one less, never below IN0 and IN1; the wire of a removed input goes with it. */
function changeInputs(state: FBDState, here: Node | undefined, add: boolean, projectBlocks?: readonly ProjectBlock[]): FBDOutcome {
  if (!here) return refuse(state, t('fbd.input.selectBlock'));
  const name = blockTitle(here);
  if (!fbdTakesMoreInputs(blockType(here))) return refuse(state, t('fbd.input.notVariadic', { name }));
  const inputs = (data(here).inputs as FBDPort[] | undefined) ?? getDefaultPorts(blockType(here), projectBlocks).inputs;
  const extra = inputs.filter((port) => /^IN\d+$/.test(port.name));
  if (!add && extra.length <= 2) return refuse(state, t('fbd.input.atLeastTwo', { name }));
  const max = stdFunction(blockType(here))?.maxInputs;
  if (add && max !== undefined && extra.length >= max) return refuse(state, t('fbd.input.atMost', { name, count: max }));
  const pin = add ? `IN${extra.length}` : extra[extra.length - 1]!.name;
  const next = add ? [...inputs, { name: pin, type: extra[0]?.type ?? 'ANY' }] : inputs.filter((port) => port.name !== pin);
  return {
    nodes: state.nodes.map((node) => (node.id === here.id ? { ...node, data: { ...node.data, inputs: next } } : node)),
    edges: add ? state.edges : state.edges.filter((edge) => !(edge.target === here.id && edge.targetHandle === pin)),
    changed: true,
    say: t(add ? 'fbd.input.added' : 'fbd.input.removed', { name, pin }),
  };
}

function select(state: FBDState, node: Node): FBDOutcome {
  const next = selectOnly(state.nodes, state.edges, node.id);
  return { ...next, changed: false, say: t('keyboard.selected', { name: blockTitle(node) }) };
}

function insert(
  model: FBDModel,
  state: FBDState,
  type: string,
  argument: FBDArgument,
  projectBlocks: readonly ProjectBlock[] | undefined,
  globals: readonly ProjectGlobal[],
): FBDOutcome {
  const placed = placeBlock(state, type, projectBlocks, argument.position);
  const outcome: FBDOutcome = {
    nodes: placed.nodes,
    edges: placed.edges,
    changed: true,
    say: t('fbd.inserted', {
      type,
      instance: typeof data(placed.node).instanceName === 'string' ? ` ${data(placed.node).instanceName as string}` : '',
    }),
  };
  // a variable or a constant is of no use until it holds something: what it holds is asked at once
  if (type === 'variable' || type === 'constant' || type === 'input' || type === 'output') {
    const asked = askBinding(model, { nodes: placed.nodes, edges: placed.edges }, placed.node, globals, projectBlocks);
    return {
      ...outcome,
      say: `${outcome.say} ${asked.say}`,
      prompt: asked.prompt,
      choices: asked.choices,
      title: asked.title,
      allowFreeText: asked.allowFreeText,
      declareTypes: asked.declareTypes,
    };
  }
  return outcome;
}

function drawWire(model: FBDModel, state: FBDState, wire: string, projectBlocks?: readonly ProjectBlock[]): FBDOutcome {
  let parsed: unknown;
  try {
    parsed = JSON.parse(wire);
  } catch {
    return refuse(state, 'That wire is not one of the choices.');
  }
  if (!Array.isArray(parsed) || parsed.length !== 4 || parsed.some((part) => typeof part !== 'string'))
    return refuse(state, 'That wire is not one of the choices.');
  const [source, sourceHandle, target, targetHandle] = parsed as [string, string, string, string];
  const result = connectBlocks(
    currentModel(model, state),
    state.nodes,
    state.edges,
    { source, sourceHandle, target, targetHandle },
    projectBlocks,
  );
  if (result.refusal !== undefined) return refuse(state, `Wire refused: ${result.refusal}.`);
  return {
    nodes: state.nodes,
    edges: result.edges,
    changed: true,
    say: t('fbd.wireDrawn', { source, target, sourceHandle, targetHandle }),
  };
}

/** What the canvas keyboard hook needs of the function block editor: the commands over its document, and its questions. */
export function fbdCanvasCommands(
  model: FBDModel,
  projectBlocks: readonly ProjectBlock[],
  globals: readonly ProjectGlobal[],
  /** The files of the open project when they are asked for: a new name is judged with them. */
  project: () => readonly ProjectSourceFile[],
): CanvasCommands<FBDArgument> {
  return {
    editor: 'fbd',
    run: (nodes, edges, command, argument) => runFBDCommand(model, { nodes, edges }, command, argument, projectBlocks, globals),
    declareItems: (types, text) => declareItems({ language: 'FBD', model }, globals, types, text, project()),
    palette: () => paletteChoices(projectBlocks),
    paletteTitle: t('fbd.paletteTitle'),
    palettePlaceholder: t('fbd.palettePlaceholder'),
    readOnlyCommands: new Set([
      'focusLeft',
      'focusRight',
      'focusUp',
      'focusDown',
      'focusFirst',
      ...EXTEND_COMMANDS,
      'toggleBreakpoint',
      'showVariables',
      'showCommands',
      'fitView',
    ]),
    answer: {
      palette: (id) => ({ blockType: id }),
      bind: (name, declare) => ({ name, declare }),
      connect: (wire) => ({ wire }),
      disconnect: (edgeId) => ({ edgeId }),
      comment: (text) => ({ text }),
    },
    editorCommands: new Set(FBD_EDITOR_COMMANDS.filter((command) => command !== 'showCommands')),
  };
}
