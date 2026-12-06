import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp } from '../test/browser';

// UXV-004 (F-089): a search result shows its whole line in the 270 px primary sidebar, the match included, in headless Chromium over
// the real kit CSS; a long line wraps instead of ending in "…".
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const HARNESS = `import('/src/shell/searchHarness.tsx')`;
const LINE = '    ST  SET_THE_CONVEYOR_RUNNING_FLAG_WHEN_BOTH_SENSORS_ARE_CLEAR  (* the stop button is the FINDME of this line *)';

describe('the Search view in the primary sidebar (UXV-004)', () => {
  test('F-089 a long result line wraps whole, with its match visible inside the sidebar', async () => {
    const app = await browserApp();
    await app.reload();
    await app.eval(`${HARNESS}.then((h) => { h.mountSearch('src/main.il', ${JSON.stringify(`x\n${LINE}\n`)}, 270); return true; })`);
    await app.click('#search-harness input');
    await app.type('FINDME');
    await app.until('the result', `document.querySelector('#search-harness li mark') !== null`);
    const seen = await app.eval<{ clipped: boolean; markInside: boolean; text: string }>(
      `(() => { const box = document.getElementById('search-harness').getBoundingClientRect(); ` +
        `const mark = document.querySelector('#search-harness li mark'); const span = mark.parentElement; ` +
        `const m = mark.getBoundingClientRect(); return { clipped: span.scrollWidth > span.clientWidth + 1, ` +
        `markInside: m.left >= box.left && m.right <= box.right + 0.5, text: span.textContent }; })()`,
    );
    expect(seen).toEqual({ clipped: false, markInside: true, text: LINE.trim() });
  });
});
