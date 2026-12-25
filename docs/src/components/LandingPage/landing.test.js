// bun test ./docs/src
//
// The texts, the run and the sections of the landing and the download page as they are composed today. What a visitor must find in them,
// whatever their composition, is held by tools/docs/check-site-pages.ts on the built site; this file changes with the design.
import { afterEach, describe, expect, mock, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { siteCaptures } from '../../../site-captures.js';
import { over } from '../../texts/over.js';
import { SYSTEMS } from '../DownloadPage/downloads';
import { MACHINES } from './machineList.js';
import { changeAt, isHigh, momentAt, PROGRAM_OF, readRun, SIGNALS } from './recordedRun.js';

const dir = new URL('.', import.meta.url).pathname;
const textsDir = join(dir, '../../texts');
/** Every file of texts, by the code of its language. */
const texts = Object.fromEntries(
  await Promise.all(
    readdirSync(textsDir)
      .filter((name) => /^[a-z]{2}(-[A-Z]{2})?\.js$/.test(name))
      .map(async (name) => [name.slice(0, -3), (await import(join(textsDir, name))).default]),
  ),
);

/** Every key path of a value, arrays by index, so two languages can be compared shape for shape. */
function keyPaths(value, prefix = '') {
  if (value === null || typeof value !== 'object') return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keyPaths(child, `${prefix}.${key}`));
}

describe('the texts of the landing and the download page', () => {
  test('have one file for each language the site publishes, with the same keys', async () => {
    const { default: config } = await import('../../../docusaurus.config.js');
    expect(Object.keys(texts).sort()).toEqual([...config.i18n.locales].sort());
    for (const locale of Object.keys(texts)) expect(keyPaths(texts[locale])).toEqual(keyPaths(texts.en));
  });

  test('fall back to English one by one', () => {
    const base = { a: 'one', b: { c: 'two', d: ['x', 'y'] } };
    expect(over(base, { b: { c: 'dos', d: ['equis'] } })).toEqual({ a: 'one', b: { c: 'dos', d: ['equis', 'y'] } });
    expect(over(base, undefined)).toEqual(base);
  });

  test('have a label for every system and format of the download page, and a name and a task for every machine', () => {
    for (const { downloadPage, machines } of Object.values(texts)) {
      for (const system of SYSTEMS) {
        expect(downloadPage.systems[system.key]).toBeTruthy();
        for (const format of system.formats) expect(downloadPage.formats[format]).toBeTruthy();
      }
      for (const { id } of MACHINES) expect([machines.names[id], machines.tasks[id]]).toEqual([expect.any(String), expect.any(String)]);
    }
  });

  test('take the version from the release tag', () => {
    for (const { inside } of Object.values(texts)) expect([inside.news.title, inside.news.link].join()).toMatch(/\{version\}.*\{version\}/);
  });

  test('are asked for by no component by the name of a language (SR-23)', () => {
    const src = join(dir, '../..');
    const sources = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (name) => /^(components\/(LandingPage|DownloadPage)|pages)\/.*\.js$/.test(name) && !name.endsWith('.test.js'),
    );
    expect(sources.length).toBeGreaterThan(5);
    for (const name of sources)
      expect({ name, asks: /['"](en|es)['"]/.test(readFileSync(join(src, name), 'utf8')) }).toEqual({ name, asks: false });
  });
});

describe('the recorded run', () => {
  // Start is pressed at the first frame and the box reaches EyeFar at 4 s; the video goes on to 5 s
  const recorded = {
    frames: 251,
    fps: 50,
    signals: { Start: [[0, 500]], EyeFar: [[4000, 5000]], Run: [[0, 4000]] },
    end: 5000,
  };

  test('is shown only when its file says the times and every signal', () => {
    expect(readRun(recorded)).toBe(recorded);
    expect(readRun(undefined)).toBeUndefined();
    expect(readRun({ ...recorded, frames: 1 })).toBeUndefined();
    expect(readRun({ ...recorded, signals: { ...recorded.signals, Run: [] } })).toBeUndefined();
  });

  test('says at each time what is TRUE and what the program does, the last one included', () => {
    const at = (tell) => [0, 1000, 2000, 3000, 4000, 5000].map(tell);
    expect(at((ms) => isHigh(recorded, 'Run', ms))).toEqual([true, true, true, true, false, false]);
    expect(at((ms) => isHigh(recorded, 'EyeFar', ms))).toEqual([false, false, false, false, true, true]);
    expect(at((ms) => momentAt(recorded, ms))).toEqual(['start', 'moving', 'moving', 'moving', 'stopped', 'stopped']);
    expect(at((ms) => PROGRAM_OF[momentAt(recorded, ms)])).toEqual([0, 1, 1, 1, 2, 2]);
  });

  test('says the same from one change of a signal to the next', () => {
    expect([0, 499, 500, 3999, 4000, 5000].map((ms) => changeAt(recorded, ms))).toEqual([0, 0, 500, 500, 4000, 5000]);
    for (const ms of [0, 499, 500, 3999, 4000, 5000]) {
      const said = (at) => [momentAt(recorded, at), ...SIGNALS.map((name) => isHigh(recorded, name, at))];
      expect(said(changeAt(recorded, ms))).toEqual(said(ms));
    }
  });
});

test('the note of Linux names every board that the rule of the serial ports covers, and no other', () => {
  const root = join(dir, '../../../..');
  const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
  // the key of a board, and the name a person reads on it
  const names = { rpi_pico: 'Raspberry Pi Pico', waveshare_rp2040_zero: 'RP2040-Zero', esp32s3_devkitc: 'ESP32-S3-DevKitC-1' };
  expect(Object.keys(read('tools/hil/usb-ids.json').boards).sort()).toEqual(Object.keys(names).sort());
  for (const { downloadPage } of Object.values(texts))
    for (const name of Object.values(names)) expect(downloadPage.notes.linux).toContain(name);
});

test('the signals of the gallery are those of the scenes that ship', () => {
  for (const { id, sensors, commands } of MACHINES) {
    const map = JSON.parse(readFileSync(join(dir, '../../../../packages/zplc-ide/plant-scenes', id, 'plant-map.json'), 'utf8'));
    const points = (direction) =>
      Object.values(map.signals)
        .filter((signal) => signal.direction === direction)
        .map((signal) => signal.point.split('.').at(-1))
        .sort();
    expect({ id, sensors: [...sensors].sort(), commands: [...commands].sort() }).toEqual({
      id,
      sensors: points('sensor'),
      commands: points('command'),
    });
  }
});

const made = [];
afterEach(() => made.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })));
const tree = (files) => {
  const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'site-captures-'));
  made.push(root);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
};

describe('the captures the site has', () => {
  // the marker is spelled in two parts, so that the capture check does not take this file for one that waits
  const waiting = { 'src/any/File.js': `// ${'capture'}-pending: learn/lesson-checked-en.png (PUB-003)\n` };

  test('are the files below static/img, without those that a marker of the sources still waits for', () => {
    const recorded = { frames: 2, signals: {} };
    const root = tree({
      ...waiting,
      'static/img/landing/run/plant-light.webm': 'x',
      'static/img/landing/run/run.json': JSON.stringify(recorded),
      'static/img/learn/lesson-checked-en.png': 'an old one',
    });
    expect(siteCaptures(root)).toEqual({ files: ['landing/run/plant-light.webm'], run: recorded });
  });

  test('are without a run whose record a marker still waits for', () => {
    const waits = `// ${'capture'}-pending: landing/run/run.json (SR-17)\n`;
    const run = JSON.stringify({ frames: 2, signals: {} });
    const root = tree({ 'src/any/File.js': waits, 'static/img/landing/run/run.json': run, 'preview/img/landing/run/run.json': run });
    expect(siteCaptures(root).run).toBeUndefined();
    expect(siteCaptures(root, join(root, 'preview')).run).toEqual(JSON.parse(run));
  });

  test('are those of the preview folder too, which stand for the pending ones', () => {
    const root = tree({ ...waiting, 'preview/img/learn/lesson-checked-en.png': 'provisional' });
    expect(siteCaptures(root, join(root, 'preview'))).toEqual({ files: ['learn/lesson-checked-en.png'], run: undefined });
  });
});

describe('the sections', async () => {
  // React of the site, from its own folder: the sections resolve it there
  const fromSite = (module) => import(join(dir, '../../../node_modules', module));
  const React = await fromSite('react/index.js');
  const none = { files: [], run: undefined };
  const site = { captures: none, locale: 'es' };
  mock.module('@docusaurus/useDocusaurusContext', () => ({
    default: () => ({
      i18n: { currentLocale: site.locale, defaultLocale: 'en', locales: ['en', 'es'], localeConfigs: { en: {}, es: {} } },
      siteConfig: { baseUrl: '/', customFields: { releaseTag: 'v2.1.0', captures: site.captures } },
    }),
  }));
  mock.module('@docusaurus/Link', () => ({
    default: ({ to, children, ...rest }) => React.createElement('a', { href: to, ...rest }, children),
  }));
  mock.module('@docusaurus/Head', () => ({ default: () => null }));
  mock.module('@docusaurus/useBaseUrl', () => ({ default: (path) => path, useBaseUrlUtils: () => ({ withBaseUrl: (path) => path }) }));
  mock.module('@docusaurus/useBrokenLinks', () => ({ default: () => ({ collectAnchor: () => {} }) }));
  mock.module('@docusaurus/useIsBrowser', () => ({ default: () => false }));
  mock.module('@docusaurus/router', () => ({ useLocation: () => ({ pathname: '/' }) }));
  mock.module('@theme/ThemedImage', () => ({
    default: ({ sources, ...rest }) =>
      ['light', 'dark'].map((theme) => React.createElement('img', { key: theme, 'data-look': theme, src: sources[theme], ...rest })),
  }));
  mock.module(join(textsDir, 'index.js'), () => ({ useTexts: () => texts[site.locale] ?? texts.en }));
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.module.css')))
    mock.module(join(dir, name), () => ({ default: new Proxy({}, { get: (_, key) => String(key) }) }));
  const { renderToStaticMarkup } = await fromSite('react-dom/server.node.js');
  const render = async (name, captures = none, locale = 'es') => {
    Object.assign(site, { captures, locale });
    return renderToStaticMarkup(React.createElement((await import(join(dir, `${name}.js`))).default));
  };
  const plant = ['webp', 'webm', 'mp4'].map((kind) => `landing/run/plant-light.${kind}`);
  const program = [0, 1, 2].map((state) => `landing/run/program-light-en-${state}.webp`);
  const run = {
    frames: 191,
    fps: 50,
    signals: { Start: [[0, 400]], EyeFar: [[3050, 3800]], Run: [[0, 3050]] },
    size: { plant: [1560, 860], program: [924, 1020] },
    end: 3800,
  };
  const whole = { files: [...plant, ...program], run };

  const still = { files: ['en', 'es'].map((language) => `landing/plant-belt-to-sensor-${language}.png`), run: undefined };

  test('the first screen shows the run once every capture of it is there, and a still of the machine until then', async () => {
    const pending = await render('Hero', still);
    expect(pending).toContain('/img/landing/plant-belt-to-sensor-es.png');
    expect(pending).not.toContain('landing/run/');
    for (const missing of whole.files)
      expect(await render('Hero', { files: whole.files.filter((file) => file !== missing), run })).not.toContain('landing/run/');
    expect(await render('Hero', { ...whole, run: undefined })).not.toContain('landing/run/');
    // the still, and no video before it is wanted; in the language that has one, in the light look while the dark one is missing
    const html = await render('Hero', whole);
    expect(html).toContain('data-look="dark" src="/img/landing/run/plant-light.webp"');
    expect(html).not.toContain('<video');
    expect(html).toContain('data-look="light" src="/img/landing/run/program-light-en-0.webp"');
    expect(html).not.toContain('plant-belt-to-sensor');
  });

  test('the first screen leads to the download, the course and the first board', async () => {
    const html = await render('Hero');
    for (const to of ['/download', '/docs/learn/lessons/first-blink-simulation', '/docs/tutorials/first-board'])
      expect(html).toContain(`href="${to}"`);
  });

  test('the run asks a screen reader to say nothing until the visitor starts it', async () => {
    expect((await render('Hero', whole)).match(/aria-live="[^"]*"/g)).toEqual(['aria-live="off"']);
  });

  test('the chart has six steps, each once, and every step ends in a transition', async () => {
    for (const locale of ['en', 'es']) {
      const html = await render('Steps', none, locale);
      const marks = [...html.matchAll(/data-(step|transition|line)="([^"]*)"/g)].map(([, kind, value]) => (kind === 'step' ? value : kind));
      expect(marks).toEqual([
        ...['0', 'transition', '1', 'transition', '2', 'transition', '3'],
        // the divergence: one line, in each branch a transition, its step and the transition out of it, and the line that joins them
        ...['line', 'transition', '4', 'transition', 'transition', '5', 'transition', 'line'],
      ]);
    }
  });

  test('the chart says the number of each step and what each condition is to a person who hears it', async () => {
    const html = await render('Steps', none, 'en');
    expect(html).not.toContain('aria-hidden');
    const conditions = [...html.matchAll(/data-transition="">(.*?)<\/p>/g)].map(([, text]) => text.replace(/<[^>]+>/g, ''));
    expect(conditions).toHaveLength(7);
    for (const text of conditions) expect(text).toStartWith('Condition: ');
  });

  test('a section is whole without its captures, and shows them once they are there', async () => {
    const having = (...files) => ({ files, run: undefined });
    expect(await render('Steps')).not.toContain('<img');
    expect(await render('Steps', having('learn/lesson-checked-es.png'))).toContain('src="/img/learn/lesson-checked-es.png"');
    // a language without its capture shows the English one
    expect(await render('Steps', having('learn/lesson-checked-en.png'))).toContain('src="/img/learn/lesson-checked-en.png"');
    const bare = await render('Machines');
    expect(bare).not.toContain('<img');
    for (const { id } of MACHINES) expect(bare).toContain(`value="${id}"`);
    const machine = `plant/scenes/${MACHINES[0].id}`;
    // the dark page shows the light picture while it has no other
    expect(await render('Machines', having(`${machine}.webp`))).toContain(`data-look="dark" src="/img/${machine}.webp"`);
    const both = await render('Machines', having(`${machine}.webp`, `${machine}-dark.webp`, `${machine}-small.webp`));
    expect(both).toContain(`data-look="dark" src="/img/${machine}-dark.webp"`);
    expect(both).toContain(`src="/img/${machine}-small.webp"`);
  });
});
