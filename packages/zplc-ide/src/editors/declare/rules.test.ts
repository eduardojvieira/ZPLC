import { describe, expect, it } from 'bun:test';
import { declarationRefusal, parseInitialValue, sampleOf } from './rules';
import {
  declare,
  countUses,
  type Declaration,
  type DeclarationSection,
  type VisualDocument,
  type VisualLanguage,
} from '../../models/declarations';
import { createEmptyFileContent } from '../../types';
import type { ProjectSourceFile } from '../../models/projectBlocks';

const empty = (language: VisualLanguage): VisualDocument =>
  ({ language, model: JSON.parse(createEmptyFileContent(language)) }) as VisualDocument;
const withVariable = (document: VisualDocument, variable: Declaration, section: DeclarationSection = 'local'): VisualDocument =>
  ({ ...document, model: declare(document, undefined, section, variable) }) as VisualDocument;
const refusal = (language: VisualLanguage, section: DeclarationSection, variable: Declaration, project: ProjectSourceFile[] = []) =>
  declarationRefusal(empty(language), undefined, section, variable, project);
const LANGUAGES = ['LD', 'FBD', 'SFC'] as const;

describe('LNG-031 the rules of a declaration are those of the build', () => {
  it.each(LANGUAGES)('%s takes a plain variable in each section and names the field that is wrong', (language) => {
    for (const section of ['inputs', 'outputs', 'local'] as const)
      expect(refusal(language, section, { name: 'Start', type: 'BOOL' })).toBeUndefined();
    expect(refusal(language, 'local', { name: '2Start', type: 'BOOL' })?.field).toBe('name');
    expect(refusal(language, 'local', { name: 'IF', type: 'BOOL' })?.field).toBe('name');
    expect(refusal(language, 'local', { name: '', type: 'BOOL' })?.field).toBe('name');
    expect(refusal(language, 'local', { name: 'Start', type: 'BOLO' })?.field).toBe('type');
    expect(refusal(language, 'inputs', { name: 'Start', type: 'BOOL', address: '%Z9' })?.field).toBe('address');
    expect(refusal(language, 'local', { name: 'Start', type: 'BOOL', initialValue: 'maybe' })?.field).toBe('initialValue');
    expect(refusal(language, 'local', { name: 'Start', type: 'BOOL', comment: 'a *) b' })?.field).toBe('comment');
    expect(refusal(language, 'local', { name: 'Start', type: 'BOLO' })?.reason).toContain('BOLO');
    expect(refusal('LD', 'inputs', { name: 'Start', type: 'BOOL', address: '%Q0.0' })?.reason).toBe(
      "inputs variable 'Start' address must use %I",
    );
  });

  it.each(LANGUAGES)('%s refuses a second variable of the same name, whatever its case', (language) => {
    const one = withVariable(empty(language), { name: 'Start', type: 'BOOL' });
    expect(declarationRefusal(one, undefined, 'outputs', { name: 'START', type: 'INT' }, [])?.field).toBe('name');
    // its own name is no other
    expect(declarationRefusal(one, { section: 'local', index: 0 }, 'local', { name: 'START', type: 'BOOL' }, [])).toBeUndefined();
  });

  it('refuses the name of a step of the chart and of an instance of the diagram', () => {
    expect(refusal('SFC', 'local', { name: 'Init', type: 'BOOL' })?.field).toBe('name');
    const fbd = empty('FBD');
    const model = { ...fbd.model, blocks: [{ id: 't', type: 'TON', instanceName: 'TON_1', position: { x: 0, y: 0 } }] };
    expect(declarationRefusal({ ...fbd, model } as VisualDocument, undefined, 'local', { name: 'TON_1', type: 'BOOL' }, [])?.field).toBe(
      'name',
    );
  });

  it('takes the types that the project declares', () => {
    const project = [
      {
        name: 'b.st',
        path: 'src/b.st',
        language: 'ST',
        content: 'FUNCTION_BLOCK Lamp\nVAR_INPUT On : BOOL; END_VAR\n;\nEND_FUNCTION_BLOCK',
      },
    ];
    for (const language of LANGUAGES) {
      expect(refusal(language, 'local', { name: 'L1', type: 'Lamp' }, project)).toBeUndefined();
      expect(refusal(language, 'local', { name: 'L1', type: 'Lamp' })?.field).toBe('type');
    }
  });

  it('says which fields a section takes, and refuses what the translation would drop', () => {
    expect(sampleOf('LD', 'outputs', 'address')).toBe('%QX0.0');
    expect(sampleOf('LD', 'local', 'address')).toBe('%MX0.0');
    expect(sampleOf('LD', 'inputs', 'initialValue')).toBeUndefined();
    expect(sampleOf('FBD', 'local', 'address')).toBeUndefined();
    expect(sampleOf('SFC', 'outputs', 'initialValue')).toBe(true);
    expect(refusal('FBD', 'local', { name: 'Start', type: 'BOOL', address: '%MX0.0' })).toEqual({ field: 'address' });
  });

  it('lets a person correct one field of a declaration that has two wrong', () => {
    const document = withVariable(empty('LD'), { name: 'Start', type: 'BOOL', address: '%Z', comment: '(*' });
    const place = { section: 'local', index: 0 } as const;
    expect(
      declarationRefusal(document, place, 'local', { name: 'Start', type: 'BOOL', address: '%MX0.0', comment: '(*' }, []),
    ).toBeUndefined();
    expect(declarationRefusal(document, place, 'local', { name: 'Start', type: 'BOOL', address: '%Y', comment: '(*' }, [])?.field).toBe(
      'address',
    );
  });

  it('reads an initial value as the file holds it', () => {
    expect(parseInitialValue('true', 'BOOL')).toBe(true);
    expect(parseInitialValue('12', 'INT')).toBe(12);
    expect(parseInitialValue('T#5s', 'TIME')).toBe('T#5s');
    expect(parseInitialValue('16#FF', 'BYTE')).toBe('16#FF');
    expect(parseInitialValue("'it''s'", 'STRING')).toBe("it's");
    expect(parseInitialValue('5', 'STRING')).toBe('5');
    expect(parseInitialValue('18446744073709551615', 'LWORD')).toBe('18446744073709551615');
    expect(parseInitialValue(' ', 'INT')).toBeUndefined();
  });
});

describe('LNG-031 a rename follows into the diagram', () => {
  const place = { section: 'local', index: 0 } as const;
  const rename = (document: VisualDocument) => declare(document, place, 'local', { name: 'Go', type: 'BOOL' });

  it('in a chart: conditions and bodies, not members, arguments, strings or comments', () => {
    const chart = withVariable(empty('SFC'), { name: 'Start', type: 'BOOL' });
    const model = {
      ...chart.model,
      transitions: [{ id: 't', fromStep: 'a', toStep: 'b', condition: 'start AND NOT Pump.Start' }],
      actions: [{ id: 'a', name: 'A', type: 'ST', body: "Msg := 'Start'; (* Start *)\nT1(Start := Start);\nM := Start;" }],
    };
    const document = { ...chart, model } as VisualDocument;
    expect(countUses(document, 'START')).toBe(3);
    const next = rename(document) as unknown as typeof model;
    expect(next.transitions[0]!.condition).toBe('Go AND NOT Pump.Start');
    expect(next.actions[0]!.body).toBe("Msg := 'Start'; (* Start *)\nT1(Start := Go);\nM := Go;");
  });

  it('in a block diagram: the block shows the new name and type', () => {
    const diagram = withVariable(empty('FBD'), { name: 'Start', type: 'BOOL' });
    const model = {
      ...diagram.model,
      blocks: [{ id: 'v', type: 'variable', variableName: 'Start', dataType: 'BOOL', position: { x: 0, y: 0 } }],
    };
    const next = declare({ ...diagram, model } as VisualDocument, place, 'local', { name: 'Go', type: 'INT' }) as unknown as typeof model;
    expect(next.blocks[0]).toMatchObject({ variableName: 'Go', dataType: 'INT' });
  });

  it('in a rung: contacts, members of an instance, operands and pins', () => {
    const ladder = withVariable(empty('LD'), { name: 'Start', type: 'BOOL' });
    const element = {
      id: 'e',
      type: 'function_block',
      instance: 'Start',
      variable: 'Start.Q',
      operands: ['Start', "'Start'"],
      parameters: { IN: 'CONNECTED', PT: 'Start' },
      outputs: { Q: 'Start' },
    };
    const model = { ...ladder.model, rungs: [{ id: 'r', number: 1, grid: [[{ element, hasWire: true }]] }] };
    const document = { ...ladder, model } as unknown as VisualDocument;
    expect(countUses(document, 'Start')).toBe(5);
    const next = rename(document) as unknown as typeof model;
    expect(next.rungs[0]!.grid[0]![0]!.element).toEqual({
      ...element,
      instance: 'Go',
      variable: 'Go.Q',
      operands: ['Go', "'Start'"],
      parameters: { IN: 'CONNECTED', PT: 'Go' },
      outputs: { Q: 'Go' },
    });
  });
});
