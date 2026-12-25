/**
 * ElementProperties panel for Ladder function blocks:
 * - renders one field per input pin and output pin from the block's spec (including projectBlocks)
 * - keeps default power input empty (no phantom T#1s) and removes empty keys / empty parameters/outputs
 * - preserves fields the panel does not show
 * - puts what is typed in the document at once (R4-05), and shows what the LD validation says of a pin when its field is left
 */
import { describe, expect, it } from 'bun:test';
import { useState } from 'react';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { LDElement, LDVariables } from '../../models/ld';
import type { ProjectBlock } from '../../models/projectBlocks';

const dom = await setupDom();
await stubProjectLoader();
const { ElementProperties } = await import('./LDElementProperties');
const { default: LDElementView } = await import('./LDElement');

/** The panel as the editor holds it: what it changes comes back to it as the element of the document. */
function Edited({ element, onChange, ...rest }: Parameters<typeof ElementProperties>[0]) {
  const [held, setHeld] = useState(element);
  const change = (updated: LDElement) => {
    setHeld(updated);
    onChange(updated);
  };
  return <ElementProperties element={held} onChange={change} {...rest} />;
}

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
  source: 'src/Hold.st',
  inputs: [
    { name: 'Set', type: 'BOOL' },
    { name: 'Clear', type: 'BOOL' },
  ],
  outputs: [{ name: 'Out', type: 'BOOL' }],
};

describe('LD ElementProperties panel for function blocks', () => {
  it('renders input and output pin fields for TON and does not write PT=T#1s when another pin is typed', async () => {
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
      <Edited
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
    // opening the panel is not an edit
    expect(saved).toBeUndefined();

    await user.type(dom.screen.getByLabelText(/Output Q/i), 'Done');
    expect(saved).toEqual({ ...initial, outputs: { Q: 'Done' } });
  });

  it('puts a preset in the document as it is typed, with no button to press (R4-05)', async () => {
    const initial: LDElement = { id: 'fb1', type: 'function_block', fbType: 'TON', instance: 'T1', row: 0, col: 1 };
    let saved: LDElement | undefined;
    const { user } = dom.render(
      <Edited element={initial} variables={variables} onChange={(updated) => (saved = updated)} onClose={() => undefined} />,
    );
    await user.type(dom.screen.getByLabelText(/Input PT/i), 'T#700ms');
    expect(saved?.parameters).toEqual({ PT: 'T#700ms' });
    expect(dom.screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('shows what an undo gives back, and closes on Enter', async () => {
    const at = (PT: string): LDElement => ({
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      parameters: { PT },
      row: 0,
      col: 1,
    });
    let closed = 0;
    const panel = (element: LDElement) => <ElementProperties element={element} onChange={() => undefined} onClose={() => (closed += 1)} />;
    const { user, rerender } = dom.render(panel(at('T#2s')));
    const field = dom.screen.getByLabelText(/Input PT/i) as HTMLInputElement;
    expect(field.value).toBe('T#2s');
    rerender(panel(at('T#5s')));
    expect(field.value).toBe('T#5s');
    await user.click(field);
    await user.keyboard('{Enter}');
    expect(closed).toBe(1);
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
      <Edited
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

    expect(saved?.parameters).toEqual({ PV: '5', CD: 'Down', R: 'Reset', LD: 'Load' });
    expect(saved?.outputs).toEqual({ QU: 'AtMax', QD: 'AtZero', CV: 'CountVal' });
  });

  it('says that the rung feeds an input in words, and the file keeps its own', async () => {
    const powered: LDElement = {
      id: 'ton_off',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      parameters: { IN: 'CONNECTED', PT: 'T#2s' },
      row: 0,
      col: 1,
    };
    for (const [locale, words] of [
      ['en', 'Rung power'],
      ['es', 'Energía del peldaño'],
    ] as const) {
      let saved: LDElement | undefined;
      const { user, container, unmount } = dom.render(
        <Edited element={powered} variables={variables} onChange={(updated) => (saved = updated)} onClose={() => undefined} />,
        { locale },
      );
      const field = dom.screen.getByLabelText(dom.tFor(locale)('ld.fbInputPin', { pin: 'IN', type: 'BOOL' })) as HTMLInputElement;
      expect(field.value).toBe(words);
      const empty = async () => {
        await user.click(field);
        field.setSelectionRange(0, field.value.length);
        await user.keyboard('{Backspace}');
      };
      // nowhere else either: the suggestions, the hint of an empty input
      const values = (selector: string, attribute: string) =>
        [...container.querySelectorAll(selector)].map((each) => each.getAttribute(attribute));
      expect(JSON.stringify([values('option, input', 'value'), values('input', 'placeholder'), container.textContent])).not.toContain(
        'CONNECTED',
      );
      expect(values('#ld-declared-symbols-bool option', 'value')).toContain(words);
      // another input, chosen from the list or typed with the word of the file, is stored as the file writes it
      await empty();
      expect(saved?.parameters).toEqual({ PT: 'T#2s' });
      for (const typed of [words, words.toLowerCase(), 'CONNECTED']) {
        await empty();
        await user.type(field, typed);
        expect(saved?.parameters).toEqual({ IN: 'CONNECTED', PT: 'T#2s' });
        await user.tab();
        expect(field.value).toBe(words);
      }
      // a variable whose name begins with the word of the file is typed as any other
      await empty();
      await user.type(field, 'CONNECTED_2');
      expect(saved?.parameters).toEqual({ IN: 'CONNECTED_2', PT: 'T#2s' });
      expect(field.value).toBe('CONNECTED_2');
      unmount();
    }
  });

  it('says it on the block of the diagram too, whole when its rows hold it', () => {
    const drawn = (instance: string, preset: string, locale: 'en' | 'es') => {
      const element = { id: 'b', type: 'function_block', fbType: 'TON', instance, parameters: { PT: preset }, row: 0, col: 0 } as LDElement;
      const { container, unmount } = dom.render(
        <svg>
          <LDElementView element={element} x={0} y={0} />
        </svg>,
        { locale },
      );
      const lines = [...container.querySelectorAll('[data-ld-preset]')].map((line) => line.textContent);
      const said = container.innerHTML;
      unmount();
      expect(said).not.toContain('CONNECTED');
      return { lines, said };
    };
    expect(drawn('T1', 'CONNECTED', 'en').lines).toEqual(['Rung power']);
    expect(drawn('T1', 'CONNECTED', 'es').lines).toEqual(['Energía del', 'peldaño']);
    // a long instance leaves one row: what is cut there is whole in its accessible name
    const tight = drawn('HoldTimerMain', 'CONNECTED', 'es');
    expect(tight.lines).toHaveLength(1);
    expect(tight.said).toContain('aria-label="Energía del peldaño"');
    expect(drawn('T1', 'T#500ms', 'en').lines).toEqual(['T#500ms']);
  });

  it('names the block by its instance in what the build refuses, not by the id of the file', async () => {
    const wrong = (parameters: Record<string, string>): LDElement => ({
      id: 'ton_off',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      parameters,
      row: 0,
      col: 1,
    });
    for (const [locale, said] of [
      ['en', "Function block 'T1' input 'PT' cannot take the power of the rung: only a BOOL input can"],
      ['es', "La entrada 'PT' del bloque de función 'T1' no puede tomar la energía del peldaño: solo puede una entrada BOOL"],
    ] as const) {
      const { unmount } = dom.render(
        <Edited element={wrong({ PT: 'CONNECTED' })} variables={variables} onChange={() => undefined} onClose={() => undefined} />,
        { locale },
      );
      expect(dom.screen.getByRole('alert').textContent).toBe(said);
      unmount();
    }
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
      <Edited element={initial} variables={variables} onChange={(updated) => (saved = updated)} onClose={() => undefined} />,
    );

    const ptInput = dom.screen.getByLabelText(/Input PT/i) as HTMLInputElement;
    await user.click(ptInput);
    ptInput.setSelectionRange(0, ptInput.value.length);
    await user.keyboard('{Backspace}');
    const qInput = dom.screen.getByLabelText(/Output Q/i) as HTMLInputElement;
    await user.click(qInput);
    qInput.setSelectionRange(0, qInput.value.length);
    await user.keyboard('{Backspace}');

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
      <Edited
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

    expect(saved?.parameters).toEqual({ Set: 'Start', Clear: 'Reset' });
    expect(saved?.outputs).toEqual({ Out: 'Done' });
  });

  it('says what is wrong with a pin when its field is left, not while it is typed, and keeps the text', async () => {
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
      <Edited element={initial} variables={variables} onChange={(updated) => (saved = updated)} onClose={() => undefined} />,
    );

    await user.type(dom.screen.getByLabelText(/Input PT/i), 'not_a_time');
    expect(dom.screen.queryByRole('alert')).toBeNull();
    await user.tab();

    expect(saved?.parameters).toEqual({ PT: 'not_a_time' });
    expect(dom.screen.getByRole('alert').textContent).toContain('TIME');
  });

  it('says in Spanish what is wrong with a pin', () => {
    const element: LDElement = {
      id: 'fb1',
      type: 'function_block',
      fbType: 'TON',
      instance: 'T1',
      parameters: { PT: 'not_a_time' },
      row: 0,
      col: 1,
    };
    dom.render(<ElementProperties element={element} variables={variables} onChange={() => undefined} onClose={() => undefined} />, {
      locale: 'es',
    });
    expect(dom.screen.getByRole('alert').textContent).toContain("La entrada 'PT' del bloque de función 'T1' debe ser una duración");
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
    const { user } = dom.render(<Edited element={initial} onChange={(updated) => (saved = updated)} onClose={() => undefined} />);

    await user.type(dom.screen.getByLabelText(/Comment/i), 'why');
    expect(saved).toEqual({ ...initial, comment: 'why' });
  });
});
