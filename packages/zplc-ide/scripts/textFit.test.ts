import { describe, expect, test } from 'bun:test';

import { setupDom } from '../src/test/dom';
import { findTextOutOfBox } from './textFit';

await setupDom();

/** happy-dom has no layout: give an element the widths a browser would. */
const widths = (element: Element, scrollWidth: number, clientWidth: number) => {
  Object.defineProperty(element, 'scrollWidth', { value: scrollWidth });
  Object.defineProperty(element, 'clientWidth', { value: clientWidth });
};

describe('text that does not fit its box (UXV-004)', () => {
  test('UXV-004 a pre or code block that scrolls on its own axis is not a scroll defect; any other scroller still is', () => {
    document.head.innerHTML = '<style>* { visibility: visible; }</style>';
    document.body.innerHTML =
      '<div data-reading-page><pre data-lang="st" style="overflow-x: auto">Belt := Start;</pre>' +
      '<code style="overflow-x: auto; display: block">Start</code>' +
      '<div class="rung" style="overflow-x: auto">rung</div></div>';
    const [pre, code, rung] = [...document.querySelectorAll('pre, code, .rung')];
    widths(pre!, 900, 600);
    widths(code!, 900, 600);
    widths(rung!, 900, 600);
    expect(findTextOutOfBox([]).filter((line) => line.startsWith('scroll:'))).toEqual([
      'scroll: div[data-reading-page] > div is 900 px wide in 600 px',
    ]);
  });

  test('UXV-004 the page itself scrolling sideways is a scroll defect', () => {
    document.head.innerHTML = '<style>* { visibility: visible; }</style>';
    document.body.innerHTML = '<p>wide</p>';
    widths(document.documentElement, 1600, 1440);
    expect(findTextOutOfBox([]).filter((line) => line.startsWith('scroll:'))).toEqual(['scroll: the page is 1600 px wide in 1440 px']);
  });

  test('UXV-004 a word broken across two lines is a defect in prose, not inside code, kbd or samp', () => {
    document.head.innerHTML = '<style>* { visibility: visible; overflow: visible; }</style>';
    document.body.innerHTML =
      '<ul data-failures><li><code class="break-all">snapshotMotorPlant</code></li><li><kbd>snapshotMotorPlant</kbd></li>' +
      '<li><samp>snapshotMotorPlant</samp></li><li><p>snapshotMotorPlant</p></li></ul>';
    // happy-dom has no layout: every text wraps after its fifth letter, two lines of 16 px
    const proto = Object.getPrototypeOf(document.createRange()) as Range;
    const real = proto.getClientRects;
    const rect = (top: number, left: number, width: number) =>
      ({ top, left, width, height: 16, right: left + width, bottom: top + 16, x: left, y: top }) as DOMRect;
    proto.getClientRects = function (this: Range) {
      if (this.endOffset - this.startOffset === 1) return [rect(this.startOffset < 5 ? 0 : 20, 8 * (this.startOffset % 5), 8)];
      return [rect(0, 0, 40), rect(20, 0, 40)];
    } as unknown as Range['getClientRects'];
    try {
      expect(findTextOutOfBox([]).filter((line) => line.startsWith('word:'))).toEqual([
        'word: "snapshotMotorPlant" breaks at "snaps|hotMotorPl" in ul[data-failures] > li > p',
      ]);
    } finally {
      proto.getClientRects = real;
    }
  });
});
