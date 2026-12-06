import { describe, expect, it } from 'bun:test';

import { EDITOR_ROUTES } from './statesEditor';
import { LEARN_PLANT_ROUTES } from './statesLearnPlant';

/**
 * The state markers read one visibility rule (shownAt of routes.ts): the element shows only inside the window and inside every box
 * that clips it. The "forced" Watch marker passed while a scrolling box 9 px tall hid the row (F-092). The page is faked: a marker
 * is one expression over `document` and layout.
 */
const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 200, width: 200, height });
const node = (top: number, height: number, overflow: string, parentElement: unknown = null) => ({
  getBoundingClientRect: () => rect(top, height),
  style: { overflowX: overflow, overflowY: overflow, position: 'static', contain: 'none', transform: 'none', filter: 'none' },
  parentElement,
  checked: true,
  contains: () => false,
});

/** Evaluates `marker` on a page where the target, rows 520-580, sits in a list box from 500 that is `list` px tall. */
const shows = (marker: string, list: number, covered = false): boolean => {
  const root = { ...node(0, 900, 'visible'), lang: 'en' };
  const box = node(500, list, 'auto', node(0, 900, 'hidden', root));
  const target = node(520, 60, 'visible', box);
  const document = {
    querySelector: () => target,
    documentElement: root,
    // the point shows the target where the list does not clip it and no panel covers it, else the list
    elementFromPoint: (_x: number, y: number) => (!covered && y >= 500 && y <= 500 + list ? target : box),
  };
  const getComputedStyle = (element: { style: unknown }) => element.style;
  return new Function('document', 'innerWidth', 'innerHeight', 'getComputedStyle', `return ${marker}`)(
    document,
    1440,
    900,
    getComputedStyle,
  ) as boolean;
};

describe('the state markers require their element inside every box that clips it (F-092)', () => {
  const forced = EDITOR_ROUTES.find((route) => route.surface === 'results.watch' && route.state === 'forced')!.marker!;
  const ldTry = LEARN_PLANT_ROUTES.find((route) => route.marker?.includes('data-lab-status'))!.marker!;

  it('F-092 the forced Watch marker fails a Force box its scrolling box clips', () => {
    expect(shows(forced, 9)).toBe(false);
  });

  it('F-092 the forced Watch marker still passes a Force box its scrolling box shows', () => {
    expect(shows(forced, 200)).toBe(true);
  });

  it('F-092 an on-top marker fails an element of which its scrolling box shows less than 40 px, its middle included', () => {
    // the list shows rows 520-550 of the target: the middle of the window part (550) is shown, 30 px of 60 are
    expect(shows(ldTry, 50)).toBe(false);
  });

  it('F-092 an on-top marker still fails an element a panel covers, and passes one that shows', () => {
    expect(shows(ldTry, 200, true)).toBe(false);
    expect(shows(ldTry, 200)).toBe(true);
  });
});
