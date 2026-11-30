/**
 * The silent failures of the compiler (2.1.0, decision D-33; spec 011 P1): a wrong program produces a located message.
 * Nothing becomes a comment, a default value or OK. Each describe block is one form that was accepted and built into
 * a program that did something else.
 */
import { describe, it, expect } from 'bun:test';
import { CompilerError, compileToBinary } from './index.ts';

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
            expect(error.detail).toContain(type === 'STRING' ? 'is a STRING, not an INT' : `is ${type === 'INT' ? 'an' : 'a'} ${type}, not a STRING`);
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
        compiles("  s := CONCAT(s, t);\n  s := CONCAT(CONCAT(s, t), u);\n  s := CONCAT('A', 'B');\n  s := CONCAT(LEFT(s, 2), RIGHT(t, 2));");
        compiles("  n := LEN(s) + FIND(s, 'x') + STRCMP(s, t);\n  s := LEFT(s, n);\n  s := MID(s, n, 2);\n  b := EQ_STRING(s, u) OR NE_STRING(s, t);");
        compiles("  s := INSERT(s, 'x', 1);\n  s := DELETE(s, 1, 1);\n  s := REPLACE(s, 'x', 1, 1);\n  s := COPY(t, s);\n  s := CLEAR(s);");
        compiles('  s := CONCAT(a[1], t);', '\n  a : ARRAY[1..2] OF STRING;');
    });
});
