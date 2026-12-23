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

  test('the Structured Text it describes compiles, and what it says is refused is refused', () => {
    const program = (declarations: string, body = '', before = '') =>
      `${before}PROGRAM Main\nVAR\nx : INT; Start AT %I0.0 : BOOL; ${declarations}\nEND_VAR\n${body}\nEND_PROGRAM\n`;
    const good = program(
      'Delay : TON; Lamp AT %Q0.0 : BOOL; a : ARRAY[1..2, 1..3] OF INT; r : REF_TO INT;',
      'Delay(IN := Start, PT := T#2s);\nLamp := Delay.Q;\nr := REF(x);\na[1, 2] := x;',
    );
    expect(build('ST', 'Main', good)).toBeGreaterThan(0);
    const output = 'FUNCTION F : INT\nVAR_INPUT i : INT; END_VAR\nVAR_OUTPUT o : INT; END_VAR\nF := i;\no := i;\nEND_FUNCTION\n';
    for (const [name, text] of Object.entries({
      pointer: program('p : POINTER TO INT;'),
      adr: program('', 'x := ADR(x);'),
      nested: program('a : ARRAY[1..2] OF ARRAY[1..3] OF INT;'),
      ltime: program('t : LTIME;'),
      char: program('c : CHAR;'),
      wchar: program('c : WCHAR;'),
      configuration: `CONFIGURATION C\nEND_CONFIGURATION\n${program('')}`,
      functionOutput: program('y : INT;', 'x := F(i := 1, o => y);', output),
    }))
      expect(() => build('ST', 'Main', text), name).toThrow();
  });

  test('the Ladder types are the ones of the loader, and the notes are of the language in hand, or of all of them', () => {
    const ladder = languageNotes('LD', false);
    for (const type of [...LD_CONTACT_TYPES, ...LD_COIL_TYPES]) expect(ladder).toContain(type);
    expect(ladder).not.toContain('An FBD file');
    expect(languageNotes('ST', false)).not.toContain('gridConfig');
    const all = languageNotes('ST', true);
    for (const word of ['gridConfig', 'branches', 'An FBD file', 'An SFC file', 'REF_TO']) expect(all).toContain(word);
    expect(all.length).toBeLessThan(6500);
  });
});
