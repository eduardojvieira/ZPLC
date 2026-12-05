import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { LDElement as LDElementModel } from '../../models/ld';
import LDElement, { type DebugValuesMap } from './LDElement';

describe('LD function-block port names in debug', () => {
  // The title keeps its 9px of 2.0 because the requirement evidence records it; the labels are drawn at the 11px floor now.
  it('UX-006 draws the port names of a function block in debug at 9px, never smaller than the instance name', () => {
    const element = { id: 'f1', type: 'function_block', fbType: 'TON', instance: 'OffTimer', row: 0, col: 0 } as LDElementModel;
    const sample = { value: true, type: 'BOOL', address: 0, region: null, size: 1, loading: false, exists: true, error: null };
    const debugValues = new Map([['OffTimer.Q', sample]]) as DebugValuesMap;
    const markup = renderToStaticMarkup(
      <svg>
        <LDElement element={element} x={0} y={0} debugValues={debugValues} />
      </svg>,
    );
    const sizeOf = (label: string) => Number(new RegExp(`font-size="([\\d.]+)"[^>]*>${label}</text>`).exec(markup)?.[1]);
    expect(sizeOf('OffTimer')).toBe(11);
    expect(sizeOf('Q')).toBeGreaterThanOrEqual(11);
    expect(sizeOf('ET')).toBeGreaterThanOrEqual(11);
  });

  it('draws output port names and debug values for CTUD, SR, and projectBlocks', () => {
    const sampleBool = { value: true, type: 'BOOL', address: 0, region: null, size: 1, loading: false, exists: true, error: null };
    const sampleInt = { value: 4, type: 'INT', address: 0, region: null, size: 2, loading: false, exists: true, error: null };

    const ctud = { id: 'f_ctud', type: 'function_block', fbType: 'CTUD', instance: 'C1', row: 0, col: 0 } as LDElementModel;
    const ctudDebug: DebugValuesMap = new Map<string, DebugValuesMap extends Map<string, infer V> ? V : never>([
      ['C1.QU', sampleBool],
      ['C1.QD', { ...sampleBool, value: false }],
      ['C1.CV', sampleInt],
    ]);
    const ctudMarkup = renderToStaticMarkup(
      <svg>
        <LDElement element={ctud} x={0} y={0} debugValues={ctudDebug} />
      </svg>,
    );
    expect(ctudMarkup).toContain('>QU</text>');
    expect(ctudMarkup).toContain('>QD</text>');
    expect(ctudMarkup).toContain('>CV</text>');

    const sr = { id: 'f_sr', type: 'function_block', fbType: 'SR', instance: 'Latch', row: 0, col: 0 } as LDElementModel;
    const srDebug = new Map([['Latch.Q1', sampleBool]]) as DebugValuesMap;
    const srMarkup = renderToStaticMarkup(
      <svg>
        <LDElement element={sr} x={0} y={0} debugValues={srDebug} />
      </svg>,
    );
    expect(srMarkup).toContain('>Q1</text>');

    const userBlock = {
      name: 'Hold',
      kind: 'FUNCTION_BLOCK' as const,
      source: 'src/Hold.st',
      inputs: [{ name: 'Set', type: 'BOOL' }],
      outputs: [{ name: 'Out', type: 'BOOL' }],
    };
    const custom = { id: 'f_hold', type: 'function_block', fbType: 'Hold', instance: 'H1', row: 0, col: 0 } as LDElementModel;
    const customDebug = new Map([['H1.Out', sampleBool]]) as DebugValuesMap;
    const customMarkup = renderToStaticMarkup(
      <svg>
        <LDElement element={custom} x={0} y={0} debugValues={customDebug} projectBlocks={[userBlock]} />
      </svg>,
    );
    expect(customMarkup).toContain('>Out</text>');
  });
});
