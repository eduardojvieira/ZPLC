/**
 * Forms that the checks of silent-failures.test.ts let through: an untyped value as a text argument, the texts of SEL, MUX and
 * method calls, arithmetic on UPTIME and CYCLE_TIME stored in a REAL, and VAR_EXTERNAL with an alias or a name already taken.
 */
import { describe, expect, it } from 'bun:test';
import { assemble } from '../assembler/index.ts';
import { Opcode } from '../assembler/opcodes.ts';
import { CompilerError, compileST, compileToBinary } from './index.ts';

const BLOCK = 'FUNCTION_BLOCK F\nVAR_INPUT x : STRING[10]; END_VAR\nMETHOD Nm : STRING[10]\n  Nm := x;\nEND_METHOD\nEND_FUNCTION_BLOCK\n';
const DECLARATIONS =
    's : STRING; t : STRING; n : INT; r : REAL; l : LREAL; b : BOOL; tm : TIME; li : LINT; f : F; g : F; pr : REF_TO REAL;';
const program = (body: string) => `${BLOCK}PROGRAM P\nVAR ${DECLARATIONS} END_VAR\n${body}\nEND_PROGRAM\n`;

function failure(source: string): CompilerError {
    try {
        compileToBinary(source);
    } catch (e) {
        expect(e).toBeInstanceOf(CompilerError);
        return e as CompilerError;
    }
    throw new Error(`the build succeeded: ${source}`);
}
const refusal = (body: string) => failure(program(body));
const builds = (source: string) => expect(() => compileToBinary(source)).not.toThrow();

const TEXTLESS = [
    'UPTIME()',
    'CYCLE_TIME()',
    '-UPTIME()',
    'UPTIME() - CYCLE_TIME()',
    'EQ_STRING(s, t)',
    'NORM_X(r, r, r)',
    'f',
    'pr',
    'NULL',
    '-s',
];

describe('a value that is no text is refused where a text is taken', () => {
    for (const value of TEXTLESS) {
        it(`CONCAT(${value}, t), LEN(${value})`, () => {
            const concat = refusal(`s := CONCAT(${value}, t);`);
            expect([concat.code, concat.line, concat.column]).toEqual(['TYPE_MISMATCH', 9, 13]);
            expect(concat.detail).toMatch(/^CONCAT argument 1 \('.+'\) is (not|an? \w+, not) a STRING \(parameter S1\)/);
            expect(refusal(`n := LEN(${value});`).code).toBe('TYPE_MISMATCH');
        });
    }
    it('a REAL, a BOOL, a TIME and a 64-bit value are no count', () => {
        for (const value of ['r', 'TRUE', 'tm', 'l', 'li', 's']) {
            expect([value, refusal(`s := LEFT(t, ${value});`).code]).toEqual([value, 'TYPE_MISMATCH']);
        }
        builds(program('s := LEFT(t, n); s := LEFT(t, UPTIME()); s := MID(t, LEN(s), 2);'));
    });
    it('a name that does not exist keeps its own diagnostic', () => {
        expect(refusal('s := CONCAT(Nowhere, t);').code).toBe('UNKNOWN_IDENTIFIER');
        expect(refusal('s := CONCAT(NoSuch(1), t);').code).toBe('UNKNOWN_FUNCTION');
        expect(refusal('s := CONCAT(f.NoSuch(), t);').code).toBe('UNKNOWN_METHOD');
    });
    it('a text compared with a value that is no text', () => {
        for (const value of ['UPTIME()', 'f', 'NULL']) expect(refusal(`b := s = ${value};`).code).toBe('TYPE_MISMATCH');
    });
    it('an operator of one operand, and the power', () => {
        for (const [body, sign] of [
            ['b := NOT s;', 'NOT'],
            ['n := -s;', '-'],
            ['r := s ** t;', '**'],
        ] as const) {
            expect(refusal(body).detail).toBe(`The operator ${sign} is not defined on STRING values`);
        }
    });
});

describe('SEL, MUX and a method give a text', () => {
    it('it is an argument of a string function', () => {
        builds(program("s := CONCAT(SEL(b, 'OFF', 'ON'), t); n := LEN(MUX(n, s, t)); s := CONCAT(f.Nm(), g.Nm());"));
    });
    it('an order comparison is refused and an equality compares the characters', () => {
        for (const pair of [
            ['f.Nm()', 'g.Nm()'],
            ['SEL(b, s, t)', 'SEL(b, t, s)'],
        ]) {
            expect(refusal(`b := ${pair.join(' < ')};`).code).toBe('UNSUPPORTED_CONSTRUCT');
            expect(compileST(program(`b := ${pair.join(' = ')};`))).toContain('STRCMP');
        }
    });
});

describe('arithmetic on UPTIME and CYCLE_TIME converts to REAL and LREAL', () => {
    for (const value of [
        '-UPTIME()',
        'UPTIME() - CYCLE_TIME()',
        'UPTIME() + UPTIME() + 1',
        'UPTIME() / 3',
        'UPTIME() MOD 7',
        'SHL(UPTIME(), 1)',
    ]) {
        it(value, () => {
            const code = (target: string) => assemble(compileST(program(`${target} := ${value};`))).bytecode;
            expect([...code('r')]).toContain(Opcode.I2F);
            expect([...code('l')]).toContain(Opcode.I2D);
        });
    }
});

describe('VAR_EXTERNAL in a FUNCTION_BLOCK and a METHOD, as in a PROGRAM', () => {
    const inBlock = (pre: string, external: string, own = '') =>
        `${pre}FUNCTION_BLOCK B\nVAR_EXTERNAL ${external} END_VAR\n${own}\nEND_FUNCTION_BLOCK\nPROGRAM P\nVAR b : B; ` +
        `END_VAR\nb();\nEND_PROGRAM\n`;
    const inMethod = (pre: string, external: string, own = '', member = '') =>
        `${pre}FUNCTION_BLOCK B\n${member}\nMETHOD M : INT\nVAR_EXTERNAL ${
            external
        } END_VAR\n${own}\nM := 1;\nEND_METHOD\nEND_FUNCTION_BLOCK\n` +
        'PROGRAM P\nVAR b : B; n : INT; END_VAR\nn := b.M();\nEND_PROGRAM\n';
    for (const [type, base] of [
        ['AL', 'INT'],
        ['AL', 'ARRAY[0..2] OF INT'],
        ['AL', 'STRING[12]'],
        ['ARRAY[0..2] OF AL', 'INT'],
    ]) {
        it(`the alias of ${base} as ${type}`, () => {
            const pre = `TYPE AL : ${base}; END_TYPE\nVAR_GLOBAL G : ${type}; END_VAR\n`;
            builds(inBlock(pre, `G : ${type};`));
            builds(inMethod(pre, `G : ${type};`));
        });
    }
    it('a type that does not exist', () => {
        const pre = 'VAR_GLOBAL G : INT; END_VAR\n';
        expect(failure(inBlock(pre, 'G : NOSUCH;')).code).toBe('UNKNOWN_TYPE');
        expect(failure(inMethod(pre, 'G : NOSUCH;')).code).toBe('UNKNOWN_TYPE');
    });
    it('a name that the block or the method has already', () => {
        const pre = 'VAR_GLOBAL G : INT; M : INT; END_VAR\n';
        for (const source of [
            inBlock(pre, 'G : INT;', 'VAR g : INT; END_VAR'),
            inBlock(pre, 'G : INT;', 'VAR_INPUT G : INT; END_VAR'),
            inMethod(pre, 'G : INT;', 'VAR G : INT; END_VAR'),
            inMethod(pre, 'G : INT;', '', 'VAR G : INT; END_VAR'),
            inMethod(pre, 'M : INT;'),
        ]) {
            expect(failure(source).code).toBe('DUPLICATE_DECLARATION');
        }
    });
});
