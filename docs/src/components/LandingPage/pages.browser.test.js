// bun test ./docs/src
//
// The landing and the download page in a browser: what only a browser knows of them.
//
//   - SR-23 of specs/014-zplc-2-1-release-quality/site-redesign.md: a new language enters with files only, its texts and its entry in the
//     configuration, and nothing is cut or overflows when they are 40 % longer than the English ones;
//   - the run of the first screen plays once by itself and stops, never with reduced motion, and speaks only once it was asked to play;
//   - SR-08: before its scripts drive the page, a visitor sees the pictures of one look only, so nothing jumps when they do.
//
// The language is an invented one, `xx`. The test builds the two pages of a copy of docs/ (no documentation pages: they are not what is
// asked here, and they take minutes) and opens them in headless Chromium, as the browser tests of the IDE do (packages/zplc-ide/src/test/
// browser.ts): set ZPLC_CHROMIUM_BIN when `chromium` or `google-chrome` is not on the PATH.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openPage, stop } from '../../../../packages/zplc-ide/scripts/cdpHarness.ts';
import en from '../../texts/en.js';

const DOCS = new URL('../../../', import.meta.url).pathname;
const LIMIT = 300_000;
const scratch = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'site-language-'));
const site = join(scratch, 'docs');
const preview = join(scratch, 'preview');

/** The same texts, each one 40 % longer, with whole words of its own. */
function longer(value) {
  if (typeof value === 'object') {
    const entries = Object.entries(value).map(([key, child]) => [key, longer(child)]);
    return Array.isArray(value) ? entries.map(([, child]) => child) : Object.fromEntries(entries);
  }
  const words = value.split(' ');
  let more = '';
  for (let index = 0; more.length < value.length * 0.4; index = (index + 1) % words.length) more += ` ${words[index]}`;
  return `${value}${more}`;
}

const PROBLEMS = `(() => {
  const wide = document.documentElement.clientWidth;
  const problems = [];
  if (document.documentElement.scrollWidth > wide) problems.push('the page scrolls sideways: ' + document.documentElement.scrollWidth);
  for (const element of document.querySelectorAll('main *')) {
    const box = element.getBoundingClientRect();
    // the name of a group that only a screen reader says is one pixel wide
    if (box.width <= 1 || box.height <= 1) continue;
    const name = element.tagName + ' "' + element.textContent.trim().slice(0, 40) + '"';
    if (box.right > wide + 1 || box.left < -1) problems.push('outside the page: ' + name);
    if (element.scrollWidth <= element.clientWidth + 1) continue;
    const { display, overflowX } = getComputedStyle(element);
    if (overflowX !== 'visible' && overflowX !== 'auto') problems.push('cut: ' + name);
    // a text wider than the box around it, such as a word that no line can hold
    if (display !== 'inline' && element.childElementCount === 0 && element.textContent.trim()) problems.push('wider than its box: ' + name);
  }
  return problems;
})()`;

let server;
let browser;
let cdp;

beforeAll(async () => {
  mkdirSync(join(preview, 'img/landing/run'), { recursive: true });
  mkdirSync(join(site, 'static/img'), { recursive: true });
  cpSync(join(DOCS, 'src'), join(site, 'src'), { recursive: true });
  for (const name of ['site-captures.js', 'package.json']) cpSync(join(DOCS, name), join(site, name));
  cpSync(join(DOCS, 'docusaurus.config.js'), join(site, 'published.config.js'));
  cpSync(join(DOCS, '../package.json'), join(scratch, 'package.json'));
  for (const name of ['static/fonts', 'static/img/logo.svg', 'static/img/favicon.png'])
    cpSync(join(DOCS, name), join(site, name), { recursive: true });
  symlinkSync(join(DOCS, 'node_modules'), join(site, 'node_modules'));

  // the new language: one file of texts, without the one that must fall back to English, and one entry in the configuration
  const texts = longer(en);
  delete texts.close.title;
  writeFileSync(join(site, 'src/texts/xx.js'), `export default ${JSON.stringify(texts)};\n`);
  writeFileSync(
    join(site, 'docusaurus.config.js'),
    `import published from './published.config.js';
const { docs, ...classic } = published.presets[0][1];
export default {
  ...published,
  i18n: { defaultLocale: 'en', locales: ['en', 'xx'], localeConfigs: { ...published.i18n.localeConfigs, xx: { label: 'Zzyzx' } } },
  // only the two pages: no documentation, so no search in it and links that lead nowhere here
  presets: [['classic', { ...classic, docs: false }]],
  plugins: [],
  themes: [],
  onBrokenLinks: 'ignore',
  onBrokenAnchors: 'ignore',
};
`,
  );

  // the run, with a picture of the repository in the place of each of its captures: what is measured is the page around them. It comes
  // as a preview, which stands for the captures that a marker of the sources still waits for
  const picture = join(DOCS, 'static/img/landing/plant-belt-to-sensor-en.png');
  const place = (name) => cpSync(picture, join(preview, 'img/landing/run', name));
  const frames = Array.from({ length: 24 }, (_, index) => index * 400);
  frames.forEach((_, index) => place(`plant-light-${String(index).padStart(2, '0')}.webp`));
  for (const state of [0, 1, 2]) place(`program-light-en-${state}.webp`);
  const signals = { Start: [[0, 400]], EyeFar: [[8000, 9200]], Run: [[0, 8000]] };
  const size = { plant: [1400, 624], program: [1400, 624] };
  writeFileSync(join(preview, 'img/landing/run/run.json'), JSON.stringify({ frames, signals, size, end: 9200 }));

  const env = { ...process.env, ZPLC_SITE_PREVIEW: preview, NODE_ENV: 'production' };
  const build = Bun.spawnSync(['node', join(DOCS, 'node_modules/@docusaurus/core/bin/docusaurus.mjs'), 'build'], {
    cwd: site,
    env,
  });
  if (build.exitCode !== 0) throw new Error(`the site does not build with a new language:\n${build.stdout}\n${build.stderr}`);

  const root = join(site, 'build');
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const file = join(root, new URL(request.url).pathname.replace(/^\/ZPLC\//, ''));
      const found = [file, join(file, 'index.html')].find((name) => /\.\w+$/.test(name) && existsSync(name));
      return found ? new Response(Bun.file(found)) : new Response('', { status: 404 });
    },
  });
  ({ browser, cdp } = await openPage(`http://127.0.0.1:${server.port}/ZPLC/xx/`, join(scratch, 'profile')));
}, LIMIT);

afterAll(async () => {
  await stop(browser);
  server?.stop(true);
  rmSync(scratch, { recursive: true, force: true });
});

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Opens a page of the new language and waits until its scripts drive it. */
async function open(page, width, height, motion) {
  await cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await cdp.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
  await cdp.command('Page.navigate', { url: `http://127.0.0.1:${server.port}/ZPLC/xx/${page}` });
  await cdp.evaluate(`(async () => {
    const drawn = () => document.readyState === 'complete' && document.documentElement.dataset.hasHydrated === 'true';
    for (let wait = 0; wait < 200 && !drawn(); wait++) await new Promise((resolve) => setTimeout(resolve, 50));
    await document.fonts.ready;
  })()`);
}
/** Moves the slider of the run to a picture, as a person does. */
const goTo = (frame) =>
  cdp.evaluate(`(() => {
    const slider = document.querySelector('main input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, ${frame});
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

for (const [page, width, height] of [
  ['', 390, 844],
  ['', 1440, 900],
  ['download/', 390, 844],
  ['download/', 1440, 900],
])
  test(
    `/xx/${page} is whole at ${width} px with texts 40 % longer`,
    async () => {
      await open(page, width, height, 'reduce');
      // the run at its end, where its text is the longest
      if (!page) await goTo(23);
      await pause(300);
      const [title, text] = await cdp.evaluate(`['main h1', 'main'].map((part) => document.querySelector(part).textContent)`);
      expect(title).toBe(longer(page ? en.downloadPage.title : en.home.title));
      // a text that the language lacks is the English one
      if (!page) expect(text).toContain(en.close.title + longer(en.close.text));
      expect(await cdp.evaluate(PROBLEMS)).toEqual([]);
    },
    LIMIT,
  );

test(
  'before its scripts arrive the page shows the pictures of one look only',
  async () => {
    // the script of the head that sets the look still runs: it is in the page itself
    await cdp.command('Network.enable');
    await cdp.command('Network.setBlockedURLs', { urls: ['*/assets/js/*'] });
    try {
      await cdp.command('Page.navigate', { url: `http://127.0.0.1:${server.port}/ZPLC/xx/?docusaurus-theme=dark` });
      await pause(1_500);
      const shown = await cdp.evaluate(`(() => {
        const pictures = (look) => [...document.querySelectorAll('main img[class*="themedComponent--' + look + '"]')];
        const width = (look) => pictures(look).map((image) => image.clientWidth);
        return { look: document.documentElement.dataset.theme, light: width('light'), dark: width('dark') };
      })()`);
      expect(shown.look).toBe('dark');
      expect(shown.dark.length).toBeGreaterThan(1);
      expect(Math.min(...shown.dark)).toBeGreaterThan(0);
      expect(Math.max(...shown.light)).toBe(0);
    } finally {
      await cdp.command('Network.setBlockedURLs', { urls: [] });
    }
  },
  LIMIT,
);

/** What a visitor has of the run at this moment. */
const runNow = () =>
  cdp.evaluate(`(() => {
    const figure = document.querySelector('main figure');
    return {
      frame: Number(figure.querySelector('input').value),
      button: figure.querySelector('button').textContent,
      live: figure.querySelector('[aria-live]').getAttribute('aria-live'),
      invites: Boolean(figure.querySelector('figcaption a')),
      focus: document.activeElement.tagName,
    };
  })()`);
const press = () => cdp.evaluate(`document.querySelector('main figure button').click()`);
async function until(done) {
  for (const end = Date.now() + 15_000; Date.now() < end; await pause(100)) {
    const now = await runNow();
    if (done(now)) return now;
  }
  throw new Error(`the run did not get there: ${JSON.stringify(await runNow())}`);
}
const words = longer(en.run);

test(
  'the run plays once by itself, invites the visitor when it ends, and does not start again when they scroll back to it',
  async () => {
    await open('', 1440, 900, 'no-preference');
    // it runs in silence and takes no focus
    expect(await until(({ frame }) => frame > 2)).toMatchObject({ button: words.stop, live: 'off', invites: false, focus: 'BODY' });
    const end = { frame: 23, button: words.again, live: 'off', invites: true, focus: 'BODY' };
    expect(await until(({ button }) => button !== words.stop)).toEqual(end);
    await cdp.evaluate(`window.scrollTo(0, document.documentElement.scrollHeight)`);
    await pause(500);
    await cdp.evaluate(`window.scrollTo(0, 0)`);
    await pause(1_500);
    expect(await runNow()).toEqual(end);
  },
  LIMIT,
);

test(
  'the visitor stops it, plays it again and goes to any moment, and from then on it speaks',
  async () => {
    await open('', 1440, 900, 'no-preference');
    await until(({ frame }) => frame > 2);
    await press();
    const stopped = await runNow();
    expect(stopped).toMatchObject({ button: words.play, live: 'polite' });
    await pause(800);
    expect(await runNow()).toEqual(stopped);
    await press();
    expect(await runNow()).toMatchObject({ frame: 0, button: words.stop });
    await goTo(10);
    await pause(800);
    expect(await runNow()).toMatchObject({ frame: 10, button: words.play });
  },
  LIMIT,
);

test(
  'asked to play, it says one thing for each moment of the run, and nothing for each picture',
  async () => {
    await open('', 1440, 900, 'reduce');
    await cdp.evaluate(`(() => {
      window.said = [];
      const region = document.querySelector('main figure [aria-live]');
      new MutationObserver(() => {
        const text = region.textContent.trim();
        if (region.getAttribute('aria-live') !== 'off' && window.said.at(-1) !== text) window.said.push(text);
      }).observe(region, { childList: true, characterData: true, subtree: true, attributes: true });
    })()`);
    await press();
    await until(({ frame }) => frame === 23);
    await pause(500);
    const { start, moving, stopped } = words.moments;
    expect(await cdp.evaluate('window.said')).toEqual([start, moving, `${stopped} ${words.invite} ${words.inviteLink}`]);
  },
  LIMIT,
);

test(
  'with reduced motion nothing moves until the visitor presses Start',
  async () => {
    await open('', 390, 844, 'reduce');
    await pause(2_500);
    expect(await runNow()).toMatchObject({ frame: 0, button: words.play, live: 'off' });
    await press();
    expect((await until(({ frame }) => frame > 1)).button).toBe(words.stop);
  },
  LIMIT,
);
