import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../../test/browser';
import type { SidebarCase } from './sidebarHarness';

// UXV-004 (F-086, F-087): the Plant activity fits the primary sidebar at its narrowest, 270 px, in headless Chromium over the real
// kit CSS: the signals table and the rows of the parts list wrap instead of running out of the sidebar or scrolling it sideways.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const HARNESS = `import('/src/plant/ui/sidebarHarness.tsx')`;
const SCENES = join(import.meta.dir, '..', '..', '..', 'plant-scenes');
const shipped = (key: string) => ({
  key,
  scene: readFileSync(join(SCENES, key, 'scene.json'), 'utf8'),
  map: readFileSync(join(SCENES, key, 'plant-map.json'), 'utf8'),
});

interface Fit {
  scrolls: boolean;
  spills: string[];
  /** Texts of the table broken between two letters or digits (the UXV "word" measure). */
  broken: string[];
  rows: number;
}

/** In the page: the texts under `root` whose line breaks between two letters or digits. */
const BROKEN_WORDS =
  `(root) => { const out = []; const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const r = document.createRange(); ` +
  `for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = n.textContent; let top; for (let i = 0; i < t.length; i++) { ` +
  `r.setStart(n, i); r.setEnd(n, i + 1); const g = r.getClientRects()[0]; if (!g) continue; if (top !== undefined && ` +
  `g.top > top + g.height / 2 && /[\\p{L}\\p{N}]/u.test(t[i]) && /[\\p{L}\\p{N}]/u.test(t[i - 1] ?? '')) { out.push(t); break; } ` +
  `top = g.top; } } return out; }`;

/** Mounts the activity and says whether the sidebar scrolls sideways and which texts run out of it. */
async function fit(app: BrowserApp, c: SidebarCase): Promise<Fit> {
  await app.reload();
  await app.eval(`${HARNESS}.then((h) => { h.mountSidebar(${JSON.stringify(c)}); return true; })`);
  await app.until('the signals table', `document.querySelectorAll('#sidebar-harness [data-plant-signal-list] tbody tr').length > 0`);
  return await app.eval<Fit>(
    `(() => { const box = document.getElementById('sidebar-harness'); const edge = box.getBoundingClientRect(); ` +
      `const spills = [...box.querySelectorAll('th, td, button, p, h3')].filter((e) => { const r = e.getBoundingClientRect(); ` +
      `return r.right > edge.right + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent.trim()); ` +
      `const broken = (${BROKEN_WORDS})(box.querySelector('[data-plant-signal-list]')); ` +
      `return { scrolls: box.scrollWidth > box.clientWidth + 1, spills, broken, ` +
      `rows: box.querySelectorAll('[data-plant-signal-list] tbody tr').length }; })()`,
  );
}

describe('the Plant activity in the primary sidebar (UXV-004)', () => {
  for (const language of ['en', 'es'] as const) {
    test(`F-086 F-087 the parts and the signals of a scene being edited fit 270 px (${language})`, async () => {
      const app = await browserApp();
      const result = await fit(app, { ...shipped('two-axis-assembly'), width: 270, language, editing: true });
      expect(result.rows).toBeGreaterThan(0);
      expect({ scrolls: result.scrolls, spills: result.spills, broken: result.broken }).toEqual({ scrolls: false, spills: [], broken: [] });
    });

    // colour-separation has the longest program point segment of the shipped maps ("ColourSeparation.").
    for (const scene of ['belt-to-sensor', 'colour-separation'])
      test(`F-086 the bound signals of ${scene} fit 270 px (${language})`, async () => {
        const app = await browserApp();
        const result = await fit(app, { ...shipped(scene), width: 270, language, editing: false });
        expect(result.rows).toBeGreaterThan(0);
        expect({ scrolls: result.scrolls, spills: result.spills, broken: result.broken }).toEqual({
          scrolls: false,
          spills: [],
          broken: [],
        });
      });
  }
});
