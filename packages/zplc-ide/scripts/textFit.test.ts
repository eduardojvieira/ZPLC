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
});
