import { describe, expect, test } from 'bun:test';

import { CompilerError, compileToBinary } from './index.ts';

// CMP-014: SHL, SHR, ROL and ROR move the bits of an integer or a bit string by an integer count. A REAL, an LREAL or a
// BOOL as IN, and a count that is not an integer, gave garbage without a message in 2.0: the build refuses them.

interface Found {
    code: string;
    line: number;
    column: number;
    detail: string;
}

/** The errors of `statement`, which is on line 5 of a program that has a variable of each type. */
function body(statement: string): Found[] {
    const source =
        'PROGRAM P\nVAR\n  r : REAL; l : LREAL; b : BOOL; i : INT; w : WORD; u : USINT; li : LINT; lw : LWORD; ' +
        't : TIME; s : STRING; d : DATE;\n' +
        `END_VAR\n  ${statement}\nEND_PROGRAM\n`;
    try {
        compileToBinary(source);
    } catch (caught) {
        return ((caught as CompilerError).errors ?? [caught]).map(({ code, line, column, detail }) => ({
            code: String(code),
            line,
            column,
            detail,
        }));
    }
    return [];
}

const SHIFTS = ['SHL', 'SHR', 'ROL', 'ROR'];

describe.each(SHIFTS)('%s refuses what has no bits to move (CMP-014)', (name) => {
    test.each([
        ['r', 'r', 'REAL', 'use * or /'],
        ['r', '0.5', 'REAL', 'use * or /'],
        ['r', 'i + r', 'REAL', 'use * or /'],
        ['l', 'l', 'LREAL', 'use * or /'],
        ['b', 'b', 'BOOL', 'BOOL_TO_WORD'],
        ['b', 'TRUE', 'BOOL', 'BOOL_TO_WORD'],
        ['i', 's', 'STRING', 'a bit string'],
    ] as const)('%s := of IN %s, a %s', (target, value, type, advice) => {
        const found = body(`${target} := ${name}(${value}, 1);`);
        expect(found.map((each) => [each.code, each.line])).toEqual([['UNSUPPORTED_ARGUMENT_TYPE', 5]]);
        expect(found[0]!.detail).toContain(`${name} does not take`);
        expect(found[0]!.detail).toContain(type);
        expect(found[0]!.detail).toContain(advice);
    });

    test.each([
        ['r', 'REAL', 'REAL_TO_INT'],
        ['1.0', 'REAL', 'REAL_TO_INT'],
        ['l', 'LREAL', 'LREAL_TO_INT'],
        ['b', 'BOOL', 'BOOL_TO_INT'],
        ['t', 'TIME', 'TIME_TO_INT'],
        ['d', 'DATE', 'integer'],
        ["'a'", 'STRING', 'integer'],
    ] as const)('a count %s, a %s', (count, type, advice) => {
        for (const [target, value] of [
            ['i', 'i'],
            ['lw', 'lw'],
        ]) {
            const found = body(`${target} := ${name}(${value}, ${count});`);
            expect(found.map((each) => [each.code, each.line])).toEqual([['UNSUPPORTED_ARGUMENT_TYPE', 5]]);
            expect(found[0]!.detail).toContain(`the count N of ${name}`);
            expect(found[0]!.detail).toContain(type);
            expect(found[0]!.detail).toContain(advice);
        }
    });

    test('integers, bit strings, literals and conversions build', () => {
        for (const statement of [
            `i := ${name}(i, 1);`,
            `w := ${name}(w, i);`,
            `w := ${name}(IN := w, N := u);`,
            `li := ${name}(li, i);`,
            `lw := ${name}(lw, 3);`,
            `w := ${name}(16#8001, 1);`,
            `i := ${name}(i, REAL_TO_INT(r));`,
            `w := ${name}(BOOL_TO_WORD(b), 1);`,
            `i := ${name}(LEN(s), LEN(s));`,
            `t := ${name}(t, 1);`,
            `i := ${name}(i, w);`,
            `i := ${name}(i, INT_TO_BYTE(i));`,
            `lw := ${name}(lw, w);`,
        ])
            expect([statement, body(statement)]).toEqual([statement, []]);
    });

    test('a count of 64 bits is cut to one word before the shift', () => {
        const lines = (count: string): string[] =>
            compileToBinary(`PROGRAM P\nVAR\n  w : WORD; li : LINT; i : INT;\nEND_VAR\n  w := ${name}(w, ${count});\nEND_PROGRAM\n`)
                .assembly.split('\n')
                .filter((line) => /high word/.test(line));
        expect(lines('li')).toHaveLength(1);
        expect(lines('i')).toEqual([]);
    });
});
