import { describe, expect, it } from 'bun:test';
import { bodyRefusal, declarationRefusal, parseInitialValue, sampleOf } from './rules';
import { addressWarnings } from './addresses';
import {
  declare,
  countUses,
  type Declaration,
  type DeclarationSection,
  type VisualDocument,
  type VisualLanguage,
} from '../../models/declarations';
import type { SFCModel } from '../../models/sfc';
import { createEmptyFileContent } from '../../types';
import type { ProjectSourceFile } from '../../models/projectBlocks';
import { compileMultiTaskProject } from '../../compiler';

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

  it.each(LANGUAGES)('%s accepts or refuses a local address exactly as the table of variables does', (language) => {
    const project = {
      name: 'P',
      version: '1.0.0',
      tasks: [{ name: 'T', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Main'] }],
    };
    for (const address of ['%IX0.0', '%QX0.0', '%MX0.0']) {
      const variable = { name: 'Motor', type: 'BOOL', address };
      const model = { ...JSON.parse(createEmptyFileContent(language)), variables: { inputs: [], outputs: [], local: [variable] } };
      let built = true;
      try {
        compileMultiTaskProject(
          project as never,
          [{ name: 'Main', content: JSON.stringify(model), language, sourceRef: `src/main.${language.toLowerCase()}.json` }] as never,
        );
      } catch {
        built = false;
      }
      expect([address, refusal(language, 'local', variable) === undefined]).toEqual([address, built]);
    }
  });

  it('a local variable with %QX0.0 is refused by Ladder and FBD, and taken by SFC where any section has an address', () => {
    expect(refusal('LD', 'local', { name: 'Motor', type: 'BOOL', address: '%QX0.0' })).toEqual({
      field: 'address',
      reason: "local variable 'Motor' address must use %M",
    });
    expect(refusal('FBD', 'local', { name: 'Motor', type: 'BOOL', address: '%QX0.0' })).toEqual({
      field: 'address',
      reason: "FBD local variable 'Motor': a local variable takes no address",
    });
    expect(refusal('SFC', 'local', { name: 'Motor', type: 'BOOL', address: '%QX0.0' })).toBeUndefined();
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
    expect(refusal('FBD', 'local', { name: 'Start', type: 'BOOL', address: '%MX0.0' })).toEqual({
      field: 'address',
      reason: "FBD local variable 'Start': a local variable takes no address",
    });
  });

  it.each(['FBD', 'SFC'] as const)(
    '%s refuses an output at an input address, which its build takes, with the words of Ladder',
    (language) => {
      expect(sampleOf(language, 'outputs', 'address')).toBe('%QX0.0');
      expect(refusal(language, 'outputs', { name: 'Motor', type: 'BOOL', address: '%IX0.0' })).toEqual({
        field: 'address',
        reason: "outputs variable 'Motor' address must use %Q",
      });
      expect(refusal(language, 'inputs', { name: 'Start', type: 'BOOL', address: '%QX0.0' })?.field).toBe('address');
      expect(refusal(language, 'outputs', { name: 'Motor', type: 'INT', address: '%QW1' })).toBeUndefined();
      // a file that already has one is still edited in its other fields
      const old = withVariable(empty(language), { name: 'Motor', type: 'BOOL', address: '%IX0.0' }, 'outputs');
      const place = { section: 'outputs', index: 0 } as const;
      expect(
        declarationRefusal(old, place, 'outputs', { name: 'Motor', type: 'BOOL', address: '%IX0.0', comment: 'on' }, []),
      ).toBeUndefined();
    },
  );

  it.each(LANGUAGES)('%s says why in words of the program of the person, and takes the names the probe once had', (language) => {
    for (const variable of [
      { name: 'IF', type: 'BOOL' },
      { name: 'A', type: 'BOLO' },
      { name: 'A', type: 'BOOL', initialValue: 'maybe' },
      { name: 'A', type: 'BOOL', address: '%Z' },
    ])
      expect(refusal(language, 'local', variable)?.reason ?? '').not.toMatch(/Compilation of|Probe/);
    for (const name of ['ProbeStep', 'probe_step', 'DeclarationProbe', 'ProbedVariable'])
      expect(refusal(language, 'local', { name, type: 'BOOL' })).toBeUndefined();
  });

  it('an address that is taken away leaves the block of the diagram that shows it too', () => {
    const fbd = empty('FBD');
    const block = { id: 'b', type: 'input', variableName: 'Lamp', dataType: 'BOOL', address: '%IX0.0', position: { x: 0, y: 0 } };
    const drawn = { ...fbd, model: { ...fbd.model, blocks: [block] } } as VisualDocument;
    const document = withVariable(drawn, { name: 'Lamp', type: 'BOOL', address: '%IX0.0' }, 'inputs');
    const after = declare(document, { section: 'inputs', index: 0 }, 'inputs', { name: 'Lamp', type: 'BOOL', address: '' });
    expect(JSON.stringify(after)).not.toContain('address');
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

describe('LNG-031 what the build takes without a word is said beside the table', () => {
  const at = (outputs: Declaration[], inputs: Declaration[] = []) => addressWarnings({ inputs, outputs, local: [] });
  const bit = (name: string, address: string, type = 'BOOL') => ({ name, type, address });

  it('two outputs that share a bit, whatever the way the address is written', () => {
    expect(at([bit('A', '%QX0.0'), bit('B', '%q0.0'), bit('C', '%QX0.1')])).toEqual([
      { kind: 'shared', place: { section: 'outputs', index: 1 }, name: 'B', other: 'A', address: '%q0.0' },
    ]);
    expect(at([bit('A', '%QX2.3'), bit('B', '%QW1', 'INT')]).map(({ kind }) => kind)).toEqual(['shared']);
    expect(at([bit('A', '%QX0.0'), bit('B', '%QX1.0'), bit('C', '%Z')])).toEqual([]);
    // reading one input twice is harmless
    expect(at([], [bit('A', '%IX0.0'), bit('B', '%IX0.0')])).toEqual([]);
  });

  it('an address of another size than the type', () => {
    expect(at([], [bit('A', '%IW0')])).toEqual([
      { kind: 'size', place: { section: 'inputs', index: 0 }, name: 'A', type: 'BOOL', address: '%IW0' },
    ]);
    expect(at([], [bit('A', '%IW0', 'INT'), bit('B', '%ID1', 'REAL'), bit('C', '%IB9', 'BYTE'), bit('D', '%I4', 'INT')])).toEqual([]);
  });
});

describe('LNG-033 the body of an action is judged as the build does', () => {
  const chart = withVariable(empty('SFC'), { name: 'Motor', type: 'BOOL' }).model as SFCModel;
  const said = (body: string, project: ProjectSourceFile[] = []) => bodyRefusal(chart, { id: 'a', name: 'A', type: 'ST', body }, project);

  it('takes what builds, with the steps and the globals of the project', () => {
    expect(said('Motor := TRUE;')).toBeUndefined();
    expect(said('Motor := Init.X AND Init.T > T#2s;')).toBeUndefined();
    const project = [{ name: 'g.st', path: 'g.st', language: 'ST', content: 'VAR_GLOBAL\n Lamp : BOOL;\nEND_VAR' }];
    expect(said('Lamp := TRUE;', project)).toBeUndefined();
    expect(said('Lamp := TRUE;')).toContain('Lamp');
  });

  it('says a missing semicolon, = for := and a name nobody declared', () => {
    for (const body of ['Motor := TRUE', 'Motor = TRUE;', 'Pump := TRUE;']) {
      expect(said(body)).toBeString();
      expect(said(body)).not.toMatch(/Compilation of|Probe/);
    }
    expect(said('Pump := TRUE;')).toContain('Pump');
  });

  it('says that the text ends, not a word that is only in the translation', () => {
    expect(said('Motor')).toBe('Expected := after assignment target, got the end of the text');
    expect(said('Motor := (TRUE')).toBe('Expected ) after expression, got the end of the text');
    expect(said('Motor := TRUE;\nMotor :=\n')).toBe('Expected expression, got the end of the text');
    // the END_IF is the one of the person here
    expect(said('IF Motor THEN\nMotor := TRUE\nEND_IF;')).toBe("Expected ; after assignment, got 'END_IF'");
  });

  it('names a step as the person does, not with the word of the translation', () => {
    expect(said('Motor := Init.X Init.T;')).toBe("Expected ; after assignment, got 'Init.T'");
    expect(said('Motor := Init.X Init.X;')).toBe("Expected ; after assignment, got 'Init.X'");
    expect(said('Motor := Init.T.Y;')).toBe("Cannot access member 'Y' of 'Init.T': type 'TIME' has no members");
  });
});
