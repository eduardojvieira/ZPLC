/** SHL-015, UX-017: a width that is saved a moment after the person moved a separator does not come back after a reset of the layout. */
import { afterEach, describe, expect, it } from 'bun:test';

import { setupDom } from '../test/dom';
import { resetLayoutSizes, SIDEBAR_WIDTHS_KEY } from '../utils/layoutStorage';
import { useSidebarWidths } from './useSidebarWidths';

const dom = await setupDom();

/** A panel of the library as the hook sees it, 360 px wide. */
const panel = () =>
  ({
    isCollapsed: () => false,
    getSize: () => ({ inPixels: 360, asPercentage: 25 }),
    resize: () => {},
    collapse: () => {},
    expand: () => {},
  }) as never;
const saved = () => globalThis.localStorage.getItem(SIDEBAR_WIDTHS_KEY);
const aMoment = () => dom.act(async () => void (await new Promise((resolve) => setTimeout(resolve, 5))));

function mount() {
  const seen: { moved?: ReturnType<typeof useSidebarWidths>['moved'] } = {};
  const [primary, secondary] = [panel(), panel()];
  function Shell() {
    seen.moved = useSidebarWidths(primary, true, secondary, true).moved;
    return null;
  }
  dom.render(<Shell />);
  return (sidebar: 'primary' | 'secondary') => seen.moved!(sidebar);
}

describe('the width of a sidebar that the person moved', () => {
  afterEach(() => globalThis.localStorage.clear());

  it('is saved once the panel has it on screen', async () => {
    mount()('primary');
    expect(saved()).toBeNull();
    await aMoment();
    expect(JSON.parse(saved()!)).toEqual({ primary: 360 });
  });

  it('is not saved when the layout was reset meanwhile', async () => {
    mount()('primary');
    resetLayoutSizes();
    await aMoment();
    expect(saved()).toBeNull();
  });
});
