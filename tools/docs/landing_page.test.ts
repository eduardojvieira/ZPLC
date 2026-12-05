// The first screen of the site (docs/src/components/LandingPage): it says what ZPLC is in the terms of spec 014 section 2,
// shows what the release adds, and leads to the install, the first lesson and the what's-new page (PUB-004).
import { describe, expect, mock, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// content.js imports a hook that only the Docusaurus bundler resolves; the text itself needs none of it
mock.module('@docusaurus/useDocusaurusContext', () => ({
  default: () => ({ i18n: { currentLocale: 'en' }, siteConfig: { customFields: { releaseTag: 'v2.1.0' } } }),
}));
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
  // 2.0 layout (screen-reader-check/, editors/, learn/) are out, and a capture-pending marker names each file instead. A
  // capture comes back only from captures.js, where the docs commit of the cut swaps its marker for its entry.
  test('shows no capture of the 2.0 layout', () => {
    const old = /screen-reader-check\/|editors\/|learn\/lesson-checked|landing\/plant-(at-speed|in-motion)/;
    for (const locale of ['en', 'es']) expect(strings(getLandingPageContent(locale)).filter((line) => old.test(line))).toEqual([]);
    const dir = new URL('../../docs/src/components/LandingPage/', import.meta.url).pathname;
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.js'))) {
      const code = readFileSync(join(dir, file), 'utf8').replace(/\/\/ capture-pending: .*|\{\/\* capture-pending: .*\*\/\}/g, '');
      expect({ file, old: /screen-reader-check\//.test(code) }).toEqual({ file, old: false });
    }
  });
});

// Precondition 3 of the cut plan (specs/014-zplc-2-1-release-quality/cut-plan.md): the landing page shows a capture once
// captures.js lists it, and shows the page of today (no picture) while its marker stands there.
const TAKEN = {
  stEn: 'editors/st-en.png',
  stEnDark: 'editors/st-en-dark.png',
  lessonEn: 'learn/lesson-checked-en.png',
  lessonEnDark: 'learn/lesson-checked-en-dark.png',
  speedEn: 'landing/plant-at-speed-en.png',
  motionEn: 'landing/plant-in-motion-en.webp',
};
const PICTURE = /\/img\/(editors|learn\/lesson-checked|landing\/plant-(at-speed|in-motion))/;

describe('the captures of the landing page', () => {
  test('captures.js holds a marker for every landing picture and no entry before the capture run', async () => {
    const { CAPTURED } = await import('../../docs/src/components/LandingPage/captures.js');
    expect(CAPTURED).toEqual({});
    const text = readFileSync(new URL('../../docs/src/components/LandingPage/captures.js', import.meta.url), 'utf8');
    const marked = [...text.matchAll(/capture-pending:\s*(\S+)/g)].map((match) => match[1]);
    expect(marked.length).toBe(28);
    for (const file of Object.values(TAKEN)) expect(marked).toContain(file);
  });

  test('a picture is in the content only once it is taken, a light and dark pair only when both are', () => {
    type Shown = {
      hero: { plantMotion: unknown };
      languages: { items: { id: string; shot?: unknown }[] };
      learn: { shot?: unknown };
      debug: { shot?: unknown };
    };
    const pending = getLandingPageContent('en', {}) as unknown as Shown;
    expect(pending.hero.plantMotion).toBeNull();
    expect(pending.languages.items.map((item) => item.shot)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect([pending.learn.shot, pending.debug.shot]).toEqual([undefined, undefined]);

    const taken = getLandingPageContent('en', TAKEN) as unknown as Shown;
    expect(taken.hero.plantMotion).toBe('landing/plant-in-motion-en.webp');
    expect(taken.languages.items.map((item) => item.shot)).toEqual([
      { light: 'editors/st-en.png', dark: 'editors/st-en-dark.png' },
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(taken.learn.shot).toEqual({ light: 'learn/lesson-checked-en.png', dark: 'learn/lesson-checked-en-dark.png' });
    expect(taken.debug.shot).toBe('landing/plant-at-speed-en.png');
    // the Spanish page shows the Spanish pictures only
    expect((getLandingPageContent('es', TAKEN) as unknown as Shown).debug.shot).toBeUndefined();
    const half = getLandingPageContent('en', { lessonEn: 'learn/lesson-checked-en.png' }) as unknown as Shown;
    expect(half.learn.shot).toBeUndefined();
  });

  test('the sections render the pictures once taken, and no picture while they are pending', async () => {
    const dir = new URL('../../docs/src/components/LandingPage/', import.meta.url).pathname;
    // React of the site, from its own folder: the sections resolve it there
    const fromSite = (module: string) => import(new URL(`../../docs/node_modules/${module}`, import.meta.url).pathname);
    const React = (await fromSite('react/index.js')) as {
      createElement: (type: unknown, props: object, ...children: unknown[]) => unknown;
    };
    const Link = ({ to, children }: { to: string; children: never }) => React.createElement('a', { href: to }, children);
    mock.module('@docusaurus/Link', () => ({ default: Link }));
    mock.module('@docusaurus/useBaseUrl', () => ({ default: (path: string) => path }));
    mock.module(join(dir, 'LandingPage.module.css'), () => ({ default: new Proxy({}, { get: (_, key) => String(key) }) }));
    const { renderToStaticMarkup } = (await fromSite('react-dom/server.node.js')) as { renderToStaticMarkup: (element: unknown) => string };
    const sections = await Promise.all(['Hero', 'Languages', 'Learn', 'Debug'].map((name) => import(join(dir, `${name}.js`))));
    const render = (captured: Record<string, string>) =>
      sections.map(({ default: Section }) => renderToStaticMarkup(React.createElement(Section, { captured }))).join('\n');
    const pending = render({});
    expect(pending).not.toMatch(PICTURE);
    expect(pending).toContain('/img/landing/plant-belt-to-sensor-en.png');
    const taken = render(TAKEN);
    for (const file of Object.values(TAKEN)) expect(taken).toContain(`src="/img/${file}"`);
    expect(taken).not.toContain('/img/landing/plant-belt-to-sensor-en.png');
  });
});
