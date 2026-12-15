import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import { SectionHost } from '../../test/SectionHost';
import type { ZPLCProjectConfig } from '../../types';

// UXV F-079, the same cause in the Modbus form: a filled field must still say what it is, with a visible label above it.
const dom = await setupDom();
await stubProjectLoader();
const { CommunicationSection } = await import('./CommunicationSection');

describe('Modbus settings in a DOM (UXV F-079)', () => {
  it('every Modbus field has a visible label, filled or empty', () => {
    dom.render(<SectionHost Section={CommunicationSection} />);
    const modbus = dom.screen.getByRole('heading', { level: 3, name: dom.t('modbus.modbus') }).parentElement!;
    const fields = [...modbus.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input:not([type="checkbox"]), select')];
    expect(fields.length).toBeGreaterThan(8);
    const unlabelled = fields.filter((field) => ![...(field.labels ?? [])].some((label) => label.textContent?.trim()));
    expect(unlabelled.map((field) => field.getAttribute('aria-label') ?? field.getAttribute('placeholder'))).toEqual([]);
  });

  it('a labelled Modbus field still writes its value into the configuration (previous behaviour)', async () => {
    let last: ZPLCProjectConfig | undefined;
    const { user } = dom.render(
      <SectionHost
        Section={CommunicationSection}
        onConfig={(config) => {
          last = config;
        }}
      />,
    );
    const host = dom.screen.getByRole('textbox', { name: dom.t('modbus.tcpHost') });
    await user.clear(host);
    await user.type(host, 'h');
    expect(last?.communication?.modbus?.client?.tcpClientHost).toBe('h');
  });
});
