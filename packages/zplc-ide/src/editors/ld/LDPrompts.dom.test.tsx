/** What F2 asks of an element of a ladder opens with the name it holds, and Enter with no change keeps it (LNG-012). */
import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { LDElement, LDModel } from '../../models/ld';
import { createEmptyFileContent } from '../../types';

const dom = await setupDom();
await stubProjectLoader();
const { default: LDPrompts } = await import('./LDPrompts');

const model: LDModel = {
  ...(JSON.parse(createEmptyFileContent('LD')) as LDModel),
  variables: {
    inputs: [],
    outputs: [],
    local: [
      { name: 'Alpha', type: 'BOOL' },
      { name: 'Zeta', type: 'BOOL' },
      { name: 'Count', type: 'INT' },
      { name: 'Total', type: 'INT' },
      { name: 'First', type: 'TON' },
      { name: 'Second', type: 'TON' },
    ],
  },
};
const ask = (element: LDElement, slot?: number) => {
  const said: string[] = [];
  const { user } = dom.render(
    <LDPrompts
      ask={{ kind: 'bind', elementId: element.id, slot }}
      model={model}
      element={element}
      projectBlocks={[]}
      onInsert={() => undefined}
      onBind={(name) => said.push(`bind ${name}`)}
      onCommand={() => undefined}
      onNextSlot={(next) => said.push(`slot ${next}`)}
      onClose={() => said.push('closed')}
    />,
  );
  return { user, said, box: () => (dom.screen.getByRole('combobox') as HTMLInputElement).value };
};
const add = { id: 'f', type: 'function', functionName: 'ADD', operands: ['Total', ''], output: 'Total' } as LDElement;

describe('the question of F2 in a ladder', () => {
  for (const [what, element, held] of [
    ['a contact', { id: 'c', type: 'contact_no', variable: 'Zeta' }, 'Zeta'],
    ['a contact on a name that nobody declares', { id: 'c', type: 'contact_no', variable: 'Al' }, 'Al'],
    ['a coil', { id: 'o', type: 'coil', variable: 'Zeta' }, 'Zeta'],
    ['a timer', { id: 't', type: 'function_block', fbType: 'TON', instance: 'Second' }, 'Second'],
  ] as const)
    it(`${what} keeps ${held}`, async () => {
      const { user, said, box } = ask(element as LDElement);
      expect(box()).toBe(held);
      await user.keyboard('{Enter}');
      expect(said).toEqual(['closed']);
    });

  it('a pin of a box keeps what it holds and the next one is asked; an empty one waits, and the last one closes', async () => {
    const first = ask(add, 0);
    expect(first.box()).toBe('Total');
    await first.user.keyboard('{Enter}');
    expect(first.said).toEqual(['slot 1']);
  });

  it('an empty pin takes nothing with Enter', async () => {
    const { user, said, box } = ask(add, 1);
    expect(box()).toBe('');
    await user.keyboard('{Enter}');
    expect(said).toEqual([]);
  });

  it('the result of a box is the last one asked, and Escape closes from any', async () => {
    const { user, said, box } = ask(add, 2);
    expect(box()).toBe('Total');
    await user.keyboard('{Enter}');
    expect(said).toEqual(['closed']);
  });

  it('Escape closes the question of a pin', async () => {
    const { user, said } = ask(add, 0);
    await user.keyboard('{Escape}');
    expect(said).toEqual(['closed']);
  });
});
