// AIX-005 (AJ-22): what the Assistant is told of the languages is true: each program compiles, each construct it calls refused is.
import { describe, expect, test } from 'bun:test';
import { compileMultiTaskProject } from '../compiler';
import { LD_COIL_TYPES, LD_CONTACT_TYPES } from '../models/ldSupport';
import { loadFBDFile, loadLDFile, loadSFCFile } from '../models/visualFileLoad';
import type { PLCLanguage } from '../types';
import { LANGUAGE_EXAMPLES, languageNotes } from './languageNotes';

const task = (name: string) => ({
  name: 'Notes',
  version: '1.0.0',
  tasks: [{ name: 'Main', trigger: 'cyclic' as const, interval_ms: 10, priority: 1, programs: [name] }],
});
const build = (language: PLCLanguage, name: string, content: string) =>
  compileMultiTaskProject(task(name), [{ name, content, language, sourceRef: `src/${name}` }]).zplcFile.length;

describe('the notes on the languages (AJ-22)', () => {
  test('each program is accepted by its editor and compiles', () => {
    const load = { LD: loadLDFile, FBD: loadFBDFile, SFC: loadSFCFile };
    for (const language of ['LD', 'FBD', 'SFC'] as const) {
      const text = JSON.stringify(LANGUAGE_EXAMPLES[language]);
      expect(load[language](`X.${language.toLowerCase()}.json`, text).ok, language).toBe(true);
      expect(build(language, LANGUAGE_EXAMPLES[language].name, text), language).toBeGreaterThan(0);
    }
  });

  test('a constant of an FBD file is written as the note says, and the text of a number or of a BOOL is refused (AJ-22)', () => {
    const constant = (dataType: string, value: unknown) =>
      JSON.stringify({
        name: 'One',
        version: '1.0.0',
        variables: { local: [{ name: 'V', type: dataType }], inputs: [], outputs: [] },
        blocks: [
          { id: 'c', type: 'constant', dataType, value, position: { x: 0, y: 0 } },
          { id: 'v', type: 'output', variableName: 'V', position: { x: 200, y: 0 } },
        ],
        connections: [{ id: 'w', from: { block: 'c', port: 'OUT' }, to: { block: 'v', port: 'IN' } }],
      });
    const compiles = (text: string) => {
      try {
        return loadFBDFile('One.fbd.json', text).ok && build('FBD', 'One', text) > 0;
      } catch {
        return false;
      }
    };
    const note = languageNotes('FBD', false);
    for (const [type, value] of [
      ['INT', 3],
      ['REAL', 1.5],
      ['BOOL', false],
      ['TIME', 'T#2s'],
    ] as const) {
      expect(note, type).toContain(`"dataType":"${type}","value":${JSON.stringify(value)}`);
      expect(compiles(constant(type, value)), type).toBe(true);
    }
    for (const [type, value] of [
      ['INT', '3'],
      ['REAL', '1.5'],
      ['BOOL', 'FALSE'],
    ] as const)
      expect(compiles(constant(type, value)), `${type} ${value}`).toBe(false);
    // the whole file has a number too, not only a time
    expect(LANGUAGE_EXAMPLES.FBD.blocks.some((block) => 'value' in block && typeof block.value === 'number')).toBe(true);
  });

  test('the Structured Text it describes compiles, and what it says is refused is refused', () => {
    const program = (declarations: string, body = '', before = '') =>
      `${before}PROGRAM Main\nVAR\nx : INT; Start AT %I0.0 : BOOL; ${declarations}\nEND_VAR\n${body}\nEND_PROGRAM\n`;
    const good = program(
      'Delay : TON; Lamp AT %Q0.0 : BOOL; a : ARRAY[1..2, 1..3] OF INT; r : REF_TO INT;',
      'Delay(IN := Start, PT := T#2s);\nLamp := Delay.Q;\nr := REF(x);\na[1, 2] := x;',
    );
    expect(build('ST', 'Main', good)).toBeGreaterThan(0);
    const output = 'FUNCTION F : INT\nVAR_INPUT i : INT; END_VAR\nVAR_OUTPUT o : INT; END_VAR\nF := i;\no := i;\nEND_FUNCTION\n';
    const refused = {
      'POINTER TO': program('p : POINTER TO INT;'),
      ADR: program('', 'x := ADR(x);'),
      'arrays of arrays': program('a : ARRAY[1..2] OF ARRAY[1..3] OF INT;'),
      LTIME: program('t : LTIME;'),
      CHAR: program('c : CHAR;'),
      WCHAR: program('c : WCHAR;'),
      'VAR_OUTPUT of a FUNCTION': program('y : INT;', 'x := F(i := 1, o => y);', output),
    };
    // the model is told of each one in the sentence of what is refused, and nowhere else
    const [before, sentence] = languageNotes('ST', false).split('ZPLC refuses ');
    for (const [construct, text] of Object.entries(refused)) {
      expect(() => build('ST', 'Main', text), construct).toThrow();
      expect(sentence, construct).toMatch(new RegExp(`(?<![A-Z])${construct}(?![A-Z])`));
      expect(before, construct).not.toContain(construct);
    }
    expect(() => build('ST', 'Main', `CONFIGURATION C\nEND_CONFIGURATION\n${program('')}`)).toThrow();
    expect(before).toContain('with no CONFIGURATION');
  });

  test('the Ladder types are the ones of the loader, and the notes are of the language in hand, or of all of them', () => {
    const ladder = languageNotes('LD', false);
    for (const type of [...LD_CONTACT_TYPES, ...LD_COIL_TYPES]) expect(ladder).toContain(type);
    expect(ladder).not.toContain('An FBD file');
    // where the coil goes is how it is usually drawn: one in another column is accepted too
    expect(ladder).toContain('Put the coil or the block');
    expect(languageNotes('ST', false)).not.toContain('gridConfig');
    const all = languageNotes('ST', true);
    for (const word of ['gridConfig', 'branches', 'An FBD file', 'An SFC file', 'REF_TO']) expect(all).toContain(word);
    expect(all.length).toBeLessThan(6500);
  });
});
