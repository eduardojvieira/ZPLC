// bun test ./docs/src     after `bun run docs:build`
//
// The documentation in a browser: what a reader would notice if a style broke it (SR-22 and SR-08 of
// specs/014-zplc-2-1-release-quality/site-redesign.md). It opens real pages of the built site, one of each kind, in both languages:
//
//   - a line of text is short enough to find the next one, and the text does not move when its font arrives;
//   - the page never scrolls sideways from 360 px: a wide table, a long line of code or a diagram scrolls inside its own box;
//   - every text has the contrast of WCAG 2.2 AA in both looks: code, the list of the search and the diagrams too;
//   - a link inside a text is told apart by more than its colour, and the keyboard always shows where it is.
//
// Chromium is found as pages.browser.test.js finds it.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { openPage, stop } from '../../../packages/zplc-ide/scripts/cdpHarness.ts';

const BUILD = new URL('../../build', import.meta.url).pathname;
const LIMIT = 120_000;
/** The longest line of text, in characters. */
const LINE = 90;

const PAGES = {
  'a page of steps': 'docs/getting-started/',
  'the first page': 'docs/',
  'a long reference': 'docs/reference/functions/',
  'a wide table': 'docs/reference/capabilities-evidence/',
  'a page of code': 'docs/languages/st/',
  'code in C': 'docs/runtime/native-c/',
  'code in JSON': 'docs/reference/plant-map-file/',
  'a diagram wider than a phone': 'docs/architecture/',
  'a diagram that comes after a table': 'docs/platform-overview/',
  'a diagram of many boxes': 'docs/reference/boards/',
  'notes and warnings': 'docs/safety-and-limitations/',
  'a first paragraph that is shorter in its own font': 'docs/runtime/persistence/',
  'a page with a tool in it': 'docs/guides/flash-firmware/',
  'the scenes': 'docs/plant/scenes/',
  'a scene': 'docs/plant/scenes/colour-separation/',
  'a lesson': 'docs/learn/lessons/first-blink-simulation/',
  'a page with pictures': 'docs/release-notes/whats-new/',
  'the pages of a tag': 'docs/tags/ai/',
  'the results of a search': 'search/?q=timer',
  'a page that does not exist': 'docs/no-such-page/',
};

const DIAGRAMS = [
  'a diagram wider than a phone',
  'a diagram that comes after a table',
  'a diagram of many boxes',
  'a first paragraph that is shorter in its own font',
].map((kind) => PAGES[kind]);
/** The landing and the download page: what they share with the documentation is the bar above them. */
const OTHERS = ['', 'download/'];

const scratch = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'site-documentation-'));
let server;
let browser;
let cdp;

beforeAll(async () => {
  if (!existsSync(join(BUILD, 'index.html'))) throw new Error('docs/build is not there: run `bun run docs:build` first');
  server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(request) {
      const file = join(BUILD, new URL(request.url).pathname.replace(/^\/ZPLC\//, ''));
      const found = [file, join(file, 'index.html')].find((name) => /\.\w+$/.test(name) && existsSync(name));
      return new Response(Bun.file(found ?? join(BUILD, '404.html')), { status: found ? 200 : 404 });
    },
  });
  ({ browser, cdp } = await openPage(`http://127.0.0.1:${server.port}/ZPLC/download/`, join(scratch, 'profile')));
  await cdp.command('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.moved = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.moved += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });`,
  });
}, LIMIT);

afterAll(async () => {
  await stop(browser);
  server?.stop(true);
  rmSync(scratch, { recursive: true, force: true });
});

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits until a condition of the page holds, and fails with its name if it never does. */
async function until(what, condition) {
  for (const end = Date.now() + 20_000; Date.now() < end; await pause(50)) if (await cdp.evaluate(condition)) return;
  throw new Error(`${what} did not come`);
}

async function open(page, width, scheme = 'light') {
  const height = width < 600 ? 800 : 900;
  await cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
  await cdp.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await cdp.command('Page.navigate', { url: `http://127.0.0.1:${server.port}/ZPLC/${page}` });
  await until('the page', `document.readyState === 'complete' && document.documentElement.dataset.hasHydrated === 'true'`);
  await cdp.evaluate(`document.fonts.ready.then(() => true)`);
  // a diagram is drawn by a script that comes after the page
  if (DIAGRAMS.some((diagram) => page.endsWith(diagram)))
    await until('the diagram', `Boolean(document.querySelector('.docusaurus-mermaid-container svg'))`);
  // and the results, by one that brings its index
  if (page.endsWith(PAGES['the results of a search'])) await until('the results', `Boolean(document.querySelector('article mark'))`);
  await pause(150);
}

/** What does not fit in the window and has no box of its own to scroll in. */
const OUTSIDE = `(() => {
  const wide = document.documentElement.clientWidth;
  const found = document.documentElement.scrollWidth > wide ? ['the page scrolls sideways: ' + document.documentElement.scrollWidth] : [];
  for (const element of document.querySelectorAll('.main-wrapper *')) {
    const { right, width } = element.getBoundingClientRect();
    if (width <= 1 || right <= wide + 1) continue;
    let box = element.parentElement;
    while (box && getComputedStyle(box).overflowX === 'visible') box = box.parentElement;
    if (!box || box === document.body) found.push(element.tagName + ' "' + element.textContent.trim().slice(0, 40) + '"');
  }
  return found;
})()`;

/** The lines of the paragraphs and the lists that are longer than they should be. */
const LONG_LINES = `(() => {
  const found = [];
  const range = document.createRange();
  for (const block of [...document.querySelectorAll('.main-wrapper :is(p, li)')].filter((one) => !one.closest('table, nav')).slice(0, 60)) {
    const lines = new Map();
    const texts = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      if (text.parentElement.closest('p, li') !== block) continue;
      for (let index = 0; index < text.length; index++) {
        range.setStart(text, index);
        range.setEnd(text, index + 1);
        const { width, bottom } = range.getBoundingClientRect();
        // the characters of one line, whose code is a little lower or higher than its words
        const line = Math.round(bottom / 8);
        if (width) lines.set(line, (lines.get(line) ?? '') + text.data[index]);
      }
    }
    found.push(...[...lines.values()].filter((line) => line.length > ${LINE}).map((line) => line.length + ': ' + line));
  }
  return found;
})()`;

/** The texts whose contrast with what is behind them is under WCAG 2.2 AA, one of each kind. */
const FAINT = `(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const colour = (value) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = value;
    canvas.fillRect(0, 0, 1, 1);
    const [red, green, blue, alpha] = canvas.getImageData(0, 0, 1, 1).data;
    return [red, green, blue, alpha / 255];
  };
  const over = (top, under) => [0, 1, 2].map((index) => top[index] * top[3] + under[index] * (1 - top[3]));
  const light = (rgb) => {
    const [red, green, blue] = rgb.map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const behind = (element) => {
    const layers = [];
    // in a diagram the box is the shape drawn before the text, not an element around it
    const shape = element.closest('svg .node')?.querySelector('rect, polygon');
    if (shape) return colour(getComputedStyle(shape).fill);
    for (let one = element; one; one = one.parentElement) layers.push(colour(getComputedStyle(one).backgroundColor));
    return layers.reverse().reduce((under, top) => over(top, under), [255, 255, 255]);
  };
  const found = new Map();
  const judge = (element, value, text) => {
    const { fontSize, fontWeight } = getComputedStyle(element);
    const back = behind(element);
    const [high, low] = [light(over(colour(value), back)), light(back)].sort((a, b) => b - a);
    const ratio = (high + 0.05) / (low + 0.05);
    const large = parseFloat(fontSize) >= 24 || (parseFloat(fontSize) >= 18.66 && Number(fontWeight) >= 700);
    const name = element.tagName + ' "' + text.trim().slice(0, 30) + '"';
    if (ratio < (large ? 3 : 4.5)) found.set(element.tagName + value + back, ratio.toFixed(2) + ' to 1: ' + name);
  };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode;
    const element = text.parentElement;
    if (!text.data.trim() || element.closest('script, style, noscript')) continue;
    if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    if (element.getBoundingClientRect().width <= 1) continue;
    const style = getComputedStyle(element);
    judge(element, element instanceof SVGElement ? style.fill : style.color, text.data);
  }
  for (const input of document.querySelectorAll('input[placeholder]'))
    judge(input, getComputedStyle(input, '::placeholder').color, input.placeholder);
  return [...found.values()];
})()`;

for (const [kind, page] of Object.entries(PAGES))
  test(
    `${kind} fits and its lines are short`,
    async () => {
      const problems = [];
      for (const language of ['', 'es/'])
        for (const width of [360, 390, 768, 1024, 1440]) {
          await open(language + page, width);
          const found = [...(await cdp.evaluate(OUTSIDE)), ...(await cdp.evaluate(LONG_LINES))];
          const moved = await cdp.evaluate('window.moved');
          if (moved >= 0.1) found.push(`the page moved ${moved.toFixed(3)} while it loaded`);
          problems.push(...found.map((problem) => `/${language}${page} at ${width}: ${problem}`));
        }
      expect(problems).toEqual([]);
    },
    LIMIT,
  );

for (const scheme of ['light', 'dark'])
  test(
    `every text can be read in ${scheme}`,
    async () => {
      const problems = [];
      for (const page of [...Object.values(PAGES), ...OTHERS])
        for (const [language, width] of [
          ['', 1440],
          ['es/', 390],
        ]) {
          await open(language + page, width, scheme);
          problems.push(...(await cdp.evaluate(FAINT)).map((problem) => `/${language}${page} at ${width}: ${problem}`));
        }
      // the list of the search, with its first result chosen
      await open(PAGES['a page of steps'], 1440, scheme);
      await cdp.evaluate(`document.querySelector('.navbar__search-input').focus()`);
      const listed = `Boolean(document.querySelector('.navbar [class*="suggestion"] mark'))`;
      // the box takes a text once its index is there
      await pause(1_000);
      await cdp.command('Input.insertText', { text: 'timer' });
      await until('the list of the search', listed);
      problems.push(...(await cdp.evaluate(FAINT)).map((problem) => `the search: ${problem}`));
      expect(problems).toEqual([]);
    },
    LIMIT,
  );

test(
  'the font of the text is asked for by the page, not by its style sheet, which comes later',
  async () => {
    await open(PAGES['a page of steps'], 1440);
    const asked = await cdp.evaluate(`performance.getEntriesByType('resource')
      .find(({ name }) => name.includes('/Inter-Variable')).initiatorType`);
    expect(asked).toBe('link');
  },
  LIMIT,
);

test(
  'the pages without a sidebar start where the mark of the site does',
  async () => {
    for (const page of [PAGES['a page that does not exist'], PAGES['the pages of a tag'], PAGES['the results of a search']])
      for (const width of [390, 1440]) {
        await open(page, width);
        const [mark, title] = await cdp.evaluate(`['.navbar__brand, .navbar__toggle', '.main-wrapper h1'].map((one) =>
          Math.round([...document.querySelectorAll(one)].find((found) => found.clientWidth).getBoundingClientRect().left))`);
        expect({ page, width, from: Math.abs(title - mark) }).toEqual({ page, width, from: 0 });
      }
  },
  LIMIT,
);

test(
  'a name in a table of a phone is not cut inside a word',
  async () => {
    await open(PAGES['a wide table'], 390);
    const cut = await cdp.evaluate(`[...document.querySelectorAll('.markdown td > code')]
      .filter((code) => {
        const letters = document.createRange();
        letters.selectNodeContents(code);
        return /^\\w+$/.test(code.textContent) && letters.getClientRects().length > 1;
      })
      .map((code) => code.textContent)`);
    expect(cut).toEqual([]);
    // and a long path does not make a column that the window cannot hold
    await open(PAGES['a diagram wider than a phone'], 390);
    const columns = await cdp.evaluate(`[...document.querySelectorAll('.markdown th')].map((one) => one.offsetWidth)`);
    expect(Math.max(...columns)).toBeLessThan(230);
  },
  LIMIT,
);

test(
  'the diagram of the boards fits beside the contents of its page',
  async () => {
    for (const language of ['', 'es/']) {
      await open(language + PAGES['a diagram of many boxes'], 1440);
      const [drawing, box] = await cdp.evaluate(`(() => {
        const { scrollWidth, clientWidth } = document.querySelector('.docusaurus-mermaid-container');
        return [scrollWidth, clientWidth];
      })()`);
      expect(drawing).toBeLessThanOrEqual(box);
    }
  },
  LIMIT,
);

test(
  'the keys of the search box leave its word whole',
  async () => {
    const covered = [];
    for (const page of [PAGES['a page of steps'], ...OTHERS])
      for (const language of ['', 'es/'])
        for (const width of [577, 768, 996, 997, 1024]) {
          await open(language + page, width);
          const over = await cdp.evaluate(`(() => {
            const input = document.querySelector('.navbar__search-input');
            const keys = document.querySelector('.navbar kbd')?.getBoundingClientRect();
            if (!keys?.width) return 0;
            const { font, paddingLeft, borderLeftWidth } = getComputedStyle(input);
            const pen = document.createElement('canvas').getContext('2d');
            pen.font = font;
            const start = input.getBoundingClientRect().left + parseFloat(borderLeftWidth) + parseFloat(paddingLeft);
            return Math.round(start + pen.measureText(input.placeholder).width - keys.left);
          })()`);
          if (over > 0) covered.push(`/${language}${page} at ${width}: by ${over} px`);
        }
    expect(covered).toEqual([]);
  },
  LIMIT,
);

test(
  'a sample of code draws the signs that a person types, and no joined one',
  async () => {
    await open(PAGES['a page of code'], 1440);
    const joined = await cdp.evaluate(`[...document.querySelectorAll('.markdown :is(code, pre), .markdown pre .token')]
      .filter((one) => /[<>=:]{2}/.test(one.textContent) && getComputedStyle(one).fontVariantLigatures !== 'none')
      .map((one) => one.textContent.slice(0, 20))`);
    expect(joined).toEqual([]);
  },
  LIMIT,
);

test(
  'a link inside a text is underlined',
  async () => {
    for (const page of [PAGES['a page of steps'], PAGES['notes and warnings'], PAGES['the first page']]) {
      await open(page, 1440);
      const plain = await cdp.evaluate(`[...document.querySelectorAll('.theme-doc-markdown :is(p, li, td) a[href]')]
        .filter((link) => !link.closest('h1, h2, h3, h4') && getComputedStyle(link).textDecorationLine !== 'underline')
        .map((link) => link.textContent)`);
      expect(plain).toEqual([]);
    }
  },
  LIMIT,
);

test(
  'the words of a diagram keep their size, whatever the width of the window',
  async () => {
    for (const width of [390, 1440]) {
      await open(PAGES['a diagram wider than a phone'], width);
      const sizes = await cdp.evaluate(`(() => {
        const drawing = document.querySelector('.docusaurus-mermaid-container svg');
        const scale = drawing.getBoundingClientRect().width / drawing.viewBox.baseVal.width;
        return [...drawing.querySelectorAll('.nodeLabel')].map((label) => parseFloat(getComputedStyle(label).fontSize) * scale);
      })()`);
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(12);
    }
  },
  LIMIT,
);

test(
  'the keyboard shows where it is, on every stop from the top of a page to its first links',
  async () => {
    await open(PAGES['a page of steps'], 1440);
    const hidden = [];
    let stops = 0;
    for (let inText = false; !inText && stops < 60; stops++) {
      for (const type of ['keyDown', 'keyUp'])
        await cdp.command('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      const now = await cdp.evaluate(`(() => {
        const one = document.activeElement;
        const { outlineStyle, outlineWidth } = getComputedStyle(one);
        const name = one.tagName + ' "' + (one.getAttribute('aria-label') ?? one.textContent).trim().slice(0, 30) + '"';
        const seen = outlineStyle !== 'none' && parseFloat(outlineWidth) >= 2;
        return { name, seen, inText: Boolean(one.closest('.theme-doc-markdown')) };
      })()`);
      if (!now.seen) hidden.push(now.name);
      inText = now.inText;
    }
    expect(stops).toBeLessThan(60);
    expect(hidden).toEqual([]);
  },
  LIMIT,
);
