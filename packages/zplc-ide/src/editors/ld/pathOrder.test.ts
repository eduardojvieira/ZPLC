/** R4-03: which pairs of elements of one column may change places when the paths of a rung are put in order. */
import { describe, expect, it } from 'bun:test';
import { translate } from '../../i18n/translate';
import type { LDElement, LDRung, LDVariables } from '../../models/ld';
import { orderPaths } from './pathOrder';

type Part = Partial<LDElement> & Pick<LDElement, 'type'>;
const coil = (variable: string, type: LDElement['type'] = 'coil'): Part => ({ type, variable });
const contact = (variable: string, type: LDElement['type'] = 'contact_no'): Part => ({ type, variable });
const block = (fbType: string, instance: string, parameters: Record<string, string> = {}, outputs: Record<string, string> = {}): Part => ({
  type: 'function_block',
  fbType,
  instance,
  parameters,
  outputs,
});
const box = (functionName: string, operands: string[], output?: string): Part => ({ type: 'function', functionName, operands, output });

const at =
  (address: string, type = 'BOOL') =>
  (name: string) => ({ name, type, address });
const VARIABLES: LDVariables = {
  local: [
    ...['A', 'B', 'C', 'D', 'M', 'X', 'Y'].map((name) => ({ name, type: 'BOOL' })),
    ...['I', 'J', 'N', 'K'].map((name) => ({ name, type: 'INT' })),
    ...['T1', 'T2'].map((name) => ({ name, type: 'TON' })),
    at('%MD0', 'DWORD')('Double'),
    at('%MW1', 'WORD')('Upper'),
    at('%MW2', 'WORD')('After'),
  ],
  outputs: [
    at('%QX0.0')('Q1'),
    at('%QX0.0')('Q1b'),
    at('%q0.1')('Q2'),
    at('%QB0', 'BYTE')('QB'),
    at('%QB1', 'BYTE')('Next'),
    at('%MX0.0')('Bit'),
  ],
};

/** Row 2 has `above` in the third column; row 3 has `before` in the second one and `below` in the third. In order, row 3 runs first. */
function keptOf(above: Part, before: Part, below: Part) {
  const row = (cells: Record<number, Part>, index: number, to: number) =>
    Array.from({ length: 8 }, (_, col) => ({
      element: cells[col] ? { id: `e${index}_${col}`, row: index, col, ...cells[col] } : null,
      hasWire: col <= to,
    }));
  const rung: LDRung = {
    id: 'rung_1',
    number: 1,
    gridConfig: { rows: 3, cols: 8, cellWidth: 80, cellHeight: 60 },
    grid: [
      row({ 0: contact('A'), 1: contact('B'), 7: coil('Y') }, 0, 7),
      row({ 0: contact('C'), 2: above }, 1, 3),
      row({ 1: before, 2: below }, 2, 3),
    ],
    branches: [
      { id: 'p', startCol: 0, endCol: 3, rows: [0, 1, 2] },
      { id: 'q', startCol: 1, endCol: 2, rows: [0, 2], parentBranchId: 'p' },
    ],
  };
  const order = orderPaths(rung, VARIABLES);
  // the rows change places exactly when nothing keeps them
  expect(order.rung === rung).toBe(order.kept !== undefined);
  return order.kept;
}

const timer = block('TON', 'T1', { PT: 'T#1s' });
/** What is on the upper row, the contact before the lower one, the lower one, and the names that keep the rows (none: they change). */
const PAIRS: Array<[string, Part, Part, Part, [string, string] | undefined]> = [
  ['a coil and a reader after it', coil('M'), contact('M'), coil('X'), ['M', 'M']],
  ['a coil and another variable', coil('M'), contact('D'), coil('X'), undefined],
  ['a reader above a writer', coil('X'), contact('D'), coil('C'), ['C', 'C']],
  ['two writers of one variable', coil('M', 'coil_set'), contact('D'), coil('M', 'coil_reset'), ['M', 'M']],
  ['another letter case', coil('M'), contact('m'), coil('X'), ['M', 'M']],
  ['a set coil and a reader', coil('M', 'coil_set'), contact('M'), coil('X'), ['M', 'M']],
  ['an edge coil and a reader', coil('M', 'coil_p'), contact('M'), coil('X'), ['M', 'M']],
  ['an edge contact in the column', coil('M'), contact('D'), contact('M', 'contact_p'), ['M', 'M']],
  ['an edge contact one column before', coil('M'), contact('M', 'contact_p'), coil('X'), undefined],
  ['a block and a contact of its output', timer, contact('t1.Q'), coil('X'), ['T1', 'T1']],
  ['the output pin of a block', block('TON', 'T1', { PT: 'T#1s' }, { Q: 'M' }), contact('M'), coil('X'), ['M', 'M']],
  ['a coil and the input pin of a block', coil('M'), contact('D'), block('CTU', 'C1', { R: 'M', PV: '3' }), ['M', 'M']],
  ['two timers', timer, contact('D'), block('TON', 'T2', { PT: 'T#1s' }), undefined],
  ['a box and a comparison of its result', box('ADD', ['I', 'J'], 'N'), box('GT', ['N', '5']), coil('X'), undefined],
  ['a box and a comparison in its column', box('ADD', ['I', 'J'], 'N'), contact('D'), box('GT', ['N', '5']), ['N', 'N']],
  ['a box and a box that uses its result', box('ADD', ['I', 'J'], 'N'), contact('D'), box('SUB', ['N', '1'], 'K'), ['N', 'N']],
  ['two names of one address', coil('Q1'), contact('Q1b'), coil('X'), ['Q1', 'Q1b']],
  ['a bit and its byte', coil('Q1'), contact('D'), box('NE', ['QB', '16#00']), ['Q1', 'QB']],
  ['a byte and its bit', box('MOVE', ['QB'], 'QB'), contact('Q2'), coil('X'), ['QB', 'Q2']],
  ['two bits of a byte', coil('Q1'), contact('Q2'), coil('X'), undefined],
  ['a bit and the next byte', coil('Q1'), contact('D'), box('NE', ['Next', '16#00']), undefined],
  ['the same number in another area', coil('Q1'), contact('Bit'), coil('X'), undefined],
  [
    'a double word and its second word',
    box('MOVE', ['Double'], 'Double'),
    contact('D'),
    box('NE', ['Upper', '16#00']),
    ['Double', 'Upper'],
  ],
  ['a double word and the word after it', box('MOVE', ['Double'], 'Double'), contact('D'), box('NE', ['After', '16#00']), undefined],
  ['an output and a variable of another file', coil('Q1'), contact('Elsewhere'), coil('X'), ['Q1', 'ELSEWHERE']],
  // two globals of the project may be at one address, which this file does not say
  ['two variables of another file', coil('Elsewhere'), contact('Faraway'), coil('X'), ['ELSEWHERE', 'FARAWAY']],
  ['a variable with no address and one of another file', coil('M'), contact('Elsewhere'), coil('X'), undefined],
];

it('the notices name a cell with its article in Spanish', () => {
  const cells = translate('es', 'ld.fault.cell', { row: 3, col: 1 });
  expect(translate('es', 'ld.fault.off', { rung: 1, cells })).toContain('al elemento de la fila 3, columna 1');
  expect(translate('es', 'ld.fault.start', { rung: 1, cells })).toContain('comienza en la fila 3, columna 1');
});

describe('the paths of a rung change places only when the program stays the same', () => {
  it.each(PAIRS)('%s', (_name, above, before, below, names) => {
    expect(keptOf(above, before, below)?.names).toEqual(names);
  });

  it('a block of the project keeps them, whatever it names', () => {
    expect(keptOf(coil('M'), contact('D'), block('Mixer', 'Mix'))).toEqual({ first: { row: 1, col: 2 }, second: { row: 2, col: 2 } });
  });
});
