// bun test ./docs/src
//
// The texts, the captures and the sections of the landing and the download page as they are composed today. What a visitor must find
// in them, whatever their composition, is held by tools/docs/check-site-pages.ts on the built site; this file changes with the design.
import { describe, expect, mock, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SYSTEMS } from '../DownloadPage/downloads';

const dir = new URL('.', import.meta.url).pathname;
// the texts import a hook that only the Docusaurus bundler resolves
mock.module('@docusaurus/useDocusaurusContext', () => ({
  default: () => ({ i18n: { currentLocale: 'en' }, siteConfig: { customFields: { releaseTag: 'v2.1.0' } } }),
}));
const { getLandingPageContent, versionLabel } = await import('./content.js');

/** Every key path of a value, arrays by index, so two languages can be compared shape for shape. */
function keyPaths(value, prefix = '') {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keyPaths(child, `${prefix}.${key}`));
}

describe('the texts of the landing and the download page', () => {
  test('have the same keys in English and Spanish', () => {
    expect(keyPaths(getLandingPageContent('es'))).toEqual(keyPaths(getLandingPageContent('en')));
  });

  test('fall back to English for a language that has none', () => {
    expect(getLandingPageContent('xx')).toEqual(getLandingPageContent('en'));
  });

  test('have a label for every system and format of the download page', () => {
    for (const locale of ['en', 'es']) {
      const { systems, formats } = getLandingPageContent(locale).download;
      for (const system of SYSTEMS) {
        expect(systems[system.key]).toBeTruthy();
        for (const format of system.formats) expect(formats[format]).toBeTruthy();
      }
    }
  });

  test('take the version from the release tag', () => {
    for (const locale of ['en', 'es']) expect(getLandingPageContent(locale).hero.whatsNew.title).toContain('{version}');
    expect(versionLabel('v2.1.0')).toBe('2.1');
    expect(versionLabel('v2.1.0-rc.1')).toBe('2.1');
  });
});

// Precondition 3 of the cut plan (specs/014-zplc-2-1-release-quality/cut-plan.md): the landing page shows a capture once
// captures.js lists it, and no picture in its place while its marker stands there.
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
  test('captures.js holds a marker or an entry for each of them', () => {
    const text = readFileSync(join(dir, 'captures.js'), 'utf8');
    // the marker is spelled in two parts, so that the capture check does not take this line for one
    for (const file of Object.values(TAKEN))
      expect(text.includes(`${'capture'}-pending: ${file} `) || text.includes(`: '${file}',`)).toBe(true);
  });

  test('a picture is in the content only once it is taken, a light and dark pair only when both are', () => {
    const pending = getLandingPageContent('en', {});
    expect(pending.hero.plantMotion).toBeNull();
    expect(pending.languages.items.map((item) => item.shot)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect([pending.learn.shot, pending.debug.shot]).toEqual([undefined, undefined]);

    const taken = getLandingPageContent('en', TAKEN);
    expect(taken.hero.plantMotion).toBe('landing/plant-in-motion-en.webp');
    expect(taken.languages.items[0].shot).toEqual({ light: 'editors/st-en.png', dark: 'editors/st-en-dark.png' });
    expect(taken.languages.items[1].shot).toBeUndefined();
    expect(taken.learn.shot).toEqual({ light: 'learn/lesson-checked-en.png', dark: 'learn/lesson-checked-en-dark.png' });
    expect(taken.debug.shot).toBe('landing/plant-at-speed-en.png');
    // the Spanish page shows the Spanish pictures only
    expect(getLandingPageContent('es', TAKEN).debug.shot).toBeUndefined();
    expect(getLandingPageContent('en', { lessonEn: 'learn/lesson-checked-en.png' }).learn.shot).toBeUndefined();
  });

  test('the sections render the pictures once taken, and no picture while they are pending', async () => {
    // React of the site, from its own folder: the sections resolve it there
    const fromSite = (module) => import(join(dir, '../../../node_modules', module));
    const React = await fromSite('react/index.js');
    mock.module('@docusaurus/Link', () => ({ default: ({ to, children }) => React.createElement('a', { href: to }, children) }));
    mock.module('@docusaurus/useBaseUrl', () => ({ default: (path) => path }));
    mock.module(join(dir, 'LandingPage.module.css'), () => ({ default: new Proxy({}, { get: (_, key) => String(key) }) }));
    const { renderToStaticMarkup } = await fromSite('react-dom/server.node.js');
    const sections = await Promise.all(['Hero', 'Languages', 'Learn', 'Debug'].map((name) => import(join(dir, `${name}.js`))));
    const render = (captured) =>
      sections.map(({ default: Section }) => renderToStaticMarkup(React.createElement(Section, { captured }))).join('\n');
    const pending = render({});
    expect(pending).not.toMatch(PICTURE);
    expect(pending).toContain('/img/landing/plant-belt-to-sensor-en.png');
    const taken = render(TAKEN);
    for (const file of Object.values(TAKEN)) expect(taken).toContain(`src="/img/${file}"`);
    expect(taken).not.toContain('/img/landing/plant-belt-to-sensor-en.png');
  });
});
