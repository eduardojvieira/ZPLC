// bun test ./docs/src
//
// The landing and the download page in a browser: what only a browser knows of them.
//
//   - SR-23 of specs/014-zplc-2-1-release-quality/site-redesign.md: a new language enters with files only, its texts and its entry in the
//     configuration, and nothing is cut or overflows when they are 40 % longer than the English ones;
//   - the run of the first screen plays once by itself at its real speed and stops, never with reduced motion, and speaks only once it was
//     asked to play; the program, the text and the chart follow its video, and without the video the still stays;
//   - SR-08: before its scripts drive the page, a visitor sees the pictures of one look only, so nothing jumps when they do.
//
// The language is an invented one, `xx`. The test builds the two pages of a copy of docs/ (no documentation pages: they are not what is
// asked here, and they take minutes) and opens them in headless Chromium, as the browser tests of the IDE do (packages/zplc-ide/src/test/
// browser.ts): set ZPLC_CHROMIUM_BIN when `chromium` or `google-chrome` is not on the PATH.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openPage, stop } from '../../../../packages/zplc-ide/scripts/cdpHarness.ts';
import en from '../../texts/en.js';

const DOCS = new URL('../../../', import.meta.url).pathname;
const LIMIT = 300_000;
const END = 3800;
const signals = { Start: [[0, 400]], EyeFar: [[3050, END]], Run: [[0, 3050]] };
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
  plugins: published.plugins.filter((plugin) => typeof plugin === 'function'),
  themes: [],
  onBrokenLinks: 'ignore',
  onBrokenAnchors: 'ignore',
};
`,
  );

  // the run, with a picture of the repository in the place of each of its captures: what is measured is the page around them. It comes
  // as a preview, which stands for the captures that a marker of the sources still waits for
  const place = (from, name) => cpSync(from, join(preview, 'img/landing/run', name));
  const picture = join(DOCS, 'static/img/landing/plant-belt-to-sensor-en.png');
  for (const look of ['light', 'dark'])
    for (const name of [`plant-${look}`, ...[0, 1, 2].map((state) => `program-${look}-en-${state}`)]) place(picture, `${name}.webp`);
  // a video of the length of the real one, in which the grey of a frame says its number: 191 frames of `16 + N`, 50 a second (ffmpeg
  // -f lavfi -i "color=c=black:s=64x36:r=50:d=3.82,format=yuv420p,geq=lum='16+N':cb=128:cr=128" -c:v libvpx-vp9 -crf 20 -b:v 0 -g 10)
  for (const name of ['plant-light.webm', 'plant-light.mp4', 'plant-dark.webm', 'plant-dark.mp4'])
    place(join(DOCS, 'src/components/PlantVideo/frame-number.webm'), name);
  // an old capture that a marker waits to replace, and the provisional one of its name
  for (const [folder, text] of [
    [join(site, 'static'), 'old'],
    [preview, 'provisional'],
  ]) {
    mkdirSync(join(folder, 'img/learn'), { recursive: true });
    writeFileSync(join(folder, 'img/learn/lesson-checked-en.png'), text);
  }
  const size = { plant: [1400, 624], program: [1400, 624] };
  writeFileSync(join(preview, 'img/landing/run/run.json'), JSON.stringify({ frames: 191, fps: 50, signals, size, end: END }));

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
async function open(page, width, height, motion, scheme = 'light') {
  await cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await cdp.command('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: motion },
      { name: 'prefers-color-scheme', value: scheme },
    ],
  });
  await cdp.command('Page.navigate', { url: `http://127.0.0.1:${server.port}/ZPLC/xx/${page}` });
  await cdp.evaluate(`(async () => {
    const drawn = () => document.readyState === 'complete' && document.documentElement.dataset.hasHydrated === 'true';
    for (let wait = 0; wait < 200 && !drawn(); wait++) await new Promise((resolve) => setTimeout(resolve, 50));
    await document.fonts.ready;
  })()`);
}
/** Moves the slider of the run to a time, as a person does. */
const goTo = (at) =>
  cdp.evaluate(`(() => {
    const slider = document.querySelector('main input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(slider, ${at});
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  })()`);

for (const [page, width, height] of [
  // WCAG 1.4.10: a page of 1280 px at 400 %
  ['', 320, 640],
  ['download/', 320, 640],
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
      if (!page) await goTo(END);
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
      // a button and a slider that would do nothing yet are not offered
      const offered = await cdp.evaluate(
        `[...document.querySelectorAll('main figure :is(button, input)')].map((one) => getComputedStyle(one).visibility)`,
      );
      expect(offered).toEqual(['hidden', 'hidden']);
    } finally {
      await cdp.command('Network.setBlockedURLs', { urls: [] });
    }
  },
  LIMIT,
);

test('a preview shows the provisional capture, not the old one of its name', () => {
  for (const folder of ['', 'xx/'])
    expect(readFileSync(join(site, 'build', folder, 'img/learn/lesson-checked-en.png'), 'utf8')).toBe('provisional');
});

for (const [width, height] of [
  [360, 640],
  [1024, 768],
])
  test(
    `nothing of the run changes its size at ${width} px when its text does`,
    async () => {
      await open('', width, height, 'reduce');
      const sizes = () =>
        cdp.evaluate(`['main figure', 'main figure img[src*="plant-"]'].map((part) => {
          const { width, height } = document.querySelector(part).getBoundingClientRect();
          return [Math.round(width), Math.round(height)];
        })`);
      const first = await sizes();
      for (const at of [1_000, END]) {
        await goTo(at);
        await pause(300);
        expect(await sizes()).toEqual(first);
      }
    },
    LIMIT,
  );

// the look comes from the address, from what the visitor chose before, or from their system
for (const [look, other, from, page, stored, scheme] of [
  ['light', 'dark', 'the address', '?docusaurus-theme=light', '', 'dark'],
  ['dark', 'light', 'the address', '?docusaurus-theme=dark', '', 'light'],
  ['light', 'dark', 'a choice made before', '', 'light', 'dark'],
  ['dark', 'light', 'a choice made before', '', 'dark', 'light'],
  ['light', 'dark', 'the system', '', '', 'light'],
  ['dark', 'light', 'the system', '', '', 'dark'],
])
  test(
    `the page in ${look}, by ${from}, asks for its still before the style sheet and fetches no picture of the ${other} look`,
    async () => {
      const choose = (theme) => cdp.evaluate(theme ? `localStorage.setItem('theme', '${theme}')` : `localStorage.removeItem('theme')`);
      // a page of the site, whose storage it is
      await open('download/', 390, 844, 'reduce', scheme);
      await choose(stored);
      await open(page, 390, 844, 'reduce', scheme);
      await pause(500);
      // a script that comes after a style sheet waits for it: what it asks for is asked late
      const [names, early] = await cdp.evaluate(`(() => {
        const file = (address) => address.split('/').at(-1);
        const styles = document.querySelector('link[rel=stylesheet]');
        const before = (link) => link.compareDocumentPosition(styles) & Node.DOCUMENT_POSITION_FOLLOWING;
        const fetched = performance.getEntriesByType('resource').map((entry) => entry.name);
        return [
          fetched.filter((name) => name.includes('/landing/run/')).map(file),
          [...document.querySelectorAll('link[rel=preload][href*="/landing/run/"]')].filter(before).map((link) => file(link.href)),
        ];
      })()`);
      await choose('');
      expect(names.sort()).toEqual([`plant-${look}.webp`, `program-${look}-en-0.webp`]);
      expect(early).toEqual([`plant-${look}.webp`]);
    },
    LIMIT,
  );

/** What a visitor has of the run at this moment. */
const runNow = () =>
  cdp.evaluate(`(() => {
    const figure = document.querySelector('main figure');
    const video = figure.querySelector('video');
    let frame;
    if (video?.readyState >= 2) {
      const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 36 }).getContext('2d');
      canvas.drawImage(video, 0, 0);
      frame = Math.round((canvas.getImageData(32, 18, 1, 1).data[0] * 219) / 255);
    }
    return {
      at: Number(figure.querySelector('input')?.value),
      cursor: Number(figure.style.getPropertyValue('--at')) * ${END},
      frame,
      program: Number(/program-(?:light|dark)-en-(\\d)/.exec([...figure.querySelectorAll('img')].map((image) => image.src).join())[1]),
      text: figure.querySelector('[aria-live]').textContent,
      button: figure.querySelector('button')?.innerText.trim(),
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

const invited = `${words.moments.stopped} ${words.invite} ${words.inviteLink}`;
/** Within two frames: the page and the video are read one after the other. */
const close = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(2);

test(
  'the run plays once by itself, invites the visitor when it ends, and does not start again when they scroll back to it',
  async () => {
    await open('', 1440, 900, 'no-preference');
    // it runs in silence and takes no focus
    expect(await until(({ at }) => at > 100)).toMatchObject({ button: words.stop, live: 'off', invites: false, focus: 'BODY' });
    const page = { button: words.again, live: 'off', invites: true, focus: 'BODY' };
    const end = { at: END, cursor: END, frame: 190, program: 2, text: invited, ...page };
    await until(({ button }) => button !== words.stop);
    expect(await runNow()).toEqual(end);
    await cdp.evaluate(`window.scrollTo(0, document.documentElement.scrollHeight)`);
    await pause(500);
    await cdp.evaluate(`window.scrollTo(0, 0)`);
    await pause(1_500);
    expect(await runNow()).toEqual(end);
  },
  LIMIT,
);

test(
  'the video is at its real speed, the chart and the program follow it, and only the text waits to be read',
  async () => {
    await open('', 1440, 900, 'reduce');
    await cdp.evaluate(`(() => {
      window.seen = [];
      const figure = document.querySelector('main figure');
      const look = () => {
        const video = figure.querySelector('video');
        if (video && !video.paused) window.seen.push({
          now: performance.now(),
          video: video.currentTime * 1000,
          cursor: Number(figure.style.getPropertyValue('--at')) * ${END},
          program: Number(/program-(?:light|dark)-en-(\\d)/.exec([...figure.querySelectorAll('img')].map((image) => image.src).join())[1]),
          text: figure.querySelector('[aria-live]').textContent,
        });
        requestAnimationFrame(look);
      };
      look();
    })()`);
    await press();
    await until(({ button }) => button === words.again);
    const seen = (await cdp.evaluate('window.seen')).filter(({ video }) => video > 0);
    const [first, last] = [seen[0], seen.at(-1)];
    const speed = (last.video - first.video) / (last.now - first.now);
    expect(speed).toBeGreaterThan(0.9);
    expect(speed).toBeLessThan(1.1);
    // the cursor is at the time of the video, but for the picture that is being drawn
    for (const { cursor, video } of seen) expect(Math.abs(cursor - Math.min(END, video))).toBeLessThan(200);
    // the program changes with the signals: Start released at 0.4 s, the box at EyeFar at 3.05 s
    const from = (program) => seen.find((moment) => moment.program === program).video;
    for (const [program, at] of [
      [1, 400],
      [2, 3050],
    ])
      expect(Math.abs(from(program) - at)).toBeLessThan(200);
    // the text of the press stays until it can be read, while the video goes on
    const moving = seen.find(({ text }) => text === words.moments.moving);
    expect(moving.now - first.now).toBeGreaterThan(1_300);
    expect(moving.program).toBe(1);
    expect(seen.at(-1).program).toBe(2);
  },
  LIMIT,
);

test(
  'the visitor stops it, plays it again and takes the chart to any moment, and from then on it speaks',
  async () => {
    await open('', 1440, 900, 'no-preference');
    await until(({ at }) => at > 100);
    await press();
    const stopped = await until(({ button }) => button !== words.stop);
    expect(stopped).toMatchObject({ button: words.play, live: 'polite' });
    await pause(500);
    expect(await runNow()).toEqual(stopped);
    await press();
    expect((await until(({ button }) => button === words.stop)).at).toBeLessThan(1_000);
    // dragged over the whole run faster than the video can follow, it ends where the pointer does
    for (let at = 0; at <= 3_000; at += 60) await goTo(at);
    await goTo(1_000);
    await pause(800);
    const there = await runNow();
    expect(there).toMatchObject({ at: 1_000, cursor: 1_000, program: 1, text: words.moments.moving, button: words.play });
    close(there.frame, 50);
    await goTo(END);
    await pause(500);
    expect(await runNow()).toMatchObject({ frame: 190, program: 2, text: invited, button: words.again });
  },
  LIMIT,
);

test(
  'a change of look in the middle of the run goes on with the video of the other look, from the same moment',
  async () => {
    await open('', 1440, 900, 'no-preference');
    await until(({ at }) => at > 1_000);
    await cdp.evaluate(`document.documentElement.dataset.theme = 'dark'`);
    await pause(100);
    const now = await runNow();
    expect(now.at).toBeGreaterThan(1_000);
    expect(now.button).toBe(words.stop);
    expect((await until(({ button }) => button !== words.stop)).at).toBe(END);
    expect(await cdp.evaluate(`document.querySelector('main video').currentTime`)).toBeGreaterThan(3);
  },
  LIMIT,
);

test(
  'the arrow keys take the chart through the run',
  async () => {
    await open('', 1440, 900, 'reduce');
    await cdp.evaluate(`document.querySelector('main input[type=range]').focus()`);
    const key = async (name) => {
      for (const type of ['keyDown', 'keyUp']) await cdp.command('Input.dispatchKeyEvent', { type, key: name, code: name });
    };
    for (let times = 0; times < 5; times++) await key('ArrowRight');
    await key('ArrowLeft');
    await pause(800);
    const there = await runNow();
    expect(there).toMatchObject({ at: 800, program: 1, button: words.play });
    // the slider says the time, and the text beside it what happens then: neither repeats the other
    expect(await cdp.evaluate(`document.querySelector('main input[type=range]').getAttribute('aria-valuetext')`)).toBe('0.8 seconds');
    close(there.frame, 40);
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
    await until(({ button }) => button === words.again);
    await pause(500);
    const { start, moving } = words.moments;
    expect(await cdp.evaluate('window.said')).toEqual([start, moving, invited]);
  },
  LIMIT,
);

test(
  'with reduced motion nothing moves and no video is fetched until the visitor presses Start',
  async () => {
    await open('', 390, 844, 'reduce');
    await pause(2_500);
    expect(await runNow()).toMatchObject({ at: 0, button: words.play, live: 'off' });
    expect(await cdp.evaluate(`document.querySelector('main video')`)).toBeNull();
    await press();
    expect((await until(({ at }) => at > 100)).button).toBe(words.stop);
  },
  LIMIT,
);

test(
  'a browser that cannot take the first file of the video plays the second',
  async () => {
    await cdp.command('Network.setBlockedURLs', { urls: ['*.webm'] });
    try {
      await open('', 1440, 900, 'no-preference');
      expect((await until(({ at }) => at > 100)).button).toBe(words.stop);
      expect(await cdp.evaluate(`document.querySelector('main video').currentSrc`)).toEndWith('/plant-light.mp4');
    } finally {
      await cdp.command('Network.setBlockedURLs', { urls: [] });
    }
  },
  LIMIT,
);

test(
  'without its video the page keeps the still picture, and offers nothing that would not work',
  async () => {
    await cdp.command('Network.setBlockedURLs', { urls: ['*.webm', '*.mp4'] });
    try {
      await open('', 1440, 900, 'no-preference');
      await until(({ button }) => button === undefined);
      const left = await cdp.evaluate(`(() => {
        const figure = document.querySelector('main figure');
        const still = figure.querySelector('img[src*="plant-light"]').clientWidth;
        return { controls: figure.querySelectorAll('button, input, video').length, still };
      })()`);
      expect(left.controls).toBe(0);
      expect(left.still).toBeGreaterThan(300);
      expect(await runNow()).toMatchObject({ program: 0, text: words.moments.start, live: 'off' });
    } finally {
      await cdp.command('Network.setBlockedURLs', { urls: [] });
    }
  },
  LIMIT,
);
