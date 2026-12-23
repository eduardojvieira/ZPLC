import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';
import type { ConsoleTab } from '../types';

const dom = await setupDom();
await stubProjectLoader();
const { ConsoleTabStrip } = await import('./ConsoleTabStrip');

describe('the tabs of the results panel keep the names that fit (SHL-003, SU-25) in a DOM', () => {
  it('only as many names as it takes give way, from the last, and never the open one', () => {
    const ids: ConsoleTab[] = ['output', 'problems', 'tests', 'trace', 'watch', 'terminal'];
    // laid out as a browser does: 100 px for a name, 30 px for an icon alone, in a strip of 460 px
    const names = (strip: Element) => [...strip.querySelectorAll('[role="tab"]')].filter((tab) => !tab.querySelector('span.sr-only'));
    const measure = (name: 'scrollWidth' | 'clientWidth', get: (this: HTMLElement) => number) =>
      Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get });
    const before = (['scrollWidth', 'clientWidth'] as const).map((name) => Object.getOwnPropertyDescriptor(HTMLElement.prototype, name));
    measure('clientWidth', () => 460);
    measure('scrollWidth', function (this: HTMLElement) {
      return names(this).length * 100 + (ids.length - names(this).length) * 30;
    });
    try {
      const { container } = dom.render(
        <ConsoleTabStrip tabs={ids.map((id) => ({ id, label: id, icon: null }))} activeConsoleTab="watch" onSelect={() => undefined} />,
      );
      expect(names(container).map((tab) => tab.id)).toEqual([
        'console-tab-output',
        'console-tab-problems',
        'console-tab-tests',
        'console-tab-watch',
      ]);
    } finally {
      (['scrollWidth', 'clientWidth'] as const).forEach((name, index) => {
        if (before[index]) Object.defineProperty(HTMLElement.prototype, name, before[index]);
        else Reflect.deleteProperty(HTMLElement.prototype, name);
      });
    }
  });
});
