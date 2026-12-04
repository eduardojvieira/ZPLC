/**
 * The integer results of LEN, FIND and STRCMP (an INT) and of UPTIME and CYCLE_TIME (a DINT) are typed only where a REAL or
 * an LREAL receives them or computes with them. Everywhere else a program builds as it did at the merge base of 2.1.0
 * (abc695ded): the same bytecode and the same warnings, no new refusal.
 *
 * integer-results-identity.json pins, for each form, the sha256 of its bytecode and its warnings (code@line:column):
 *  - `base` forms: built by the compiler of the merge base;
 *  - `real` forms: built by the compiler that typed these results INT everywhere (0bb0b190f), where the verifier measured
 *    each value on the native runtime equal to the one of an INT variable in the same place.
 */
import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import pinned from './integer-results-identity.json';
import { compileToBinary } from './index.ts';

interface Form {
    name: string;
    src: string;
    strict?: boolean;
    expect: 'base' | 'real';
}

const PRELUDE = `TYPE Rec : STRUCT f : REAL; lf : LREAL; END_STRUCT END_TYPE
FUNCTION Half : REAL VAR_INPUT x : REAL; END_VAR Half := x / 2.0; END_FUNCTION
FUNCTION HalfL : LREAL VAR_INPUT x : LREAL; END_VAR HalfL := x / 2.0; END_FUNCTION
FUNCTION FnB : BOOL VAR_INPUT x : BOOL; END_VAR FnB := x; END_FUNCTION
FUNCTION FnT : TIME VAR_INPUT x : TIME; END_VAR FnT := x; END_FUNCTION
FUNCTION_BLOCK FB VAR_INPUT r : REAL; l : LREAL; bIn : BOOL; tIn : TIME; END_VAR END_FUNCTION_BLOCK
`;
const VARS =
    's : STRING; t : STRING; x : INT; n : INT; d : DINT; u : USINT; q : BOOL; tm : TIME; dw : DWORD; r : REAL; r2 : REAL; ' +
    'l : LREAL; l2 : LREAL; rec : Rec; ar : ARRAY[1..2] OF REAL; al : ARRAY[1..2] OF LREAL; fb : FB;';
const program = (body: string, extra = '') => `${PRELUDE}${extra}PROGRAM P\nVAR ${VARS} END_VAR\n${body}\nEND_PROGRAM\n`;

const TEXT = ['LEN(s)', 'FIND(s, t)', 'STRCMP(s, t)'];
const CLOCK = ['UPTIME()', 'CYCLE_TIME()'];
const forms: Form[] = [];
const add = (name: string, expect: Form['expect'], body: string, extra = '', strict = false) =>
    forms.push({ name, src: program(body, extra), expect, strict });

// no REAL involved: built as at the merge base
for (const f of TEXT) {
    for (const [tag, body] of [
        ['if', `IF ${f} THEN x := 1; END_IF;`],
        ['if not', `IF NOT ${f} THEN x := 1; END_IF;`],
        ['bool', `q := ${f};`],
        ['time', `tm := ${f};`],
        ['usint', `u := ${f};`],
        ['bool param', `q := FnB(${f});`],
        ['time param', `tm := FnT(${f});`],
        ['fb inputs', `fb(bIn := ${f}, tIn := ${f});`],
        ['shl', `dw := SHL(${f}, 2);`],
        ['shr', `dw := SHR(${f}, 1);`],
        ['rol', `dw := ROL(${f}, 1);`],
        ['not', `n := NOT ${f};`],
        ['dint_to_int', `n := DINT_TO_INT(${f});`],
        ['int', `n := ${f};`],
        ['dint sum', `d := ${f} + 1;`],
        ['int mix', `n := ${f} + n;`],
        ['compare', `q := ${f} > 2;`],
        ['count', `s := LEFT(t, ${f});`],
    ]) {
        add(`${f} ${tag}`, 'base', body!);
    }
    add(`${f} usint strict`, 'base', `u := ${f};`, '', true);
}
for (const f of CLOCK) {
    for (const [tag, body] of [
        ['time', `tm := ${f};`],
        ['dint', `d := ${f} - 1;`],
        ['shl', `dw := SHL(${f}, 1);`],
        ['compare', `q := ${f} > 5;`],
        ['bool', `q := ${f};`],
        ['if', `IF ${f} THEN x := 1; END_IF;`],
    ]) {
        add(`${f} ${tag}`, 'base', body!);
    }
}

// a REAL or an LREAL receives the value or computes with it: converted as an INT variable is
for (const f of TEXT) {
    const exprs = [
        f,
        `-${f}`,
        `${f} + 1`,
        `${f} - 2`,
        `${f} * 3`,
        `${f} / 3`,
        `${f} MOD 7`,
        `${f} + n`,
        `${f} + LEN(t)`,
        `${f} + UPTIME()`,
        `SHL(${f}, 1)`,
        `ABS(${f})`,
    ];
    for (const [v, v2, half, fld, arr, inp] of [
        ['r', 'r2', 'Half', 'rec.f', 'ar[1]', 'r'],
        ['l', 'l2', 'HalfL', 'rec.lf', 'al[1]', 'l'],
    ] as const) {
        const ty = v === 'r' ? 'REAL' : 'LREAL';
        for (const e of exprs) add(`${ty} := ${e}`, 'real', `${v} := ${e};`);
        add(`${ty} field ${f}`, 'real', `${fld} := ${f};`);
        add(`${ty} element ${f}`, 'real', `${arr} := ${f};`);
        add(`${ty} param ${f}`, 'real', `${v} := ${half}(${f});`);
        add(`${ty} fb input ${f}`, 'real', `fb(${inp} := ${f});`);
        add(`${ty} right operand ${f}`, 'real', `${v} := ${v2} * ${f};`);
        add(`${ty} left operand ${f}`, 'real', `${v} := ${f} + ${v2};`);
        add(`${ty} compare ${f}`, 'real', `q := ${f} > ${v2};`);
        add(`${ty} sqrt ${f}`, 'real', `${v} := SQRT(${f});`);
        add(
            `${ty} result ${f}`,
            'real',
            `${v} := Res${ty}(s, t);`,
            `FUNCTION Res${ty} : ${ty} VAR_INPUT s : STRING; t : STRING; END_VAR Res${ty} := ${f}; END_FUNCTION\n`,
        );
        forms.push({
            name: `${ty} initial ${f}`,
            expect: 'real',
            src: `PROGRAM P\nVAR s : STRING := 'abc'; t : STRING := 'b'; v : ${ty} := ${f}; w : ${ty}; END_VAR\nw := v;\nEND_PROGRAM\n`,
        });
        add(`${ty} max ${f}`, 'real', `${v} := MAX(${f}, 1);`);
        add(`${ty} limit ${f}`, 'real', `${v} := LIMIT(0, ${f}, 9);`);
        add(`${ty} max real ${f}`, 'real', `${v} := MAX(${f}, ${v2});`);
        add(`${ty} sel ${f}`, 'real', `${v} := SEL(q, ${f}, ${v2});`);
        add(`${ty} chain ${f}`, 'real', `${v} := ${f} * ${v2} + 1.0;`);
        add(`${ty} expt ${f}`, 'real', `${v} := EXPT(${f}, 2);`);
        // an explicit conversion takes an INT, not a REAL: as at the merge base
        add(`${ty} explicit ${f}`, 'base', `${v} := INT_TO_${ty}(${f});`);
    }
}

const expected = pinned as Record<string, string>;
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

describe('integer results of LEN, FIND, STRCMP, UPTIME and CYCLE_TIME', () => {
    it('pins every form, and only these', () => {
        expect(forms.map((each) => each.name).sort()).toEqual(Object.keys(expected).sort());
    });

    for (const kind of ['base', 'real'] as const) {
        it(
            kind === 'base'
                ? 'build where no REAL is involved with the bytecode and the warnings of the merge base'
                : 'convert into a REAL or an LREAL as an INT variable does',
            () => {
                const mismatches: string[] = [];
                for (const form of forms.filter((each) => each.expect === kind)) {
                    let actual: string;
                    try {
                        const result = compileToBinary(form.src, form.strict ? { strictTypes: true } : undefined);
                        actual = `${sha256(result.bytecode)} ${result.warnings.map((w) => `${w.code}@${w.line}:${w.column}`).join(',')}`;
                    } catch (error) {
                        actual = `refused: ${(error as Error).message}`;
                    }
                    const want = expected[form.name];
                    if (actual !== want) mismatches.push(`${form.name}: ${actual}`);
                }
                expect(mismatches).toEqual([]);
            },
        );
    }
});
