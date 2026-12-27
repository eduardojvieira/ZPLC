import { describe, expect, it } from 'bun:test';

import { fbdPaletteCategories } from '../editors/fbd/palette';
import { paletteItems } from '../editors/ld/palette';
import { ldPaletteFunctionBlocks } from '../models/ldSupport';
import { getBlockCategories } from './blockCatalog';

const FIRST = ['TON', 'TOF', 'TP', 'CTU', 'CTD', 'CTUD', 'R_TRIG', 'F_TRIG', 'SR', 'RS'];
const talks = (name: string) => /^(MB|MQTT|COMM|AWS|AZURE|SPB)_/.test(name);

describe('the order of the blocks (ST-13): what a person reaches for first', () => {
  it('starts the Ladder toolbox and its search list with timers, counters, edges and bistables, and ends with communication', () => {
    const names = ldPaletteFunctionBlocks();
    expect(names.slice(0, FIRST.length)).toEqual(FIRST);
    const start = names.findIndex(talks);
    expect(names.slice(0, start)).toContain('PID_Compact');
    expect(names.slice(start).every(talks)).toBe(true);
    const listed = paletteItems([]).flatMap((item) => (item.insert.fbType ? [item.insert.fbType] : []));
    expect(listed).toEqual(names);
  });

  it('puts the function blocks of the project before the standard ones, as the FBD palette does', () => {
    const own = ['Zeta', 'Alpha'].map((name) => ({ name, kind: 'FUNCTION_BLOCK' })) as never;
    expect(ldPaletteFunctionBlocks(own).slice(0, 3)).toEqual(['Alpha', 'Zeta', 'TON']);
  });

  it('has the same order in FBD: communication is the last group and holds every block that talks to another device', () => {
    for (const groups of [getBlockCategories(), fbdPaletteCategories()]) {
      expect(groups.slice(0, 4).map((group) => group.name)).toEqual(['Timers', 'Counters', 'Edge Detection', 'Bistables']);
      expect(groups.at(-1)!.name).toBe('Communication');
      expect(groups.slice(0, -1).flatMap((group) => group.blocks.filter(talks))).toEqual([]);
    }
  });
});
