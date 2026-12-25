import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { translate } from '../../src/i18n/translate';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import type { Journey } from '../journeys';

// The first lesson of the Ladder path: open to a fresh profile, and its page has a lab.
const PATH = LESSON_INDEX.course.paths![0]!;
const LESSON = PATH.lessons[0]!;

/** What is on screen and could be reached: not inert, not hidden. */
const reachable = (selector: string) =>
  `[...document.querySelectorAll('${selector}')].filter((el) => !el.closest('[inert]') && el.getClientRects().length > 0).length`;

/**
 * Journeys of task U3-G4 (plan-u3.md): a reading page covers the whole workbench, and the lab's controls are the only run
 * controls (GDE-006).
 */
export const journeysU3G4: Journey[] = [
  {
    name: "U3-G4 No run control of the command bar is visible on a reading page, and the lab's are",
    example: 'none',
    proves: ['GDE-006'],
    partly: [],
    run: async (app: App) => {
      await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
      await app.click(css(`[data-learn-path="${PATH.id}"] summary`), 'the path of the lesson');
      await app.click(css(`[data-learn-path-start="${LESSON}"]`), 'Start of the lesson');
      await app.until('the reading page', async () => (await app.visible(css(`[data-learn-reading="${LESSON}"]`))) || undefined, 45_000);

      const barRunControls = await app.eval<number>(
        reachable(
          ['debug.', 'online.connect', 'online.deploy']
            .map((id) => `[data-command-bar] [data-command${id.endsWith('.') ? '^' : ''}="${id}"]`)
            .join(', '),
        ),
      );
      assert(barRunControls === 0, `${barRunControls} run controls of the command bar are reachable on a reading page.`);
      assert((await app.eval<number>(reachable('[data-status-line]'))) === 0, 'The status rail is on screen on a reading page.');
      assert((await app.eval<number>(reachable('[data-activity]'))) === 0, 'The activity rail is reachable on a reading page.');
      assert(
        await app.eval<boolean>(
          `[...document.querySelectorAll('[data-learn-reading] button')].some((el) => el.textContent?.trim() === 'Run')`,
        ),
        "The lab's own Run is not on the page.",
      );

      await app.press('Escape');
      await app.until(
        'the command bar to come back',
        async () => (await app.eval<number>(reachable('[data-status-line]'))) > 0 || undefined,
      );
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
  ...(['en', 'es'] as const).map((locale): Journey => ({
    name: `U3-G4 A lesson opened at 1024 by 768 shows its Guide, which follows the width of the window (${locale})`,
    example: 'none',
    proves: [],
    partly: ['GDE-001', 'UX-023'],
    run: async (app: App) => {
      const resize = async (width: number) => {
        await app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
        await app.until(`the window to be ${width} wide`, async () => (await app.eval<number>('innerWidth')) === width || undefined);
      };
      /**
       * The sidebars on screen, and where the Guide is: its title and its Check button inside the window, in the sidebar named. Once it
       * `moved`, the title may be above the fold: the Guide keeps how far the person scrolled it.
       */
      const sidebars = (moved: boolean) =>
        app.eval<string>(
          `(() => { const across = (el) => { const r = el?.getBoundingClientRect(); return Boolean(r) && r.width > 0 && r.left >= 0 && ` +
            `r.right <= innerWidth; }; const inside = (el) => across(el) && el.getBoundingClientRect().top >= 0 && ` +
            `el.getBoundingClientRect().bottom <= innerHeight; ` +
            `return [...document.querySelectorAll('[data-sidebar-kind]')].filter((el) => el.getBoundingClientRect().width > 100)` +
            // the width to the nearest 5 px: a sidebar keeps its own when the window changes, however often
            `.map((el) => el.dataset.sidebarKind + ' of ' + Math.round(el.getBoundingClientRect().width / 5) * 5 + ` +
            `(${moved ? 'across' : 'inside'}(el.querySelector('#learn-title')) && ` +
            `inside(el.querySelector('[data-learn-check]')) ? ' with the Guide' : '')).join(', '); })()`,
        );
      const expectSidebars = async (when: string, expected: string, moved = true) => {
        let seen = '';
        await app
          .until(`the sidebars ${when}`, async () => (seen = await sidebars(moved)) === expected || undefined, 10_000)
          .catch(() => assert(false, `The sidebars ${when} are "${seen}", not "${expected}".`));
      };

      await app.eval(
        `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); ` +
          `(stored.settings ?? stored).language = '${locale}'; localStorage.setItem(key, JSON.stringify(stored)); })()`,
      );
      await app.reload();
      await resize(1024);
      await app.click(button(translate(locale, 'welcome.learn.title'), 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
      await app.click(css(`[data-learn-path="${PATH.id}"] summary`), 'the path of the lesson');
      await app.click(css(`[data-learn-path-start="${LESSON}"]`), 'Start of the lesson');
      await app.until('the reading page', async () => (await app.visible(css(`[data-learn-reading="${LESSON}"]`))) || undefined, 45_000);
      await app.press('Escape');
      await expectSidebars('after the reading page at 1024', 'primary of 280 with the Guide', false);
      // the person is on the third stage, with its checkpoint open, and the keyboard is on Check: all of it goes with the Guide
      await app.click(css(`[aria-label=${JSON.stringify(translate(locale, 'u3Guide.jump', { n: 3 }))}]`), 'the third stage of the lesson');
      await app.click(css('[data-guide-stage] summary'), 'the expected checkpoint of the stage');
      await app.eval(`document.querySelector('[data-learn-check]').focus()`);
      const place = () =>
        app.eval<string>(
          `JSON.stringify([document.querySelector('[data-guide-stage] h3')?.textContent, ` +
            `document.querySelector('[data-guide-stage] details')?.open, document.activeElement?.hasAttribute('data-learn-check')])`,
        );
      const start = await place();
      assert(start.endsWith('true,true]'), `The place before the changes is ${start}.`);
      const expectFocusOnCheck = async (when: string) => {
        const now = await place();
        assert(now === start, `The place (stage, checkpoint open, focus on Check) ${when} is ${now}, not ${start}.`);
      };
      for (const time of ['first', 'second']) {
        await resize(1366);
        await expectSidebars(`after widening to 1366 for the ${time} time`, 'secondary of 280 with the Guide');
        await expectFocusOnCheck(`after widening to 1366 for the ${time} time`);
        await resize(1024);
        await expectSidebars(`after shrinking to 1024 for the ${time} time`, 'primary of 280 with the Guide');
        await expectFocusOnCheck(`after shrinking to 1024 for the ${time} time`);
      }
      await app.click(css('[data-activity="project"]'), 'the Project activity');
      await expectSidebars('with the Project activity at 1024', 'primary of 280');
      await resize(1366);
      await expectSidebars('after widening from the Project activity', 'primary of 280, secondary of 280 with the Guide');
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  })),
];
