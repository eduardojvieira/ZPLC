// A whole word is typed in each text field of the tables of the settings: a row whose key follows its text is made again at every letter,
// and the field loses the keyboard after the first one.
import { expect, it } from 'bun:test';
import { isFocused, setupDom, stubProjectLoader } from '../../test/dom';
import { SectionHost } from '../../test/SectionHost';
import type { ZPLCProjectConfig } from '../../types';

const dom = await setupDom();
await stubProjectLoader();
const { CommunicationSection } = await import('./CommunicationSection');
const { IOSection } = await import('./IOSection');
const { TasksSection } = await import('./TasksSection');

const row = { name: 'a', type: 'BOOL' } as const;
const TABLES = {
  communication: [
    CommunicationSection,
    { communication: { tags: [{ ...row, symbol: 'Old' }] } } as unknown as Partial<ZPLCProjectConfig>,
    dom.t('commtags.symbol'),
  ],
  'I/O': [IOSection, { io: { inputs: [{ ...row, address: '%I0.0' }], outputs: [] } } as unknown as Partial<ZPLCProjectConfig>, null],
  tasks: [
    TasksSection,
    { tasks: [{ name: 'Fast', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['main.st'] }] } as Partial<ZPLCProjectConfig>,
    null,
  ],
} as const;

for (const [table, [Section, initial, named]] of Object.entries(TABLES))
  it(`the text fields of the ${table} table keep the keyboard for a whole name`, async () => {
    const { user } = dom.render(<SectionHost Section={Section} initial={initial} />);
    const labels = dom.screen
      .getAllByRole('textbox')
      .filter((field) => !(field as HTMLInputElement).disabled && !(field as HTMLInputElement).readOnly)
      .map((field) => field.getAttribute('aria-label'))
      .filter((label): label is string => label !== null);
    expect(labels.length).toBeGreaterThan(0);
    if (named) expect(labels).toContain(named);
    for (const label of new Set(labels)) {
      const field = dom.screen.getAllByRole('textbox', { name: label })[0] as HTMLInputElement;
      await user.clear(field);
      await user.type(dom.screen.getAllByRole('textbox', { name: label })[0]!, 'Cartons');
      const now = dom.screen.getAllByRole('textbox', { name: label })[0] as HTMLInputElement;
      expect({ label, text: now.value }).toEqual({ label, text: 'Cartons' });
      expect(isFocused(now)).toBe(true);
    }
  });
