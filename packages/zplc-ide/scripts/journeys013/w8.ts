import type { Journey } from '../journeys';
import { button, css, menuItem } from '../journeyApp';

const NOTICES = 'section[aria-label="Notifications"]';
const PANEL = '[role="tabpanel"][id^="console-panel-"]';

/** The journeys of task W8 of the M1 plan (spec 013). */
export const journeysW8: Journey[] = [
  {
    name: 'W8 Notices stay clear of the controls and the results panel at 1366 by 768',
    example: 'blinky_st',
    proves: ['FLW-013'],
    partly: [],
    run: async (app, { project }) => {
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      app.answer(project);
      await app.click(button('Open project', 'contains'), 'the Open project button');
      await app.until('the project workbench', async () => (await app.visible(css('[role="toolbar"]'))) || undefined);

      // The notice list stands in the status rail: it leaves neither the window nor the rail, and covers no control and no result.
      const assertClear = async (when: string) => {
        const found = await app.eval<string[]>(
          `(() => {
            const list = document.querySelector(${JSON.stringify(NOTICES)})?.getBoundingClientRect();
            const rail = document.querySelector('[data-status-line]')?.closest('section')?.getBoundingClientRect();
            const panel = document.querySelector(${JSON.stringify(PANEL)})?.getBoundingClientRect();
            if (!list || list.height === 0) return ['no notice list'];
            const problems = [];
            if (list.right > innerWidth + 0.5 || list.bottom > innerHeight + 0.5) problems.push('outside the window');
            if (!rail || list.top < rail.top - 0.5 || list.bottom > rail.bottom + 0.5) problems.push('outside the status rail');
            const under = (box) => box.width > 0 && box.height > 0 &&
              Math.min(list.right, box.right) > Math.max(list.left, box.left) + 0.5 &&
              Math.min(list.bottom, box.bottom) > Math.max(list.top, box.top) + 0.5;
            if (panel && under(panel)) problems.push('covers the results panel');
            for (const item of document.querySelectorAll('button, input, select, [role="tab"], [data-status-item]'))
              if (!item.closest(${JSON.stringify(NOTICES)}) && under(item.getBoundingClientRect()))
                problems.push('covers ' + (item.getAttribute('aria-label') ?? item.textContent));
            return problems;
          })()`,
        );
        if (found.length > 0) throw new Error(`At ${when}: ${found.join('; ')}`);
      };

      await app.click(button('Build options'));
      await app.click(menuItem('Compile'));
      await app.until('the build notice', async () => (await app.visible(css(NOTICES))) || undefined);
      await app.click(css('#console-tab-output'));
      await assertClear('the build');

      await app.click(button('Run (F5)', 'prefix'));
      await app.until('a notice after Run', async () => (await app.visible(css(NOTICES))) || undefined);
      await assertClear('Run');
    },
  },
];
