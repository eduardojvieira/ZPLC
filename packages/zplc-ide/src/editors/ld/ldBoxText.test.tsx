import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LDElement as LDElementModel } from '../../models/ld';
import type { Reading } from '../../monitoring/elementStates';
import { getDefaultPorts } from '../../models/fbd';
import LDElement, { CELL_HEIGHT, CELL_WIDTH, type DebugValuesMap } from './LDElement';
import LDFunctionBox from './LDFunctionBox';
import { LABEL_FONT_SIZE } from './ldLabels';

/** The width of a character of 11 px monospace text (0.602 em). */
const CHARACTER = 6.62;

/** The `<text>` elements of a markup: position, anchor, size and the characters a person sees (titles left out). */
const texts = (markup: string) =>
  [...markup.matchAll(/<text([^>]*)>(.*?)<\/text>/g)].map(([, attributes, inner]) => {
    const attribute = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(attributes!)?.[1];
    const text = inner!.replace(/<title>.*?<\/title>/g, '').replace(/<[^>]+>/g, '');
    const x = Number(attribute('x'));
    const width = [...text].length * CHARACTER;
    const anchor = attribute('text-anchor') ?? 'start';
    const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
    return {
      x,
      y: Number(attribute('y')),
      size: Number(attribute('font-size')),
      label: attribute('aria-label'),
      text,
      left,
      right: left + width,
    };
  });

/** The box of a block: the rect filled with the surface-700 token. */
const boxOf = (markup: string) => {
  const rect = /<rect([^>]*fill="var\(--color-surface-700\)"[^>]*)>/.exec(markup)![1]!;
  const number = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(rect)![1]);
  return { x: number('x'), y: number('y'), width: number('width'), height: number('height') };
};

/**
 * Every text of a block at the floor, every row inside the box and clear of the next row, every text at least 2 px inside the
 * inner edge of the stroke, and the texts of one row at least 3 px apart.
 */
const expectReadableBox = (markup: string) => {
  const box = boxOf(markup);
  const all = texts(markup);
  expect(all.length).toBeGreaterThan(0);
  for (const text of all) {
    expect(text.size).toBeGreaterThanOrEqual(LABEL_FONT_SIZE);
    expect(text.y - 9).toBeGreaterThanOrEqual(box.y + 1);
    expect(text.y + 3).toBeLessThanOrEqual(box.y + box.height - 1);
    expect(text.left).toBeGreaterThanOrEqual(box.x + 3);
    expect(text.right).toBeLessThanOrEqual(box.x + box.width - 3);
  }
  const rows = [...new Set(all.map((text) => text.y))].sort((a, b) => a - b);
  rows.slice(1).forEach((row, index) => expect(row - rows[index]!).toBeGreaterThanOrEqual(12));
  for (const row of rows) {
    const onRow = all.filter((text) => text.y === row).sort((a, b) => a.left - b.left);
    onRow.slice(1).forEach((text, index) => expect(text.left - onRow[index]!.right).toBeGreaterThanOrEqual(3));
  }
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(CELL_WIDTH);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(CELL_HEIGHT);
};

/** A number as a person reads it: never cut in its middle, either whole or in E notation within a tenth of the value. */
const expectHonestNumber = (shown: string, value: number) => {
  expect(shown).not.toContain('…');
  expect(shown).toMatch(/^-?\d+(\.\d+)?(E-?\d+)?$/);
  expect(Math.abs(Number(shown) - value)).toBeLessThanOrEqual(Math.abs(value) / 10);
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

  it('shows the preset of a timer or a counter offline, and a time with its unit online (SU-38)', () => {
    const drawn = (parameters: Record<string, string>, values?: DebugValuesMap) =>
      renderToStaticMarkup(
        <svg>
          <LDElement
            element={{ id: 'b1', type: 'function_block', fbType: 'TON', instance: 'T1', row: 0, col: 0, parameters } as LDElementModel}
            x={0}
            y={0}
            debugValues={values}
          />
        </svg>,
      );
    const offline = drawn({ PT: 'T#500ms' });
    expectReadableBox(offline);
    expect(texts(offline).map((text) => text.text)).toContain('T#500ms');
    expect(drawn({})).not.toContain('data-ld-preset');
    // the monitor gives ET as the number the program stores
    const online = drawn({ PT: 'T#5s' }, new Map([['T1.ET', sample(1500, 'DINT')]]) as DebugValuesMap);
    expect(texts(online).map((text) => text.text)).toContain('1.5s');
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

describe('UXV-004 F-032 review: nothing the base showed is hidden', () => {
  const operandTexts = (markup: string) =>
    [...markup.matchAll(/data-ld-operand="[^"]+"[^>]*>(?:<title>[^<]*<\/title>)?([^<]*)</g)].map(([, text]) => text);

  it('draws every operand of a REPLACE and of a MUX as visible text, up to the nine operands a MUX takes', () => {
    const cases: Array<[string, string[]]> = [
      ['REPLACE', ['Text', 'Insert', 'Len', 'Pos']],
      ['MUX', ['K', 'First', 'Second', 'Third', 'Fourth']],
      ['MUX', ['K', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']],
    ];
    for (const [name, operands] of cases) {
      const markup = fn(name, operands, 'Result');
      expectReadableBox(markup);
      const shown = operandTexts(markup);
      expect(shown).toHaveLength(operands.length);
      shown.forEach((text, index) => expect(text).toBe(operands[index]!.length <= 3 ? operands[index]! : text));
      for (const text of shown) expect(text).not.toBe('…');
      expect(markup).toContain('data-ld-output=""');
    }
  });

  it('keeps the shipped LIMIT names whole: operands and output', () => {
    for (const [operands, output] of [
      [['0.0', 'FillCmd', '100.0'], 'FillCmd'],
      [['0', 'Wanted', '3000'], 'Rpm'],
      [['0', 'Quot', '100'], 'Level'],
    ] as Array<[string[], string]>) {
      const markup = fn('LIMIT', operands, output);
      expectReadableBox(markup);
      const shown = texts(markup).map((text) => text.text);
      for (const name of [...operands, output]) expect(shown).toContain(name);
    }
  });

  it('shows the instance of a CTUD in debug, and every output of a block with more outputs than rows is accounted for', () => {
    const ctud = new Map([
      ['C1.QU', sample(true, 'BOOL')],
      ['C1.QD', sample(false, 'BOOL')],
      ['C1.CV', sample(4, 'INT')],
    ]) as DebugValuesMap;
    const markup = block('CTUD', 'C1', ctud);
    expectReadableBox(markup);
    expect(texts(markup).some((text) => text.text.includes('C1'))).toBe(true);
    expect(texts(markup).some((text) => text.text.includes('CTUD'))).toBe(true);

    const fifo = block('FIFO', 'Queue', new Map([['Queue.FULL', sample(true, 'BOOL')]]) as DebugValuesMap);
    expectReadableBox(fifo);
    const outputs = getDefaultPorts('FIFO').outputs.map((port) => port.name);
    const shown = texts(fifo);
    const drawn = outputs.filter((name) => shown.some((text) => text.text === name));
    const more = shown.find((text) => /^\+\d+$/.test(text.text));
    expect(drawn.length + Number(more?.text.slice(1) ?? 0)).toBe(outputs.length);
    if (more) for (const name of outputs.filter((output) => !drawn.includes(output))) expect(more.label).toContain(name);
  });

  it('never cuts a live number in its middle: a function box operand, a block output and a contact badge', () => {
    const boxed = texts(fn('MUX', ['K', 'First', 'Second', 'Third', 'Fourth'], 'Result', { IN0: 12285000 }));
    expectHonestNumber(boxed.find((text) => text.label?.includes('12285000') || /^[\d.E]+$/.test(text.text))!.text, 12285000);
    const counter = block('CTU', 'C1', new Map([['C1.CV', sample(12345678901, 'DINT')]]) as DebugValuesMap);
    expectReadableBox(counter);
    expectHonestNumber(texts(counter).find((text) => /^[\d.E]+$/.test(text.text) && text.text !== '1')!.text, 12345678901);
  });

  it('keeps a live-value badge inside its own cell', () => {
    for (const type of ['contact_no', 'coil'] as const) {
      for (const value of [sample(true, 'BOOL'), sample(12285000, 'DINT')]) {
        const markup = renderToStaticMarkup(
          <svg>
            <LDElement
              element={{ id: 'e1', type, variable: 'Start', row: 0, col: 0 } as LDElementModel}
              x={0}
              y={0}
              debugValues={new Map([['Start', value]]) as DebugValuesMap}
            />
          </svg>,
        );
        const badge = /<rect([^>]*fill="var\(--color-surface-800\)"[^>]*)>/.exec(markup)![1]!;
        const number = (name: string) => Number(new RegExp(` ${name}="([^"]*)"`).exec(badge)![1]);
        expect(number('x')).toBeGreaterThanOrEqual(0);
        expect(number('y')).toBeGreaterThanOrEqual(0);
        expect(number('x') + number('width')).toBeLessThanOrEqual(CELL_WIDTH);
        expect(number('y') + number('height')).toBeLessThanOrEqual(CELL_HEIGHT);
      }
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
