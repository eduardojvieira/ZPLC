import { describe, expect, test } from 'bun:test';

import { CompilerError, compileToBinary } from './index.ts';

// CMP-017: a DATE counts seconds and TIME, TOD and DT count milliseconds. An operation that mixes the two units, and
// the arithmetic of a DATE, gave a wrong value without a message in 2.0: the build refuses them.

interface Found {
    line: number;
    column: number;
    detail: string;
}

function errors(source: string): Found[] {
    try {
        compileToBinary(source);
    } catch (caught) {
        return ((caught as CompilerError).errors ?? [caught]).map(({ line, column, detail }) => ({ line, column, detail }));
    }
    return [];
}

/** The errors of `statement`, which is on line 5 of a program that has a variable of each time type. */
const body = (statement: string): Found[] =>
    errors(
        'PROGRAM P\nVAR\n  d : DATE; e : DATE; dt : DT; tod : TOD; t : TIME; q : BOOL; n : DINT; g : BOOL;\nEND_VAR\n' +
            `  ${statement}\nEND_PROGRAM\n`,
    );

describe('the arithmetic of a DATE is refused (CMP-017)', () => {
    test.each([
        ['t := d - e;', '-', 8],
        ['t := D#2024-01-02 - D#2024-01-01;', '-', 8],
        ['n := d - e;', '-', 8],
        ['q := (d + T#90s) >= e;', '+', 9],
        ['q := (d - e) >= T#1d;', '-', 9],
        ['d := d + 1;', '+', 8],
        ['d := d + T#1d;', '+', 8],
        ['d := T#1d + d;', '+', 15],
        ['d := d - 86400;', '-', 8],
    ] as const)('%s is an error at the DATE, and the message says what to use', (statement, operator, column) => {
        const found = body(statement);
        expect(found.map((each) => [each.line, each.column])).toEqual([[5, column]]);
        expect(found[0]!.detail).toContain(`the operator ${operator} does not take a DATE`);
        expect(found[0]!.detail).toContain('(UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400');
        expect(found[0]!.detail).toContain('/ 86400 (up to 68 years apart)');
        expect(found[0]!.detail).toContain('SEL(TRUE, d, UDINT_TO_DINT(d) + 86400)');
        expect(found[0]!.detail).toContain('up to 49 days');
        // the tool API cuts a message at 512 characters, and a diagram adds its element and a note about the position
        expect(found[0]!.detail.length).toBeLessThanOrEqual(400);
    });

    test.each(['d := d + T#1s + T#1s;', 'd := T#1s + (T#1s + d);', 'n := d - e - 1;'])(
        '%s, with the DATE inside a term, gives that error and not one about the type of the whole',
        (statement) => {
            const found = body(statement);
            expect(found).toHaveLength(1);
            expect(found[0]!.detail).toContain('does not take a DATE');
        },
    );

    test('the forms the message gives build', () => {
        expect(body('n := (UDINT_TO_DINT(d) - UDINT_TO_DINT(e)) / 86400;')).toEqual([]);
        expect(body('d := SEL(TRUE, d, UDINT_TO_DINT(d) + 86400);')).toEqual([]);
    });

    test('in an initial value and through an alias of DATE too', () => {
        expect(errors('PROGRAM P\nVAR\n  d : DATE := D#2024-01-01 + 1;\nEND_VAR\nEND_PROGRAM\n')).toHaveLength(1);
        expect(errors('TYPE Day : DATE; END_TYPE\nPROGRAM P\nVAR\n  d : Day;\nEND_VAR\n  d := d + 1;\nEND_PROGRAM\n')).toHaveLength(1);
    });
});

describe('a DATE where another time type is expected (CMP-017)', () => {
    test('the message names no conversion function that does not exist', () => {
        for (const statement of ['dt := d;', 'd := dt;', 't := d;', 'tod := t;']) {
            const found = body(statement);
            expect(found).toHaveLength(1);
            expect(found[0]!.detail).not.toMatch(/_TO_/);
            expect(found[0]!.detail).toContain('declare both with the same type');
        }
        expect(body('n := t;')[0]!.detail).toContain('TIME_TO_DINT');
    });
});

describe('a DATE does not mix with another time type (CMP-017)', () => {
    test.each([
        ['q := d > dt;', 'DT'],
        ['q := dt = d;', 'DT'],
        ['q := d <> t;', 'TIME'],
        ['q := tod < d;', 'TOD'],
        ['t := d MOD T#1d;', 'TIME'],
        ['dt := MAX(d, dt);', 'DT'],
        ['t := MIN(t, d);', 'TIME'],
        ['dt := LIMIT(dt, d, dt);', 'DT'],
        ['dt := SEL(g, d, dt);', 'DT'],
        ['dt := MUX(0, d, dt);', 'DT'],
    ] as const)('%s is refused: a DATE with a %s', (statement, other) => {
        const found = body(statement);
        expect(found.map((each) => each.line)).toEqual([5]);
        expect(found[0]!.detail).toContain(`a DATE with a ${other}`);
        expect(found[0]!.detail).toContain('up to 49 days');
    });

    test.each([
        'd := e;',
        'q := d < e;',
        'q := d = D#2024-01-01;',
        'q := d = 0;',
        'd := MAX(d, e);',
        'd := LIMIT(e, d, e);',
        'd := SEL(g, d, e);',
        'd := MUX(0, d, e);',
        't := dt - dt;',
        'dt := dt + T#1d;',
        'q := (dt + t) > dt;',
        'tod := tod + t;',
        't := t + T#1s;',
    ])('%s still builds', (statement) => {
        expect(body(statement)).toEqual([]);
    });
});
