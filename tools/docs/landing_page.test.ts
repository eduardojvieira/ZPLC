// The first screen of the site (docs/src/components/LandingPage): it says what ZPLC is in the terms of spec 014 section 2,
// shows what the release adds, and leads to the install, the first lesson and the what's-new page (PUB-004).
import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// content.js imports a hook that only the Docusaurus bundler resolves; the text itself needs none of it
mock.module('@docusaurus/useDocusaurusContext', () => ({ default: () => ({ i18n: { currentLocale: 'en' } }) }));
const { getLandingPageContent, versionLabel } = await import('../../docs/src/components/LandingPage/content.js');

type Hero = {
  legs: { title: string; text: string }[];
  whatsNew: { title: string; items: string[] };
  links: { label: string; to: string }[];
  plantMotion: unknown;
  plantStill: string;
};

const hero = (locale: string) => getLandingPageContent(locale).hero as unknown as Hero;

/** Every key path of a value, arrays by index, so two locales can be compared shape for shape. */
function keyPaths(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keyPaths(child, `${prefix}.${key}`));
}

/** Every string of a value. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  return Object.values(value).flatMap(strings);
}

describe('the landing page', () => {
  test('has the same keys in English and Spanish', () => {
    expect(keyPaths(getLandingPageContent('es'))).toEqual(keyPaths(getLandingPageContent('en')));
  });

  test('names the four legs of section 2 in the hero, in both languages', () => {
    expect(hero('en').legs.map((leg) => leg.title)).toEqual(['Learn', 'Program', 'Simulate and check', 'Take it to hardware']);
    expect(hero('es').legs.map((leg) => leg.title)).toEqual(['Aprender', 'Programar', 'Simular y comprobar', 'Llevarlo al hardware']);
    for (const locale of ['en', 'es']) for (const leg of hero(locale).legs) expect(leg.text.length).toBeGreaterThan(20);
  });

  test('shows what the release adds and links the first lesson, the install and the what is new page', () => {
    for (const locale of ['en', 'es']) {
      expect(hero(locale).whatsNew.items.length).toBeGreaterThanOrEqual(5);
      expect(hero(locale).links.map((link) => link.to)).toEqual([
        '/download',
        '/docs/learn/lessons/first-blink-simulation',
        '/docs/release-notes/whats-new',
      ]);
    }
  });

  test('shows a still of the plant while its capture in motion is pending', () => {
    for (const locale of ['en', 'es']) {
      expect(hero(locale).plantMotion).toBeNull();
      expect(hero(locale).plantStill).toBe(`landing/plant-belt-to-sensor-${locale}.png`);
    }
  });

  test('never says "Lab" and writes no version by hand: the version comes from the release tag', () => {
    for (const locale of ['en', 'es']) {
      const text = strings(getLandingPageContent(locale));
      expect(text.filter((line) => /\bLab\b/.test(line))).toEqual([]);
      expect(text.filter((line) => /\b2\.\d\b/.test(line))).toEqual([]);
      expect(hero(locale).whatsNew.title).toContain('{version}');
    }
    expect(versionLabel('v2.1.0')).toBe('2.1');
    expect(versionLabel('v2.1.0-rc.1')).toBe('2.1');
  });

  // Owner rule 2026-12-04: an existing picture is shown only if it shows the product as it is today; the captures of the
  // 2.0 layout (screen-reader-check/, editors/, learn/) are out, and a capture-pending marker names each file instead.
  test('shows no capture of the 2.0 layout', () => {
    const old = /screen-reader-check\/|editors\/|learn\/lesson-checked/;
    for (const locale of ['en', 'es']) expect(strings(getLandingPageContent(locale)).filter((line) => old.test(line))).toEqual([]);
    const dir = new URL('../../docs/src/components/LandingPage/', import.meta.url).pathname;
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.js'))) {
      const code = readFileSync(join(dir, file), 'utf8').replace(/\/\/ capture-pending: .*|\{\/\* capture-pending: .*\*\/\}/g, '');
      expect({ file, old: old.test(code) }).toEqual({ file, old: false });
    }
  });
});
