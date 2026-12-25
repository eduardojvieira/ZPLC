// WE-12: a finding of a diagram speaks of what the editor shows, not of the ids of the file.
import { describe, expect, it } from 'bun:test';
import { elementNames } from './elementNames';

const contact = (id: string, variable: string, row: number, col: number) => ({ element: { id, type: 'contact_no', variable, row, col } });
const LADDER = JSON.stringify({
  rungs: [
    { id: 'rung_7', grid: [[contact('contact_no', '', 0, 0)]] },
    {
      id: 'rung_2',
      grid: [
        [{ element: { id: 'fb1', type: 'function_block', fbType: 'TON', instance: 'Delay' } }],
        [{ element: null }, contact('c2', 'Stop', 1, 1)],
      ],
    },
  ],
});
const CHART = JSON.stringify({
  steps: [
    { id: 'step_idle', name: 'IDLE' },
    { id: 'step_feed', name: 'FEED' },
  ],
  transitions: [{ id: 't_start', fromStep: 'step_idle', toStep: 'step_feed' }],
  actions: [{ id: 'a1', name: 'RunFeeder' }],
});
const DIAGRAM = JSON.stringify({
  blocks: [
    { id: 'hold', type: 'TON', instanceName: 'HoldTimer' },
    { id: 'v1', type: 'variable', variableName: 'Button' },
    { id: 'and_1', type: 'AND' },
    { id: 'or_1', type: 'OR', position: { x: 0, y: 200 } },
    { id: 'or_2', type: 'OR', position: { x: 0, y: 50 } },
  ],
});

describe('a message of a translator with the names of the diagram (WE-12)', () => {
  for (const [content, message, shown] of [
    [
      LADDER,
      "Contact 'contact_no' '' must reference a declared BOOL variable",
      'Contact at rung 1, column 1 has no variable: it must reference a declared BOOL variable',
    ],
    [
      LADDER,
      "Contact 'c2' 'Stop' must reference a declared BOOL variable",
      "Contact at rung 2, row 2, column 2 'Stop' must reference a declared BOOL variable",
    ],
    [LADDER, "Function block 'fb1' input 'PT' must be TIME", "Function block 'Delay' input 'PT' must be TIME"],
    [LADDER, "Rung 'rung_2' row 0 must be wired", "Rung '2' row 0 must be wired"],
    [
      LADDER,
      "Multiple writers target 'Lamp': a coil (rung:rung_7/cell:0,2) and a function box (rung:rung_2/cell:1,0)",
      "Multiple writers target 'Lamp': a coil (rung 1, column 3) and a function box (rung 2, row 2, column 1)",
    ],
    [CHART, "Step 'step_feed' action 'A_FEDE' does not resolve", "Step 'FEED' action 'A_FEDE' does not resolve"],
    [CHART, "Transition 't_start' condition must be non-empty", "Transition 'IDLE → FEED' condition must be non-empty"],
    [CHART, "Action 'a1' body must be a non-empty string", "Action 'RunFeeder' body must be a non-empty string"],
    [DIAGRAM, "FBD block 'hold' (TON): input 'IN' is not wired", "FBD block 'HoldTimer' (TON): input 'IN' is not wired"],
    [DIAGRAM, "FBD block 'and_1' (AND): it has no inputs", "FBD block 'AND' (AND): it has no inputs"],
    // two blocks of one type and no name: their place from the top tells them apart
    [DIAGRAM, "FBD block 'or_2' (OR): it has no inputs", "FBD block 'OR 1' (OR): it has no inputs"],
  ] as const)
    it(shown, () => expect(elementNames(content)!.inMessage(message)).toBe(shown));

  it('has no names for a text', () => expect(elementNames('PROGRAM Main\nEND_PROGRAM')).toBeUndefined());
});
