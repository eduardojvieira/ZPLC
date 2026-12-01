/**
 * ElementProperties panel for Ladder function blocks:
 * - renders one field per input pin and output pin from the block's spec (including projectBlocks)
 * - keeps default power input empty (no phantom T#1s on save) and removes empty keys / empty parameters/outputs
 * - preserves fields the panel does not show
 * - validates pin values with the existing LD validation and displays errors instead of dropping or closing
 */
import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { LDElement, LDVariables } from '../../models/ld';
import type { ProjectBlock } from '../../models/projectBlocks';

const dom = await setupDom();
await stubProjectLoader();
const { ElementProperties } = await import('./LDEditor');

const variables: LDVariables = {
  inputs: [
    { name: 'Start', type: 'BOOL' },
    { name: 'Down', type: 'BOOL' },
    { name: 'Reset', type: 'BOOL' },
    { name: 'Load', type: 'BOOL' },
    { name: 'PresetVal', type: 'INT' },
  ],
  local: [
    { name: 'T1', type: 'TON' },
    { name: 'C1', type: 'CTUD' },
    { name: 'H1', type: 'Hold' },
    { name: 'Elapsed', type: 'TIME' },
    { name: 'CountVal', type: 'INT' },
  ],
  outputs: [
    { name: 'Done', type: 'BOOL' },
    { name: 'AtMax', type: 'BOOL' },
    { name: 'AtZero', type: 'BOOL' },
  ],
};

const userBlock: ProjectBlock = {
  name: 'Hold',
  kind: 'FUNCTION_BLOCK',
  inputs: [
    { name: 'Set', type: 'BOOL' },
    { name: 'Clear', type: 'BOOL' },
  ],
  outputs: [{ name: 'Out', type: 'BOOL' }],
};

describe('LD ElementProperties panel for function blocks', () => {
  it('renders input and output pin fields for TON and does not write PT=T#1s when opened and saved unchanged', async () => {
    const initial: LDElement = {
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      row: 0,
      col: 1,
    };
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <ElementProperties
        element={initial}
        symbols={['Start', 'Done', 'Elapsed']}
        variables={variables}
        onChange={(updated) => (saved = updated)}
        onClose={() => undefined}
      />,
    );

    expect(dom.screen.getByLabelText(/Input IN/i)).toBeDefined();
    expect(dom.screen.getByLabelText(/Input PT/i)).toBeDefined();
    expect(dom.screen.getByLabelText(/Output Q/i)).toBeDefined();
    expect(dom.screen.getByLabelText(/Output ET/i)).toBeDefined();

    await user.click(dom.screen.getByRole('button', { name: 'Save' }));
    expect(saved).toEqual(initial);
    expect('parameters' in (saved ?? {})).toBe(false);
    expect('outputs' in (saved ?? {})).toBe(false);
  });

  it('edits CTUD inputs (CU, CD, R, LD, PV) and outputs (QU, QD, CV) and removes cleared keys', async () => {
    const initial: LDElement = {
      id: 'fb_ctud',
      type: 'function_block',
      fbType: 'CTUD',
      instance: 'C1',
      parameters: { CU: 'CONNECTED', PV: '5' },
      outputs: { QU: 'AtMax' },
      row: 0,
      col: 1,
    };
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <ElementProperties
        element={initial}
        symbols={['Start', 'Down', 'Reset', 'Load', 'AtMax', 'AtZero', 'CountVal']}
        variables={variables}
        onChange={(updated) => (saved = updated)}
        onClose={() => undefined}
      />,
    );

    const cuInput = dom.screen.getByLabelText(/Input CU/i) as HTMLInputElement;
    await user.click(cuInput);
    cuInput.setSelectionRange(0, cuInput.value.length);
    await user.keyboard('{Backspace}');
    await user.type(dom.screen.getByLabelText(/Input CD/i), 'Down');
    await user.type(dom.screen.getByLabelText(/Input R/i), 'Reset');
    await user.type(dom.screen.getByLabelText(/Input LD/i), 'Load');
    await user.type(dom.screen.getByLabelText(/Output QD/i), 'AtZero');
    await user.type(dom.screen.getByLabelText(/Output CV/i), 'CountVal');

    await user.click(dom.screen.getByRole('button', { name: 'Save' }));
    expect(saved?.parameters).toEqual({ PV: '5', CD: 'Down', R: 'Reset', LD: 'Load' });
    expect(saved?.outputs).toEqual({ QU: 'AtMax', QD: 'AtZero', CV: 'CountVal' });
  });

  it('removes parameters and outputs keys when all fields are cleared', async () => {
    const initial: LDElement = {
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      parameters: { PT: 'T#2s' },
      outputs: { Q: 'Done' },
      row: 0,
      col: 1,
    };
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <ElementProperties
        element={initial}
        variables={variables}
        onChange={(updated) => (saved = updated)}
        onClose={() => undefined}
      />,
    );

    const ptInput = dom.screen.getByLabelText(/Input PT/i) as HTMLInputElement;
    await user.click(ptInput);
    ptInput.setSelectionRange(0, ptInput.value.length);
    await user.keyboard('{Backspace}');
    const qInput = dom.screen.getByLabelText(/Output Q/i) as HTMLInputElement;
    await user.click(qInput);
    qInput.setSelectionRange(0, qInput.value.length);
    await user.keyboard('{Backspace}');
    await user.click(dom.screen.getByRole('button', { name: 'Save' }));

    expect(saved).toBeDefined();
    expect('parameters' in (saved ?? {})).toBe(false);
    expect('outputs' in (saved ?? {})).toBe(false);
  });

  it('edits user projectBlocks pins', async () => {
    const initial: LDElement = {
      id: 'fb_hold',
      type: 'function_block',
      fbType: 'Hold',
      instance: 'H1',
      row: 0,
      col: 1,
    };
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <ElementProperties
        element={initial}
        variables={variables}
        projectBlocks={[userBlock]}
        onChange={(updated) => (saved = updated)}
        onClose={() => undefined}
      />,
    );

    await user.type(dom.screen.getByLabelText(/Input Set/i), 'Start');
    await user.type(dom.screen.getByLabelText(/Input Clear/i), 'Reset');
    await user.type(dom.screen.getByLabelText(/Output Out/i), 'Done');
    await user.click(dom.screen.getByRole('button', { name: 'Save' }));

    expect(saved?.parameters).toEqual({ Set: 'Start', Clear: 'Reset' });
    expect(saved?.outputs).toEqual({ Out: 'Done' });
  });

  it('shows validation errors and refuses to save when a pin value is invalid', async () => {
    const initial: LDElement = {
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      row: 0,
      col: 1,
    };
    let saved: LDElement | undefined;
    let closed = false;
    const { user } = dom.render(
      <ElementProperties
        element={initial}
        variables={variables}
        onChange={(updated) => (saved = updated)}
        onClose={() => {
          closed = true;
        }}
      />,
    );

    await user.type(dom.screen.getByLabelText(/Input PT/i), 'not_a_time');
    await user.click(dom.screen.getByRole('button', { name: 'Save' }));

    expect(saved).toBeUndefined();
    expect(closed).toBe(false);
    expect(dom.screen.getByRole('alert').textContent).toContain('TIME');
  });

  it('preserves extra fields on the element that the panel does not show', async () => {
    const initial = {
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      rowSpan: 2,
      parameters: { PT: 'T#3s', ExtraPin: 'Val' },
      outputs: { ExtraOut: 'OutVar' },
      row: 0,
      col: 1,
    } as LDElement;
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <ElementProperties element={initial} onChange={(updated) => (saved = updated)} onClose={() => undefined} />,
    );

    await user.click(dom.screen.getByRole('button', { name: 'Save' }));
    expect(saved).toEqual(initial);
  });
});
