/**
 * The silent failures of the compiler (2.1.0, D-33) through the other languages. A form that the compiler refuses in Structured Text is
 * refused when it is drawn in FBD or Ladder, written in SFC or IL: by the editor/transpiler where it has a rule of its own, and by
 * the compiler, with the element of the diagram or the line of the IL it is about, where it does not. None of these builds.
 */
import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';

import { compileSingleFileWithTask, compileToBinary, transpileToST, type PLCLanguage } from '../compiler/index';
import { box, coil, contact, ldFile, variable } from './ldFunctionFixture';

interface Failure {
  code: string;
  element?: string;
  detail: string;
}

function refusal(content: unknown, language: PLCLanguage): Failure {
  try {
    compileSingleFileWithTask(typeof content === 'string' ? content : JSON.stringify(content), language, {});
  } catch (error) {
    const { code, element, detail } = error as Failure;
    return { code, element, detail };
  }
  throw new Error(`the ${language} build succeeded and produced an artifact`);
}

const assemblyOf = (content: unknown, language: PLCLanguage): string =>
  compileSingleFileWithTask(typeof content === 'string' ? content : JSON.stringify(content), language, {}).assembly;

// ---- FBD ------------------------------------------------------------------------------------------------------------

type Wire = [from: string, to: string, port: string];

/** One block `type` fed by variable reads (`V:<name>`) or constants (`C:<json>`) on its pins, its OUT stored in Result. */
function fbd(type: string, feeds: Record<string, string>, result?: string, inputs?: Array<{ name: string; type: string }>): unknown {
  const blocks: unknown[] = [{ id: 'fn', type, position: { x: 200, y: 0 }, ...(inputs ? { inputs } : {}) }];
  const wires: Wire[] = [];
  for (const [pin, feed] of Object.entries(feeds)) {
    const id = `src_${pin}`;
    blocks.push(
      feed.startsWith('V:')
        ? { id, type: 'input', variableName: feed.slice(2), position: { x: 0, y: 0 } }
        : { id, type: 'constant', value: JSON.parse(feed.slice(2)), position: { x: 0, y: 0 } },
    );
    wires.push([id, 'fn', pin]);
  }
  if (result) {
    blocks.push({ id: 'sink', type: 'output', variableName: 'Result', position: { x: 400, y: 0 } });
    wires.push(['fn', 'sink', 'IN']);
  }
  return {
    name: 'Main',
    variables: {
      local: [
        { name: 'A', type: 'STRING' },
        { name: 'B', type: 'STRING' },
        { name: 'N', type: 'INT' },
        ...(result ? [{ name: 'Result', type: result }] : []),
      ],
      outputs: [],
    },
    blocks,
    connections: wires.map(([from, to, port], index) => ({ id: `w${index}`, from: { block: from, port: 'OUT' }, to: { block: to, port } })),
  };
}

describe('FBD refuses the forms the compiler refuses in Structured Text', () => {
  it('CONCAT of an INT: the editor names the block and the pin', () => {
    const failure = refusal(fbd('CONCAT', { S1: 'V:N', S2: 'V:B' }, 'STRING'), 'FBD');
    expect(failure.code).toBe('TRANSLATION_FAILED');
    expect(failure.detail).toContain("FBD block 'fn' (CONCAT): input 'S1': INT is an integer (INT) and STRING is a string (STRING)");
  });

  it('CONCAT of an integer constant: the editor names the block and the pin', () => {
    const failure = refusal(fbd('CONCAT', { S1: 'V:A', S2: 'C:5' }, 'STRING'), 'FBD');
    expect(failure.detail).toContain(
      "FBD block 'fn' (CONCAT): input 'S2': an integer constant is a number and STRING takes only its own type",
    );
  });

  it('CONCAT with a third pin: the editor says CONCAT has no such parameter', () => {
    const inputs = ['S1', 'S2', 'S3'].map((name) => ({ name, type: 'STRING' }));
    const failure = refusal(fbd('CONCAT', { S1: 'V:A', S2: 'V:B', S3: 'V:A' }, 'STRING', inputs), 'FBD');
    expect(failure.detail).toContain("FBD block 'fn' (CONCAT): input 'S3' is not a parameter of CONCAT");
  });

  it('LEN of an INT is refused the same way', () => {
    expect(refusal(fbd('LEN', { S: 'V:N' }, 'INT'), 'FBD').detail).toContain("FBD block 'fn' (LEN): input 'S': INT is an integer");
  });

  it('an order comparison of two STRING values: the compiler, at the block, pointing to STRCMP', () => {
    for (const [type, sign] of [
      ['LT', '<'],
      ['LE', '<='],
      ['GT', '>'],
      ['GE', '>='],
    ] as const) {
      const failure = refusal(fbd(type, { IN1: 'V:A', IN2: 'V:B' }, 'BOOL'), 'FBD');
      expect(failure.code).toBe('UNSUPPORTED_CONSTRUCT');
      expect(failure.element).toBe('block:fn');
      expect(failure.detail).toContain(`FBD block 'fn': The operator ${sign} is not defined on STRING values`);
      expect(failure.detail).toContain(`STRCMP(a, b) ${sign} 0`);
    }
  });

  it('a block that is no function says that this block type is not supported', () => {
    expect(refusal(fbd('INT_TO_STRING', { IN: 'V:N' }, 'STRING'), 'FBD').detail).toContain(
      "FBD block 'fn' (INT_TO_STRING): this block type is not supported by the FBD transpiler",
    );
  });

  it('still builds the equality of two STRING values', () => {
    expect(() => compileSingleFileWithTask(JSON.stringify(fbd('EQ', { IN1: 'V:A', IN2: 'V:B' }, 'BOOL')), 'FBD', {})).not.toThrow();
  });

  it('converts the integer of LEN, FIND and STRCMP stored in a REAL', () => {
    for (const [type, feeds] of [
      ['LEN', { S: 'V:A' }],
      ['FIND', { S1: 'V:A', S2: 'V:B' }],
      ['STRCMP', { S1: 'V:A', S2: 'V:B' }],
    ] as const) {
      expect([type, assemblyOf(fbd(type, feeds, 'REAL'), 'FBD')]).toEqual([type, expect.stringContaining('I2F')]);
    }
  });
});

// ---- Ladder ---------------------------------------------------------------------------------------------------------

const declared = {
  local: [
    variable('A', 'STRING'),
    variable('B', 'STRING'),
    variable('N', 'INT'),
    variable('S', 'STRING'),
    variable('Rl', 'REAL'),
    variable('Q', 'BOOL'),
  ],
  inputs: [variable('Go', 'BOOL', '%I0.0')],
};
const ladder = (...series: Array<Record<string, unknown>>) => ldFile(declared, ...series);

describe('Ladder refuses the forms the compiler refuses in Structured Text', () => {
  it('CONCAT of an INT: the compiler, at the cell of the box, naming the argument', () => {
    const failure = refusal(ladder(contact('c', 'Go'), box('f', 'CONCAT', ['N', 'B'], 'S')), 'LD');
    expect(failure.code).toBe('TYPE_MISMATCH');
    expect(failure.element).toBe('rung:r1/cell:0,1');
    expect(failure.detail).toContain("LD rung 'r1', cell 0,1: CONCAT argument 1 ('N') is an INT, not a STRING (parameter S1)");
  });

  it('CONCAT of three operands: the editor says the box takes two', () => {
    const failure = refusal(ladder(contact('c', 'Go'), box('f', 'CONCAT', ['A', 'B', 'A'], 'S')), 'LD');
    expect(failure.detail).toContain("Function 'f' (CONCAT) takes 2 operands, found 3");
  });

  it('an order comparison of two STRING values: the compiler, at the cell, pointing to STRCMP', () => {
    for (const [name, sign] of [
      ['LT', '<'],
      ['LE', '<='],
      ['GT', '>'],
      ['GE', '>='],
    ] as const) {
      const failure = refusal(ladder(box('f', name, ['A', 'B']), coil('o', 'Q')), 'LD');
      expect(failure.code).toBe('UNSUPPORTED_CONSTRUCT');
      expect(failure.element).toBe('rung:r1/cell:0,0');
      expect(failure.detail).toContain(`The operator ${sign} is not defined on STRING values`);
    }
  });

  it('a function that does not exist: the editor names it', () => {
    expect(refusal(ladder(contact('c', 'Go'), box('f', 'INT_TO_STRING', ['N'], 'S')), 'LD').detail).toContain(
      "Function 'f' names the unknown function 'INT_TO_STRING'",
    );
  });

  it('converts the integer of LEN and FIND stored in a REAL', () => {
    expect(assemblyOf(ladder(contact('c', 'Go'), box('f', 'LEN', ['A'], 'Rl')), 'LD')).toMatch(/STRLEN\n\s+I2F\n/);
    expect(assemblyOf(ladder(contact('c', 'Go'), box('f', 'FIND', ['A', 'B'], 'Rl')), 'LD')).toContain('I2F');
  });

  it('still builds the equality of two STRING values', () => {
    expect(() => compileSingleFileWithTask(JSON.stringify(ladder(box('f', 'EQ', ['A', 'B']), coil('o', 'Q'))), 'LD', {})).not.toThrow();
  });
});

// ---- SFC ------------------------------------------------------------------------------------------------------------

function sfc(body: string, condition = 'TRUE'): unknown {
  return {
    name: 'S',
    variables: {
      local: [
        { name: 'A', type: 'STRING' },
        { name: 'B', type: 'STRING' },
        { name: 'N', type: 'INT' },
        { name: 'Rl', type: 'REAL' },
        { name: 'Q', type: 'BOOL' },
      ],
      outputs: [],
    },
    steps: [
      { id: 's1', name: 'S1', isInitial: true, position: { x: 0, y: 0 }, actions: [{ qualifier: 'N', actionName: 'ACT' }] },
      { id: 's2', name: 'S2', isInitial: false, position: { x: 0, y: 100 } },
    ],
    transitions: [
      { id: 't1', fromStep: 's1', toStep: 's2', condition, position: { x: 0, y: 50 } },
      { id: 't2', fromStep: 's2', toStep: 's1', condition: 'TRUE', position: { x: 0, y: 70 } },
    ],
    actions: [{ id: 'ACT', name: 'ACT', type: 'ST', body }],
  };
}

describe('SFC refuses the forms the compiler refuses in Structured Text, in an action and in a transition', () => {
  it('CONCAT of an INT in an action names the argument and the action', () => {
    const failure = refusal(sfc('A := CONCAT(N, B);'), 'SFC');
    expect(failure.code).toBe('TYPE_MISMATCH');
    expect(failure.detail).toContain("SFC action 'ACT' body: CONCAT argument 1 ('N') is an INT, not a STRING (parameter S1)");
  });

  it('CONCAT of three arguments in an action says how many CONCAT takes', () => {
    const failure = refusal(sfc('A := CONCAT(A, B, A);'), 'SFC');
    expect(failure.code).toBe('INVALID_ARGUMENTS');
    expect(failure.detail).toContain("SFC action 'ACT' body: CONCAT takes 2 arguments (S1, S2), but the call has 3");
  });

  it('an order comparison of two STRING values, in an action and in a transition', () => {
    expect(refusal(sfc('Q := A < B;'), 'SFC').detail).toContain("SFC action 'ACT' body: The operator < is not defined on STRING values");
    const transition = refusal(sfc('Q := TRUE;', 'A >= B'), 'SFC');
    expect(transition.code).toBe('UNSUPPORTED_CONSTRUCT');
    expect(transition.detail).toContain("SFC transition 't1' condition: The operator >= is not defined on STRING values");
  });

  it('a function that does not exist lists the nearest names', () => {
    const failure = refusal(sfc('A := INT_TO_STRING(N);'), 'SFC');
    expect(failure.code).toBe('UNKNOWN_FUNCTION');
    expect(failure.detail).toContain("SFC action 'ACT' body: There is no function 'INT_TO_STRING'. Nearest valid names: ");
  });

  it('converts the integer of LEN stored in a REAL, in an action and in a transition', () => {
    expect(assemblyOf(sfc('Rl := LEN(A);'), 'SFC')).toMatch(/STRLEN\n\s+I2F\n/);
    expect(assemblyOf(sfc('Q := TRUE;', 'LEN(A) > Rl'), 'SFC')).toMatch(/STRLEN\n\s+I2F\n/);
  });
});

// ---- Integer results where no REAL is involved -------------------------------------------------------------------

describe('LEN and FIND outside a REAL build in Ladder and SFC as at the merge base (abc695ded)', () => {
  /** sha256 of the bytecode of the Structured Text the diagram transpiles to; pinned from the compiler of the merge base. */
  const bytecodeHash = (content: unknown, language: PLCLanguage): string => {
    const transpiled = transpileToST(JSON.stringify(content), language);
    expect(transpiled.errors).toEqual([]);
    return createHash('sha256').update(compileToBinary(transpiled.source).bytecode).digest('hex');
  };
  const withTime = { ...declared, local: [...declared.local, variable('Tm', 'TIME')] };

  it.each([
    [
      'LD LEN into a BOOL',
      ldFile(withTime, contact('c', 'Go'), box('f', 'LEN', ['A'], 'Q')),
      'LD',
      '92939a4c860dd5490a8bd3b8ffcaa62986fb8ce46e019e16186a8b6be8c74f7c',
    ],
    [
      'LD LEN into a TIME',
      ldFile(withTime, contact('c', 'Go'), box('f', 'LEN', ['A'], 'Tm')),
      'LD',
      'a6eb5c0be1fc76aa3e40e711cc5669025f7140073a2af38d8fb753315fad4418',
    ],
    [
      'LD FIND into a BOOL',
      ldFile(withTime, contact('c', 'Go'), box('f', 'FIND', ['A', 'B'], 'Q')),
      'LD',
      '35072458cd9986871c3541c8eabae7639cdb99749946f0362e52f632b3038bc6',
    ],
    [
      'SFC transition FIND(A, B)',
      sfc('Q := TRUE;', 'FIND(A, B)'),
      'SFC',
      '25983f748c6a36ab6d05821c76226376a6fc0cacefc358b1d59fadac2642ef9d',
    ],
    [
      'SFC transition NOT FIND(A, B)',
      sfc('Q := TRUE;', 'NOT FIND(A, B)'),
      'SFC',
      '6cb9ea805ae3ffd221b82fe66b871bd28603a4d6a7fd1d2fa9fd6aa0c206a5ac',
    ],
    ['SFC action Q := LEN(A)', sfc('Q := LEN(A);'), 'SFC', '335a72fff6c167afd1e16382aaf88ba04ba89051612f2b786fb5a621f6b91b52'],
  ] as const)('%s', (_name, content, language, hash) => {
    expect(bytecodeHash(content, language)).toBe(hash);
  });
});

// ---- IL -------------------------------------------------------------------------------------------------------------

const il = (body: string): string =>
  `PROGRAM P\nVAR\n  A : STRING;\n  B : STRING;\n  N : INT;\n  Rl : REAL;\n  Q : BOOL;\nEND_VAR\n${body}\nEND_PROGRAM\n`;

describe('IL refuses the forms the compiler refuses in Structured Text', () => {
  it('an order comparison of two STRING values is refused at the IL line, pointing to STRCMP', () => {
    for (const [mnemonic, sign] of [
      ['LT', '<'],
      ['LE', '<='],
      ['GT', '>'],
      ['GE', '>='],
    ] as const) {
      const failure = refusal(il(`  LD A\n  ${mnemonic} B\n  ST Q`), 'IL');
      expect(failure.code).toBe('UNSUPPORTED_CONSTRUCT');
      expect(failure.element).toBe('line:10');
      expect(failure.detail).toContain(`The operator ${sign} is not defined on STRING values`);
    }
  });

  it('IL has no string functions: CONCAT and LEN are unknown mnemonics, at their line', () => {
    expect(refusal(il('  LD A\n  CONCAT B\n  ST A'), 'IL').detail).toContain("IL Parse error at 10:3: Unknown mnemonic 'CONCAT'");
    expect(refusal(il('  LD A\n  LEN\n  ST Rl'), 'IL').detail).toContain("IL Parse error at 10:3: Unknown mnemonic 'LEN'");
  });

  it('an arithmetic operator on a STRING accumulator is refused at its line', () => {
    expect(refusal(il('  LD A\n  SUB B\n  ST A'), 'IL').detail).toContain(
      "IL line 10: SUB cannot combine a STRING accumulator with 'B' of type STRING",
    );
  });

  it('still builds the equality of two STRING values and an INT in a REAL', () => {
    expect(() => compileSingleFileWithTask(il('  LD A\n  EQ B\n  ST Q'), 'IL', {})).not.toThrow();
    expect(assemblyOf(il('  LD N\n  ST Rl'), 'IL')).toContain('I2F');
  });
});
