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
