import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import type { Journey } from '../journeys';
import { practiceFromReading } from '../journeys/learnReading';

const [LADDER, ST, PLANT] = ['ladder', 'st', 'plant-st'].map((id) => LESSON_INDEX.course.paths!.find((path) => path.id === id)!);
const LADDER_FIRST = LADDER!.lessons[0]!;
const marker = (app: App) =>
  app.eval<string>(
    `(() => { const el = document.activeElement; ` +
      `return el ? [...el.getAttributeNames()].filter((name) => name.startsWith('data-learn-')).join(' ') : ''; })()`,
  );
const pathOpen = (app: App, id: string) => app.eval<boolean | null>(`document.querySelector('[data-learn-path="${id}"]')?.open ?? null`);

const inEditor = `Boolean(document.activeElement?.closest('.monaco-editor'))`;

/**
 * Journeys of task U3-G5 (plan-u3.md): the Learn home puts Continue first, a skip link second, and closes the paths (GDE-011);
 * U3-G5b: the jump to the command bar.
 */
export const journeysU3G5: Journey[] = [
  {
    name: 'U3-G5 The Learn home reaches the switches in a few keys, and opens the path of the lesson started',
    example: 'none',
    proves: ['GDE-011'],
    partly: [],
    run: async (app) => {
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
      await app.until(
        'the home to take the keyboard',
        async () => (await app.eval<boolean>(`document.activeElement?.id === 'learn-home-title'`)) || undefined,
      );

      // Tab, Tab, Enter: Continue, the skip link, the switches.
      let presses = 0;
      await app.press('Tab');
      presses += 1;
      assert((await marker(app)).includes('data-learn-continue'), `The first Tab does not reach Continue: ${await marker(app)}.`);
      await app.press('Tab');
      presses += 1;
      assert((await marker(app)).includes('data-learn-skip'), `The second Tab does not reach the skip link: ${await marker(app)}.`);
      await app.press('Enter');
      presses += 1;
      assert((await marker(app)).includes('data-learn-unlock-all'), `The skip link does not reach the switches: ${await marker(app)}.`);
      assert(presses <= 4, `The switches took ${presses} key presses.`);

      // With nothing started, Continue is the first lesson of the course, which the Structured Text path holds: that path alone is open.
      assert((await pathOpen(app, ST!.id)) === true, 'The path of the lesson to continue is closed.');
      assert(
        (await pathOpen(app, LADDER!.id)) === false && (await pathOpen(app, PLANT!.id)) === false,
        'A path is open though it does not hold the lesson to continue.',
      );

      // Start a lesson of the Ladder path, come back: the path that holds it is the open one.
      await app.click(css(`[data-learn-path="${LADDER!.id}"] summary`), 'the Ladder path');
      await app.click(css(`[data-learn-path-start="${LADDER_FIRST}"]`), 'the first lesson of the Ladder path');
      await app.until(
        'the lesson to open',
        async () => (await app.eval<boolean>(`document.querySelector('[data-learn-home]') === null`)) || undefined,
        45_000,
      );
      // the reading covers the workbench, the rail included, until Practice (U3-G4)
      await practiceFromReading(app, Boolean(LESSON_INDEX.lessons.find(({ id }) => id === LADDER_FIRST)?.reading));
      await app.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
      await app.until('the Learn home again', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
      assert((await pathOpen(app, LADDER!.id)) === true, 'The path of the lesson started is closed.');
      assert((await pathOpen(app, ST!.id)) === false && (await pathOpen(app, PLANT!.id)) === false, 'Another path is open.');
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
  {
    name: 'U3-G5b Ctrl+Alt+C jumps from the code editor to the command bar and Escape comes back',
    example: 'motor_start_stop_starter',
    proves: ['FND-002', 'UX-025'],
    partly: [],
    run: async (app, { project }) => {
      app.answer(project);
      await app.click(button('Open project', 'contains'), 'the Open project button');
      await app.until('the workbench', async () => (await app.visible(css('[role="toolbar"]'))) || undefined);
      await app.press('Ctrl+Shift+E');
      await app.until(
        'the Motor.st row',
        async () =>
          (await app.eval<boolean>(
            `(() => { const row = [...document.querySelectorAll('button, [role="treeitem"], [role="row"]')]` +
              `.find((el) => (el.textContent ?? '').includes('src/Motor.st')); if (!row) return false; row.click(); return true; })()`,
          )) || undefined,
      );
      // The editor takes the focus when the file opens: a person types there at once.
      await app.until('the focus in the code editor', async () => (await app.eval<boolean>(inEditor)) || undefined);
      await app.press('Ctrl+Alt+C');
      await app.until(
        'the focus in the command bar',
        async () => (await app.eval<boolean>(`Boolean(document.activeElement?.closest('[data-command-bar]'))`)) || undefined,
      );
      await app.press('Escape');
      await app.until('the focus back in the code editor', async () => (await app.eval<boolean>(inEditor)) || undefined);
    },
  },
];
