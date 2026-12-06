import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LDElement as LDElementModel } from '../../models/ld';
import LDElement from './LDElement';

const draw = (element: Partial<LDElementModel>) =>
  renderToStaticMarkup(
    <svg>
      <LDElement element={{ id: 'e1', row: 0, col: 0, ...element } as LDElementModel} x={0} y={0} />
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

  it('UXV-004 a variable name too long for the cell keeps its start and its end and is readable whole in its accessible name', () => {
    for (const type of ['contact_no', 'coil'] as const) {
      const markup = draw({ type, variable: 'FillRequest' });
      const label = texts(markup).find((text) => text.text.startsWith('FillR'));
      expect(label?.text).toBe('FillR…uest');
      expect(label?.label).toBe('FillRequest');
      expect(markup).toContain('<title>FillRequest</title>');
    }
  });

  it('a short variable name is drawn whole with no extra label, and a contact with no variable still shows ???', () => {
    const short = texts(draw({ type: 'contact_nc', variable: 'StopOK' })).find((text) => text.text === 'StopOK');
    expect(short).toBeDefined();
    expect(short?.label).toBeUndefined();
    expect(texts(draw({ type: 'coil' })).some((text) => text.text === '???')).toBe(true);
  });
});
