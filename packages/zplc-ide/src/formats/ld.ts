/** Ladder Diagram, `src/*.ld.json`: the shape `loadLDFile` checks and the rules `parseLDModel` and the LD transpiler hold. */
import { LD_COIL_TYPES, LD_CONTACT_TYPES, LD_FUNCTIONS, ldPaletteFunctionBlocks } from '../models/ldSupport';
import { LD_ELEMENT_TYPES as ELEMENT_TYPES } from '../models/visualFileLoad';
import type { FormatModule, JsonSchema } from './index';

const variable: JsonSchema = {
  type: 'object',
  required: ['name', 'type'],
  properties: {
    name: { type: 'string', minLength: 1 },
    type: { type: 'string', minLength: 1, description: 'An IEC type (BOOL, INT, REAL, TIME) or a function block (TON, CTU).' },
    address: { type: 'string', description: 'A located input or output: %I0.0, %Q0.1, %IW0, %QD1.' },
    comment: { type: 'string' },
  },
};
const variables: JsonSchema = {
  type: 'object',
  required: ['local', 'outputs'],
  properties: {
    local: { type: 'array', items: variable },
    inputs: { type: 'array', items: variable },
    outputs: { type: 'array', items: variable },
  },
};

const element: JsonSchema = {
  type: 'object',
  required: ['id', 'type'],
  properties: {
    id: { type: 'string', minLength: 1 },
    type: { enum: ELEMENT_TYPES },
    variable: { type: 'string', description: 'The variable a contact reads or a coil writes; `Timer.Q` reads a function block output.' },
    row: { type: 'integer', minimum: 0 },
    col: { type: 'integer', minimum: 0 },
    fbType: { type: 'string', description: 'For function_block: the block type, one of acceptedValues.functionBlocks.' },
    instance: { type: 'string', description: 'For function_block: the declared instance (a local variable of that type).' },
    parameters: { type: 'object', description: 'For function_block: input pin -> "CONNECTED" (the rung) or a literal such as "T#5s".' },
    functionName: { enum: Object.keys(LD_FUNCTIONS), description: 'For function: required.' },
    operands: { type: 'array', items: { type: 'string' }, description: 'For function: required, one per pin.' },
    output: { type: 'string', description: 'For function: the variable the result is written to.' },
    comment: { type: 'string' },
  },
};

const branch: JsonSchema = {
  type: 'object',
  required: ['id', 'startCol', 'endCol', 'rows'],
  properties: {
    id: { type: 'string', minLength: 1, description: 'Unique in the rung.' },
    startCol: { type: 'integer', minimum: 0, description: 'The first column of the branch: the power splits before it.' },
    endCol: { type: 'integer', minimum: 0, description: 'The last column of the branch: the power joins after it.' },
    rows: {
      type: 'array',
      minItems: 2,
      items: { type: 'integer', minimum: 0 },
      description: 'The row the branch leaves from, then each parallel row: [0, 1]. Each parallel row holds at least one element.',
    },
    parentBranchId: { type: 'string', description: 'For a branch inside another one: the id of the outer branch.' },
  },
};

const rung: JsonSchema = {
  type: 'object',
  required: ['id', 'number'],
  anyOf: [{ required: ['grid'] }, { required: ['elements'] }],
  properties: {
    id: { type: 'string', minLength: 1 },
    number: { type: 'number' },
    comment: { type: 'string' },
    gridConfig: {
      type: 'object',
      required: ['cols', 'rows'],
      properties: {
        cols: { type: 'integer', minimum: 1 },
        rows: { type: 'integer', minimum: 1 },
        cellWidth: { type: 'number' },
        cellHeight: { type: 'number' },
      },
    },
    grid: {
      type: 'array',
      description: 'Rows of cells, left to right; the last column holds the coil or the function block.',
      items: {
        type: 'array',
        items: { type: 'object', properties: { element: { anyOf: [element, { type: 'null' }] }, hasWire: { type: 'boolean' } } },
      },
    },
    elements: { type: 'array', items: element },
    branches: {
      type: 'array',
      description:
        'The parallel branches of the rung. The other way for the power is drawn in a row of its own below row 0, with hasWire true ' +
        'only from startCol to endCol, and gridConfig.rows counts that row.',
      items: branch,
    },
  },
};

const schema: JsonSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'zplc://formats/ld',
  title: 'ZPLC Ladder Diagram (.ld.json)',
  type: 'object',
  required: ['name', 'variables', 'rungs'],
  properties: {
    name: { type: 'string', description: 'The program name; tasks in zplc.json name it as `<name>.ld`.' },
    description: { type: 'string' },
    version: { type: 'string' },
    variables,
    rungs: { type: 'array', items: rung },
    metadata: { type: 'object' },
  },
};

const COLS = 8;
type Cell = Record<string, unknown>;
/** One row of eight cells: `left` from column 0, `right` in the last column, wire in between. */
function rung1(number: number, comment: string, left: Cell[], right?: Cell) {
  const row = Array.from({ length: COLS }, () => ({ element: null as Cell | null, hasWire: true }));
  left.forEach((cell, col) => (row[col]!.element = { id: `r${number}_${col}`, ...cell, row: 0, col }));
  if (right) row[COLS - 1]!.element = { id: `r${number}_out`, ...right, row: 0, col: COLS - 1 };
  return { id: `rung_${number}`, number, comment, gridConfig: { cols: COLS, rows: 1, cellWidth: 80, cellHeight: 60 }, grid: [row] };
}

/**
 * A belt that runs while its button is held, a TON that flags a slow box, and a MOVE to a numeric display. An agent reads it in a
 * lesson that hides its solutions, so no lesson has these rungs for its answer (D-32): formats.test.ts compares them.
 */
const belt = {
  name: 'Belt',
  description: 'The belt runs while Start is held, until the box reaches EyeFar; Late comes on if that takes over 5 s.',
  version: '1.0.0',
  variables: {
    local: [{ name: 'RunTimer', type: 'TON', comment: 'Times how long the belt runs' }],
    inputs: [
      { name: 'Start', type: 'BOOL', address: '%I0.0', comment: 'StartButton.pressed' },
      { name: 'EyeFar', type: 'BOOL', address: '%I0.1', comment: 'EyeFar.detect' },
    ],
    outputs: [
      { name: 'Run', type: 'BOOL', address: '%Q0.0', comment: 'Belt1.run' },
      { name: 'Emit', type: 'BOOL', address: '%Q0.1', comment: 'Emitter1.emit' },
      { name: 'Late', type: 'BOOL', address: '%Q0.2', comment: 'The box took over 5 s; the next arrival clears it' },
      { name: 'Speed', type: 'REAL', address: '%QD1', comment: 'SpeedShown.value, in percent' },
    ],
  },
  rungs: [
    rung1(
      1,
      'The belt runs while Start is held and no box is at EyeFar.',
      [
        { type: 'contact_no', variable: 'Start' },
        { type: 'contact_nc', variable: 'EyeFar' },
      ],
      { type: 'coil', variable: 'Run' },
    ),
    rung1(2, 'A Start press puts one box on the belt.', [{ type: 'contact_no', variable: 'Start' }], { type: 'coil', variable: 'Emit' }),
    rung1(3, 'Time the run.', [{ type: 'contact_no', variable: 'Run' }], {
      type: 'function_block',
      fbType: 'TON',
      instance: 'RunTimer',
      parameters: { IN: 'CONNECTED', PT: 'T#5s' },
    }),
    rung1(4, 'Five seconds without the box is late.', [{ type: 'contact_no', variable: 'RunTimer.Q' }], {
      type: 'coil_set',
      variable: 'Late',
    }),
    rung1(5, 'The box clears it; the later rung wins.', [{ type: 'contact_no', variable: 'EyeFar' }], {
      type: 'coil_reset',
      variable: 'Late',
    }),
    rung1(6, 'Show the belt speed.', [{ type: 'function', functionName: 'MOVE', operands: ['50.0'], output: 'Speed' }]),
  ],
};

/** Two contacts in parallel, on rows 0 and 1 of column 1: either fault sounds the horn unless it is muted. */
const horn = {
  name: 'Horn',
  description: 'FaultA or FaultB sounds the horn, unless Mute is on.',
  version: '1.0.0',
  variables: {
    local: [],
    inputs: [
      { name: 'Mute', type: 'BOOL', address: '%I0.0' },
      { name: 'FaultA', type: 'BOOL', address: '%I0.1' },
      { name: 'FaultB', type: 'BOOL', address: '%I0.2' },
    ],
    outputs: [{ name: 'Sound', type: 'BOOL', address: '%Q0.0' }],
  },
  rungs: [parallel()],
};
function parallel() {
  const main = rung1(
    1,
    'Either fault sounds the horn.',
    [
      { type: 'contact_nc', variable: 'Mute' },
      { type: 'contact_no', variable: 'FaultA' },
    ],
    { type: 'coil', variable: 'Sound' },
  );
  const below = Array.from({ length: COLS }, (_, col) => ({
    element: col === 1 ? { id: 'r1_b1', type: 'contact_no', variable: 'FaultB', row: 1, col } : null,
    hasWire: col === 1,
  }));
  return {
    ...main,
    gridConfig: { ...main.gridConfig, rows: 2 },
    grid: [...main.grid, below],
    branches: [{ id: 'b1', startCol: 1, endCol: 1, rows: [0, 1] }],
  };
}

export const ldFormat: FormatModule = {
  id: 'ld',
  title: 'Ladder Diagram',
  summary:
    'A Ladder program: its variables and its rungs. Each rung is a grid of cells; contacts read from the left, and the last ' +
    'column holds a coil or a function block. Contacts in parallel are a branch: a second row and an entry of `branches`. A ' +
    'function box (MOVE, ADD, GT...) computes into a variable.',
  filePattern: 'src/*.ld.json',
  schema,
  acceptedValues: {
    elementTypes: ELEMENT_TYPES,
    contactTypes: LD_CONTACT_TYPES,
    coilTypes: LD_COIL_TYPES,
    functions: Object.keys(LD_FUNCTIONS),
    functionBlocks: ldPaletteFunctionBlocks(),
  },
  examples: [
    { title: 'Contacts in series, a TON timer rung, a set and a reset coil, and a MOVE to a display', content: belt },
    { title: 'A parallel branch: one contact or the other', content: horn },
  ],
};
