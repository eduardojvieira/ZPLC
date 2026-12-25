/** The picker declares a name, and the globals of the project are offered and built in the three languages (LNG-032). */
import { describe, expect, it } from 'bun:test';
import type { Edge, Node } from '@xyflow/react';
import { compileMultiTaskProject, type ProgramSource } from '../../compiler';
import { createEmptyFileContent } from '../../types';
import type { FBDModel } from '../../models/fbd';
import type { LDModel } from '../../models/ld';
import { collectProjectGlobals } from '../../models/projectGlobals';
import type { SFCModel } from '../../models/sfc';
import { addDeclaration } from '../../models/declarations';
import { visibleItems } from '../picker';
import { fbdCanvasCommands, runFBDCommand } from '../fbd/keyboard';
import { nodesToBlocks } from '../fbd/graphModel';
import { bindingChoices, runLDCommand } from '../ld/keyboard';
import { copyLDRungFragment, pasteLDRungFragment } from '../ld/graphModel';
import { runSFCCommand, sfcCanvasCommands } from '../sfc/keyboard';
import { declarationOf, declareItems } from './offer';

const GLOBALS: ProgramSource = {
  name: 'src/plant.st',
  sourceRef: 'src/plant.st',
  language: 'ST',
  content: 'VAR_GLOBAL\n  Lamp : BOOL;\n  Total : DINT;\nEND_VAR\nVAR_GLOBAL CONSTANT\n  Always : BOOL := TRUE;\nEND_VAR',
};
const globals = collectProjectGlobals([GLOBALS]);
const empty = <M>(language: 'LD' | 'FBD' | 'SFC') => JSON.parse(createEmptyFileContent(language)) as M;
const build = (language: 'LD' | 'FBD' | 'SFC', model: unknown) =>
  compileMultiTaskProject(
    { name: 'p', version: '1', tasks: [{ name: 't', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['main'] }] },
    [{ name: 'main', sourceRef: 'src/main', language, content: JSON.stringify(model) }, GLOBALS],
  );
const node = (id: string, type: string): Node => ({ id, type, position: { x: 0, y: 0 }, selected: true, data: { type } });

describe('LNG-032 a name nobody declared is declared from the picker', () => {
  it('comes first, but after a declared name that begins with what was typed', () => {
    const model = addDeclaration(empty<LDModel>('LD'), 'local', { name: 'StartPB', type: 'BOOL' });
    const items = [
      { id: 'StartPB', label: 'StartPB' },
      { id: 'AutoStart', label: 'AutoStart' },
    ];
    const declare = (text: string) => declareItems({ language: 'LD', model }, globals, ['BOOL'], text, []);
    const labels = (query: string) => visibleItems(items, query, { allowFreeText: true, declare }).map((item) => item.label);
    expect(labels('Motor')).toEqual(['Declare Motor as BOOL', expect.stringContaining('Motor')]);
    expect(labels('Start').slice(0, 3)).toEqual(['StartPB', 'Declare Start as BOOL', 'AutoStart']);
    // nothing to declare: a declared name in any case, a global, and what is no name
    for (const text of ['STARTPB', 'lamp', '2x', 'A.B', 'IF', 'NOT Start']) expect(declare(text)).toEqual([]);
    expect(declarationOf(declare('Motor')[0]!)).toEqual({ name: 'Motor', type: 'BOOL' });
    expect(declarationOf(items[0]!)).toBeUndefined();
  });

  it('does not offer a name that the project uses for a value of an enumeration', () => {
    const project = [{ name: 'm.st', path: 'm.st', language: 'ST', content: 'TYPE Mode : (Manual, Auto); END_TYPE' }];
    for (const language of ['LD', 'FBD', 'SFC'] as const) {
      const document = { language, model: empty(language) } as Parameters<typeof declareItems>[0];
      expect(declareItems(document, [], ['BOOL'], 'Manual', project)).toEqual([]);
      expect(declareItems(document, [], ['BOOL'], 'Manually', project)).toHaveLength(1);
    }
  });

  it('Ladder: a contact and a coil declare what they name, each in one step, and the rung builds', () => {
    let state = runLDCommand(empty<LDModel>('LD'), null, 'addRung');
    state = runLDCommand(state.model, state.cursor, 'insertContact');
    state = runLDCommand(state.model, state.cursor, 'bindVariable', { variable: 'Start', declare: 'BOOL' });
    expect(state.changed).toBe(true);
    state = runLDCommand(state.model, state.cursor, 'cursorRight');
    state = runLDCommand(state.model, state.cursor, 'insertCoil');
    state = runLDCommand(state.model, state.cursor, 'bindVariable', { variable: 'Motor', declare: 'BOOL' });
    expect(state.model.variables.local).toEqual([
      { name: 'Start', type: 'BOOL' },
      { name: 'Motor', type: 'BOOL' },
    ]);
    expect(build('LD', state.model).codeSize).toBeGreaterThan(0);
  });

  it('Ladder: the operand of a box offers the type of the pin, and of an operand that is bound', () => {
    const model = addDeclaration(empty<LDModel>('LD'), 'local', { name: 'Level', type: 'REAL' });
    const box = (functionName: string, operands: string[]) => ({ id: 'b', type: 'function' as const, functionName, operands, output: '' });
    expect(bindingChoices(model, box('ADD', ['', '']), [], 0).declare).toEqual(['INT', 'REAL', 'TIME', 'WORD']);
    expect(bindingChoices(model, box('ADD', ['Level', '']), [], 1).declare).toEqual(['REAL']);
    expect(bindingChoices(model, box('REAL_TO_INT', ['']), [], 0).declare).toEqual(['REAL']);
    expect(bindingChoices(model, box('REAL_TO_INT', ['']), [], 1).declare).toEqual(['INT']);
  });

  it('FBD: a variable block takes the type of the pin it is wired to', () => {
    const model = empty<FBDModel>('FBD');
    const nodes = [node('v', 'variable'), { ...node('t', 'TON'), selected: false }];
    const edges = [{ id: 'e', source: 'v', sourceHandle: 'OUT', target: 't', targetHandle: 'PT' }] as Edge[];
    expect(runFBDCommand(model, { nodes, edges }, 'bindVariable').declareTypes).toEqual(['TIME']);
    expect(runFBDCommand(model, { nodes, edges: [] }, 'bindVariable').declareTypes).toContain('BOOL');
    const bound = runFBDCommand(model, { nodes, edges }, 'bindVariable', { name: 'Wait', declare: 'TIME' });
    expect(bound.declare).toEqual({ name: 'Wait', type: 'TIME' });
    expect(bound.nodes[0]!.data).toMatchObject({ variableName: 'Wait', dataType: 'TIME' });
    expect(fbdCanvasCommands(model, [], [], () => []).declareItems(['TIME'], 'Wait')).toHaveLength(1);
  });

  it('SFC: a condition declares a BOOL', () => {
    const model = empty<SFCModel>('SFC');
    const nodes = [{ ...node('t', 'transition'), data: { condition: 'TRUE' } }];
    expect(runSFCCommand(model, { nodes, edges: [] }, 'bindVariable').declareTypes).toEqual(['BOOL']);
    const bound = runSFCCommand(model, { nodes, edges: [] }, 'bindVariable', { name: 'Go', declare: 'BOOL' });
    expect(bound.declare).toEqual({ name: 'Go', type: 'BOOL' });
    expect(bound.nodes[0]!.data.condition).toBe('Go');
    // a step of the chart has that name already
    expect(sfcCanvasCommands(model, [], () => []).declareItems(['BOOL'], 'Init')).toEqual([]);
  });
});

describe('LNG-032 the global variables of the project', () => {
  const rung = (contact: string, coil: string): LDModel => {
    let state = runLDCommand(empty<LDModel>('LD'), null, 'addRung');
    state = runLDCommand(state.model, state.cursor, 'insertContact');
    state = runLDCommand(state.model, state.cursor, 'bindVariable', { variable: contact });
    state = runLDCommand(state.model, state.cursor, 'cursorRight');
    state = runLDCommand(state.model, state.cursor, 'insertCoil');
    return runLDCommand(state.model, state.cursor, 'bindVariable', { variable: coil }).model;
  };

  it('Ladder offers and builds them, and does not write a constant', () => {
    const contact = { id: 'c', type: 'contact_no' as const };
    const coil = { id: 'o', type: 'coil' as const };
    const names = (element: typeof contact | typeof coil) =>
      bindingChoices(empty<LDModel>('LD'), element, [], 0, globals).items.map((item) => item.id);
    expect(names(contact)).toEqual(['Always', 'Lamp']);
    expect(names(coil)).toEqual(['Lamp']);
    expect(build('LD', rung('Always', 'Lamp')).codeSize).toBeGreaterThan(0);
    expect(() => build('LD', rung('Lamp', 'Always'))).toThrow('VAR_GLOBAL CONSTANT');
    expect(() => build('LD', rung('Lamp', 'Nobody'))).toThrow('declared variable');
  });

  it('Ladder offers them in the pins of a box, and a constant not for its result', () => {
    const add = { id: 'f', type: 'function' as const, functionName: 'ADD', operands: ['', ''] };
    const pin = (slot: number) => bindingChoices(empty<LDModel>('LD'), add, [], slot, globals).items.map((item) => item.id);
    expect(pin(0)).toContain('Total');
    expect(pin(0)).toContain('Always');
    expect(pin(2)).toContain('Total');
    expect(pin(2)).not.toContain('Always');
  });

  it('a rung that uses them is pasted, and is not in a project without them', () => {
    const model = rung('Always', 'Lamp');
    const fragment = copyLDRungFragment(model, model.rungs[0]!.id)!;
    // a coil writes a variable once: the copy goes to a program that does not write it yet
    const target = runLDCommand(empty<LDModel>('LD'), null, 'addRung').model;
    const pasted = pasteLDRungFragment(target, fragment, target.rungs[0]!.id, [], globals);
    expect(pasted?.rungs[1]?.grid?.flat().flatMap((cell) => cell.element?.variable ?? [])).toEqual(['Always', 'Lamp']);
    expect(pasteLDRungFragment(target, fragment, target.rungs[0]!.id, [], [])).toBeUndefined();
  });

  it('FBD keeps the type of the global in what it computes', () => {
    const model = empty<FBDModel>('FBD');
    const read = runFBDCommand(model, { nodes: [node('r', 'variable')], edges: [] }, 'bindVariable', { name: 'Total' }, [], globals);
    const write = runFBDCommand(model, { nodes: [node('w', 'output')], edges: [] }, 'bindVariable', { name: 'Total' }, [], globals);
    expect(read.nodes[0]!.data.dataType).toBe('DINT');
    const blocks = nodesToBlocks([
      ...read.nodes,
      ...write.nodes,
      { ...node('one', 'constant'), data: { type: 'constant', value: 1 } },
      node('sum', 'ADD'),
    ]);
    const wire = (from: string, port: string, to: string, input: string) => ({
      id: `${from}${to}`,
      from: { block: from, port },
      to: { block: to, port: input },
    });
    const connections = [wire('r', 'OUT', 'sum', 'IN1'), wire('one', 'OUT', 'sum', 'IN2'), wire('sum', 'OUT', 'w', 'IN')];
    const { programDetails, debugMap } = build('FBD', { ...model, blocks, connections });
    expect(programDetails).toHaveLength(1);
    expect(JSON.stringify(debugMap)).toMatch(/_sum_OUT[^}]*DINT/);
  });

  it('SFC offers them for a condition', () => {
    const nodes = [{ ...node('t', 'transition'), data: { condition: 'TRUE' } }];
    const { choices } = runSFCCommand(empty<SFCModel>('SFC'), { nodes, edges: [] }, 'bindVariable', {}, globals);
    expect(choices!.map((item) => item.id)).toEqual(['Always', 'Lamp']);
  });
});
