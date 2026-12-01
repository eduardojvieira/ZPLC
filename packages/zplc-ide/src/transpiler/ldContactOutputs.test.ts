/**
 * Contacts can read any BOOL output of a standard or project-defined function block instance
 * (T1.Q, C1.QU, C1.QD, Latch.Q1, user block BOOL outputs), while non-BOOL outputs are rejected.
 */
import { describe, expect, it } from 'bun:test';
import type { ProjectBlock } from '../models/projectBlocks';
import type { LDModel } from '../models/ld';
import { bindingChoices } from '../editors/ld/keyboard';
import { transpileLDToST } from './ldToST';
import { coil, contact, ldFile, rungsFile, variable } from './ldFunctionFixture';

const lines = (source: string): string[] => source.split('\n').map((line) => line.trim());

const userBlock: ProjectBlock = {
  name: 'Hold',
  kind: 'FUNCTION_BLOCK',
  inputs: [
    { name: 'Set', type: 'BOOL' },
    { name: 'Clear', type: 'BOOL' },
  ],
  outputs: [
    { name: 'Out', type: 'BOOL' },
    { name: 'Count', type: 'INT' },
  ],
};

describe('LD contacts reading BOOL outputs of function blocks', () => {
  it('validates and transpiles T1.Q, C1.QU, C1.QD, Latch.Q1, and user block BOOL outputs', () => {
    const file = rungsFile(
      {
        inputs: [variable('Start', 'BOOL', '%IX0.0')],
        local: [
          variable('T1', 'TON'),
          variable('C1', 'CTUD'),
          variable('Latch', 'SR'),
          variable('H1', 'Hold'),
        ],
        outputs: [
          variable('OutQ', 'BOOL', '%QX0.0'),
          variable('OutQU', 'BOOL', '%QX0.1'),
          variable('OutQD', 'BOOL', '%QX0.2'),
          variable('OutQ1', 'BOOL', '%QX0.3'),
          variable('OutUser', 'BOOL', '%QX0.4'),
        ],
      },
      [
        { cols: 2, grid: [[contact('c1', 'T1.Q'), coil('k1', 'OutQ')]] },
        { cols: 2, grid: [[contact('c2', 'C1.QU'), coil('k2', 'OutQU')]] },
        { cols: 2, grid: [[contact('c3', 'C1.QD'), coil('k3', 'OutQD')]] },
        { cols: 2, grid: [[contact('c4', 'Latch.Q1'), coil('k4', 'OutQ1')]] },
        { cols: 2, grid: [[contact('c5', 'H1.Out'), coil('k5', 'OutUser')]] },
      ],
    );
    const result = transpileLDToST(file, [userBlock]);
    expect(result.errors).toEqual([]);
    expect(lines(result.source)).toEqual(
      expect.arrayContaining([
        '_rung1_result := T1.Q;',
        '_rung2_result := C1.QU;',
        '_rung3_result := C1.QD;',
        '_rung4_result := Latch.Q1;',
        '_rung5_result := H1.Out;',
      ]),
    );
  });

  it('rejects non-BOOL FB outputs on contacts', () => {
    for (const member of ['T1.ET', 'C1.CV', 'H1.Count']) {
      const file = ldFile(
        {
          local: [variable('T1', 'TON'), variable('C1', 'CTUD'), variable('H1', 'Hold')],
          outputs: [variable('Lamp', 'BOOL', '%QX0.0')],
        },
        contact('c1', member),
        coil('k1', 'Lamp'),
      );
      const result = transpileLDToST(file, [userBlock]);
      expect(result.errors.some((e) => e.includes('must reference a BOOL FB output'))).toBe(true);
    }
  });

  it('bindingChoices offers all BOOL outputs of CTUD, SR, and projectBlocks for contacts', () => {
    const model = ldFile(
      {
        local: [
          variable('T1', 'TON'),
          variable('C1', 'CTUD'),
          variable('Latch', 'SR'),
          variable('H1', 'Hold'),
        ],
        outputs: [variable('Lamp', 'BOOL', '%QX0.0')],
      },
      contact('c1', '???'),
      coil('k1', 'Lamp'),
    ) as unknown as LDModel;
    const { items } = bindingChoices(model, { id: 'c1', type: 'contact_no' }, [userBlock]);
    const ids = items.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(['T1.Q', 'C1.QU', 'C1.QD', 'Latch.Q1', 'H1.Out']));
    expect(ids).not.toContain('T1.ET');
    expect(ids).not.toContain('C1.CV');
    expect(ids).not.toContain('H1.Count');
  });
});
