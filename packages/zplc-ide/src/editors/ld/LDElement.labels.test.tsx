import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LDElement as LDElementModel } from '../../models/ld';
import LDElement, { CELL_HEIGHT, type DebugValuesMap } from './LDElement';
import LDFunctionBox from './LDFunctionBox';

const draw = (element: Partial<LDElementModel>, debugValues?: DebugValuesMap) =>
  renderToStaticMarkup(
    <svg>
      <LDElement element={{ id: 'e1', row: 0, col: 0, ...element } as LDElementModel} x={0} y={0} debugValues={debugValues} />
    </svg>,
  );
/** The `<text>` elements of a markup, with their attributes and their own text. */
const texts = (markup: string) =>
  [...markup.matchAll(/<text([^>]*)>(?:<title>[^<]*<\/title>)?([^<]*)<\/text>/g)].map(([, attributes, text]) => ({
    size: Number(/font-size="([\d.]+)"/.exec(attributes!)?.[1]),
    label: /aria-label="([^"]*)"/.exec(attributes!)?.[1],
    text,
  }));

describe('LD variable labels', () => {
  it('UXV-004 draws the variable of a contact, a coil and a block instance at the 11 px caption floor', () => {
    for (const element of [
      { type: 'contact_no', variable: 'Start' },
      { type: 'coil', variable: 'Motor' },
      { type: 'function_block', fbType: 'TON', instance: 'OffTimer' },
    ] as Partial<LDElementModel>[]) {
      const name = element.variable ?? element.instance;
      const label = texts(draw(element)).find((text) => text.text === name);
      expect(label?.size).toBeGreaterThanOrEqual(11);
    }
  });

  /** The lines a label is drawn in: the text and the height of its baseline. */
  const linesOf = (markup: string) =>
    [...markup.matchAll(/<tspan x="40" y="([\d.]+)">([^<]*)<\/tspan>/g)].map(([, y, text]) => ({ y: Number(y), text }));

  /** Where what a row draws under the name of the row above it begins: its live values, forced or not, and the box of a block. */
  const topsBelow = () => {
    const values = new Map([true, false].map((forced) => [`V${forced}`, { exists: true, type: 'BOOL', value: true, forced }]));
    const row = (['contact_no', 'coil'] as const).flatMap((type) =>
      [...values.keys()].map((variable) => draw({ type, variable }, values as unknown as DebugValuesMap)),
    );
    row.push(draw({ type: 'function_block', fbType: 'TON', instance: 'T1' }));
    row.push(renderToStaticMarkup(<LDFunctionBox element={{ functionName: 'ADD', operands: ['A', 'B'] } as LDElementModel} x={0} y={0} />));
    return row.map((markup) => {
      const drawn = [...markup.matchAll(/<rect ([^>]*)>/g)].map(([, rect]) => rect!).find((rect) => rect.includes('stroke='))!;
      const of = (name: string) => Number(new RegExp(`(?:^| )${name}="([\\d.]+)"`).exec(drawn)![1]);
      return of('y') - of('stroke-width') / 2;
    });
  };

  it('SU-38 a variable name too long for a line is drawn whole on two, between its symbol and the next row', () => {
    for (const type of ['contact_no', 'coil'] as const) {
      const markup = draw({ type, variable: 'MotorStarter' });
      const lines = linesOf(markup);
      expect(lines.map(({ text }) => text)).toEqual(['Motor', 'Starter']);
      // a capital is 8 px high and a tail goes 2.4 px down: under the coil, which ends at 41, and clear of each other
      expect(lines[0]!.y - 8).toBeGreaterThanOrEqual(41.5);
      expect(lines[1]!.y - 8).toBeGreaterThanOrEqual(lines[0]!.y + 2);
      for (const top of topsBelow()) expect(lines[1]!.y + 2.4).toBeLessThanOrEqual(CELL_HEIGHT + top);
      expect(markup).toContain('<title>MotorStarter</title>');
      expect(markup).toContain('aria-label="MotorStarter"');
    }
  });

  it('SU-38 the instance of a block is whole in its box, also with no underscore to break it at', () => {
    const markup = draw({ type: 'function_block', fbType: 'TON', instance: 'HoldTimerMain' });
    expect(texts(markup).map(({ text }) => text)).toEqual(['TON', 'HoldTimer', 'Main']);
  });

  it('UXV-004 a name that two lines do not hold keeps its start and its end and is whole in its accessible name', () => {
    const name = 'Emergency_Stop_Of_The_Line_12';
    const markup = draw({ type: 'coil', variable: name });
    expect(linesOf(markup).map(({ text }) => text)).toEqual(['Emergency_S', '…he_Line_12']);
    expect(markup).toContain(`aria-label="${name}"`);
    expect(markup).toContain(`<title>${name}</title>`);
  });

  it('a short variable name is drawn whole with no extra label, and a contact with no variable still shows ???', () => {
    const short = texts(draw({ type: 'contact_nc', variable: 'StopOK' })).find((text) => text.text === 'StopOK');
    expect(short).toBeDefined();
    expect(short?.label).toBeUndefined();
    expect(texts(draw({ type: 'coil' })).some((text) => text.text === '???')).toBe(true);
  });
});
