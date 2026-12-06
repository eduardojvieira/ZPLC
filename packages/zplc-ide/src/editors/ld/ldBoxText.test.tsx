import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LDElement as LDElementModel } from '../../models/ld';
import type { Reading } from '../../monitoring/elementStates';
import LDElement, { CELL_HEIGHT, CELL_WIDTH, type DebugValuesMap } from './LDElement';
import LDFunctionBox from './LDFunctionBox';
import { LABEL_FONT_SIZE, MAX_LABEL } from './ldLabels';

/** The `<text>` elements of a markup: position, anchor, size and the characters a person sees (titles left out). */
const texts = (markup: string) =>
  [...markup.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].map(([, attributes, inner]) => {
    const attribute = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(attributes!)?.[1];
    return {
      y: Number(attribute('y')),
      size: Number(attribute('font-size')),
      text: inner!.replace(/<title>.*?<\/title>/g, '').replace(/<[^>]+>/g, ''),
    };
  });

/** The box of a block: the rect filled with the surface-700 token. */
const boxOf = (markup: string) => {
  const rect = /<rect([^>]*fill="var\(--color-surface-700\)"[^>]*)>/.exec(markup)![1]!;
  const number = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(rect)![1]);
  return { x: number('x'), y: number('y'), width: number('width'), height: number('height') };
};

/**
 * Every text of a block at the floor, every row inside the box and clear of the next row, and no row holding more monospace
 * characters than the box is wide (6.6 px a character at 11 px, a space between the two texts of a row).
 */
const expectReadableBox = (markup: string) => {
  const box = boxOf(markup);
  const all = texts(markup);
  expect(all.length).toBeGreaterThan(0);
  for (const text of all) {
    expect(text.size).toBeGreaterThanOrEqual(LABEL_FONT_SIZE);
    expect(text.y - 9).toBeGreaterThanOrEqual(box.y + 1);
    expect(text.y + 3).toBeLessThanOrEqual(box.y + box.height - 1);
  }
  const rows = [...new Set(all.map((text) => text.y))].sort((a, b) => a - b);
  rows.slice(1).forEach((row, index) => expect(row - rows[index]!).toBeGreaterThanOrEqual(12));
  for (const row of rows) {
    const onRow = all.filter((text) => text.y === row);
    const characters = onRow.reduce((sum, text) => sum + [...text.text].length, onRow.length - 1);
    expect(characters).toBeLessThanOrEqual(MAX_LABEL);
  }
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(CELL_WIDTH);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(CELL_HEIGHT);
};

const fn = (functionName: string, operands: string[], output?: string, pins?: Record<string, Reading>) =>
  renderToStaticMarkup(
    <svg>
      <LDFunctionBox
        element={{ id: 'f1', type: 'function', row: 0, col: 0, functionName, operands, ...(output ? { output } : {}) } as LDElementModel}
        x={0}
        y={0}
        pins={pins}
      />
    </svg>,
  );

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

const block = (
  fbType: string,
  instance: string,
  debugValues?: DebugValuesMap,
  projectBlocks?: Parameters<typeof LDElement>[0]['projectBlocks'],
) =>
  renderToStaticMarkup(
    <svg>
      <LDElement
        element={{ id: 'b1', type: 'function_block', fbType, instance, row: 0, col: 0 } as LDElementModel}
        x={0}
        y={0}
        debugValues={debugValues}
        projectBlocks={projectBlocks}
      />
    </svg>,
  );

describe('UXV-004 F-032 the text of a Ladder function box', () => {
  it('draws the function, its operands and its output at the floor, one per row, inside the box', () => {
    expectReadableBox(fn('ADD', ['Level', '3'], 'Sum'));
    expectReadableBox(fn('GT', ['Valve_Out1A', '100']));
    expectReadableBox(fn('LIMIT', ['MinLevel', 'Level', 'MaxLevel'], 'Clamped'));
    expectReadableBox(fn('ADD', ['Level', '3'], 'Sum', { IN1: 12, OUT: 15 }));
    expectReadableBox(fn('MUX', ['Selector', 'First', 'Second', 'Third'], 'Chosen'));
  });

  it('keeps the first and the last characters of an operand too long for its row', () => {
    const shown = texts(fn('GT', ['Valve_Out1A', 'Valve_Out2A'])).map((text) => text.text);
    expect(shown).toContain('Valve…ut1A');
    expect(shown).toContain('Valve…ut2A');
  });
});

describe('UXV-004 F-032 the text of a Ladder function block', () => {
  it('draws the type and the instance at the floor, a two-line type included', () => {
    expectReadableBox(block('TON', 'OffTimer'));
    expectReadableBox(block('COMM_PUBLISH', 'Publisher_Main'));
  });

  it('in debug, sets each output on a row of its own: the port name and its value side by side at the floor', () => {
    const ton = new Map([
      ['T1.Q', sample(true, 'BOOL')],
      ['T1.ET', sample(1500, 'TIME')],
    ]) as DebugValuesMap;
    expectReadableBox(block('TON', 'T1', ton));
    const ctud = new Map([
      ['C1.QU', sample(true, 'BOOL')],
      ['C1.QD', sample(false, 'BOOL')],
      ['C1.CV', sample(12345, 'INT')],
    ]) as DebugValuesMap;
    const markup = block('CTUD', 'C1', ctud);
    expectReadableBox(markup);
    const rows = texts(markup);
    for (const port of ['QU', 'QD', 'CV']) expect(rows.some((text) => text.text === port)).toBe(true);
  });

  it('draws the live value of a contact and a coil at the floor', () => {
    const values = new Map([['Start', sample(true, 'BOOL')]]) as DebugValuesMap;
    for (const type of ['contact_no', 'coil'] as const) {
      const markup = renderToStaticMarkup(
        <svg>
          <LDElement element={{ id: 'e1', type, variable: 'Start', row: 0, col: 0 } as LDElementModel} x={0} y={0} debugValues={values} />
        </svg>,
      );
      for (const text of texts(markup)) expect(text.size).toBeGreaterThanOrEqual(LABEL_FONT_SIZE);
    }
  });
});

describe('the hit area of a Ladder element (previous behaviour)', () => {
  const overlay = (markup: string) => ({
    transform: /<g transform="([^"]+)"/.exec(markup)?.[1],
    foreign: /<foreignObject ([^>]*)>/.exec(markup)?.[1],
    button: /<div ([^>]*role="button"[^>]*)>/.exec(markup)?.[1],
  });

  it('keeps the role=button wrapper of a function box and of a function block on the whole 80x60 cell', () => {
    const onClick = () => {};
    const boxed = renderToStaticMarkup(
      <svg>
        <LDFunctionBox
          element={{ id: 'f1', type: 'function', row: 0, col: 0, functionName: 'ADD', operands: ['A', 'B'], output: 'C' } as LDElementModel}
          x={2}
          y={1}
          selected
          onClick={onClick}
        />
      </svg>,
    );
    const fb = renderToStaticMarkup(
      <svg>
        <LDElement
          element={{ id: 'b1', type: 'function_block', fbType: 'TON', instance: 'T1', row: 1, col: 2 } as LDElementModel}
          x={2}
          y={1}
          selected
          onClick={onClick}
        />
      </svg>,
    );
    for (const markup of [boxed, fb]) {
      const { transform, foreign, button } = overlay(markup);
      expect(transform).toBe('translate(160, 60)');
      expect(foreign).toBe('x="0" y="0" width="80" height="60"');
      expect(button).toContain('tabindex="0"');
      expect(button).toContain('aria-pressed="true"');
      expect(button).toContain('width:100%;height:100%');
    }
  });
});
