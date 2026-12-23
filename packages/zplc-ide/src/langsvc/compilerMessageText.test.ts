/**
 * The messages of the compiler that the application shows in the language of the interface. Every text here is the one the
 * compiler gives now: when its wording changes and the catalog does not, the message stays in English and this file fails.
 */
import { describe, expect, it } from 'bun:test';
import { checkProject } from '@zplc/compiler';

import { box, contact, ldFile, variable } from '../transpiler/ldFunctionFixture';
import { compileSingleFileWithTask } from '../compiler/index';
import { compilerMessageEn } from '../i18n/catalog/compilerMessage';
import { compilerMessageText, matchedTemplate } from './compilerMessageText';

/** The first message of the compiler for `statement`, in a program with a variable of each type. */
function real(statement: string, before = ''): string {
  const content =
    `${before}PROGRAM P\nVAR\n  d : DATE; e : DATE; dt : DT; t : TIME; n : DINT; q : BOOL; r : REAL; b : BOOL; s : STRING; w : WORD;\n` +
    `END_VAR\n  ${statement}\nEND_PROGRAM\n`;
  const found = checkProject([{ ref: 'src/main.st', content }], { reportWarnings: ['FUNCTION_OUTPUT_NOT_READABLE'] });
  expect(found.length).toBeGreaterThan(0);
  return found[0]!.message;
}

const withOutput = (section: string) =>
  `FUNCTION F : INT\nVAR_INPUT x : INT; END_VAR\n${section} rest : INT; END_VAR\n  F := x; rest := x;\nEND_FUNCTION\n`;

/** For each text of the catalog: how the compiler is made to say it, and words its Spanish has to hold. */
const CASES: Record<Exclude<keyof typeof compilerMessageEn, 'compiler.generatedPosition'>, [message: () => string, spanish: string[]]> = {
  'compiler.dateArithmetic': [
    () => real('t := d - e;'),
    ['El operador - no acepta un DATE', '(UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400', 'hasta 49 días'],
  ],
  'compiler.dateMixedOperator': [() => real('q := d > dt;'), ['El operador > no puede mezclar un DATE con un DT', 'hasta 49 días']],
  'compiler.dateMixedFunction': [() => real('dt := MAX(d, dt);'), ['MAX no puede mezclar un DATE con un DT', 'hasta 49 días']],
  'compiler.noConversion': [() => real('dt := d;'), ['ninguna función convierte DATE en DT', 'declare ambos con el mismo tipo']],
  'compiler.shiftReal': [() => real('r := SHL(r, 1);'), ['SHL no acepta un valor de tipo REAL', 'use * o /', 'REAL_TO_DINT']],
  'compiler.shiftBool': [() => real('b := ROL(b, 1);'), ['ROL no acepta un valor de tipo BOOL', 'BOOL_TO_WORD']],
  'compiler.shiftText': [() => real('w := SHR(s, 1);'), ['SHR no acepta un valor de tipo STRING']],
  'compiler.shiftCountConvert': [() => real('w := ROR(w, r);'), ['la cantidad N de ROR debe ser un entero', 'REAL_TO_INT']],
  'compiler.shiftCount': [() => real('w := SHL(w, d);'), ['la cantidad N de SHL debe ser un entero', 'DATE']],
  'compiler.functionOutput': [
    () => real('n := F(1);', withOutput('VAR_OUTPUT')),
    ["El VAR_OUTPUT 'rest' de la FUNCTION F", 'use un FUNCTION_BLOCK'],
  ],
};

describe('the messages of the compiler in the language of the interface', () => {
  it.each(Object.entries(CASES))('%s is the text the compiler gives, and it is shown in Spanish', (key, [message, spanish]) => {
    const text = message();
    expect(matchedTemplate(text)).toBe(key as never);
    const shown = compilerMessageText(text, 'es');
    for (const words of spanish) expect(shown).toContain(words);
    expect(shown).not.toMatch(/\{\w+\}/);
    expect(shown).not.toMatch(/\b(the|must|cannot|does not)\b/);
    expect(compilerMessageText(text, 'en')).toBe(text);
  });

  it('a VAR_IN_OUT of a function has the same text', () => {
    expect(compilerMessageText(real('n := F(1);', withOutput('VAR_IN_OUT')), 'es')).toContain("El VAR_IN_OUT 'rest' de la FUNCTION F");
  });

  it('a message about a diagram keeps the name of its element, and the note about the position is translated', () => {
    const diagram = ldFile(
      { local: [variable('Go', 'BOOL'), variable('A', 'DATE'), variable('B', 'DATE'), variable('Gap', 'TIME')] },
      contact('go', 'Go'),
      box('fn', 'SUB', ['A', 'B'], 'Gap'),
    );
    let text = '';
    try {
      compileSingleFileWithTask(JSON.stringify(diagram), 'LD', { sourceRef: 'main.ld.json' });
    } catch (error) {
      text = (error as { detail: string }).detail;
    }
    const shown = compilerMessageText(text, 'es');
    expect(shown).toStartWith("LD rung 'r1', cell 0,1: ");
    expect(shown).toContain('El operador - no acepta un DATE');
    expect(shown).toEndWith('(posición en el texto estructurado generado)');
  });

  it('every other message stays as the compiler wrote it', () => {
    const other = real('n := nobody;');
    expect(matchedTemplate(other)).toBeUndefined();
    expect(compilerMessageText(other, 'es')).toBe(other);
    expect(compilerMessageText('', 'es')).toBe('');
  });
});
