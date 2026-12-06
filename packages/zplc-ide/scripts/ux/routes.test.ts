import { describe, expect, it } from 'bun:test';

import { en } from '../../src/i18n/en';
import { es } from '../../src/i18n/es';
import { ROUTES } from './routes';

describe('UXV-003 the routes show the product in the language of the capture', () => {
  it('injects the notifications by the catalogue keys of real notifications, translated in the page, never as English text', () => {
    const routes = ROUTES.filter((route) => route.surface === 'shell.notifications');
    expect(routes.map((route) => route.state)).toEqual(['one', 'many', 'error']);
    for (const { script = '' } of routes) {
      const keys = [...script.matchAll(/"key":"([^"]+)"/g)].map((match) => match[1]!);
      expect(keys.length).toBeGreaterThan(0);
      for (const key of keys) expect({ key, en: key in en, es: key in es }).toEqual({ key, en: true, es: true });
      expect(script).toContain('translate(locale, item.key)');
      expect(script).not.toContain('"title":');
    }
  });
});
