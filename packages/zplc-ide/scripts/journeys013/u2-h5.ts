import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { translate } from '../../src/i18n/translate';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import type { Journey } from '../journeys';
import { findTextOutOfBox } from '../textFit';
import { pause } from '../journeyTiming';

const PUMP = ['PROGRAM Pump', 'VAR', '  Running : BOOL;', 'END_VAR', 'Running := TRUE;', 'END_PROGRAM', ''].join('\n');
const SETTINGS_KEY = 'zplc-ide-settings';

type Locale = 'en' | 'es';
const open = (locale: Locale) => button(translate(locale, 'welcome.open.title'), 'contains');
const primaryWidth = (app: App) => app.eval<number>(`document.getElementById('primary')?.getBoundingClientRect().width ?? -1`);

/** Runs a command the way a keyboard user does: the palette, a few letters of its name, Enter. */
async function runFromPalette(app: App, command: string, filter: string): Promise<void> {
  const isOpen = () => app.eval<boolean>(`Boolean(document.querySelector('[role="dialog"] [role="combobox"]'))`);
  await app.press('Ctrl+Shift+P');
  await app.until('the command palette to open', async () => (await isOpen()) || undefined);
  await app.type(filter);
  await app.until(
    `the palette to list ${command}`,
    async () => (await app.eval<boolean>(`Boolean(document.querySelector('[role="option"][data-command="${command}"]'))`)) || undefined,
  );
  await app.press('Enter');
  await app.until('the palette to close', async () => !(await isOpen()) || undefined);
}

async function openProject(app: App, project: string, locale: Locale): Promise<void> {
  await app.until('the Welcome screen', async () => (await app.visible(open(locale))) || undefined);
  app.answer(project);
  await app.click(open(locale), 'the Open project button');
  await app.until('the workbench', async () => (await app.visible(css('[data-activity="project"]'))) || undefined);
}

/** Every control of a region of the main path lies inside the region's box; the regions are given by selector. */
const controlsInside = (regions: string[]) =>
  `(${(selectors: string[]) => {
    const problems: string[] = [];
    for (const selector of selectors) {
      const regionsFound = [...document.querySelectorAll(selector)];
      if (regionsFound.length === 0) problems.push(`missing: ${selector}`);
      for (const region of regionsFound) {
        const box = region.getBoundingClientRect();
        if (box.left < -1 || box.top < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)
          problems.push(`${selector} is outside the window`);
        for (const control of region.querySelectorAll<HTMLElement>('button, [role="tab"], a, select, input')) {
          const at = control.getBoundingClientRect();
          if (at.width === 0 || at.height === 0 || getComputedStyle(control).visibility !== 'visible') continue;
          if (control.closest('[aria-hidden="true"], .sr-only')) continue;
          if (at.left < box.left - 1 || at.right > box.right + 1 || at.top < box.top - 1 || at.bottom > box.bottom + 1)
            problems.push(
              `${selector}: "${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 40)}" is outside`,
            );
        }
      }
    }
    return problems;
  }})(${JSON.stringify(regions)})`;

/** The journeys of task H5 of the U2 plan (spec 013): Reset layout, and nothing clipped at 1366 by 768. */
export const journeysU2H5: Journey[] = [
  {
    name: 'SHL-016 no control of the main path is clipped at 1366 by 768 with the split open',
    example: 'motor_start_stop',
    proves: ['SHL-016'],
    partly: [],
    run: async (app, { project }) => {
      writeFileSync(join(project, 'src', 'Pump.st'), PUMP);
      const found = new Set<string>();
      for (const locale of ['en', 'es'] as const) {
        for (const density of ['comfortable', 'compact'] as const) {
          await app.eval(
            `(() => { const key = ${JSON.stringify(SETTINGS_KEY)}; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const ` +
              `target = ` +
              `stored.settings ?? stored; target.language = ${JSON.stringify(locale)}; target.density = ${JSON.stringify(density)}; ` +
              `localStorage.setItem(key, JSON.stringify(stored)); })()`,
          );
          // the size first: a window resized after it drew moves the button away from the click that opens the project
          await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
          await app.reload();
          await openProject(app, project, locale);
          // the primary sidebar open, two documents open and split, the results panel showing
          await app.click(css('[data-activity="project"]'), 'the Project activity of the rail');
          const files = css(`[aria-label=${JSON.stringify(translate(locale, 'navigator.mode.label'))}] button:nth-of-type(2)`);
          await app.click(files, 'the Files mode of the navigator');
          for (const path of ['src/Motor.st', 'src/Pump.st']) {
            const folder = `document.querySelector('[role="treeitem"][data-tree-node-id="dir:src"]')`;
            await app.until('the src folder', async () => (await app.visible(folder)) || undefined);
            if (await app.eval(`${folder}.getAttribute('aria-expanded') === 'false'`)) await app.click(folder);
            await app.click(`document.querySelector('[role="treeitem"][data-tree-node-id="file:${path}"]')`, path);
            await app.until(`${path} open`, async () => (await app.visible(css(`[id="editor-tab-file:${path}"]`))) || undefined);
          }
          await runFromPalette(app, 'view.splitRight', locale === 'en' ? 'split the editor' : translate(locale, 'command.view.splitRight'));
          await app.until(
            'the second group',
            async () =>
              (await app.eval<boolean>(`Boolean(document.querySelector('[data-editor-group="editor-panel-second"]'))`)) || undefined,
          );
          await app.click(css('#console-tab-output'), 'the Output tab');
          await pause(500);

          const regions = ['[role="toolbar"]', `[aria-label=${JSON.stringify(translate(locale, 'status.label'))}]`, '[role="tablist"]'];
          const problems = await app.eval<string[]>(
            controlsInside(regions) +
              `.concat([...document.querySelectorAll('[data-activity]')].flatMap((rail) => { const r = rail.getBoundingClientRect(); ` +
              `return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight ? ['activity ' + rail.getAttribute('data-activity') + ` +
              `' is outside'] : []; }))`,
          );
          const strips = ['[role="tablist"]'];
          const text = await app.eval<string[]>(`(${findTextOutOfBox.toString()})(${JSON.stringify(strips)})`);
          for (const problem of [...problems, ...text]) found.add(`${locale} ${density}: ${problem}`);
          await app.cdp.command('Emulation.clearDeviceMetricsOverride');
        }
      }
      assert(found.size === 0, `Clipped or out-of-box controls at 1366 by 768:\n${[...found].join('\n')}`);
    },
  },
  {
    name: 'SHL-015 Reset layout restores the regions after the user moved them',
    example: 'motor_start_stop',
    proves: ['SHL-015'],
    partly: [],
    run: async (app, { project }) => {
      await openProject(app, project, 'en');
      const before = await primaryWidth(app);
      assert(before > 100, `The primary sidebar was not shown: ${before}`);
      // the user moves the divider with the keyboard (a user interaction, so the size is saved)
      await app.eval(`document.getElementById('primary-separator')?.focus()`);
      for (let step = 0; step < 6; step++) await app.press('ArrowRight');
      await app.until('the sidebar wider', async () => (await primaryWidth(app)) > before + 20 || undefined);
      await app.click(css('[data-activity="search"]'), 'the Search activity of the rail');
      await app.click(css('#console-tab-problems'), 'the Problems tab');

      await runFromPalette(app, 'view.resetLayout', 'reset the layout');
      await app.until('the sidebar at its default width', async () => Math.abs((await primaryWidth(app)) - before) < 4 || undefined);
      await app.until(
        'the Project activity selected',
        async () =>
          (await app.eval<boolean>(`document.querySelector('[data-activity="project"]')?.getAttribute('aria-pressed') !== 'false'`)) ||
          undefined,
      );
      await app.until(
        'Output shown',
        async () =>
          (await app.eval<boolean>(`document.getElementById('console-tab-output')?.getAttribute('aria-selected') === 'true'`)) || undefined,
      );
      const saved = await app.eval<string[]>(
        `Object.keys(localStorage).filter((key) => key.includes('zplc-ide-shell.') || key.includes('zplc-ide-workspace'))`,
      );
      assert(saved.length === 0, `Saved panel sizes remain after the reset: ${saved.join(', ')}`);
    },
  },
  {
    name: 'UX-017 The widths a person drags the sidebars to come back after a small window and after a restart in another width',
    example: 'motor_start_stop',
    proves: ['UX-017'],
    partly: ['UX-023'],
    run: async (app, { project }) => {
      const resize = async (width: number) => {
        await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
        await app.until(`the window to be ${width} wide`, async () => (await app.eval<number>('innerWidth')) === width || undefined);
      };
      const widths = () =>
        app.eval<[number, number]>(
          `['primary', 'secondary'].map((id) => Math.round(document.getElementById(id)?.getBoundingClientRect().width ?? -1))`,
        );
      const expectWidths = async (when: string, primary: number, secondary: number) => {
        let seen: number[] = [];
        const near = async () => {
          seen = await widths();
          return (Math.abs(seen[0]! - primary) <= 3 && Math.abs(seen[1]! - secondary) <= 3) || undefined;
        };
        await app
          .until(`the widths ${when}`, near, 10_000)
          .catch(() => assert(false, `The sidebars ${when} are ${seen.join(' and ')} px wide, not ${primary} and ${secondary}.`));
        // and they stay so: nothing gives another width a moment later
        await pause(300);
        assert(await near(), `The sidebars ${when} moved to ${seen.join(' and ')} px, from ${primary} and ${secondary}.`);
      };
      /** A real drag of a separator by a number of pixels, in steps as a hand does it. */
      const drag = async (separator: string, by: number) => {
        const [x, y] = await app.eval<[number, number]>(
          `(() => { const r = document.getElementById(${JSON.stringify(separator)}).getBoundingClientRect(); ` +
            `return [r.left + r.width / 2, r.top + r.height / 2]; })()`,
        );
        const event = (type: string, at: number, buttons: number) =>
          app.cdp.command('Input.dispatchMouseEvent', { type, x: at, y, button: 'left', buttons, clickCount: 1 });
        await event('mouseMoved', x, 0);
        await event('mousePressed', x, 1);
        for (let step = 1; step <= 8; step++) await event('mouseMoved', x + (by * step) / 8, 1);
        await event('mouseReleased', x + by, 0);
      };
      const inspector = () => app.click(css('[data-toggle-inspector]'), 'the button of the secondary sidebar');

      await resize(1366);
      await openProject(app, project, 'en');
      await inspector();
      await expectWidths('at first', 280, 280);
      await drag('primary-separator', 160);
      await drag('secondary-separator', -90);
      await expectWidths('after the drags', 440, 370);
      await resize(1024);
      await expectWidths('in the small window', 440, 0);
      await resize(1366);
      await expectWidths('back in the wide window', 440, 370);

      // a window too narrow for both: the secondary one gives way, always by the same, and no frame shows either at another width
      // The widths a frame draws are the last ones a ResizeObserver reports in it. An animation frame runs before the observers of the
      // same frame, so it takes that report at the start of the next one; measured there, it would see a layout that is never drawn.
      await app.eval(
        `(() => { window.__drawn = {}; const [primary, secondary] = ['primary', 'secondary'].map((id) => document.getElementById(id)); ` +
          `let drawn; const observer = new ResizeObserver(() => { ` +
          `drawn = [innerWidth, Math.round(primary.offsetWidth), Math.round(secondary.offsetWidth)]; }); ` +
          `for (const element of [primary.parentElement, primary, secondary]) observer.observe(element); ` +
          `const look = () => { if (drawn) window.__drawn[drawn] = drawn; window.__look = requestAnimationFrame(look); }; look(); })()`,
      );
      const squeezed = new Map<number, number>();
      for (const width of [1180, 1130, 1131, 1130, 1160, 1366, 1130, 1180, 1366]) {
        await resize(width);
        await pause(200);
        const [, secondary] = await widths();
        assert(
          Math.abs((squeezed.get(width) ?? secondary) - secondary) <= 1,
          `At ${width} px the secondary sidebar is ${secondary} px, and was ${squeezed.get(width)}.`,
        );
        squeezed.set(width, secondary);
      }
      assert(squeezed.get(1130)! < 360, `Nothing gave way at 1130 px: the secondary sidebar is ${squeezed.get(1130)} px.`);
      const frames = await app.eval<[number, number, number][]>(`(cancelAnimationFrame(window.__look), Object.values(window.__drawn))`);
      assert(
        [...squeezed.keys()].every((width) => frames.some(([at]) => at === width)),
        `Not every window width was seen drawn: ${frames.join('; ')}.`,
      );
      const wrong = frames.filter(
        ([at, primary, secondary]) => Math.abs(primary - 440) > 3 || Math.abs(secondary - (squeezed.get(at) ?? 0)) > 3,
      );
      assert(wrong.length === 0, `Frames drew the sidebars at another width (window, primary, secondary): ${wrong.join('; ')}.`);
      await expectWidths('after the narrow windows', 440, 370);

      // a hidden sidebar comes back at its width, by its command and by dragging its separator open again
      await inspector();
      await expectWidths('with the secondary sidebar hidden', 440, 0);
      await inspector();
      await expectWidths('with the secondary sidebar shown again', 440, 370);
      await drag('secondary-separator', 60);
      await expectWidths('after a drag of the second one alone', 440, 310);

      // a restart in a window of another width: pixels, not a share of the window
      await app.reload();
      await resize(1600);
      await openProject(app, project, 'en');
      await expectWidths('after a restart at 1600', 440, 310);
    },
  },
];
