/** A list that opens with the text its place holds: that text is kept until the person changes it (LNG-012, LNG-032). */
import { describe, expect, it } from 'bun:test';
import { setupDom } from '../test/dom';
import type { PickerItem } from './picker';

const dom = await setupDom();
const { default: SearchList } = await import('./SearchList');

const items = ['Motor', 'Motor_2', 'Run_far'].map((name): PickerItem => ({ id: name, label: name }));
const show = (initial: string | undefined) => {
  const said: string[] = [];
  const user = dom.render(
    <SearchList
      title="Condition"
      items={items}
      initial={initial}
      allowFreeText
      declare={(text) => [{ id: `declare:BOOL:${text}`, label: `Declare ${text} as BOOL` }]}
      onChoose={(item) => said.push(item.id)}
      onCancel={() => said.push('cancelled')}
    />,
  ).user;
  return { user, said, options: () => dom.screen.getAllByRole('option').map((option) => option.textContent) };
};

describe('a search list that opens with a text', () => {
  // the deleted variable, a name that begins another one, an expression, and a declared name in another case
  for (const text of ['Motor_', 'Run', 'Mot', 'Run AND Motor', 'motor', 'Motor'])
    it(`Enter with no change keeps ${text}, whatever is declared`, async () => {
      const { user, said, options } = show(text);
      expect(options()).toHaveLength(text.toLowerCase() === 'motor' ? 3 : 5);
      await user.keyboard('{Enter}');
      expect(said).toEqual(['cancelled']);
    });

  for (const [what, keys, taken] of [
    ['the offer to declare it is under it', '{ArrowDown}{Enter}', 'declare:BOOL:Run'],
    ['and then the whole list', '{ArrowDown}{ArrowDown}{Enter}', 'Motor'],
    ['and what is typed over it is taken', 'Go{Enter}', 'declare:BOOL:Go'],
  ] as const)
    it(what, async () => {
      const { user, said } = show('Run');
      await user.keyboard(keys);
      expect(said).toEqual([taken]);
    });

  it('a list that opens empty is as it was: Enter takes the first of it', async () => {
    const { user, said } = show(undefined);
    await user.keyboard('{Enter}');
    expect(said).toEqual(['Motor']);
  });
});
