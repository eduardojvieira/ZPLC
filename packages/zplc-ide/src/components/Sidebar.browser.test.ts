import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { findTextOutOfBox } from '../../scripts/textFit';
import { en } from '../i18n/en';
import { es } from '../i18n/es';
import { browserApp, closeBrowserApp } from '../test/browser';

// Journey 65 found "Blinky (Structured Text)" running out of the actions toolbar of the Explorer at 1024 by 768. Only a
// browser engine lays the toolbar out, so this measures it in headless Chromium.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const NAMES = {
  short: 'Boiler',
  example: 'Blinky (Structured Text)',
  words: 'Bottle filling line number two of the north hall',
  oneWord: 'Abfuellanlagensteuerungsprogramm',
};
const TOOLBAR = '[data-sidebar-kind="primary"] [role="toolbar"]';

/** The name as the toolbar lays it out. */
const measure = (selector: string) => {
  const toolbar = document.querySelector(selector)!;
  const name = toolbar.querySelector('span')!;
  const actions = toolbar.lastElementChild!.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(name);
  const lines = [...range.getClientRects()].filter((line) => line.width > 0.5);
  const box = toolbar.getBoundingClientRect();
  return {
    toolbar: Math.round(box.width),
    text: name.textContent,
    ellipsis: getComputedStyle(name).textOverflow === 'ellipsis',
    title: toolbar.querySelector('[title]:not(button)')?.getAttribute('title') ?? null,
    lines: new Set(lines.map((line) => Math.round(line.top))).size,
    out: Math.round(
      Math.max(0, ...lines.flatMap((line) => [line.right - box.right, box.left - line.left, line.bottom - box.bottom, box.top - line.top])),
    ),
    // the actions end where the padding of the toolbar begins, in either layout
    actionsGap: Math.round(box.right - parseFloat(getComputedStyle(toolbar).paddingRight) - actions.right),
    besideActions: lines.length > 0 && lines[0]!.top < actions.bottom && lines[0]!.bottom > actions.top,
  };
};

describe('the project name in the Explorer toolbar in a browser', () => {
  for (const locale of ['en', 'es'] as const) {
    test(`the project name stays whole and inside its box at 1024 and 1440 wide in ${locale}`, async () => {
      const app = await browserApp();
      const size = async (width: number, height: number) => {
        await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await app.until(`the window to be ${width} wide`, `window.innerWidth === ${width}`);
        await Bun.sleep(400); // the layout that follows a resize
      };
      await size(1440, 900);
      await app.open({ name: 'main.st', language: 'ST', content: 'PROGRAM Main\nEND_PROGRAM\n' }, locale);
      await app.click('[data-activity="project"]');
      await app.click(`[aria-label="${locale === 'en' ? en['navigator.mode.label'] : es['navigator.mode.label']}"] button:nth-of-type(2)`);
      await app.until('the Explorer', `document.querySelector('${TOOLBAR}') !== null`);
      const found: string[] = [];
      for (const [width, height] of [
        [1440, 900],
        [1024, 768],
      ] as const) {
        await size(width, height);
        for (const [kind, projectName] of Object.entries(NAMES)) {
          await app.eval(
            `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ ` +
              `projectName: ${JSON.stringify(projectName)} }))`,
          );
          await app.until('the name', `document.querySelector('${TOOLBAR} span').textContent === ${JSON.stringify(projectName)}`);
          const at = `${width} ${kind}`;
          const seen = await app.eval<ReturnType<typeof measure>>(`(${measure.toString()})(${JSON.stringify(TOOLBAR)})`);
          // a single word wider than the whole sidebar has no space to wrap at: it breaks inside and stays in its box
          const problems = (await app.eval<string[]>(`(${findTextOutOfBox.toString()})([])`)).filter(
            (line) => line.includes(JSON.stringify(projectName)) && !(kind === 'oneWord' && line.startsWith('word:')),
          );
          found.push(...problems.map((problem) => `${at}: ${problem}`));
          if (seen.ellipsis || seen.title !== null || seen.text !== projectName) found.push(`${at}: the name is not shown whole`);
          if (seen.out > 1) found.push(`${at}: the name runs ${seen.out} px out of the toolbar`);
          if (seen.actionsGap > 1) found.push(`${at}: the actions are ${seen.actionsGap} px away from the right edge`);
          if (kind === 'short' && !seen.besideActions) found.push(`${at}: a short name left the actions' row`);
          // beside the actions the name is one line; one that does not fit there has a row of its own
          if (seen.besideActions && seen.lines > 1) found.push(`${at}: the name wraps beside the actions`);
        }
      }
      expect(found).toEqual([]);
    });
  }
});
