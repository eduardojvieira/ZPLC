import { afterEach, describe, expect, it, mock } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { useAppSettings } from '../store/useAppSettings';
import { projectLoaderStub } from '../test/projectLoaderStub';

// The offer reaches the store, which imports the bundled-example loader that only exists under Vite (import.meta.glob).
await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { RecoveryOfferRow } = await import('./RecoveryOffer');

const setLanguage = (language: 'auto' | 'en' | 'es') => useAppSettings.getState().update({ language });
afterEach(() => setLanguage('auto'));

const row = {
  path: 'src/programs/a/rather/long/folder/MotorControlWithInterlocks.st',
  name: 'MotorControlWithInterlocks.st',
  content: 'x',
  savedAt: new Date(2026, 11, 4, 5, 46, 0).getTime(),
};
const keptLine = (markup: string) => /<p[^>]*>([^<]*·[^<]*)<\/p>/.exec(markup);
const render = () => renderToStaticMarkup(<RecoveryOfferRow row={row} onRestore={() => {}} onDiscard={() => {}} />);

describe('the line of a file offered after a crash (IDE-006, UXV F-061)', () => {
  it('writes the kept date in Spanish and lets the whole line be read', () => {
    setLanguage('es');
    const line = keptLine(render());
    expect(line?.[1]).toContain('conservado a las');
    expect(line?.[1]).toMatch(/dic/);
    expect(line?.[1]).not.toMatch(/Dec/);
    expect(line?.[0]).not.toContain('truncate');
  });

  it('keeps the English line in English', () => {
    setLanguage('en');
    const line = keptLine(render());
    expect(line?.[1]).toContain('kept at');
    expect(line?.[1]).toMatch(/Dec/);
    expect(line?.[0]).not.toContain('truncate');
  });
});
