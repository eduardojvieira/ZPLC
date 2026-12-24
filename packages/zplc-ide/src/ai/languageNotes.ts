/**
 * How the programs of ZPLC are written, for the request of the Assistant (AIX-005): the Structured Text it accepts and the shape of a
 * Ladder, FBD or SFC file. zplc-mcp serves the whole schemas (`src/formats`); a request has room for one small program of each. The main
 * process loads this file, so it has no imports; a test compiles every program and refuses every construct named here.
 */
const at = (col: number, element: Record<string, unknown>, row = 0) => ({ element: { ...element, row, col }, hasWire: true });
const none = { element: null, hasWire: false };
const io = (inputs: string[], output: string) => ({
  local: [],
  inputs: inputs.map((name, index) => ({ name, type: 'BOOL', address: `%I0.${index}` })),
  outputs: [{ name: output, type: 'BOOL', address: '%Q0.0' }],
});

export const LANGUAGE_EXAMPLES = {
  LD: {
    name: 'Horn',
    version: '1.0.0',
    variables: io(['Mute', 'FaultA', 'FaultB'], 'Sound'),
    rungs: [
      {
        id: 'rung_1',
        number: 1,
        comment: 'Not muted, and either fault',
        gridConfig: { cols: 3, rows: 2, cellWidth: 80, cellHeight: 60 },
        grid: [
          [
            at(0, { id: 'r1_0', type: 'contact_nc', variable: 'Mute' }),
            at(1, { id: 'r1_1', type: 'contact_no', variable: 'FaultA' }),
            at(2, { id: 'r1_out', type: 'coil', variable: 'Sound' }),
          ],
          [none, at(1, { id: 'r1_b1', type: 'contact_no', variable: 'FaultB' }, 1), none],
        ],
        branches: [{ id: 'b1', startCol: 1, endCol: 1, rows: [0, 1] }],
      },
    ],
  },
  FBD: {
    name: 'Guard',
    version: '1.0.0',
    variables: io(['Start', 'Closed'], 'Motor'),
    blocks: [
      { id: 'start', type: 'variable', variableName: 'Start', position: { x: 40, y: 40 } },
      { id: 'closed', type: 'variable', variableName: 'Closed', position: { x: 40, y: 140 } },
      { id: 'both', type: 'AND', position: { x: 220, y: 80 } },
      { id: 'delay', type: 'constant', dataType: 'TIME', value: 'T#2s', position: { x: 220, y: 200 } },
      { id: 'ton', type: 'TON', instanceName: 'StartDelay', position: { x: 380, y: 80 } },
      { id: 'motor', type: 'output', variableName: 'Motor', position: { x: 560, y: 80 } },
    ],
    connections: [
      { id: 'c1', from: { block: 'start', port: 'OUT' }, to: { block: 'both', port: 'IN1' } },
      { id: 'c2', from: { block: 'closed', port: 'OUT' }, to: { block: 'both', port: 'IN2' } },
      { id: 'c3', from: { block: 'both', port: 'OUT' }, to: { block: 'ton', port: 'IN' } },
      { id: 'c4', from: { block: 'delay', port: 'OUT' }, to: { block: 'ton', port: 'PT' } },
      { id: 'c5', from: { block: 'ton', port: 'Q' }, to: { block: 'motor', port: 'IN' } },
    ],
  },
  SFC: {
    name: 'Cycle',
    version: '1.0.0',
    variables: io(['Start', 'Done'], 'Pump'),
    steps: [
      { id: 'idle', name: 'Idle', isInitial: true, position: { x: 200, y: 40 }, actions: [{ qualifier: 'N', actionName: 'StopPump' }] },
      { id: 'run', name: 'Run', isInitial: false, position: { x: 200, y: 240 }, actions: [{ qualifier: 'N', actionName: 'RunPump' }] },
    ],
    transitions: [
      { id: 't1', fromStep: 'idle', toStep: 'run', condition: 'Start', position: { x: 200, y: 140 } },
      { id: 't2', fromStep: 'run', toStep: 'idle', condition: 'Done OR run.T >= T#10s', position: { x: 200, y: 340 } },
    ],
    actions: [
      { id: 'StopPump', name: 'StopPump', type: 'ST', body: 'Pump := FALSE;' },
      { id: 'RunPump', name: 'RunPump', type: 'ST', body: 'Pump := TRUE;' },
    ],
  },
} as const;

const NOTES = {
  ST:
    'Structured Text is IEC 61131-3. A program is PROGRAM Name, VAR blocks, statements, END_PROGRAM, with no CONFIGURATION, RESOURCE or ' +
    'TASK in the text: the tasks are in zplc.json. An input or output is declared with its address: Start AT %I0.0 : BOOL. A timer is an ' +
    'instance, Delay : TON, called by name: Delay(IN := Start, PT := T#2s), and read as Delay.Q. ZPLC refuses POINTER TO and ADR (use ' +
    'REF_TO and REF()), arrays of arrays (use ARRAY[1..2, 1..3]), LTIME, CHAR and WCHAR, and a call that reads a VAR_OUTPUT of a ' +
    'FUNCTION (use a FUNCTION_BLOCK).',
  LD:
    'A Ladder file is JSON: each rung has a grid of rows of cells that gridConfig counts. The types are contact_no, contact_nc, ' +
    'contact_p, contact_n, coil, coil_negated, coil_set, coil_reset, coil_p, coil_n, function_block (fbType, instance, ' +
    'parameters) and function. The coil ' +
    'or the block is in the last column of row 0. A way in parallel is another row and an entry of branches. A whole file: ',
  FBD:
    'An FBD file is JSON: blocks and the connections between their ports. A variable block reads, an output block writes, a constant ' +
    'block holds a literal; the ports of the others are the ones of the standard (IN1, IN2, OUT; IN, PT, Q, ET). A whole file: ',
  SFC:
    'An SFC file is JSON: steps, transitions with a condition in Structured Text, and actions in Structured Text that a step names ' +
    'with a qualifier. A variable that an action writes keeps its value when the step ends, so another step writes it back. A whole ' +
    'file: ',
} as const;

/** The notes of the language in hand; the ones of all the languages when a new program may be in any of them (Edit). */
export function languageNotes(language: string | undefined, all: boolean): string {
  const visual = (['LD', 'FBD', 'SFC'] as const).filter((name) => all || name === language);
  return [NOTES.ST, ...visual.map((name) => NOTES[name] + JSON.stringify(LANGUAGE_EXAMPLES[name]))].join('\n');
}
