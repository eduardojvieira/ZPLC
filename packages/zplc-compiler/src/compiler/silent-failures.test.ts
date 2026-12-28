/**
 * The silent failures of the compiler (2.1.0, decision D-33; spec 011 P1): a wrong program produces a located message.
 * Nothing becomes a comment, a default value or OK. Each describe block is one form that was accepted and built into
 * a program that did something else.
 */
import { describe, it, expect } from 'bun:test';
import { assemble } from '../assembler/index.ts';
import { Opcode } from '../assembler/opcodes.ts';
import { checkProject } from './check.ts';
import { CompilerError, compileST, compileToBinary } from './index.ts';
import { parse } from './parser.ts';
import { buildSymbolTable } from './symbol-table.ts';

const DECLARATIONS = '  s : STRING; t : STRING; u : STRING[10]; n : INT; d : DINT; r : REAL; l : LREAL; b : BOOL; tm : TIME;';

/** A program with the variables above; the body starts on line 5. */
function inProgram(body: string, extra = ''): string {
    return `PROGRAM P\nVAR\n${DECLARATIONS}${extra}\nEND_VAR\n${body}\nEND_PROGRAM\n`;
}

function failure(body: string, extra = ''): CompilerError {
    try {
        compileToBinary(inProgram(body, extra));
    } catch (e) {
        expect(e).toBeInstanceOf(CompilerError);
        return e as CompilerError;
    }
    throw new Error(`the build of \`${body.trim()}\` succeeded and produced an artifact`);
}

/** The column (1-based) of the first `needle` after the opening parenthesis of the statement `body`, which sits on line 5. */
const column = (body: string, needle: string): number => body.indexOf(needle, Math.max(0, body.indexOf('('))) + 1;

function compiles(body: string, extra = ''): void {
    expect(() => compileToBinary(inProgram(body, extra))).not.toThrow();
}

describe('a string function takes the arguments of its signature', () => {
    const wrongType: Array<[string, string, string, number]> = [
        // statement, the argument as written, the type it has, its position among the arguments
        ['  s := CONCAT(n, t);', 'n', 'INT', 1],
        ['  s := CONCAT(1, t);', '1', 'INT', 1],
        ['  s := CONCAT(t, TRUE);', 'TRUE', 'BOOL', 2],
        ['  s := CONCAT(t, tm);', 'tm', 'TIME', 2],
        ['  s := CONCAT(t, r);', 'r', 'REAL', 2],
        ['  s := LEFT(n, 2);', 'n', 'INT', 1],
        ['  n := LEN(n);', 'n', 'INT', 1],
        ['  n := FIND(s, n);', 'n', 'INT', 2],
        ['  n := STRCMP(s, 5);', '5', 'INT', 2],
        ['  b := EQ_STRING(s, 5);', '5', 'INT', 2],
        ['  b := NE_STRING(n, s);', 'n', 'INT', 1],
        ['  s := COPY(s, n);', 'n', 'INT', 2],
        ['  s := CLEAR(n);', 'n', 'INT', 1],
        ['  s := DELETE(n, 1, 1);', 'n', 'INT', 1],
        ['  s := INSERT(s, n, 1);', 'n', 'INT', 2],
        ['  s := REPLACE(s, 3, 1, 1);', '3', 'INT', 2],
        ['  s := MID(s, t, 1);', 't', 'STRING', 2],
        ['  s := RIGHT(s, t);', 't', 'STRING', 2],
    ];
    for (const [body, argument, type, position] of wrongType) {
        it(`${body.trim()} names the argument that is not what the function takes`, () => {
            const error = failure(body);
            expect(error.code).toBe('TYPE_MISMATCH');
            expect(error.phase).toBe('codegen');
            expect([error.line, error.column]).toEqual([5, column(body, argument)]);
            expect(error.detail).toContain(`argument ${position} ('${argument}')`);
            expect(error.detail).toContain(
                type === 'STRING' ? 'is a STRING, not an INT' : `is ${type === 'INT' ? 'an' : 'a'} ${type}, not a STRING`,
            );
        });
    }

    const wrongCount: Array<[string, string, number, string]> = [
        ['  s := CONCAT(s, t, u);', 'CONCAT', 3, 'CONCAT takes 2 arguments (S1, S2), but the call has 3'],
        ['  s := CONCAT(s);', 'CONCAT', 1, 'CONCAT takes 2 arguments (S1, S2), but the call has 1'],
        ['  s := CONCAT();', 'CONCAT', 0, 'CONCAT takes 2 arguments (S1, S2), but the call has 0'],
        ['  n := LEN(s, t);', 'LEN', 2, 'LEN takes 1 argument (S), but the call has 2'],
        ['  s := INSERT(s, t);', 'INSERT', 2, 'INSERT takes 3 arguments (S1, S2, POS), but the call has 2'],
        ['  s := MID(s, 1);', 'MID', 2, 'MID takes 3 arguments (S, POS, N), but the call has 2'],
        ['  s := REPLACE(s, t, 1);', 'REPLACE', 3, 'REPLACE takes 4 arguments (S1, S2, POS, N), but the call has 3'],
        ['  b := EQ_STRING(s);', 'EQ_STRING', 1, 'EQ_STRING takes 2 arguments (S1, S2), but the call has 1'],
    ];
    for (const [body, name, , message] of wrongCount) {
        it(`${body.trim()} says how many arguments ${name} takes`, () => {
            const error = failure(body);
            expect(error.code).toBe('INVALID_ARGUMENTS');
            expect([error.line, error.column]).toEqual([5, body.indexOf(name) + 1]);
            expect(error.detail).toContain(message);
        });
    }

    it('CONCAT with more than two arguments says to nest the calls', () => {
        expect(failure('  s := CONCAT(s, t, u);').detail).toContain('CONCAT(CONCAT(a, b), c)');
    });

    it('still builds every form that is right', () => {
        compiles(
            "  s := CONCAT(s, t);\n  s := CONCAT(CONCAT(s, t), u);\n  s := CONCAT('A', 'B');\n  s := CONCAT(LEFT(s, 2), RIGHT(t, 2));",
        );
        compiles(
            "  n := LEN(s) + FIND(s, 'x') + STRCMP(s, t);\n  s := LEFT(s, n);\n  s := MID(s, n, 2);\n  b := EQ_STRING(s, u) OR " +
                'NE_STRING(s, t);',
        );
        compiles("  s := INSERT(s, 'x', 1);\n  s := DELETE(s, 1, 1);\n  s := REPLACE(s, 'x', 1, 1);\n  s := COPY(t, s);\n  s := CLEAR(s);");
        compiles('  s := CONCAT(a[1], t);', '\n  a : ARRAY[1..2] OF STRING;');
    });
});

describe('an order comparison of two STRING values is refused and points to STRCMP', () => {
    for (const operator of ['<', '>', '<=', '>=']) {
        it(`s ${operator} t`, () => {
            const body = `  b := s ${operator} t;`;
            const error = failure(body);
            expect(error.code).toBe('UNSUPPORTED_CONSTRUCT');
            expect([error.line, error.column]).toEqual([5, column(body, 's')]);
            expect(error.detail).toContain(`The operator ${operator} is not defined on STRING values`);
            expect(error.detail).toContain(`STRCMP(a, b) ${operator} 0`);
        });
    }

    it('a literal, a function result and a member are refused the same way', () => {
        expect(failure("  b := 'a' < 'b';").code).toBe('UNSUPPORTED_CONSTRUCT');
        expect(failure("  b := LEFT(s, 1) >= 'm';").detail).toContain('STRCMP(a, b) >= 0');
        expect(failure('  b := a[1] <= t;', '\n  a : ARRAY[1..2] OF STRING;').detail).toContain('STRCMP(a, b) <= 0');
    });

    it('any other operator on STRING values is refused with its name', () => {
        for (const [operator, body] of [
            ['-', '  s := s - t;'],
            ['*', '  s := s * t;'],
            ['/', '  s := s / t;'],
            ['MOD', '  s := s MOD t;'],
            ['AND', '  b := s AND t;'],
        ] as const) {
            const error = failure(body);
            expect(error.code === 'UNSUPPORTED_CONSTRUCT' || error.code === 'TYPE_MISMATCH').toBe(true);
            expect([error.line, error.column]).toEqual([5, body.indexOf(':=') + 4]);
            if (error.code === 'UNSUPPORTED_CONSTRUCT')
                expect(error.detail).toContain(`The operator ${operator} is not defined on STRING values`);
        }
    });

    it('still builds the comparisons that are defined, and STRCMP in their place', () => {
        compiles(
            "  b := s = t;\n  b := s <> t;\n  b := s = 'x';\n  b := LEFT(s, 1) <> 'x';\n  b := STRCMP(s, t) < 0;\n  b := STRCMP(s, t) >= " +
                '0;',
        );
    });
});

describe('an integer result of a standard function goes to a REAL as an INT variable does', () => {
    /** The assembly of one statement. */
    const assembly = (statement: string): string => compileST(inProgram(statement));
    /** The lines of the cycle after `marker` that convert the value to `to`. */
    const converts = (statement: string, marker: string, to: 'I2F' | 'I2D'): boolean =>
        new RegExp(`${marker}\\n\\s+${to}\\n`).test(assembly(statement));

    it('converts the INT of LEN, FIND and STRCMP in a REAL and in an LREAL', () => {
        for (const [call, marker] of [
            ['LEN(s)', 'STRLEN'],
            ['FIND(s, t)', 'CALL _zplc_strfind'],
            ['STRCMP(s, t)', 'STRCMP'],
        ] as const) {
            expect([call, converts(`  r := ${call};`, marker, 'I2F')]).toEqual([call, true]);
            expect([call, converts(`  l := ${call};`, marker, 'I2D')]).toEqual([call, true]);
        }
    });

    it('converts the DINT of UPTIME and CYCLE_TIME, and an integer function inside a REAL expression', () => {
        expect(converts('  r := UPTIME();', 'GET_TICKS', 'I2F')).toBe(true);
        expect(assembly('  r := CYCLE_TIME();')).toContain('I2F');
        expect(converts('  r := LEN(s) + 1.5;', 'STRLEN', 'I2F')).toBe(true);
    });

    it('passes the conversion on to a REAL parameter of a function', () => {
        const source =
            `FUNCTION Half : REAL\nVAR_INPUT x : REAL; END_VAR\n  Half := x / ` +
            `2.0;\nEND_FUNCTION\n${inProgram('  r := Half(LEN(s));')}`;
        expect(compileST(source)).toMatch(/STRLEN\n\s+I2F\n/);
    });

    it('leaves the assembly of an integer target as it was', () => {
        expect(assembly('  n := LEN(s);')).not.toContain('I2F');
        expect(assembly('  d := LEN(s) + FIND(s, t) + STRCMP(s, t);')).not.toContain('I2F');
        expect(assembly('  b := LEN(s) > 2;')).not.toContain('I2F');
    });
});

describe('a call of a function that does not exist says so and lists the nearest valid names', () => {
    it('INT_TO_STRING does not exist, in a STRING assignment and in any other place', () => {
        for (const body of [
            '  s := INT_TO_STRING(n);',
            '  n := INT_TO_STRING(n);',
            '  b := LEN(INT_TO_STRING(n)) > 1;',
            '  s := CONCAT(s, INT_TO_STRING(n));',
        ]) {
            const error = failure(body);
            expect(error.code).toBe('UNKNOWN_FUNCTION');
            expect([error.line, error.column]).toEqual([5, body.indexOf('INT_TO_STRING') + 1]);
            expect(error.detail).toContain("There is no function 'INT_TO_STRING'");
            expect(error.detail).toMatch(/Nearest valid names: [A-Z_0-9]+(, [A-Z_0-9]+){0,2}$/);
        }
    });

    it('lists at most three names, the closest first, standard functions and the functions of the project alike', () => {
        const error = failure('  n := MAXX(n, 1);', '');
        expect(error.code).toBe('UNKNOWN_FUNCTION');
        const names = error.detail.split('Nearest valid names: ')[1]!.split(', ');
        expect(names.length).toBeLessThanOrEqual(3);
        expect(names[0]).toBe('MAX');

        const source =
            'FUNCTION Twice : INT\nVAR_INPUT v : INT; END_VAR\n  Twice := v * 2;\nEND_FUNCTION\n' + inProgram('  n := Twise(n);');
        try {
            compileToBinary(source);
            throw new Error('built');
        } catch (e) {
            expect((e as CompilerError).detail).toContain('Nearest valid names: Twice');
        }
    });

    it('a wrong name of a variable gets the near ones in reach, and a wrong member the members (WE-10)', () => {
        const detail = (body: string) => {
            const other = 'PROGRAM Other\nVAR Lamps : BOOL; END_VAR\n  Lamps := TRUE;\nEND_PROGRAM\n';
            const main = `PROGRAM P\nVAR Lamp : BOOL; Hold : TON; END_VAR\n  ${body}\nEND_PROGRAM\n`;
            return checkProject([
                { ref: 'src/other.st', content: other },
                { ref: 'src/p.st', content: main },
            ])[0]!.message;
        };
        // `Lamps` is a variable of another program: it is not offered
        expect(detail('Lampp := TRUE;')).toBe(
            "Unknown identifier 'Lampp'. Declare it in a VAR block, or in a diagram in its declarations. " + 'Nearest valid names: Lamp',
        );
        expect(detail('Lamp := Hold.Done;')).toBe("Unknown member 'Done' on FB 'TON'. Its members: IN, Q, PT, ET");
        expect(detail('TON(IN := Lamp, PT := T#1s);')).toStartWith("'TON' is a function block, not a function: declare an instance of it");
    });

    it('lists no name when nothing is near, and still says the function does not exist', () => {
        const error = failure('  n := QQQQQQQQQQ(n);');
        expect(error.code).toBe('UNKNOWN_FUNCTION');
        expect(error.detail).toContain("There is no function 'QQQQQQQQQQ'");
        expect(error.detail).not.toContain('Nearest');
    });

    it('a call statement of a name that is neither a function nor an instance says the same', () => {
        const error = failure('  Twise(1);');
        expect(error.code).toBe('UNKNOWN_FUNCTION');
        expect([error.line, error.column]).toEqual([5, 3]);
        expect(error.detail).toContain("There is no function or function block instance 'Twise'");
    });
});

describe('a VAR_EXTERNAL of a function block is checked as the one of a program is', () => {
    const detail = (source: string): CompilerError => {
        try {
            compileToBinary(source);
        } catch (e) {
            return e as CompilerError;
        }
        throw new Error('the build succeeded and produced an artifact');
    };
    const block = (declaration: string, global = 'VAR_GLOBAL G : INT; END_VAR\n') =>
        `${global}FUNCTION_BLOCK F\n${declaration}\nEND_FUNCTION_BLOCK\nPROGRAM P\nVAR f : F; END_VAR\n  f();\nEND_PROGRAM\n`;
    const program = (declaration: string, global = 'VAR_GLOBAL G : INT; END_VAR\n') => `${global}PROGRAM P\n${declaration}\nEND_PROGRAM\n`;

    it('a name that is no VAR_GLOBAL gives the diagnostic of the program, at the name', () => {
        const inBlock = detail(block('VAR_EXTERNAL Missing : INT; END_VAR', ''));
        const inProgram = detail(program('VAR_EXTERNAL Missing : INT; END_VAR', ''));
        expect(inBlock.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inBlock.detail).toBe(inProgram.detail);
        expect(inBlock.detail).toBe("VAR_EXTERNAL 'Missing' has no VAR_GLOBAL declaration");
        expect([inBlock.line, inBlock.column]).toEqual([2, 14]);
    });

    it('another type than its VAR_GLOBAL gives the diagnostic of the program, at the name', () => {
        const inBlock = detail(block('VAR_EXTERNAL G : REAL; END_VAR'));
        const inProgram = detail(program('VAR_EXTERNAL G : REAL; END_VAR'));
        expect(inBlock.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inBlock.detail).toBe(inProgram.detail);
        expect(inBlock.detail).toBe("VAR_EXTERNAL 'G' is declared with another type than its VAR_GLOBAL");
        expect([inBlock.line, inBlock.column]).toEqual([3, 14]);
    });

    it('a right declaration still builds, before or after the global, and a global used without it is not refused', () => {
        expect(() => compileToBinary(block('VAR_EXTERNAL G : INT; END_VAR\n  G := G + 1;'))).not.toThrow();
        const after =
            `FUNCTION_BLOCK F\nVAR_EXTERNAL G : INT; END_VAR\n  G := 1;\nEND_FUNCTION_BLOCK\nVAR_GLOBAL G : INT; ` +
            `END_VAR\nPROGRAM P\nVAR f : F; END_VAR\n  f();\nEND_PROGRAM\n`;
        expect(() => compileToBinary(after)).not.toThrow();
        expect(() => compileToBinary(block('  G := G + 1;'))).not.toThrow();
        expect(() => compileToBinary(program('  G := G + 1;'))).not.toThrow();
    });
});

function runOnVM(assembly: string, memory: Uint8Array = new Uint8Array(0x10000)): void {
    const { bytecode } = assemble(assembly);
    const ram = new DataView(memory.buffer, memory.byteOffset, memory.byteLength);
    const code = new DataView(bytecode.buffer, bytecode.byteOffset, bytecode.byteLength);
    const stack: number[] = [];
    const pop = (): number => {
        const value = stack.pop();
        if (value === undefined) throw new Error('stack underflow');
        return value >>> 0;
    };
    const s16 = (v: number): number => (v << 16) >> 16;
    const s8 = (v: number): number => (v << 24) >> 24;
    let pc = 0;
    for (let steps = 0; steps < 10_000; steps += 1) {
        const op = bytecode[pc]!;
        switch (op) {
            case Opcode.HALT:
                return;
            case Opcode.ADD: {
                const b = pop() | 0;
                const a = pop() | 0;
                stack.push((a + b) >>> 0);
                pc += 1;
                break;
            }
            case Opcode.PUSH8:
                stack.push(s8(bytecode[pc + 1]!) >>> 0);
                pc += 2;
                break;
            case Opcode.PUSH16:
                stack.push(s16(code.getInt16(pc + 1, true)) >>> 0);
                pc += 3;
                break;
            case Opcode.PUSH32:
                stack.push(code.getUint32(pc + 1, true));
                pc += 5;
                break;
            case Opcode.LOAD8:
                stack.push(ram.getUint8(code.getUint16(pc + 1, true)));
                pc += 3;
                break;
            case Opcode.LOAD16:
                stack.push(s16(ram.getInt16(code.getUint16(pc + 1, true), true)) >>> 0);
                pc += 3;
                break;
            case Opcode.STORE8:
                ram.setUint8(code.getUint16(pc + 1, true), pop() & 0xff);
                pc += 3;
                break;
            case Opcode.STORE16:
                ram.setInt16(code.getUint16(pc + 1, true), s16(pop()), true);
                pc += 3;
                break;
            case Opcode.STORE32:
                ram.setUint32(code.getUint16(pc + 1, true), pop(), true);
                pc += 3;
                break;
            case Opcode.EXT16:
                stack.push(s16(pop()) >>> 0);
                pc += 1;
                break;
            case Opcode.JMP:
                pc = code.getUint16(pc + 1, true);
                break;
            case Opcode.JZ: {
                const target = code.getUint16(pc + 1, true);
                pc = pop() === 0 ? target : pc + 3;
                break;
            }
            case Opcode.JNZ: {
                const target = code.getUint16(pc + 1, true);
                pc = pop() !== 0 ? target : pc + 3;
                break;
            }
            default:
                throw new Error(`unhandled opcode 0x${op.toString(16)} at ${pc}`);
        }
    }
    throw new Error('VM step limit exceeded');
}

describe('a VAR_EXTERNAL of a method is checked as the one of a program is', () => {
    const detail = (source: string): CompilerError => {
        try {
            compileToBinary(source);
        } catch (e) {
            return e as CompilerError;
        }
        throw new Error('the build succeeded and produced an artifact');
    };
    const method = (declaration: string, global = 'VAR_GLOBAL G : INT; END_VAR\n') =>
        `${global}FUNCTION_BLOCK F\nMETHOD PUBLIC M : INT\n${declaration}\nEND_METHOD\nEND_FUNCTION_BLOCK\n` +
        `PROGRAM P\nVAR f : F; r : INT; END_VAR\n  r := f.M();\nEND_PROGRAM\n`;
    const ifaceMethod = (declaration: string, global = 'VAR_GLOBAL G : INT; END_VAR\n') =>
        `${global}INTERFACE I\nMETHOD M : INT\n${declaration}\nEND_METHOD\nEND_INTERFACE\nPROGRAM P\nEND_PROGRAM\n`;
    const program = (declaration: string, global = 'VAR_GLOBAL G : INT; END_VAR\n') => `${global}PROGRAM P\n${declaration}\nEND_PROGRAM\n`;

    it('a name that is no VAR_GLOBAL gives the diagnostic of the program, at the name', () => {
        const inMethod = detail(method('VAR_EXTERNAL Missing : INT; END_VAR', ''));
        const inIface = detail(ifaceMethod('VAR_EXTERNAL Missing : INT; END_VAR', ''));
        const inProgram = detail(program('VAR_EXTERNAL Missing : INT; END_VAR', ''));
        expect(inMethod.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inMethod.detail).toBe(inProgram.detail);
        expect(inMethod.detail).toBe("VAR_EXTERNAL 'Missing' has no VAR_GLOBAL declaration");
        expect([inMethod.line, inMethod.column]).toEqual([3, 14]);
        expect(inIface.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inIface.detail).toBe(inProgram.detail);
        expect([inIface.line, inIface.column]).toEqual([3, 14]);
    });

    it('another type than its VAR_GLOBAL gives the diagnostic of the program, at the name', () => {
        const inMethod = detail(method('VAR_EXTERNAL G : REAL; END_VAR'));
        const inIface = detail(ifaceMethod('VAR_EXTERNAL G : REAL; END_VAR'));
        const inProgram = detail(program('VAR_EXTERNAL G : REAL; END_VAR'));
        expect(inMethod.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inMethod.detail).toBe(inProgram.detail);
        expect(inMethod.detail).toBe("VAR_EXTERNAL 'G' is declared with another type than its VAR_GLOBAL");
        expect([inMethod.line, inMethod.column]).toEqual([4, 14]);
        expect(inIface.code).toBe('INVALID_EXTERNAL_DECLARATION');
        expect(inIface.detail).toBe(inProgram.detail);
        expect([inIface.line, inIface.column]).toEqual([4, 14]);
    });

    it('a right declaration builds, takes no instance storage, reads and writes the global, and keeps its value between calls', () => {
        const source = [
            'VAR_GLOBAL G : INT := 10; END_VAR',
            'FUNCTION_BLOCK F',
            'VAR x : INT; END_VAR',
            'METHOD PUBLIC Bump : INT',
            'VAR_EXTERNAL G : INT; END_VAR',
            '  G := G + 1;',
            '  Bump := G;',
            'END_METHOD',
            'END_FUNCTION_BLOCK',
            'PROGRAM P',
            'VAR',
            '  f : F;',
            '  r1 AT %QW0 : INT;',
            '  r2 AT %QW1 : INT;',
            'END_VAR',
            '  r1 := f.Bump();',
            '  r2 := f.Bump();',
            'END_PROGRAM',
        ].join('\n');

        const compiled = compileToBinary(source, { generateDebugMap: true });
        expect(buildSymbolTable(parse(source)).getFBDefinition('F')?.size).toBe(2);
        expect(compiled.debugMap?.pou['P']?.vars['__M_F_Bump_G']).toBeUndefined();

        const memory = new Uint8Array(0x10000);
        runOnVM(compiled.assembly, memory);
        const view = new DataView(memory.buffer);
        expect(view.getInt16(0x1000, true)).toBe(11);
        expect(view.getInt16(0x1002, true)).toBe(12);

        // Second scan keeps the global value rather than re-initialising it
        runOnVM(compiled.assembly, memory);
        expect(view.getInt16(0x1000, true)).toBe(13);
        expect(view.getInt16(0x1002, true)).toBe(14);

        const after =
            'FUNCTION_BLOCK F\nMETHOD PUBLIC M\nVAR_EXTERNAL G : INT; END_VAR\n  G := 1;\nEND_METHOD\nEND_FUNCTION_BLOCK\n' +
            'VAR_GLOBAL G : INT; END_VAR\nPROGRAM P\nVAR f : F; END_VAR\n  f.M();\nEND_PROGRAM\n';
        expect(() => compileToBinary(after)).not.toThrow();
        expect(() => compileToBinary(ifaceMethod('VAR_EXTERNAL G : INT; END_VAR'))).not.toThrow();
    });
});
