import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { LDElement as LDElementModel } from '../../models/ld';
import type { ProjectBlock } from '../../models/projectBlocks';
import type { DebugValuesMap } from './LDElement';

const dom = await setupDom();
await stubProjectLoader();
const { default: LDFunctionBox } = await import('./LDFunctionBox');
const { default: LDElement } = await import('./LDElement');

// 24 characters each, as the owner's decision 36 asks: too long for the 10 characters of a row of a box.
const LONG_INSTANCE = 'Conveyor_Stop_Input_1234';
const LONG_VARIABLE = 'Emergency_Stop_Button_12';
const LONG_TYPE = 'Conveyor_Station_Control';
const LONG_OUTPUT_PIN = 'ConveyorAtStationSensor1';

const sample = (value: unknown, type: string) => ({
  value,
  type,
  address: 0,
  region: null,
  size: 1,
  loading: false,
  exists: true,
  error: null,
});

type User = ReturnType<typeof dom.render>['user'];

/** The characters drawn in a `<text>`, without the text of its `<title>`. */
const visibleText = (element: Element | null): string =>
  [...(element?.childNodes ?? [])]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent ?? '')
    .join('');

const wholeTooltip = async (...parts: string[]) => {
  await dom.waitFor(() => expect(dom.screen.getByRole('tooltip')).toBeTruthy());
  const tooltip = dom.screen.getByRole('tooltip');
  for (const part of parts) expect(tooltip.textContent).toContain(part);
  expect(tooltip.className).toContain('ui-tooltip');
  expect(tooltip.contains(document.activeElement!)).toBe(false);
  return tooltip;
};

const expectWholeOnHoverAndFocus = async (container: HTMLElement, user: User, id: string, parts: string[], described: boolean) => {
  const box = container.querySelector(`[data-ld-element-id="${id}"]`) as HTMLElement;
  expect(box).toBeTruthy();
  await user.hover(box);
  await wholeTooltip(...parts);
  await user.unhover(box);
  await dom.waitFor(() => expect(dom.screen.queryByRole('tooltip')).toBeNull());
  await user.tab();
  expect(document.activeElement === box).toBe(true);
  const tooltip = await wholeTooltip(...parts);
  if (described) expect(box.getAttribute('aria-describedby')).toBe(tooltip.id);
  else expect(box.getAttribute('aria-describedby')).toBeNull();
  await user.keyboard('{Escape}');
  expect(dom.screen.queryByRole('tooltip')).toBeNull();
};

describe('the whole name of a box of a Ladder rung (decision 36)', () => {
  it('names are 24 characters long', () => {
    for (const name of [LONG_INSTANCE, LONG_VARIABLE, LONG_TYPE, LONG_OUTPUT_PIN]) expect(name).toHaveLength(24);
  });

  it('the function name, the variable on its pin and its output are whole on hover and on keyboard focus', async () => {
    const element = {
      id: 'f1',
      type: 'function',
      row: 0,
      col: 0,
      functionName: 'USINT_TO_UDINT',
      operands: [LONG_VARIABLE],
      output: LONG_VARIABLE,
    } as LDElementModel;
    const { container, user } = dom.render(
      <svg>
        <LDFunctionBox element={element} x={0} y={0} onClick={() => undefined} />
      </svg>,
    );
    expect(container.querySelector('[data-ld-function-name]')!.textContent).toContain('…');
    expect(container.querySelector('[data-ld-operand="IN"]')!.textContent).toContain('…');
    expect(container.querySelector('[data-ld-output]')!.textContent).toContain('…');
    const g = container.querySelector('g[data-ld-function]')!;
    expect([...g.children].some((child) => child.tagName.toLowerCase() === 'title')).toBe(false);
    await expectWholeOnHoverAndFocus(container, user, 'f1', ['USINT_TO_UDINT', LONG_VARIABLE], false);
  });

  it('the live value of a 24-letter operand and a 12-digit output are whole on hover and focus', async () => {
    const element = {
      id: 'f_live',
      type: 'function',
      row: 0,
      col: 0,
      functionName: 'ADD',
      operands: [LONG_VARIABLE, '3'],
      output: 'Result',
    } as LDElementModel;
    const { container, user } = dom.render(
      <svg>
        <LDFunctionBox element={element} x={0} y={0} pins={{ IN1: 123456789012, IN2: 3, OUT: 987654321098 }} onClick={() => undefined} />
      </svg>,
    );
    expect(visibleText(container.querySelector('[data-ld-operand="IN1"]'))).not.toContain('123456789012');
    expect(visibleText(container.querySelector('[data-ld-output]'))).not.toContain('987654321098');
    await expectWholeOnHoverAndFocus(container, user, 'f_live', ['ADD', `${LONG_VARIABLE} = 123456789012`, 'Result = 987654321098'], true);
  });

  it('the instance and the preset of a function block are whole on hover and on keyboard focus', async () => {
    const element = {
      id: 'b1',
      type: 'function_block',
      fbType: 'TON',
      instance: LONG_INSTANCE,
      parameters: { PT: LONG_VARIABLE },
      row: 0,
      col: 0,
    } as LDElementModel;
    const { container, user } = dom.render(
      <svg>
        <LDElement element={element} x={0} y={0} onClick={() => undefined} />
      </svg>,
    );
    expect(container.querySelector('[data-ld-preset]')!.textContent).toContain('…');
    await expectWholeOnHoverAndFocus(container, user, 'b1', [LONG_INSTANCE, LONG_VARIABLE], true);
  });

  it('the type, the instance and a long output pin name of a function block in debug are whole on hover and focus', async () => {
    const block: ProjectBlock = {
      name: LONG_TYPE,
      kind: 'FUNCTION_BLOCK',
      source: 'src/Block.st',
      inputs: [{ name: 'In', type: 'BOOL' }],
      outputs: [{ name: LONG_OUTPUT_PIN, type: 'BOOL' }],
    };
    const element = {
      id: 'b2',
      type: 'function_block',
      fbType: LONG_TYPE,
      instance: LONG_INSTANCE,
      row: 0,
      col: 0,
    } as LDElementModel;
    const debugValues = new Map([[`${LONG_INSTANCE}.${LONG_OUTPUT_PIN}`, sample(true, 'BOOL')]]) as DebugValuesMap;
    const { container, user } = dom.render(
      <svg>
        <LDElement element={element} x={0} y={0} debugValues={debugValues} projectBlocks={[block]} onClick={() => undefined} />
      </svg>,
    );
    const drawn = [...container.querySelectorAll('text')].map((text) => text.textContent ?? '');
    expect(drawn.some((text) => text.includes('…'))).toBe(true);
    await expectWholeOnHoverAndFocus(container, user, 'b2', [LONG_TYPE, LONG_INSTANCE, LONG_OUTPUT_PIN], true);
  });

  for (const [where, left, top] of [
    ['middle', 472, 354],
    ['top edge', 472, 0],
  ] as const) {
    it(`the tooltip of a box at the ${where} does not overlap it`, async () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      window.innerWidth = 1024;
      window.innerHeight = 768;
      const boxRect = new DOMRect(left, top, 80, 60);
      const bubbleRect = new DOMRect(0, 0, 160, 30);
      const original = HTMLElement.prototype.getBoundingClientRect;
      HTMLElement.prototype.getBoundingClientRect = function () {
        return this.classList.contains('ui-tooltip') ? bubbleRect : original.call(this);
      };
      try {
        const element = {
          id: 'f_place',
          type: 'function',
          row: 0,
          col: 0,
          functionName: 'ADD',
          operands: [LONG_VARIABLE, '3'],
          output: 'Result',
        } as LDElementModel;
        const { container, user } = dom.render(
          <svg>
            <LDFunctionBox element={element} x={0} y={0} onClick={() => undefined} />
          </svg>,
        );
        const box = container.querySelector('[data-ld-element-id="f_place"]') as HTMLElement;
        box.getBoundingClientRect = () => boxRect;
        await user.tab();
        const tooltip = await wholeTooltip(LONG_VARIABLE);
        const placedLeft = parseFloat(tooltip.style.left);
        const placedTop = parseFloat(tooltip.style.top);
        const overlaps =
          placedLeft < boxRect.right &&
          placedLeft + bubbleRect.width > boxRect.left &&
          placedTop < boxRect.bottom &&
          placedTop + bubbleRect.height > boxRect.top;
        expect(overlaps).toBe(false);
        if (where === 'middle') expect(placedTop + bubbleRect.height).toBeLessThanOrEqual(boxRect.top);
        else expect(placedTop).toBeGreaterThanOrEqual(boxRect.bottom);
      } finally {
        HTMLElement.prototype.getBoundingClientRect = original;
        window.innerWidth = width;
        window.innerHeight = height;
      }
    });
  }
});

describe('the whole name of a contact and a coil of a Ladder rung', () => {
  const LONG_TAG = 'Emergency_Stop_Of_The_Line_Side_12';
  const SHORT_TAG = 'MotorOn1';
  const LONG_VALUE = 'THE_CONVEYOR_IS_RUNNING_NOW';

  it('the names have the lengths of the proof: 34, 8 and 24 characters', () => {
    expect(LONG_TAG).toHaveLength(34);
    expect(SHORT_TAG).toHaveLength(8);
    expect(LONG_VALUE).toHaveLength(27);
  });

  for (const type of ['contact_no', 'coil'] as const) {
    it(`the 34-letter name of a ${type} is whole on hover and on keyboard focus`, async () => {
      const { container, user } = dom.render(
        <svg>
          <LDElement
            element={{ id: 'e_long', type, variable: LONG_TAG, row: 0, col: 0 } as LDElementModel}
            x={0}
            y={0}
            onClick={() => undefined}
          />
        </svg>,
      );
      const lines = [...container.querySelectorAll('tspan')].map((line) => line.textContent ?? '');
      expect(lines.length).toBe(2);
      expect(lines.join('')).toContain('…');
      expect(lines.join('')).not.toBe(LONG_TAG);
      await expectWholeOnHoverAndFocus(container, user, 'e_long', [LONG_TAG], false);
    });
  }

  it('a contact of 8 letters that is drawn whole has no tooltip', async () => {
    const { container, user } = dom.render(
      <svg>
        <LDElement
          element={{ id: 'e_short', type: 'contact_no', variable: SHORT_TAG, row: 0, col: 0 } as LDElementModel}
          x={0}
          y={0}
          onClick={() => undefined}
        />
      </svg>,
    );
    const box = container.querySelector('[data-ld-element-id="e_short"]') as HTMLElement;
    await user.tab();
    expect(document.activeElement === box).toBe(true);
    expect(dom.screen.queryByRole('tooltip')).toBeNull();
    await user.hover(box);
    await new Promise((resolve) => setTimeout(resolve, 650));
    expect(dom.screen.queryByRole('tooltip')).toBeNull();
    expect(box.hasAttribute('aria-describedby')).toBe(false);
  });

  it('a live value cut in the badge is whole in the tooltip, with the whole name, on hover and on focus', async () => {
    const debugValues = new Map([['Motor', sample(LONG_VALUE, 'STRING')]]) as DebugValuesMap;
    const { container, user } = dom.render(
      <svg>
        <LDElement
          element={{ id: 'e_value', type: 'contact_no', variable: 'Motor', row: 0, col: 0 } as LDElementModel}
          x={0}
          y={0}
          debugValues={debugValues}
          onClick={() => undefined}
        />
      </svg>,
    );
    const badgeText = visibleText(container.querySelector('[data-signal] text'));
    expect(badgeText).toContain('…');
    expect(badgeText).not.toContain(LONG_VALUE);
    await expectWholeOnHoverAndFocus(container, user, 'e_value', ['Motor', LONG_VALUE], true);
  });

  it('a focused contact keeps its DOM node and its focus when its name becomes cut, and when it becomes whole again', async () => {
    const draw = (variable: string) => (
      <svg>
        <LDElement
          element={{ id: 'e_keep', type: 'contact_no', variable, row: 0, col: 0 } as LDElementModel}
          x={0}
          y={0}
          onClick={() => undefined}
        />
      </svg>
    );
    const { container, user, rerender } = dom.render(draw(SHORT_TAG));
    const first = container.querySelector('[data-ld-element-id="e_keep"]') as HTMLElement;
    await user.tab();
    expect(document.activeElement).toBe(first);
    rerender(draw(LONG_TAG));
    const cut = container.querySelector('[data-ld-element-id="e_keep"]') as HTMLElement;
    expect(cut).toBe(first);
    expect(document.activeElement).toBe(first);
    rerender(draw(SHORT_TAG));
    const whole = container.querySelector('[data-ld-element-id="e_keep"]') as HTMLElement;
    expect(whole).toBe(first);
    expect(document.activeElement).toBe(first);
  });
});
