import { beforeEach, describe, expect, it } from 'bun:test';

import { setupDom } from '../../src/test/dom';
import { shownAt } from './routes';
import { EDITOR_ROUTES } from './statesEditor';

await setupDom();
// happy-dom computes no initial value: a browser answers `visible` for a box that sets no overflow
document.head.insertAdjacentHTML('beforeend', '<style>* { overflow-x: visible; overflow-y: visible; }</style>');

const place = (selector: string, top: number, height: number) => {
  document.querySelector(selector)!.getBoundingClientRect = () =>
    ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
};
/** elementFromPoint answers `selector` only between `top` and `bottom`, as a clipped or covered element would. */
const hit = (selector: string, top = 0, bottom = innerHeight) => {
  document.elementFromPoint = (_x: number, y: number) => (y >= top && y < bottom ? document.querySelector(selector) : document.body);
};
const evaluate = (expression: string) => new Function(`return ${expression};`)() as boolean;
const target = () => evaluate(shownAt(`document.getElementById('target')`));

describe('shownAt judges the part of the element that can be seen', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="panel" style="overflow-x: auto; overflow-y: auto"><div id="target">x</div></div>';
  });

  it('refuses an element of which its scrolling panel shows only 31 px', () => {
    place('#panel', 100, 200);
    place('#target', 269, 60);
    hit('#target');
    expect(target()).toBe(false);
  });

  it('accepts an element of which its scrolling panel shows 40 px', () => {
    place('#panel', 100, 200);
    place('#target', 260, 60);
    hit('#target');
    expect(target()).toBe(true);
  });

  it('accepts a tall element that starts in the window and ends below it', () => {
    place('#panel', 0, 2000);
    place('#target', 500, 900);
    hit('#target', 500);
    expect(target()).toBe(true);
  });

  it('does not clip by an ancestor whose overflow is visible', () => {
    document.getElementById('panel')!.removeAttribute('style');
    place('#panel', 100, 10);
    place('#target', 100, 60);
    hit('#target');
    expect(target()).toBe(true);
  });
});

describe('the editor state routes use the same rule', () => {
  const marker = (surface: string, state: string) => EDITOR_ROUTES.find((r) => r.surface === surface && r.state === state)!.marker!;

  it('refuses the search summary that its panel cuts off', () => {
    document.body.innerHTML =
      '<div id="panel" style="overflow-x: hidden; overflow-y: hidden" data-search-view><p data-search-summary>x</p></div>';
    place('#panel', 100, 200);
    place('p', 269, 60);
    hit('p');
    expect(evaluate(marker('activity.search', 'results'))).toBe(false);
  });

  // Monaco paints its decorations under the text, and the FBD edge chip has pointer-events none: neither is ever hit.
  it.each([
    ['editor.st', 'errors while typing', '<div class="monaco-editor"><div class="squiggly-error"></div></div>', '.squiggly-error'],
    ['editor.fbd', 'online values', '<div class="react-flow"><div data-signal="on"></div></div>', '[data-signal]'],
  ])('%s (%s) is not hit-tested', (surface, state, html, selector) => {
    document.body.innerHTML = html;
    place(selector, 100, 20);
    hit('body');
    expect(evaluate(marker(surface, state))).toBe(true);
  });
});
