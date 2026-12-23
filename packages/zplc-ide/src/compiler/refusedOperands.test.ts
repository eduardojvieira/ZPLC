/**
 * CMP-014 and CMP-017 from a diagram: the operands the compiler refuses in Structured Text (a shift of a REAL, a count that is
 * not an integer, the difference of two DATE values) are refused in LD and FBD as well, and the error names the element.
 */
import { describe, expect, it } from 'bun:test';

import { box, contact, ldFile, variable } from '../transpiler/ldFunctionFixture';
import { compileSingleFileWithTask, type PLCLanguage } from './index';

interface Refusal {
  code?: string;
  message: string;
}

function refusal(diagram: unknown, language: PLCLanguage): Refusal | undefined {
  try {
    compileSingleFileWithTask(JSON.stringify(diagram), language, { sourceRef: `main.${language.toLowerCase()}.json` });
  } catch (error) {
    return error as Refusal;
  }
  return undefined;
}

/** One function with its two inputs `A` and `B` and its result `Result`. */
const ladder = (name: string, a: string, b: string, result: string) =>
  ldFile(
    { local: [variable('Go', 'BOOL'), variable('A', a), variable('B', b), variable('Result', result)] },
    contact('go', 'Go'),
    box('fn', name, ['A', 'B'], 'Result'),
  );

const fbd = (name: string, pins: [string, string], a: string, b: string, result: string) => ({
  name: 'Main',
  variables: { local: [variable('A', a), variable('B', b), variable('Result', result)], outputs: [] },
  blocks: [
    { id: 'a', type: 'input', variableName: 'A', position: { x: 0, y: 0 } },
    { id: 'b', type: 'input', variableName: 'B', position: { x: 0, y: 80 } },
    { id: 'fn', type: name, position: { x: 200, y: 0 } },
    { id: 'sink', type: 'output', variableName: 'Result', position: { x: 400, y: 0 } },
  ],
  connections: [
    { id: 'w1', from: { block: 'a', port: 'OUT' }, to: { block: 'fn', port: pins[0] } },
    { id: 'w2', from: { block: 'b', port: 'OUT' }, to: { block: 'fn', port: pins[1] } },
    { id: 'w3', from: { block: 'fn', port: 'OUT' }, to: { block: 'sink', port: 'IN' } },
  ],
});

describe('a diagram with operands that gave a wrong value is refused', () => {
  it.each(['SHL', 'SHR', 'ROL', 'ROR'])('%s of a REAL, and with a REAL count, in LD and in FBD', (name) => {
    for (const [a, b] of [
      ['REAL', 'INT'],
      ['WORD', 'REAL'],
    ] as const) {
      expect(refusal(ladder(name, a, b, a), 'LD')?.message).toContain(name);
      expect(refusal(fbd(name, ['IN', 'N'], a, b, a), 'FBD')?.message).toContain(name);
    }
    expect(refusal(ladder(name, 'WORD', 'INT', 'WORD'), 'LD')).toBeUndefined();
    expect(refusal(fbd(name, ['IN', 'N'], 'WORD', 'INT', 'WORD'), 'FBD')).toBeUndefined();
  });

  it('the difference of two DATE values, in LD and in FBD', () => {
    expect(refusal(ladder('SUB', 'DATE', 'DATE', 'TIME'), 'LD')?.message).toContain('DATE');
    expect(refusal(fbd('SUB', ['IN1', 'IN2'], 'DATE', 'DATE', 'TIME'), 'FBD')?.message).toContain('DATE');
  });
});
