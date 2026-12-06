import { describe, expect, test } from 'bun:test';

import type { App } from '../journeyApp';
import { journeyLocale, matchesTemplate, persona } from './persona';

/** An application that fails the test the moment a step touches it. */
const untouchable = new Proxy({} as App, {
  get: (_, name) => () => {
    throw new Error(`the persona touched the app (${String(name)})`);
  },
});

describe('the persona of the golden journeys speaks the language of the run', () => {
  test('the language of a run is ZPLC_JOURNEY_LOCALE, English when it is unset, and an unknown one is refused', () => {
    expect(journeyLocale({})).toBe('en');
    expect(journeyLocale({ ZPLC_JOURNEY_LOCALE: 'es' })).toBe('es');
    expect(journeyLocale({ ZPLC_JOURNEY_LOCALE: 'en' })).toBe('en');
    expect(() => journeyLocale({ ZPLC_JOURNEY_LOCALE: 'fr' })).toThrow('ZPLC_JOURNEY_LOCALE=fr must be en or es');
  });

  test('the expected texts come from the catalogue of the language the interface shows', async () => {
    const english = persona(untouchable, 'en');
    expect(english.ui('welcome.open.title')).toBe('Open project');
    // an English run switches nothing
    await english.speakChosenLanguage();
    expect(english.ui('u2Tests.runOne', { id: 'belt-to-sensor' })).toBe('Run belt-to-sensor');

    // a Spanish run speaks English until it has switched the language in Preferences
    const spanish = persona(untouchable, 'es');
    expect(spanish.locale).toBe('es');
    expect(spanish.ui('welcome.open.title')).toBe('Open project');
  });

  test('a text with a value is matched against its template, in the language of the template only', () => {
    expect(matchesTemplate('La conexión funciona (12 ms).', 'La conexión funciona ({ms} ms).')).toBe(true);
    expect(matchesTemplate('Prueba: La conexión funciona (7 ms). Listo', 'La conexión funciona ({ms} ms).')).toBe(true);
    expect(matchesTemplate('The connection works (12 ms).', 'La conexión funciona ({ms} ms).')).toBe(false);
    expect(matchesTemplate('La conexión funciona ( ms).', 'La conexión funciona ({ms} ms).')).toBe(false);
  });
});
